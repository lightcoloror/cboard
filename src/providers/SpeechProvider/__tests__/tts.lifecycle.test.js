import { getStore } from '../../../store';
import * as azure from 'microsoft-cognitiveservices-speech-sdk';
import { ElevenLabsEngine } from '../engine/elevenlabs';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { START_SPEECH, END_SPEECH } from '../SpeechProvider.constants';

jest.mock('../../../constants', () => ({
  AZURE_SPEECH_SERVICE_REGION: 'synthetic-region',
  AZURE_SPEECH_SUBSCR_KEY: 'synthetic-fixture-only',
  IS_BROWSING_FROM_APPLE: false,
  IS_BROWSING_FROM_APPLE_TOUCH: false,
  IS_BROWSING_FROM_SAFARI: false
}));
jest.mock('../../../store', () => ({ getStore: jest.fn() }));
jest.mock('../../../api', () => ({ getAzureVoices: jest.fn(async () => []) }));
jest.mock('../../../cordova-util', () => ({ isAndroid: () => false }));
jest.mock('../engine/elevenlabs', () => ({
  validateApiKeyFormat: () => true,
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
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const local = { voiceURI: 'synthetic-local', lang: 'zh-CN', name: 'Synthetic' };
const cloud = { ...local, voiceURI: 'synthetic-cloud', voiceSource: 'cloud' };
const eleven = {
  ...local,
  voiceURI: 'synthetic-eleven',
  voice_id: 'synthetic-eleven',
  voiceSource: 'elevenlabs'
};

describe('existing CBoard speech engine lifecycle', () => {
  let tts, audio, sdk, elevenEngine, platform, voices, speechActions;
  let originalAudio, originalSpeech, originalUtterance;

  beforeAll(() => {
    originalAudio = global.Audio;
    originalSpeech = window.speechSynthesis;
    originalUtterance = global.SpeechSynthesisUtterance;
    audio = { paused: true, play: jest.fn(), pause: jest.fn(), src: '' };
    global.Audio = jest.fn(() => audio);
    platform = { getVoices: jest.fn(), speak: jest.fn(), cancel: jest.fn() };
    window.speechSynthesis = platform;
    global.SpeechSynthesisUtterance = function(text) {
      this.text = text;
    };
    window.URL.createObjectURL = jest.fn(() => 'blob:synthetic-speech');
    window.URL.revokeObjectURL = jest.fn();
    sdk = {
      properties: { setProperty: jest.fn() },
      speakTextAsync: jest.fn(),
      close: jest.fn()
    };
    azure.SpeechSynthesizer.mockImplementation(() => sdk);
    elevenEngine = {
      synthesizeSpeechElevenLabs: jest.fn(),
      getElevenLabsPersonalVoices: jest.fn(async () => [])
    };
    ElevenLabsEngine.mockImplementation(() => elevenEngine);
    tts = require('../tts').default;
    speechActions = require('../SpeechProvider.actions');
  });
  beforeEach(async () => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    azure.SpeechSynthesizer.mockImplementation(() => sdk);
    ElevenLabsEngine.mockImplementation(() => elevenEngine);
    window.URL.createObjectURL.mockReturnValue('blob:synthetic-speech');
    voices = [local];
    platform.getVoices.mockImplementation(() => voices);
    audio.play.mockImplementation(() => {
      audio.paused = false;
      return Promise.resolve();
    });
    audio.pause.mockImplementation(() => {
      audio.paused = true;
    });
    getStore.mockReturnValue({
      getState: () => ({
        app: { isConnected: true, userData: { id: 'legacy-account', authToken: 'legacy-token' } },
        speech: {
          voices: [local, cloud, eleven],
          options: {},
          elevenLabsVoiceSettings: {}
        }
      })
    });
    tts.setCloudTtsFallbackEnabled(true);
    tts.initElevenLabsInstance('synthetic-fixture-only');
    await tts.getPlatformVoicesAsync();
  });
  afterEach(async () => {
    tts.setCloudTtsFallbackEnabled(false);
    tts.cancel();
    await flush();
    jest.clearAllTimers();
    jest.useRealTimers();
  });
  afterAll(() => {
    global.Audio = originalAudio;
    window.speechSynthesis = originalSpeech;
    global.SpeechSynthesisUtterance = originalUtterance;
  });
  const completed = () => ({
    reason: azure.ResultReason.SynthesizingAudioCompleted,
    audioData: new Uint8Array([1])
  });

  test('undefined speechSynthesis returns no local voices and reports playback failure', async () => {
    window.speechSynthesis = undefined;
    let isolated;
    jest.isolateModules(() => {
      isolated = require('../tts').default;
    });
    try {
      expect(isolated.isSupported()).toBe(false);
      await expect(isolated.getPlatformVoicesAsync()).resolves.toEqual([]);
      const onend = jest.fn();
      await isolated.speak('测试', { voiceURI: 'missing', onend });
      expect(onend).toHaveBeenCalledWith(
        expect.objectContaining({ error: true })
      );
    } finally {
      window.speechSynthesis = platform;
    }
  });

  test('cancel invalidates delayed Azure synthesis, settles once, and clears its alert', async () => {
    const done = jest.fn();
    await tts.speak('synthetic old', { voiceURI: cloud.voiceURI, onend: done });
    const success = sdk.speakTextAsync.mock.calls[0][1];
    tts.cancel();
    success(completed());
    await flush();
    expect(audio.play).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ error: true, reason: 'stopped' })
    );
    expect(jest.getTimerCount()).toBe(0);
  });
  test('cancel invalidates delayed ElevenLabs synthesis', async () => {
    const request = deferred();
    elevenEngine.synthesizeSpeechElevenLabs.mockReturnValueOnce(
      request.promise
    );
    const done = jest.fn();
    const pending = tts.speak('synthetic old', {
      voiceURI: eleven.voiceURI,
      onend: done
    });
    tts.cancel();
    request.resolve(new Blob(['synthetic']));
    await pending;
    await flush();
    expect(audio.play).not.toHaveBeenCalled();
    expect(platform.speak).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toMatchObject({
      error: true,
      reason: 'stopped'
    });
  });
  test('cancel during cloud retry backoff prevents another request and local fallback', async () => {
    elevenEngine.synthesizeSpeechElevenLabs.mockRejectedValue(
      new Error('network unavailable')
    );
    const pending = tts.speak('synthetic retry', {
      voiceURI: eleven.voiceURI,
      onend: jest.fn()
    });
    await flush();
    tts.cancel();
    jest.advanceTimersByTime(600);
    await flush();
    jest.advanceTimersByTime(1200);
    await flush();
    await pending;
    expect(elevenEngine.synthesizeSpeechElevenLabs).toHaveBeenCalledTimes(1);
    expect(platform.speak).not.toHaveBeenCalled();
  });
  test('old cloud callbacks cannot finish or pause a newer playback', async () => {
    await tts.speak('synthetic old', {
      voiceURI: cloud.voiceURI,
      onend: jest.fn()
    });
    sdk.speakTextAsync.mock.calls[0][1](completed());
    await flush();
    const oldEnd = audio.onended;
    tts.cancel();
    const done = jest.fn();
    await tts.speak('synthetic new', { voiceURI: cloud.voiceURI, onend: done });
    sdk.speakTextAsync.mock.calls[1][1](completed());
    await flush();
    const pauses = audio.pause.mock.calls.length;
    oldEnd();
    await flush();
    expect(done).not.toHaveBeenCalled();
    expect(audio.pause).toHaveBeenCalledTimes(pauses);
    audio.onended();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
  });
  test('cloud audio rejection completes with an error and releases its object URL', async () => {
    audio.play.mockRejectedValueOnce(new Error('synthetic autoplay refusal'));
    const done = jest.fn();
    await tts.speak('synthetic refusal', {
      voiceURI: cloud.voiceURI,
      onend: done
    });
    sdk.speakTextAsync.mock.calls[0][1](completed());
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toMatchObject({ error: true });
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
  });
  test('binds the native engine after import and falls back to a local Chinese voice', async () => {
    window.speechSynthesis = undefined;
    let isolated;
    jest.isolateModules(() => {
      isolated = require('../tts').default;
    });
    const english = {
      ...local,
      voiceURI: 'en',
      lang: 'en-US',
      default: true,
      localService: true
    };
    const remote = { ...local, voiceURI: 'remote', localService: false };
    window.speechSynthesis = platform;
    voices = [english, remote, local];
    await expect(isolated.getPlatformVoicesAsync()).resolves.toEqual(voices);
    const done = jest.fn();
    await isolated.speak('测试', {
      voiceURI: 'stale',
      lang: 'zh-TW',
      onend: done
    });
    const utterance = platform.speak.mock.calls[0][0];
    expect(utterance.voice).toBe(local);
    utterance.onend();
    expect(done).toHaveBeenCalledTimes(1);
  });

  test('ignores empty voice events, updates settings and uses late voices on the next phrase', async () => {
    const engine = new EventTarget();
    engine.getVoices = () => voices;
    engine.speak = platform.speak;
    engine.cancel = platform.cancel;
    const remove = jest.spyOn(engine, 'removeEventListener');
    window.speechSynthesis = engine;
    voices = [];
    const store = configureMockStore([thunk])({
      speech: { voices: [], options: { voiceURI: 'stale', lang: 'zh-CN' } }
    });
    try {
      const pending = store.dispatch(speechActions.speak('synthetic cloud phrase'));
      engine.dispatchEvent(new Event('voiceschanged'));
      expect(platform.speak.mock.calls[0][0].voice).toBeUndefined();
      voices = [local];
      engine.dispatchEvent(new Event('voiceschanged'));
      await pending;
      platform.speak.mock.calls[0][0].onstart();
      platform.speak.mock.calls[0][0].onend();
      await store.dispatch(speechActions.speak('下一句'));
      expect(platform.speak.mock.calls[1][0].voice).toBe(local);
      expect(remove).toHaveBeenCalledWith(
        'voiceschanged',
        expect.any(Function)
      );
      expect(store.getActions()).toContainEqual(
        expect.objectContaining({
          voiceURI: local.voiceURI,
          lang: local.lang
        })
      );
      platform.speak.mock.calls[1][0].onend();
    } finally {
      window.speechSynthesis = platform;
    }
  });

  test('the provider listener still sees a voice arriving after discovery times out', async () => {
    const engine = new EventTarget();
    engine.getVoices = () => voices;
    window.speechSynthesis = engine;
    voices = [];
    const onVoices = jest.fn();
    const stop = tts.observePlatformVoices(onVoices);
    try {
      const pending = tts.getPlatformVoicesAsync();
      jest.advanceTimersByTime(7000);
      await expect(pending).resolves.toEqual([]);
      voices = [local];
      engine.dispatchEvent(new Event('voiceschanged'));
      expect(onVoices).toHaveBeenCalledWith([local]);
      stop();
      engine.dispatchEvent(new Event('voiceschanged'));
      expect(onVoices).toHaveBeenCalledTimes(1);
    } finally {
      stop();
      window.speechSynthesis = platform;
    }
  });

  test('uses the local browser default when a non-Chinese requested language is missing', async () => {
    const english = {
      voiceURI: 'en',
      lang: 'en-US',
      default: true,
      localService: true
    };
    voices = [english];
    await tts.speak('bonjour', { lang: 'fr-FR', onend: jest.fn() });
    const utterance = platform.speak.mock.calls[0][0];
    expect(utterance.voice).toBe(english);
    utterance.onend();
  });

  test('cloud wait stays pending at 5s and a later success clears the failure state', async () => {
    const store = configureMockStore([thunk])({
      speech: { voices: [local, cloud], options: { voiceURI: cloud.voiceURI } }
    });
    const failed = jest.fn();
    const succeeded = jest.fn();
    window.addEventListener('tuyujia-speech-failed', failed);
    window.addEventListener('tuyujia-speech-succeeded', succeeded);
    try {
      await store.dispatch(speechActions.speak('synthetic cloud phrase'));
      sdk.speakTextAsync.mock.calls[0][2]();
      expect(failed).toHaveBeenCalledTimes(1);
      await store.dispatch(speechActions.speak('synthetic cloud phrase'));
      jest.advanceTimersByTime(5500);
      expect(failed).toHaveBeenCalledTimes(1);
      expect(succeeded).not.toHaveBeenCalled();
      sdk.speakTextAsync.mock.calls[1][1](completed());
      await flush();
      audio.onended();
      await flush();
      expect(succeeded).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener('tuyujia-speech-failed', failed);
      window.removeEventListener('tuyujia-speech-succeeded', succeeded);
    }
  });

  test('native speech error ends once even when the browser also emits ended', async () => {
    tts.setCloudTtsFallbackEnabled(false);
    const done = jest.fn();
    await tts.speak('synthetic native', {
      voiceURI: local.voiceURI,
      onend: done
    });
    const utterance = platform.speak.mock.calls[0][0];
    expect(utterance.onerror).toEqual(expect.any(Function));
    const lateEnd = utterance.onend;
    utterance.onerror({ error: 'audio-busy' });
    expect(utterance.onend).toBe(null);
    lateEnd();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toMatchObject({ error: true });
  });
  test('a synthesis that never responds times out and cannot play later', async () => {
    const done = jest.fn();
    await tts.speak('synthetic timeout', {
      voiceURI: cloud.voiceURI,
      onend: done
    });
    jest.advanceTimersByTime(60000);
    sdk.speakTextAsync.mock.calls[0][1](completed());
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toMatchObject({
      error: true,
      reason: 'timeout'
    });
    expect(audio.play).not.toHaveBeenCalled();
  });
  test('native speech that never ends is cancelled on timeout', async () => {
    const done = jest.fn();
    await tts.speak('synthetic native timeout', {
      voiceURI: local.voiceURI,
      onend: done
    });
    jest.advanceTimersByTime(60000);
    expect(platform.cancel).toHaveBeenCalled();
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ error: true, reason: 'timeout' })
    );
  });
  test('synchronous native end during cancel reports stopped, not successful speech', async () => {
    const done = jest.fn();
    await tts.speak('synthetic native', {
      voiceURI: local.voiceURI,
      onend: done
    });
    const utterance = platform.speak.mock.calls[0][0];
    const lateEnd = utterance.onend;
    platform.cancel.mockImplementationOnce(() => lateEnd());
    tts.cancel();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ error: true, reason: 'stopped' })
    );
  });
  test('cancel during native voice discovery cannot start speech later', async () => {
    voices = [];
    const discovery = deferred();
    const original = tts.getPlatformVoicesAsync;
    tts.getPlatformVoicesAsync = jest.fn(() => discovery.promise);
    const done = jest.fn();
    const pending = tts.speak('synthetic waiting', {
      voiceURI: local.voiceURI,
      onend: done
    });
    tts.cancel();
    voices = [local];
    await original.call(tts);
    discovery.resolve(voices);
    await pending;
    tts.getPlatformVoicesAsync = original;
    expect(platform.speak).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
  });
  test('native and media stop failures still settle requests and clear timers', async () => {
    const done = jest.fn();
    await tts.speak('synthetic native', {
      voiceURI: local.voiceURI,
      onend: done
    });
    platform.cancel.mockImplementationOnce(() => {
      throw new Error('synthetic stop failure');
    });
    audio.pause.mockImplementationOnce(() => {
      throw new Error('synthetic media failure');
    });
    expect(() => tts.cancel()).not.toThrow();
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'stopped' })
    );
    expect(jest.getTimerCount()).toBe(0);
  });
  test('cloud media error settles once and the next queued clip can play', async () => {
    const first = jest.fn(),
      second = jest.fn();
    const playbackOwner = {};
    await tts.speak('synthetic first', {
      voiceURI: cloud.voiceURI,
      playbackOwner,
      onend: first
    });
    sdk.speakTextAsync.mock.calls[0][1](completed());
    await tts.speak('synthetic second', {
      voiceURI: cloud.voiceURI,
      playbackOwner,
      onend: second
    });
    sdk.speakTextAsync.mock.calls[1][1](completed());
    expect(audio.play).toHaveBeenCalledTimes(1);
    const oldEnd = audio.onended;
    audio.onerror();
    await flush();
    expect(first).toHaveBeenCalledWith(
      expect.objectContaining({ error: true })
    );
    expect(audio.play).toHaveBeenCalledTimes(2);
    oldEnd();
    expect(second).not.toHaveBeenCalled();
    audio.onended();
    await flush();
    expect(second).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
  test('stale Azure failure cannot reset the synthesizer used by a new request', async () => {
    await tts.speak('synthetic old', {
      voiceURI: cloud.voiceURI,
      onend: jest.fn()
    });
    const oldError = sdk.speakTextAsync.mock.calls[0][2];
    tts.cancel();
    const done = jest.fn();
    await tts.speak('synthetic new', { voiceURI: cloud.voiceURI, onend: done });
    oldError(new Error('synthetic late failure'));
    expect(sdk.close).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    sdk.speakTextAsync.mock.calls[1][1](completed());
    audio.onended();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
  });
  test('offline cloud failure retains the original text when falling back to native speech', async () => {
    elevenEngine.synthesizeSpeechElevenLabs.mockRejectedValueOnce(
      new Error('synthetic unsupported voice')
    );
    const done = jest.fn();
    await tts.speak('synthetic original, no paraphrase', {
      voiceURI: eleven.voiceURI,
      onend: done
    });
    expect(platform.speak).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'synthetic original, no paraphrase' })
    );
    platform.speak.mock.calls[0][0].onend();
    expect(done).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });
  test('after cancellation a new local request works and does not revive old cloud audio', async () => {
    await tts.speak('synthetic cloud', {
      voiceURI: cloud.voiceURI,
      onend: jest.fn()
    });
    const oldSuccess = sdk.speakTextAsync.mock.calls[0][1];
    tts.cancel();
    const done = jest.fn();
    await tts.speak('synthetic local', {
      voiceURI: local.voiceURI,
      onend: done
    });
    oldSuccess(completed());
    expect(audio.play).not.toHaveBeenCalled();
    platform.speak.mock.calls[0][0].onend();
    expect(done).toHaveBeenCalledTimes(1);
  });
  test('real action and engine keep the next native frame speaking after the previous callback', async () => {
    const store = configureMockStore([thunk])({
      speech: { voices: [local], options: { voiceURI: local.voiceURI } }
    });
    await store.dispatch(
      speechActions.speak('synthetic first', () => {
        store.dispatch(speechActions.speak('synthetic second'));
      })
    );
    const oldEnd = platform.speak.mock.calls[0][0].onend;
    oldEnd();
    const actionTypes = store.getActions().map(action => action.type);
    expect(actionTypes.slice(-2)).toEqual([END_SPEECH, START_SPEECH]);
    oldEnd();
    expect(store.getActions()).toHaveLength(actionTypes.length);
    platform.speak.mock.calls[1][0].onend();
    expect(store.getActions().slice(-1)[0]).toMatchObject({
      type: END_SPEECH,
      isSpeaking: false
    });
  });
  test('real action and cloud timeout release waiting state; a new local request remains usable', async () => {
    const store = configureMockStore([thunk])({
      speech: { voices: [local, cloud], options: { voiceURI: cloud.voiceURI } }
    });
    const done = jest.fn();
    await store.dispatch(speechActions.speak('synthetic timeout', done));
    jest.advanceTimersByTime(60000);
    expect(done).toHaveBeenCalledWith(
      expect.objectContaining({ error: true, reason: 'timeout' })
    );
    expect(store.getActions()).toContainEqual({
      type: END_SPEECH,
      isSpeaking: false
    });
    const localDone = jest.fn();
    await store.dispatch(
      speechActions.speak('synthetic local', localDone, {
        voiceURI: local.voiceURI
      })
    );
    sdk.speakTextAsync.mock.calls[0][1](completed());
    await flush();
    expect(audio.play).not.toHaveBeenCalled();
    expect(localDone).not.toHaveBeenCalled();
    platform.speak.mock.calls[0][0].onend();
    expect(localDone).toHaveBeenCalledTimes(1);
  });
});
