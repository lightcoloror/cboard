import * as azureSdk from 'microsoft-cognitiveservices-speech-sdk';
import { isAndroid } from '../../cordova-util';
import API from '../../api';
import {
  AZURE_SPEECH_SERVICE_REGION,
  AZURE_SPEECH_SUBSCR_KEY,
  IS_BROWSING_FROM_APPLE,
  IS_BROWSING_FROM_APPLE_TOUCH,
  IS_BROWSING_FROM_SAFARI
} from '../../constants';
import { getStore } from '../../store';
import { ElevenLabsEngine, validateApiKeyFormat } from './engine/elevenlabs';
import { ELEVEN_LABS } from './SpeechProvider.constants';
import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';
import { browserTurnInterruptCoordinator as turns } from '../../common/communicationSupport/turnInterruptCoordinator';
import {
  LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS,
  LOCAL_SPEECH_START_WATCHDOG_MS,
  CLOUD_TTS_TIMEOUT_MS,
  SPEECH_FAILURE_CODES,
  hasChineseContent,
  getUsableLocalVoices,
  isChineseLanguage,
  resolveCloudTtsFallbackEnabled,
  persistCloudTtsFallbackEnabled,
  buildSpeechFailureDetail,
  classifyNativeSpeechError,
  evaluateCloudFallbackEligibility,
  classifyCloudSpeechError,
  normalizeCloudSpeechPayload,
  normalizeSpeechFailureEvent,
  createCloudSpeechCache,
  createCloudSpeechCircuitBreaker,
  createSpeechStatusChannel
} from './speechFallbackPolicy';

// this is the local synthesizer
let synth = window.speechSynthesis;

// this is the cloud synthesizer
var azureSynthesizer;

/**
 * @type {ElevenLabsEngine | null}
 */
let elevenLabsSynthesizer = null;

const audioElement = new Audio();

let appleFirstCloudPlay = IS_BROWSING_FROM_APPLE;
var speakQueue = [];
let speechGeneration = 0;
let activeCloudEntry = null;
let activeCloudFallbackController = null;
let cloudSession = { authToken: null, accountId: null };
let activePlaybackOwner;
const revokedAccounts = new Set();
let lastSpeechMeta = { source: 'local', cached: false, timestamp: 0 };
const pendingSpeechRequests = new Set();
const cloudSpeechCache = createCloudSpeechCache();
const cloudSpeechBreaker = createCloudSpeechCircuitBreaker();
export const speechStatusChannel = createSpeechStatusChannel();

const cloudAudio = createBrowserExpressionAudio(() => audioElement);

export function getSpeechAccount(userData) {
  const token = userData?.authToken;
  const authToken = typeof token === 'string' && token.trim() ? token : null;
  const id = userData?.id || userData?._id;
  return { authToken, accountId: authToken && id ? String(id) : null };
}

const currentAccount = () =>
  getSpeechAccount(getStore?.()?.getState?.()?.app?.userData);

const sameAccount = (a, b) =>
  a.authToken === b.authToken && a.accountId === b.accountId;

const currentSession = session =>
  session === cloudSession && sameAccount(session, currentAccount());

const hasCloudConsent = ({ accountId } = currentAccount()) =>
  Boolean(accountId && !revokedAccounts.has(accountId) &&
    resolveCloudTtsFallbackEnabled({ accountId }));

const abortActiveCloudFallbackRequest = () => {
  const controller = activeCloudFallbackController;
  activeCloudFallbackController = null;
  if (!controller) return;
  try {
    controller.abort();
  } catch (_) {
    // Ignore abort cleanup failures when cancelling playback.
  }
};

// CBoard's callbacks remain the completion contract. Keep cancellation valid
// across voice discovery, provider retries and delayed synthesis responses.
const createSpeechRequest = onend => {
  const generation = speechGeneration;
  const turn = turns.playbackToken();
  const session = cloudSession;
  const cleanups = new Set();
  const unregister = turns.registerPlayback(() => {
    if (pendingSpeechRequests.size) tts.cancel();
  });
  let active = true;
  let timer;
  const runCleanups = () => {
    cleanups.forEach(fn => {
      try {
        fn();
      } catch (_) {
        // Cleanup failures must not prevent settling speech requests.
      }
    });
    cleanups.clear();
  };
  const request = {
    meta: { source: 'local', cached: false },
    onCleanup(fn) {
      if (typeof fn !== 'function') return;
      if (!active) {
        try {
          fn();
        } catch (_) {
          // Ignore late cleanup errors.
        }
        return;
      }
      cleanups.add(fn);
    },
    runCleanups,
    isCurrent: () =>
      active &&
      generation === speechGeneration &&
      turns.accepts(turn) &&
      currentSession(session),
    finish(event) {
      if (!active || request.canceling) return;
      active = false;
      unregister?.();
      clearTimeout(timer);
      runCleanups();
      pendingSpeechRequests.delete(request);
      const settledEvent = turns.accepts(turn) && currentSession(session)
        ? event
        : { error: true, reason: 'stopped' };
      if (settledEvent?.reason !== 'stopped') {
        if (settledEvent?.error) {
          const { authToken } = currentAccount();
          const detail = normalizeSpeechFailureEvent(settledEvent, {
            isAuthenticated: Boolean(authToken),
            cloudTtsFallbackEnabled: hasCloudConsent()
          });
          speechStatusChannel.reportFailure(detail);
        } else {
          lastSpeechMeta = {
            source: request.meta?.source || 'local',
            cached: Boolean(request.meta?.cached),
            timestamp: Date.now()
          };
          speechStatusChannel.reportSuccess(lastSpeechMeta);
        }
      }
      try {
        if (onend) onend(settledEvent);
      } catch (_) {
        // A caller failure must not leave other canceled speech requests alive.
        console.error('Speech completion callback failed');
      }
    }
  };
  pendingSpeechRequests.add(request);
  // Native speech cancellation is global. If it hangs, stop the entire pending
  // queue, rather than claim completion while the device might still speak.
  timer = setTimeout(
    () => tts.cancel({ error: true, reason: 'timeout' }),
    60000
  );
  return request;
};

const getStateVoices = () => {
  try {
    const store = getStore?.();
    const voices = store?.getState?.()?.speech?.voices;
    return Array.isArray(voices) ? voices : [];
  } catch (_) {
    return [];
  }
};

const getConnectionStatus = () => {
  try {
    const store = getStore?.();
    const isConnected = store?.getState?.()?.app?.isConnected;
    return typeof isConnected === 'boolean' ? isConnected : true;
  } catch (_) {
    return true;
  }
};

const initAzureSynthesizer = () => {
  if (!AZURE_SPEECH_SUBSCR_KEY) {
    azureSynthesizer = undefined;
    return;
  }
  var azureSpeechConfig = azureSdk.SpeechConfig.fromSubscription(
    AZURE_SPEECH_SUBSCR_KEY,
    AZURE_SPEECH_SERVICE_REGION
  );
  var azureAudioConfig = null;
  azureSynthesizer = new azureSdk.SpeechSynthesizer(
    azureSpeechConfig,
    azureAudioConfig
  );
};

const initElevenLabsSynthesizer = apiKey => {
  const getStoreApiKey = () => {
    const store = getStore();
    if (!store) {
      return null;
    }
    const {
      speech: { elevenLabsApiKey }
    } = store.getState();
    return elevenLabsApiKey;
  };

  const elevenLabsApiKey = apiKey || getStoreApiKey();

  if (elevenLabsApiKey && validateApiKeyFormat(elevenLabsApiKey)) {
    return new ElevenLabsEngine(elevenLabsApiKey);
  }
  return null;
};

const initAppleUserAgent = () => {
  if (!appleFirstCloudPlay || activeCloudEntry) return;
  try {
    audioElement.play()?.catch?.(() => {});
    audioElement.pause();
    appleFirstCloudPlay = false;
  } catch (_) {
    // A later user gesture can retry the unlock.
  }
};

const playQueue = async () => {
  if (activeCloudEntry || !speakQueue.length) return;
  const entry = speakQueue[0];
  if (!entry.request.isCurrent()) {
    speakQueue.shift();
    playQueue();
    return;
  }
  activeCloudEntry = entry;
  let objectUrl;
  let result;
  try {
    const blob =
      entry.audioData instanceof Blob
        ? entry.audioData
        : new Blob([entry.audioData], { type: 'audio/wav' });
    objectUrl = window.URL.createObjectURL(blob);
    // Reuse the recording adapter's play rejection, media error and timeout
    // handling. Its once-only completion cannot finish a replacement clip.
    result = await cloudAudio.play(objectUrl);
  } catch (err) {
    result = {
      ok: false,
      reason: err?.name === 'NotAllowedError' ? 'autoplay_blocked' : 'playback'
    };
  } finally {
    if (objectUrl) window.URL.revokeObjectURL(objectUrl);
  }
  if (activeCloudEntry !== entry) return;
  activeCloudEntry = null;
  speakQueue.shift();

  if (result.ok) {
    if (entry.meta) {
      entry.request.meta = entry.meta;
    }
    entry.request.finish(undefined);
  } else if (result.reason === 'stopped') {
    entry.request.finish({ error: true, reason: 'stopped' });
  } else if (result.reason === 'autoplay_blocked') {
    const detail = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
      {
        isAuthenticated: Boolean(entry.meta?.isAuthenticated),
        cloudTtsFallbackEnabled: Boolean(entry.meta?.cloudTtsFallbackEnabled),
        source: entry.meta?.source || 'cloud',
        reason: 'autoplay_blocked'
      }
    );
    entry.request.finish({ error: true, ...detail });
  } else if (entry.meta?.source === 'cloud') {
    const detail = buildSpeechFailureDetail(SPEECH_FAILURE_CODES.CLOUD_BUSY, {
      isAuthenticated: Boolean(entry.meta?.isAuthenticated),
      cloudTtsFallbackEnabled: Boolean(entry.meta?.cloudTtsFallbackEnabled),
      source: 'cloud',
      reason: result.reason || 'playback'
    });
    entry.request.finish({ error: true, ...detail });
  } else {
    entry.request.finish({ error: true, reason: result.reason });
  }
  playQueue();
};

const enqueueSpeech = (audioData, request, meta = null) => {
  if (!request.isCurrent()) return;
  speakQueue.push({ audioData, request, meta });
  playQueue();
};

initAzureSynthesizer();

export function selectLocalVoiceFallback(voices, lang) {
  const local = voices.filter(
    voice => voice.localService !== false && voice.voiceURI && voice.lang
  );
  const language = (lang || 'zh').split(/[-_]/)[0].toLowerCase();
  const sameLanguage = local.filter(
    voice => voice.lang.split(/[-_]/)[0].toLowerCase() === language
  );
  return (
    sameLanguage.find(voice => voice.lang === lang) ||
    sameLanguage[0] ||
    local.find(voice => voice.default) ||
    local[0]
  );
}

const tts = {
  isSupported() {
    return (
      typeof window.speechSynthesis?.speak === 'function' &&
      typeof window.SpeechSynthesisUtterance === 'function'
    );
  },

  initElevenLabsInstance(apiKey) {
    elevenLabsSynthesizer = null;
    elevenLabsSynthesizer = initElevenLabsSynthesizer(apiKey);
  },

  async testElevenLabsConnection() {
    if (!elevenLabsSynthesizer) {
      return { isValid: false, error: 'NOT_INITIALIZED' };
    }
    try {
      const result = await elevenLabsSynthesizer.testConnection();
      return result;
    } catch (error) {
      return { isValid: false, error: error.message };
    }
  },

  getVoiceByVoiceURI(VoiceURI) {
    const voices = getStateVoices();
    return voices.find(voice => voice.voiceURI === VoiceURI);
  },

  isConnected() {
    return getConnectionStatus();
  },

  _getPlatformVoices(engine = window.speechSynthesis) {
    if (typeof engine?.getVoices !== 'function') return [];
    try {
      const voices = engine.getVoices();
      // On Cordova, voice results are under `._list`
      const voiceList = voices?._list || voices;
      return Array.isArray(voiceList) ? voiceList : [];
    } catch (err) {
      console.error('Error getting platform voices:', err.message);
      return [];
    }
  },
  async fetchAzureVoices() {
    try {
      return await API.getAzureVoices();
    } catch (err) {
      console.error('Error fetching Azure voices:', err.message);
      return [];
    }
  },
  async fetchElevenLabsVoices() {
    if (!elevenLabsSynthesizer) {
      return [];
    }

    try {
      const voices = await elevenLabsSynthesizer.getElevenLabsPersonalVoices();
      return voices.map(voice => ({
        voiceURI: voice.voice_id,
        lang: voice.labels?.language || 'en-US',
        name: voice.name,
        voiceSource: ELEVEN_LABS,
        voice_id: voice.voice_id,
        category: voice.category,
        description: voice.description,
        labels: voice.labels,
        settings: {
          stability: 0.5,
          use_speaker_boost: true,
          similarity_boost: 0.75,
          style: 0,
          speed: 1
        }
      }));
    } catch (err) {
      console.error('Error fetching ElevenLabs voices:', err.message);
      return [];
    }
  },
  observePlatformVoices(onVoicesChanged) {
    const engine = window.speechSynthesis;
    if (
      typeof engine?.addEventListener !== 'function' ||
      typeof engine.removeEventListener !== 'function'
    )
      return undefined;
    const listener = () => {
      const voices = this._getPlatformVoices(engine);
      if (voices.length) onVoicesChanged(voices);
    };
    try {
      engine.addEventListener('voiceschanged', listener);
    } catch (_) {
      return undefined;
    }
    return () => {
      try {
        engine.removeEventListener('voiceschanged', listener);
      } catch (_) {
        // Some platform engines have already released their listeners.
      }
    };
  },

  async getPlatformVoicesAsync(
    timeoutMs = LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS,
    request
  ) {
    const engine = window.speechSynthesis;
    const initialVoices = this._getPlatformVoices(engine);
    if (
      initialVoices.length ||
      typeof engine?.addEventListener !== 'function' ||
      typeof engine.removeEventListener !== 'function'
    ) {
      return initialVoices;
    }

    const boundedTimeout =
      Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS;

    return new Promise(resolve => {
      let settled = false;
      const finish = voices => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        try {
          engine.removeEventListener('voiceschanged', handleVoicesChanged);
        } catch (_) {
          // Native listener cleanup must not block discovery.
        }
        resolve(voices);
      };
      const handleVoicesChanged = () => {
        const voices = this._getPlatformVoices();
        if (voices.length) finish(voices);
      };
      const timeout = setTimeout(
        () => finish(this._getPlatformVoices()),
        boundedTimeout
      );
      try {
        engine.addEventListener('voiceschanged', handleVoicesChanged);
        request?.onCleanup(() => finish([]));
        handleVoicesChanged();
      } catch (_) {
        finish(this._getPlatformVoices());
      }
    });
  },

  getLastSpeechStatus() {
    return speechStatusChannel.getLastStatus();
  },

  getLastSpeechMeta() {
    return lastSpeechMeta;
  },

  subscribeSpeechStatus(listener) {
    return speechStatusChannel.subscribe(listener);
  },

  isCloudTtsFallbackEnabled() {
    return hasCloudConsent();
  },

  setCloudTtsFallbackEnabled(enabled) {
    const account = currentAccount();
    if (!account.accountId) return false;
    const persisted = persistCloudTtsFallbackEnabled(enabled, account);
    if (enabled !== true) {
      if (resolveCloudTtsFallbackEnabled(account)) revokedAccounts.add(account.accountId);
      else revokedAccounts.delete(account.accountId);
      this.clearCloudFallbackSession();
    } else if (persisted) {
      revokedAccounts.delete(account.accountId);
    }
    return persisted;
  },

  syncCloudFallbackSession() {
    const account = currentAccount();
    if (!sameAccount(cloudSession, account)) this.clearCloudFallbackSession(account);
  },

  getCloudFallbackDebugState() {
    return {
      cacheSize: cloudSpeechCache.size(),
      cacheBytes: cloudSpeechCache.bytes(),
      breaker: cloudSpeechBreaker.getState()
    };
  },

  clearCloudFallbackSession(account = currentAccount()) {
    cloudSession.healthController?.abort();
    cloudSession = account;
    cloudSpeechCache.clear();
    cloudSpeechBreaker.reset();
    if (pendingSpeechRequests.size) this.cancel();
  },

  async _attemptCloudFallbackOrFail(
    text,
    { rate, cloudVoice, onend },
    request,
    { localReason = 'no_voice_pack' } = {}
  ) {
    if (!request.isCurrent()) return;

    const session = cloudSession;
    const { authToken } = session;
    const isAuthenticated = Boolean(authToken);
    const fallbackEnabled = hasCloudConsent(session);
    const isOnline = () => navigator.onLine !== false && this.isConnected() !== false;
    const evaluateGate = () => {
      const { speechConfigured, cooldownUntil } = cloudSpeechBreaker.getState();
      return evaluateCloudFallbackEligibility({
        authToken,
        cloudTtsFallbackEnabled: hasCloudConsent(session),
        isOnline: isOnline(),
        speechConfigured,
        cooldownUntil
      });
    };
    const canUseSession = () => request.isCurrent() && hasCloudConsent(session);
    let gate = evaluateGate();

    if (gate.gate === 'health_unknown') {
      if (!session.healthRequest) {
        session.healthController =
          typeof AbortController === 'function' ? new AbortController() : null;
        // The authenticated probe sends no phrase. Concurrent attempts share it.
        session.healthRequest = Promise.resolve().then(() => {
          if (!currentSession(session) || !hasCloudConsent(session) || !isOnline()) return null;
          return API.getCommunicationAiHealth({
            signal: session.healthController?.signal,
            timeout: CLOUD_TTS_TIMEOUT_MS
          });
        }).then(health => {
          if (!currentSession(session) || !hasCloudConsent(session)) return;
          cloudSpeechBreaker.setSpeechConfigured(health?.speechConfigured);
          session.voices = Array.isArray(health?.speechVoices) ? health.speechVoices : [];
        }).catch(() => {
          // Unknown health remains ineligible and can be checked on a later attempt.
        }).finally(() => {
          session.healthRequest = null;
          session.healthController = null;
        });
      }
      await session.healthRequest;
      if (!request.isCurrent()) return;
      gate = evaluateGate();
    }

    if (!gate.allowed) {
      const detail = buildSpeechFailureDetail(gate.code, {
        isAuthenticated,
        cloudTtsFallbackEnabled: fallbackEnabled,
        source: 'policy',
        reason: localReason,
        retryAfterMs: gate.retryAfterMs || 0
      });
      onend({ error: true, ...detail });
      return;
    }

    const payload = normalizeCloudSpeechPayload({
      text,
      rate,
      voice: session.voices?.includes(cloudVoice) ? cloudVoice : undefined
    });
    if (!payload) {
      const detail = buildSpeechFailureDetail(
        SPEECH_FAILURE_CODES.NO_VOICE_PACK,
        {
          isAuthenticated,
          cloudTtsFallbackEnabled: fallbackEnabled,
          source: 'policy',
          reason: localReason
        }
      );
      onend({ error: true, ...detail });
      return;
    }

    const cacheKey = cloudSpeechCache.buildKey(payload);
    const cachedEntry = cloudSpeechCache.get(cacheKey);
    if (cachedEntry && cachedEntry.blob) {
      enqueueSpeech(cachedEntry.blob, request, {
        source: 'cloud',
        cached: true,
        isAuthenticated,
        cloudTtsFallbackEnabled: fallbackEnabled
      });
      return;
    }

    abortActiveCloudFallbackRequest();
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    activeCloudFallbackController = controller;
    request.onCleanup(() => {
      if (activeCloudFallbackController === controller) {
        activeCloudFallbackController = null;
      }
      try {
        controller?.abort();
      } catch (_) {
        // Ignore abort cleanup errors.
      }
    });

    try {
      if (typeof API.synthesizeCommunicationSpeech !== 'function') {
        throw Object.assign(new Error('Cloud speech endpoint unavailable'), {
          status: 503
        });
      }
      const audioBlob = await API.synthesizeCommunicationSpeech(payload, {
        signal: controller?.signal,
        timeout: CLOUD_TTS_TIMEOUT_MS,
        isCurrent: canUseSession
      });
      if (activeCloudFallbackController === controller) {
        activeCloudFallbackController = null;
      }
      if (!canUseSession()) {
        onend({ error: true, reason: 'stopped' });
        return;
      }

      cloudSpeechBreaker.recordSuccess();
      cloudSpeechCache.set(cacheKey, audioBlob);
      enqueueSpeech(audioBlob, request, {
        source: 'cloud',
        cached: false,
        isAuthenticated,
        cloudTtsFallbackEnabled: fallbackEnabled
      });
    } catch (err) {
      if (activeCloudFallbackController === controller) {
        activeCloudFallbackController = null;
      }
      if (!canUseSession()) {
        onend({ error: true, reason: 'stopped' });
        return;
      }

      const currentOnline =
        typeof navigator !== 'undefined' &&
        typeof navigator.onLine === 'boolean'
          ? navigator.onLine
          : true;
      const classified = classifyCloudSpeechError(err, {
        isOnline: currentOnline && this.isConnected() !== false
      });

      if (classified.action === 'stopped') {
        onend({ error: true, reason: 'stopped' });
        return;
      }

      let retryAfterMs = 0;
      if (classified.tripCooldown) {
        const breakerResult = cloudSpeechBreaker.recordFailure(classified);
        retryAfterMs = breakerResult.retryAfterMs;
      }

      const detail = buildSpeechFailureDetail(classified.code, {
        isAuthenticated,
        cloudTtsFallbackEnabled: fallbackEnabled,
        source: 'cloud',
        reason: classified.reason,
        retryAfterMs
      });
      onend({ error: true, ...detail });
    }
  },

  async speakLocal(text, options, request) {
    const {
      voiceURI,
      lang,
      pitch,
      rate,
      volume,
      onend,
      onLocalVoices
    } = options;
    if (this.isSupported() && !this._getPlatformVoices().length) {
      await this.getPlatformVoicesAsync(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS, request);
    }
    if (!request.isCurrent()) return;
    if (!this.isSupported()) {
      await this._attemptCloudFallbackOrFail(text, options, request, {
        localReason: 'unsupported'
      });
      return;
    }

    const engine = window.speechSynthesis;
    const voices = this._getPlatformVoices(engine);
    if (voices.length) onLocalVoices?.(voices);

    const usableVoices = getUsableLocalVoices(voices, { lang, text });
    const preferredLang =
      hasChineseContent(text, lang) && !isChineseLanguage(lang) ? 'zh-CN' : lang;
    const localVoice = usableVoices.find(voice => voice.voiceURI === voiceURI) ||
      selectLocalVoiceFallback(usableVoices, preferredLang);
    if (!localVoice) {
      await this._attemptCloudFallbackOrFail(text, options, request, {
        localReason: 'no_voice_pack'
      });
      return;
    }

    const msg = new window.SpeechSynthesisUtterance(text);
    if (localVoice) msg.voice = localVoice;
    msg.lang = localVoice?.lang || lang || 'zh-CN';
    msg.pitch = pitch;
    msg.rate = rate;
    msg.volume = volume;

    let localSettled = false;
    let startWatchdogId = null;
    const clearStartWatchdog = () => {
      if (startWatchdogId !== null) {
        clearTimeout(startWatchdogId);
        startWatchdogId = null;
      }
    };
    request.onCleanup(() => {
      localSettled = true;
      clearStartWatchdog();
      msg.onstart = msg.onend = msg.onerror = null;
    });

    msg.onstart = () => {
      clearStartWatchdog();
    };
    msg.onend = () => {
      if (localSettled) return;
      localSettled = true;
      clearStartWatchdog();
      request.meta = { source: 'local', cached: false };
      onend();
    };
    msg.onerror = err => {
      if (localSettled || !request.isCurrent()) return;
      localSettled = true;
      clearStartWatchdog();
      const classified = classifyNativeSpeechError(err);
      if (classified.action === 'stopped') {
        onend({ error: true, reason: 'stopped' });
        return;
      }
      if (classified.action === 'fail_immediately') {
        const { authToken } = currentAccount();
        const detail = buildSpeechFailureDetail(classified.code, {
          isAuthenticated: Boolean(authToken),
          cloudTtsFallbackEnabled: hasCloudConsent(),
          source: 'local',
          reason: classified.reason
        });
        onend({ error: true, ...detail });
        return;
      }
      this._attemptCloudFallbackOrFail(text, options, request, {
        localReason: classified.reason || 'playback'
      });
    };

    if (IS_BROWSING_FROM_SAFARI || IS_BROWSING_FROM_APPLE_TOUCH)
      engine.cancel?.();
    synth = engine;

    startWatchdogId = setTimeout(() => {
      if (localSettled || !request.isCurrent()) return;
      localSettled = true;
      startWatchdogId = null;
      try {
        engine.cancel?.();
      } catch (_) {
        // Ignore native cancel errors while recovering from a silent hang.
      }
      this._attemptCloudFallbackOrFail(text, options, request, {
        localReason: 'timeout'
      });
    }, LOCAL_SPEECH_START_WATCHDOG_MS);

    try {
      engine.speak(msg);
    } catch (_) {
      if (localSettled || !request.isCurrent()) return;
      localSettled = true;
      clearStartWatchdog();
      await this._attemptCloudFallbackOrFail(text, options, request, {
        localReason: 'playback'
      });
    }
  },

  async getVoices() {
    const [
      azureResult,
      elevenLabsResult,
      platformResult
    ] = await Promise.allSettled([
      this.fetchAzureVoices(),
      this.fetchElevenLabsVoices(),
      this.getPlatformVoicesAsync()
    ]);

    const azureVoices =
      azureResult.status === 'fulfilled' && Array.isArray(azureResult.value)
        ? azureResult.value
        : [];
    const elevenLabsVoices =
      elevenLabsResult.status === 'fulfilled' &&
      Array.isArray(elevenLabsResult.value)
        ? elevenLabsResult.value
        : [];
    const platformVoices =
      platformResult.status === 'fulfilled' &&
      Array.isArray(platformResult.value)
        ? platformResult.value
        : [];

    return platformVoices.concat(elevenLabsVoices).concat(azureVoices);
  },

  setTtsEngine(ttsEngineName) {
    if (!isAndroid()) {
      return Promise.resolve([]);
    }

    if (synth === undefined) {
      synth = window.speechSynthesis;
    }

    if (!synth || typeof synth.setEngine !== 'function')
      return Promise.resolve([]);

    console.log('[TTS] Setting engine to:', ttsEngineName);
    return new Promise((resolve, reject) => {
      let callbackExecuted = false;

      const timeoutId = setTimeout(() => {
        if (!callbackExecuted) {
          callbackExecuted = true;
          console.warn('[TTS] setEngine timeout after 7 seconds, rejecting');
          reject(new Error('TTS engine setup timeout after 7 seconds'));
        }
      }, 7000);

      synth.setEngine(ttsEngineName, function(voicesData) {
        if (callbackExecuted) return;
        callbackExecuted = true;
        clearTimeout(timeoutId);

        console.log(
          '[TTS] setEngine callback received, voices:',
          voicesData ? voicesData.length : 0
        );

        if (voicesData && voicesData.length) {
          return resolve(voicesData);
        }

        return reject(new Error('TTS engine did not return valid voices'));
      });
    });
  },

  //Use getTTsEngine only in Android
  getTtsEngines() {
    if (!isAndroid()) {
      return [];
    } else {
      if (synth === undefined) {
        synth = window.speechSynthesis;
      }
      const ttsEngs =
        (synth &&
          typeof synth.getEngines === 'function' &&
          synth.getEngines()) ||
        {};
      return ttsEngs._list || [];
    }
  },
  //Use getTTsDefaultEngine only in Android
  getTtsDefaultEngine() {
    if (!isAndroid()) {
      return;
    } else {
      const ttsDefaultEng =
        (synth &&
          typeof synth.getDefaultEngine === 'function' &&
          synth.getDefaultEngine()) ||
        {};
      return ttsDefaultEng;
    }
  },

  cancel(event = { error: true, reason: 'stopped' }) {
    speechGeneration++;
    activePlaybackOwner = undefined;
    abortActiveCloudFallbackRequest();
    const canceled = [...pendingSpeechRequests];
    // Some speech engines emit onend synchronously from cancel(). Settle only
    // after the device has stopped, and report cancellation rather than success.
    canceled.forEach(request => {
      request.canceling = true;
      request.runCleanups();
    });
    speakQueue = [];
    activeCloudEntry = null;
    cloudAudio.stop();
    try {
      audioElement.pause();
    } catch (_) {
      /* Still stop native speech if the media device fails. */
    }
    try {
      synth?.cancel();
    } catch (_) {
      // A broken native device must still release callbacks and timers.
    } finally {
      canceled.forEach(request => {
        request.canceling = false;
        request.finish(event);
      });
    }
  },

  async speak(text, options) {
    if (!turns.canPlay()) {
      options.onend?.({ error: true, reason: 'stopped' });
      return;
    }
    this.syncCloudFallbackSession();
    const { playbackOwner } = options;
    if (
      pendingSpeechRequests.size &&
      (!playbackOwner || playbackOwner !== activePlaybackOwner)
    ) {
      this.cancel();
    }
    activePlaybackOwner = playbackOwner;
    initAppleUserAgent();
    const request = createSpeechRequest(options.onend);
    try {
      await this._speak(text, { ...options, onend: request.finish }, request);
    } catch (_) {
      request.finish({ error: true, reason: 'synthesis' });
    }
  },

  async _speak(text, speakOptions, request) {
    const {
      voiceURI,
      lang,
      pitch = 1,
      rate = 1,
      volume = 1,
      onend,
      onLocalVoices
    } = speakOptions;
    const voice = this.getVoiceByVoiceURI(voiceURI);

    if (voice && voice.voiceSource === ELEVEN_LABS) {
      initAppleUserAgent();

      const MAX_RETRIES = 2;

      const isRetryableError = error => {
        const message = error.message.toLowerCase();
        const retryableErrors = [
          'rate limit',
          '429',
          'network',
          'fetch',
          'timeout',
          '500',
          '502',
          '503',
          '504'
        ];

        return retryableErrors.some(errorType => message.includes(errorType));
      };

      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

      const store = getStore();
      const {
        speech: { options, elevenLabsVoiceSettings }
      } = store.getState();

      const voiceId = voice.voice_id;
      const voiceSettings = elevenLabsVoiceSettings[voiceId] || {};

      const elevenLabsSettings = {
        stability:
          voiceSettings.stability ?? options.elevenLabsStability ?? 0.5,
        similarity_boost:
          voiceSettings.similarity_boost ??
          options.elevenLabsSimilarity ??
          0.75,
        style: voiceSettings.style ?? options.elevenLabsStyle ?? 0.0,
        speed: rate ?? 1.0
      };

      let success = false;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          if (attempt > 0) {
            const backoffMs = Math.pow(2, attempt) * 300;
            await delay(backoffMs);
          }
          if (!request.isCurrent()) return;

          const audioBlob = await elevenLabsSynthesizer.synthesizeSpeechElevenLabs(
            text,
            voiceURI,
            elevenLabsSettings
          );
          if (!request.isCurrent()) return;
          enqueueSpeech(audioBlob, request);
          success = true;
          break;
        } catch (err) {
          if (!request.isCurrent()) return;
          if (attempt === MAX_RETRIES || !isRetryableError(err)) {
            break;
          }
        }
      }

      if (!success) {
        await this.speakLocal(
          text,
          { ...speakOptions, lang: voice.lang, pitch, rate, volume, onend },
          request
        );
      }
    } else if (voice && voice.voiceSource === 'cloud') {
      if (!azureSynthesizer) {
        onend({ error: true });
        return;
      }
      initAppleUserAgent();
      const synthesizer = azureSynthesizer;
      const resetSynthesizer = () => {
        if (azureSynthesizer === synthesizer) {
          synthesizer.close();
          azureSynthesizer = undefined;
          initAzureSynthesizer();
        }
      };
      // set voice to speak
      azureSynthesizer.properties.setProperty(
        'SpeechServiceConnection_SynthVoice',
        voiceURI
      );
      azureSynthesizer.speakTextAsync(
        text,
        function(result) {
          if (!request.isCurrent()) return;
          if (
            result?.reason === azureSdk.ResultReason.SynthesizingAudioCompleted
          ) {
            enqueueSpeech(result.audioData, request);
          } else {
            resetSynthesizer();
            onend({ error: true });
          }
        },
        function() {
          if (!request.isCurrent()) return;
          resetSynthesizer();
          onend({ error: true });
        }
      );
    } else {
      await this.speakLocal(
        text,
        {
          ...speakOptions,
          voiceURI,
          lang,
          pitch,
          rate,
          volume,
          onend,
          onLocalVoices
        },
        request
      );
    }
  }
};

export default tts;
