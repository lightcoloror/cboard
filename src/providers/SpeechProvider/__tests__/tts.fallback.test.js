import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import API from '../../../api';
import { getStore } from '../../../store';
import {
  LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS,
  LOCAL_SPEECH_START_WATCHDOG_MS,
  CLOUD_TTS_TIMEOUT_MS,
  CLOUD_TTS_COOLDOWN_MINUTE_MS,
  CLOUD_TTS_COOLDOWN_TRANSIENT_MS,
  SPEECH_FAILURE_CODES
} from '../speechFallbackPolicy';

jest.mock('../../../constants', () => ({
  AZURE_SPEECH_SERVICE_REGION: 'synthetic-region',
  AZURE_SPEECH_SUBSCR_KEY: '',
  IS_BROWSING_FROM_APPLE: false,
  IS_BROWSING_FROM_APPLE_TOUCH: false,
  IS_BROWSING_FROM_SAFARI: false
}));
jest.mock('../../../store', () => ({ getStore: jest.fn() }));
jest.mock('../../../api', () => ({
  getAzureVoices: jest.fn(async () => []),
  getCommunicationAiHealth: jest.fn(),
  synthesizeCommunicationSpeech: jest.fn()
}));
jest.mock('../../../cordova-util', () => ({ isAndroid: () => false }));
jest.mock('../engine/elevenlabs', () => ({
  validateApiKeyFormat: () => false,
  ElevenLabsEngine: jest.fn()
}));
jest.mock('microsoft-cognitiveservices-speech-sdk', () => ({
  SpeechConfig: { fromSubscription: jest.fn(() => ({})) },
  SpeechSynthesizer: jest.fn(),
  ResultReason: { SynthesizingAudioCompleted: 1, Canceled: 2 }
}));

const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

const mockStore = configureMockStore([thunk]);

describe('R-002 speech fast-check, 4-cause failure prompts, and controlled cloud fallback', () => {
  let tts;
  let speechActions;
  let audio;
  let platform;
  let voices;
  let storeState;
  let originalAudio;
  let originalSpeech;
  let originalUtterance;
  let originalOnLineDescriptor;

  const zhVoice = {
    voiceURI: 'synthetic-zh',
    lang: 'zh-CN',
    name: 'Synthetic Chinese',
    localService: true
  };
  const enVoice = {
    voiceURI: 'synthetic-en',
    lang: 'en-US',
    name: 'Synthetic English',
    default: true,
    localService: true
  };

  const setNavigatorOnline = value => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => value
    });
  };

  beforeAll(() => {
    originalAudio = global.Audio;
    originalSpeech = window.speechSynthesis;
    originalUtterance = global.SpeechSynthesisUtterance;
    originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
      window.navigator,
      'onLine'
    );

    audio = { paused: true, play: jest.fn(), pause: jest.fn(), src: '' };
    global.Audio = jest.fn(() => audio);
    platform = new EventTarget();
    platform.getVoices = jest.fn(() => voices);
    platform.speak = jest.fn();
    platform.cancel = jest.fn();
    window.speechSynthesis = platform;
    global.SpeechSynthesisUtterance = function(text) {
      this.text = text;
    };
    window.URL.createObjectURL = jest.fn(() => 'blob:synthetic-cloud-speech');
    window.URL.revokeObjectURL = jest.fn();

    tts = require('../tts').default;
    speechActions = require('../SpeechProvider.actions');
  });

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    window.localStorage.clear();
    window.URL.createObjectURL.mockReturnValue('blob:synthetic-cloud-speech');
    API.getCommunicationAiHealth.mockReset().mockResolvedValue({ speechConfigured: true });
    setNavigatorOnline(true);
    voices = [];
    platform.getVoices.mockImplementation(() => voices);
    audio.play.mockImplementation(() => {
      audio.paused = false;
      return Promise.resolve();
    });
    audio.pause.mockImplementation(() => {
      audio.paused = true;
    });
    storeState = {
      app: {
        isConnected: true,
        userData: {}
      },
      speech: {
        voices: [],
        options: { lang: 'zh-CN', rate: 1, pitch: 1, volume: 1 },
        elevenLabsVoiceSettings: {}
      }
    };
    getStore.mockReturnValue({ getState: () => storeState });
    tts.clearCloudFallbackSession();
    tts.setCloudTtsFallbackEnabled(false);
  });

  afterEach(async () => {
    tts.cancel();
    tts.clearCloudFallbackSession();
    await flush();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  afterAll(() => {
    global.Audio = originalAudio;
    window.speechSynthesis = originalSpeech;
    global.SpeechSynthesisUtterance = originalUtterance;
    if (originalOnLineDescriptor) {
      Object.defineProperty(
        window.navigator,
        'onLine',
        originalOnLineDescriptor
      );
    }
  });

  test('fast-checks empty local voices in 1.5s and emits guest no_voice_pack with 0 cloud requests', async () => {
    window.localStorage.setItem('cboard_cloud_tts_fallback_enabled', 'true');
    const failedEvents = [];
    const onFailed = event => failedEvents.push(event.detail);
    const onSpeechStatus = jest.fn();
    window.addEventListener('tuyujia-speech-failed', onFailed);
    const store = mockStore(storeState);

    try {
      const done = jest.fn();
      const pending = store.dispatch(
        speechActions.speak('我想喝水', done, {
          cloudTtsFallbackEnabled: true,
          authToken: 'ignored-request-override',
          onSpeechStatus
        })
      );

      // Still waiting before 1.5s
      jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS - 100);
      await flush();
      expect(done).not.toHaveBeenCalled();

      // Finishes right at 1.5s without calling speechSynthesis.speak or cloud API
      jest.advanceTimersByTime(100);
      await pending;
      await flush();

      expect(platform.speak).not.toHaveBeenCalled();
      expect(API.getCommunicationAiHealth).not.toHaveBeenCalled();
      expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
      expect(done).toHaveBeenCalledWith(
        expect.objectContaining({
          error: true,
          code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
          suggestLargeText: true,
          suggestLogin: true,
          suggestEnableCloud: false
        })
      );
      expect(failedEvents).toHaveLength(1);
      expect(failedEvents[0]).toMatchObject({
        code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
        message: '手机没有可用的朗读声音，先直接给对方看大字。'
      });
      expect(onSpeechStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'failed',
          detail: expect.objectContaining({
            code: SPEECH_FAILURE_CODES.NO_VOICE_PACK
          })
        })
      );
      expect(speechActions.getLastSpeechStatus()).toMatchObject({
        status: 'failed',
        detail: expect.objectContaining({
          code: SPEECH_FAILURE_CODES.NO_VOICE_PACK
        })
      });
    } finally {
      window.removeEventListener('tuyujia-speech-failed', onFailed);
    }
  });

  test('English-only local voices for Chinese text trigger no_voice_pack for guest and logged-in opt-out (0 cloud calls)', async () => {
    voices = [enVoice];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    const store = mockStore(storeState);
    const done = jest.fn();

    await store.dispatch(speechActions.speak('我想去洗手间', done));
    await flush();

    expect(platform.speak).not.toHaveBeenCalled();
    expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
        suggestEnableCloud: true,
        suggestLogin: false
      })
    );
  });

  test('2.5s start watchdog detects silent local hang and recovers via controlled cloud fallback', async () => {
    voices = [zhVoice];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);
    API.synthesizeCommunicationSpeech.mockResolvedValueOnce(
      new Blob(['synthetic-mp3-audio'], { type: 'audio/mpeg' })
    );

    const store = mockStore(storeState);
    const done = jest.fn();
    const succeeded = jest.fn();
    window.addEventListener('tuyujia-speech-succeeded', succeeded);

    try {
      await store.dispatch(speechActions.speak('帮帮我', done));
      expect(platform.speak).toHaveBeenCalledTimes(1);

      // Hang without onstart/onend/onerror until 2.5s watchdog triggers
      jest.advanceTimersByTime(LOCAL_SPEECH_START_WATCHDOG_MS);
      await flush();

      expect(platform.cancel).toHaveBeenCalled();
      expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledWith(
        { text: '帮帮我', rate: 1 },
        expect.objectContaining({
          timeout: CLOUD_TTS_TIMEOUT_MS,
          signal: expect.any(Object)
        })
      );
      expect(audio.play).toHaveBeenCalledTimes(1);

      audio.onended();
      await flush();

      expect(done).toHaveBeenCalledTimes(1);
      expect(done.mock.calls[0][0]).toBeUndefined();
      expect(succeeded).toHaveBeenCalledTimes(1);
      expect(succeeded.mock.calls[0][0].detail).toMatchObject({
        source: 'cloud',
        cached: false
      });
    } finally {
      window.removeEventListener('tuyujia-speech-succeeded', succeeded);
    }
  });

  test('local onstart clears the 2.5s watchdog so normal slow speech finishes without false fallback', async () => {
    voices = [zhVoice];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);

    const done = jest.fn();
    await tts.speak('今天天气不错，我想出去散散步', {
      lang: 'zh-CN',
      onend: done
    });
    const utterance = platform.speak.mock.calls[0][0];

    utterance.onstart();
    jest.advanceTimersByTime(LOCAL_SPEECH_START_WATCHDOG_MS + 2000);
    await flush();

    expect(platform.cancel).not.toHaveBeenCalled();
    expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
    utterance.onend();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeUndefined();
  });

  test('cause 2 (autoplay_blocked): native not-allowed never calls cloud; cloud NotAllowedError keeps cache for zero-cost retry', async () => {
    voices = [zhVoice];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);

    const nativeDone = jest.fn();
    await tts.speak('你好', { lang: 'zh-CN', onend: nativeDone });
    const utterance = platform.speak.mock.calls[0][0];
    utterance.onerror({ error: 'not-allowed' });
    await flush();

    expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
    expect(nativeDone).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
        canRetry: true
      })
    );

    // Now simulate missing local voice -> cloud succeeds -> browser blocks audio.play()
    voices = [];
    API.synthesizeCommunicationSpeech.mockResolvedValueOnce(
      new Blob(['cached-mp3'], { type: 'audio/mpeg' })
    );
    audio.play.mockRejectedValueOnce(
      Object.assign(new Error('Autoplay blocked'), { name: 'NotAllowedError' })
    );

    const cloudBlockedDone = jest.fn();
    const firstPending = tts.speak('请再点一次', {
      lang: 'zh-CN',
      onend: cloudBlockedDone
    });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await firstPending;
    await flush();

    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(1);
    expect(cloudBlockedDone).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
        message: '浏览器还没打开声音，请再点一下「播报」试试。'
      })
    );

    // Retry same phrase: hits in-memory cache (still 1 API call total!) and plays cleanly
    const retryDone = jest.fn();
    const retryPending = tts.speak('请再点一次', {
      lang: 'zh-CN',
      onend: retryDone
    });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await retryPending;
    await flush();

    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(1);
    audio.onended();
    await flush();
    expect(retryDone).toHaveBeenCalledTimes(1);
    expect(retryDone.mock.calls[0][0]).toBeUndefined();
  });

  test('cause 3 (offline_no_cloud): offline skips cloud request and emits plain offline message', async () => {
    voices = [];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);
    setNavigatorOnline(false);

    const store = mockStore(storeState);
    const done = jest.fn();
    const pending = store.dispatch(speechActions.speak('我需要帮助', done));
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await pending;
    await flush();

    expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD,
        suggestLargeText: true,
        message: '现在没连上网，暂时用不了云端朗读，可以先给对方看大字。'
      })
    );
  });

  test('cause 4 (cloud_busy): 429 and consecutive 5xx/timeouts trigger cooldown circuit breaker with 0 requests during cooldown', async () => {
    voices = [];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);

    // 1) 429 rate-limit triggers immediate cooldown
    API.synthesizeCommunicationSpeech.mockRejectedValueOnce({
      response: {
        status: 429,
        headers: { 'retry-after': '35', 'x-ratelimit-scope': 'minute' }
      }
    });

    const rateLimitDone = jest.fn();
    const p1 = tts.speak('测试限流', { lang: 'zh-CN', onend: rateLimitDone });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await p1;
    await flush();

    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(1);
    expect(rateLimitDone).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
        message: '云端朗读这会儿太忙了，先改用大字给对方看，过一会儿再试。'
      })
    );

    // Next attempt during cooldown sends 0 cloud requests
    const duringCooldownDone = jest.fn();
    const p2 = tts.speak('冷却期短句', {
      lang: 'zh-CN',
      onend: duringCooldownDone
    });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await p2;
    await flush();

    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(1);
    expect(duringCooldownDone).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.CLOUD_BUSY
      })
    );

    // Advance past 35s cooldown, then trigger 2 consecutive timeouts -> 60s circuit breaker
    jest.advanceTimersByTime(Math.max(CLOUD_TTS_COOLDOWN_MINUTE_MS, 35000) + 100);
    API.synthesizeCommunicationSpeech
      .mockRejectedValueOnce({ code: 'AI_REQUEST_TIMEOUT', isTimeout: true })
      .mockRejectedValueOnce({ response: { status: 503 } });

    const t1 = tts.speak('超时一', { lang: 'zh-CN', onend: jest.fn() });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await t1;
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(2);

    const t2 = tts.speak('超时二', { lang: 'zh-CN', onend: jest.fn() });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await t2;
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(3);

    // 3rd call blocked by 60s circuit breaker (0 extra API calls)
    const t3Done = jest.fn();
    const t3 = tts.speak('熔断三', { lang: 'zh-CN', onend: t3Done });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await t3;
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(3);
    expect(t3Done).toHaveBeenCalledWith(
      expect.objectContaining({
        error: true,
        code: SPEECH_FAILURE_CODES.CLOUD_BUSY
      })
    );

    // After 60s cooldown expires, cloud recovers
    jest.advanceTimersByTime(CLOUD_TTS_COOLDOWN_TRANSIENT_MS + 100);
    API.synthesizeCommunicationSpeech.mockResolvedValueOnce(
      new Blob(['recovered'], { type: 'audio/mpeg' })
    );
    const t4Done = jest.fn();
    const t4 = tts.speak('恢复四', { lang: 'zh-CN', onend: t4Done });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await t4;
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(4);
    audio.onended();
    await flush();
    expect(t4Done).toHaveBeenCalledTimes(1);
    expect(t4Done.mock.calls[0][0]).toBeUndefined();
  });

  test('in-memory cloud cache caps at 24 entries and clears on account switch or logout', async () => {
    voices = [];
    storeState.app.userData = { id: 'account-a', authToken: 'synthetic-user-a' };
    tts.setCloudTtsFallbackEnabled(true);
    API.synthesizeCommunicationSpeech.mockImplementation(async ({ text }) => {
      return new Blob([`mp3:${text}`], { type: 'audio/mpeg' });
    });

    for (let i = 0; i < 25; i++) {
      const p = tts.speak(`常用句${i}`, { lang: 'zh-CN', onend: jest.fn() });
      jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
      await p;
      await flush();
      audio.onended();
      await flush();
    }

    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(25);
    expect(tts.getCloudFallbackDebugState().cacheSize).toBe(24);

    // Repeating recent phrase hits cache (0 extra request)
    const hitPending = tts.speak('常用句24', { lang: 'zh-CN', onend: jest.fn() });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await hitPending;
    await flush();
    audio.onended();
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(25);

    // Account switch clears memory cache immediately
    storeState.app.userData = { id: 'account-b', authToken: 'synthetic-user-b' };
    window.localStorage.setItem('cboard_cloud_tts_fallback_enabled', 'true');
    const afterSwitch = tts.speak('常用句24', { lang: 'zh-CN', onend: jest.fn() });
    jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
    await afterSwitch;
    await flush();
    expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(25);
    expect(API.getCommunicationAiHealth).toHaveBeenCalledTimes(1);
    expect(tts.isCloudTtsFallbackEnabled()).toBe(false);
    expect(tts.getCloudFallbackDebugState().cacheSize).toBe(0);
    expect(tts.getCloudFallbackDebugState().breaker.speechConfigured).toBe(null);
  });

  test.each([{}, { speechConfigured: false }])(
    'never uploads a phrase without positive health (%j)',
    async health => {
      storeState.app.userData = { id: 'account-a', authToken: 'account-a-token' };
      tts.setCloudTtsFallbackEnabled(true);
      API.getCommunicationAiHealth.mockResolvedValueOnce(health);
      voices = [enVoice];
      const done = jest.fn();
      await tts.speak('帮帮我', { lang: 'zh-CN', onend: done });
      expect(API.getCommunicationAiHealth).toHaveBeenCalledTimes(1);
      expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
      expect(done).toHaveBeenCalledWith(expect.objectContaining({ code: 'cloud_busy' }));
    }
  );

  test.each(['native', 'cached', 'logout', 'revoke'])(
    'drops audio arriving after a replacement or session change (%s)',
    async next => {
      voices = [enVoice];
      storeState.app.userData = { id: 'account-a', authToken: 'account-a-token' };
      tts.setCloudTtsFallbackEnabled(true);
      const blob = new Blob(['mp3'], { type: 'audio/mpeg' });
      if (next === 'cached') {
        API.synthesizeCommunicationSpeech.mockResolvedValueOnce(blob);
        await tts.speak('已经缓存', { lang: 'zh-CN', onend: jest.fn() });
        audio.onended();
        await flush();
      }

      let deliverOld;
      API.synthesizeCommunicationSpeech.mockImplementationOnce(() =>
        new Promise(resolve => { deliverOld = resolve; })
      );
      const oldDone = jest.fn();
      const old = tts.speak('已经过时', { lang: 'zh-CN', onend: oldDone });
      await flush();
      const options = API.synthesizeCommunicationSpeech.mock.calls.slice(-1)[0][1];
      const newDone = jest.fn();
      if (next === 'native') {
        voices = [enVoice, zhVoice];
        await tts.speak('新一句', { lang: 'en-US', voiceURI: enVoice.voiceURI, onend: newDone });
        expect(platform.speak.mock.calls[0][0].voice).toBe(zhVoice);
      } else if (next === 'cached') {
        await tts.speak('已经缓存', { lang: 'zh-CN', onend: newDone });
      } else if (next === 'logout') {
        storeState.app.userData = {};
        tts.syncCloudFallbackSession();
      } else {
        tts.setCloudTtsFallbackEnabled(false);
      }
      expect(options.signal.aborted).toBe(true);
      expect(options.isCurrent()).toBe(false);
      expect(oldDone).toHaveBeenCalledWith({ error: true, reason: 'stopped' });
      deliverOld(blob);
      await old;
      await flush();
      expect(window.URL.createObjectURL).toHaveBeenCalledTimes(next === 'cached' ? 2 : 0);
      expect(tts.getCloudFallbackDebugState().cacheSize).toBe(next === 'cached' ? 1 : 0);
    }
  );

  test('a late health result cannot authorize a switched account', async () => {
    voices = [enVoice];
    storeState.app.userData = { id: 'account-a', authToken: 'account-a-token' };
    tts.setCloudTtsFallbackEnabled(true);
    let deliverHealth;
    API.getCommunicationAiHealth.mockImplementationOnce(() =>
      new Promise(resolve => { deliverHealth = resolve; })
    );
    const oldDone = jest.fn();
    const old = tts.speak('旧账号的短句', { lang: 'zh-CN', onend: oldDone });
    await flush();
    const { signal } = API.getCommunicationAiHealth.mock.calls[0][0];
    storeState.app.userData = { id: 'account-b', authToken: 'account-b-token' };
    tts.syncCloudFallbackSession();
    expect(signal.aborted).toBe(true);
    expect(oldDone).toHaveBeenCalledWith({ error: true, reason: 'stopped' });
    deliverHealth({ speechConfigured: true });
    await old;
    expect(tts.getCloudFallbackDebugState().breaker.speechConfigured).toBe(null);
    expect(API.synthesizeCommunicationSpeech).not.toHaveBeenCalled();
  });

  test('logout stops audio already playing and releases its Blob URL', async () => {
    voices = [enVoice];
    storeState.app.userData = { id: 'account-a', authToken: 'account-a-token' };
    tts.setCloudTtsFallbackEnabled(true);
    API.synthesizeCommunicationSpeech.mockResolvedValueOnce(
      new Blob(['mp3'], { type: 'audio/mpeg' })
    );
    const done = jest.fn();
    await tts.speak('正在播放', { lang: 'zh-CN', onend: done });
    expect(audio.paused).toBe(false);
    storeState.app.userData = {};
    tts.syncCloudFallbackSession();
    expect(audio.paused).toBe(true);
    expect(done).toHaveBeenCalledWith({ error: true, reason: 'stopped' });
    await flush();
    expect(window.URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  test('a replacement clears the native start watchdog before the new sentence', async () => {
    voices = [zhVoice];
    const oldDone = jest.fn();
    await tts.speak('旧句', { lang: 'zh-CN', onend: oldDone });
    const oldUtterance = platform.speak.mock.calls[0][0];
    jest.advanceTimersByTime(1000);
    const done = jest.fn();
    await tts.speak('新句', { lang: 'zh-CN', onend: done });
    const current = platform.speak.mock.calls[1][0];
    current.onstart();
    const cancels = platform.cancel.mock.calls.length;
    jest.advanceTimersByTime(LOCAL_SPEECH_START_WATCHDOG_MS);
    expect(platform.cancel).toHaveBeenCalledTimes(cancels);
    expect(oldUtterance.onerror).toBe(null);
    expect(oldDone).toHaveBeenCalledWith({ error: true, reason: 'stopped' });
    current.onend();
    expect(done).toHaveBeenCalledWith(undefined);
  });

  test('stop button immediately aborts in-flight cloud TTS, clears timers, and never triggers failure banner (R-004)', async () => {
    voices = [];
    storeState.app.userData = { id: 'synthetic-account', authToken: 'synthetic-jwt-token' };
    tts.setCloudTtsFallbackEnabled(true);

    let capturedSignal = null;
    API.synthesizeCommunicationSpeech.mockImplementationOnce(
      (_payload, { signal }) => {
        capturedSignal = signal;
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        });
      }
    );

    const failed = jest.fn();
    window.addEventListener('tuyujia-speech-failed', failed);
    const store = mockStore(storeState);
    const done = jest.fn();

    try {
      const pending = store.dispatch(speechActions.speak('正在云端合成', done));
      jest.advanceTimersByTime(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS);
      await flush();

      expect(capturedSignal).toBeTruthy();
      expect(capturedSignal.aborted).toBe(false);

      store.dispatch(speechActions.cancelSpeech());
      await pending;
      await flush();

      expect(capturedSignal.aborted).toBe(true);
      expect(audio.play).not.toHaveBeenCalled();
      expect(failed).not.toHaveBeenCalled();
      expect(done).toHaveBeenCalledTimes(1);
      expect(done).toHaveBeenCalledWith(
        expect.objectContaining({ error: true, reason: 'stopped' })
      );
      expect(tts.getCloudFallbackDebugState().breaker.isCoolingDown).toBe(
        false
      );
      expect(jest.getTimerCount()).toBe(0);

      // Native canceled/interrupted error also stays silent (no cloud fallback, no banner)
      voices = [zhVoice];
      const nativeDone = jest.fn();
      await store.dispatch(speechActions.speak('本机打断测试', nativeDone));
      platform.speak.mock.calls[0][0].onerror({ error: 'interrupted' });
      await flush();
      expect(API.synthesizeCommunicationSpeech).toHaveBeenCalledTimes(1);
      expect(failed).not.toHaveBeenCalled();
      expect(nativeDone).toHaveBeenCalledWith(
        expect.objectContaining({ error: true, reason: 'stopped' })
      );
    } finally {
      window.removeEventListener('tuyujia-speech-failed', failed);
    }
  });
});
