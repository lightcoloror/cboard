export const LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS = 1500;
export const LOCAL_SPEECH_START_WATCHDOG_MS = 2500;
export const CLOUD_TTS_TIMEOUT_MS = 6000;
export const CLOUD_TTS_MAX_TEXT_LENGTH = 300;
export const CLOUD_TTS_CACHE_MAX_ENTRIES = 24;
export const CLOUD_TTS_CACHE_MAX_BYTES = 4 * 1024 * 1024;
export const CLOUD_TTS_COOLDOWN_MINUTE_MS = 30 * 1000;
export const CLOUD_TTS_COOLDOWN_QUOTA_MS = 10 * 60 * 1000;
export const CLOUD_TTS_COOLDOWN_TRANSIENT_MS = 60 * 1000;
export const CLOUD_TTS_TRANSIENT_FAILURE_THRESHOLD = 2;
export const CLOUD_TTS_FALLBACK_STORAGE_KEY =
  'cboard_cloud_tts_fallback_enabled';
const COMMUNICATION_PREFERENCES_STORAGE_KEY =
  'cboard_communication_preferences';

export const SPEECH_FAILURE_CODES = Object.freeze({
  NO_VOICE_PACK: 'no_voice_pack',
  AUTOPLAY_BLOCKED: 'autoplay_blocked',
  OFFLINE_NO_CLOUD: 'offline_no_cloud',
  CLOUD_BUSY: 'cloud_busy'
});

const VALID_FAILURE_CODE_SET = new Set(Object.values(SPEECH_FAILURE_CODES));
const CJK_CHARACTER_PATTERN = /[\u3400-\u9fff]/;

function normalizeLangTag(lang) {
  return String(lang || '')
    .trim()
    .toLowerCase();
}

function getPrimaryLangSubtag(lang) {
  const normalized = normalizeLangTag(lang);
  if (!normalized) return '';
  return normalized.split(/[-_]/)[0];
}

export function isChineseLanguage(lang) {
  const primary = getPrimaryLangSubtag(lang);
  return primary === 'zh' || primary === 'cmn' || primary === 'yue';
}

export function hasChineseContent(text, lang) {
  return (
    isChineseLanguage(lang) || CJK_CHARACTER_PATTERN.test(String(text || ''))
  );
}

export function isChineseLocalVoice(voice) {
  return Boolean(
    voice &&
      voice.localService !== false &&
      voice.voiceURI &&
      isChineseLanguage(voice.lang)
  );
}

export function hasUsableLocalVoice(voices, { lang, text, voiceURI } = {}) {
  if (!Array.isArray(voices) || voices.length === 0) return false;
  const usable = voices.filter(
    voice => voice && voice.localService !== false && voice.voiceURI
  );
  if (!usable.length) return false;

  if (hasChineseContent(text, lang)) {
    return usable.some(isChineseLocalVoice);
  }

  if (voiceURI && usable.some(voice => voice.voiceURI === voiceURI)) {
    return true;
  }
  return usable.some(voice => Boolean(voice.lang));
}

export function resolveCloudTtsFallbackEnabled({
  override,
  storage = typeof window !== 'undefined' ? window.localStorage : null
} = {}) {
  if (typeof override === 'boolean') return override;
  if (!storage || typeof storage.getItem !== 'function') return false;

  try {
    const rawPrefs = storage.getItem(COMMUNICATION_PREFERENCES_STORAGE_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs);
      if (parsed && typeof parsed.cloudTtsFallbackEnabled === 'boolean') {
        return parsed.cloudTtsFallbackEnabled;
      }
    }
  } catch (_) {
    // Ignore malformed preferences storage and fall through to dedicated key.
  }

  try {
    const dedicated = storage.getItem(CLOUD_TTS_FALLBACK_STORAGE_KEY);
    if (dedicated === 'true') return true;
    if (dedicated === 'false') return false;
  } catch (_) {
    // Restricted storage environments stay safely opted out.
  }

  return false;
}

export function persistCloudTtsFallbackEnabled(
  enabled,
  { storage = typeof window !== 'undefined' ? window.localStorage : null } = {}
) {
  const nextValue = enabled === true;
  if (!storage || typeof storage.setItem !== 'function') return nextValue;

  try {
    storage.setItem(
      CLOUD_TTS_FALLBACK_STORAGE_KEY,
      nextValue ? 'true' : 'false'
    );
  } catch (_) {
    // Ignore storage quota or privacy-mode failures.
  }

  try {
    if (typeof storage.getItem === 'function') {
      const rawPrefs = storage.getItem(COMMUNICATION_PREFERENCES_STORAGE_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs);
        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof parsed.cloudTtsFallbackEnabled === 'boolean'
        ) {
          storage.setItem(
            COMMUNICATION_PREFERENCES_STORAGE_KEY,
            JSON.stringify({
              ...parsed,
              cloudTtsFallbackEnabled: nextValue
            })
          );
        }
      }
    }
  } catch (_) {
    // Keep existing preferences untouched if parsing fails.
  }

  return nextValue;
}

export function buildSpeechFailureDetail(code, context = {}) {
  const safeCode = VALID_FAILURE_CODE_SET.has(code)
    ? code
    : SPEECH_FAILURE_CODES.NO_VOICE_PACK;
  const isAuthenticated = Boolean(context.isAuthenticated);
  const cloudTtsFallbackEnabled = context.cloudTtsFallbackEnabled === true;
  const retryAfterMs = Math.max(0, Number(context.retryAfterMs) || 0);
  const timestamp = Number.isFinite(context.now) ? context.now : Date.now();
  const base = {
    code: safeCode,
    source: context.source || 'policy',
    reason: context.reason || safeCode,
    retryAfterMs,
    timestamp
  };

  switch (safeCode) {
    case SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED:
      return {
        ...base,
        message: '浏览器还没打开声音，请再点一下「播报」就能出声。',
        hint: '再点一次就会出声，不用重新打字。',
        canRetry: true,
        suggestLargeText: false,
        suggestEnableCloud: false,
        suggestLogin: false
      };
    case SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD:
      return {
        ...base,
        message: '现在没连上网，暂时用不了云端朗读，已改用大字给对方看。',
        hint: '连上网之后，就能继续用云端朗读。',
        canRetry: true,
        suggestLargeText: true,
        suggestEnableCloud: false,
        suggestLogin: false
      };
    case SPEECH_FAILURE_CODES.CLOUD_BUSY:
      return {
        ...base,
        message: '云端朗读这会儿太忙了，先改用大字给对方看，过一会儿再试。',
        hint: '稍等一会儿再点播报，现在先用大字沟通。',
        canRetry: true,
        suggestLargeText: true,
        suggestEnableCloud: false,
        suggestLogin: false
      };
    case SPEECH_FAILURE_CODES.NO_VOICE_PACK:
    default: {
      const effectiveAuthenticated =
        isAuthenticated && context.reason !== 'auth';
      return {
        ...base,
        message: '手机还没装中文朗读声音，先直接给对方看大字。',
        hint: effectiveAuthenticated
          ? '点这里开启云端朗读，或在手机里安装中文语音。'
          : '登录后可开启云端朗读，或在手机里安装中文语音。',
        canRetry: false,
        suggestLargeText: true,
        suggestEnableCloud: effectiveAuthenticated && !cloudTtsFallbackEnabled,
        suggestLogin: !effectiveAuthenticated
      };
    }
  }
}

export function classifyNativeSpeechError(errorEvent) {
  const raw = String(
    (errorEvent && (errorEvent.error || errorEvent.reason)) || ''
  )
    .trim()
    .toLowerCase();

  if (raw === 'canceled' || raw === 'interrupted' || raw === 'stopped') {
    return { action: 'stopped', reason: 'stopped' };
  }
  if (raw === 'not-allowed' || raw === 'autoplay_blocked') {
    return {
      action: 'fail_immediately',
      code: SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
      reason: 'autoplay_blocked'
    };
  }
  return {
    action: 'fallback',
    reason: raw || 'playback'
  };
}

export function isAutoplayBlockedError(error) {
  if (!error) return false;
  const name = String(error.name || '').trim();
  const code = String(error.code || '').trim();
  const reason = String(error.reason || '').trim();
  return (
    name === 'NotAllowedError' ||
    code === SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED ||
    reason === 'autoplay_blocked'
  );
}

export function evaluateCloudFallbackEligibility({
  authToken,
  cloudTtsFallbackEnabled = false,
  isOnline = true,
  isConnected = true,
  speechConfigured = null,
  cooldownUntil = 0,
  now = Date.now()
} = {}) {
  const isAuthenticated = Boolean(
    typeof authToken === 'string' && authToken.trim()
  );

  // Gate 1: Strict zero-request guard for unauthenticated guests.
  if (!isAuthenticated) {
    return {
      allowed: false,
      gate: 'auth',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      retryAfterMs: 0
    };
  }

  // Gate 2: Explicit opt-in consent required before sending text to cloud TTS.
  if (cloudTtsFallbackEnabled !== true) {
    return {
      allowed: false,
      gate: 'consent',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      retryAfterMs: 0
    };
  }

  // Gate 3: Offline devices must not attempt cloud requests.
  if (isOnline === false || isConnected === false) {
    return {
      allowed: false,
      gate: 'offline',
      code: SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD,
      retryAfterMs: 0
    };
  }

  // Gate 4: Session health explicitly reports cloud speech unconfigured.
  if (speechConfigured === false) {
    return {
      allowed: false,
      gate: 'unconfigured',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      retryAfterMs: 0
    };
  }

  // Gate 5: Active rate-limit or transient-failure circuit breaker cooldown.
  if (Number.isFinite(cooldownUntil) && cooldownUntil > now) {
    return {
      allowed: false,
      gate: 'cooldown',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      retryAfterMs: Math.max(0, cooldownUntil - now)
    };
  }

  return { allowed: true, gate: 'passed', code: null, retryAfterMs: 0 };
}

function getHeaderCaseInsensitive(headers, targetName) {
  if (!headers || typeof headers !== 'object') return undefined;
  const lower = targetName.toLowerCase();
  if (typeof headers.get === 'function') {
    const val = headers.get(targetName) || headers.get(lower);
    if (val !== null && val !== undefined) return val;
  }
  const key = Object.keys(headers).find(k => k.toLowerCase() === lower);
  return key ? headers[key] : undefined;
}

function parseRetryAfterMs(headers) {
  const raw = getHeaderCaseInsensitive(headers, 'retry-after');
  if (raw === undefined || raw === null || raw === '') return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.round(seconds * 1000);
  }
  const dateMs = Date.parse(String(raw));
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return 0;
}

export function classifyCloudSpeechError(error, { isOnline = true } = {}) {
  const name = String(error?.name || '');
  const errCode = String(error?.code || '');
  const errReason = String(error?.reason || '');

  if (
    name === 'AbortError' ||
    name === 'CanceledError' ||
    errCode === 'ERR_CANCELED' ||
    errReason === 'stopped'
  ) {
    return { action: 'stopped', reason: 'stopped', tripCooldown: false };
  }

  if (isAutoplayBlockedError(error)) {
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
      reason: 'autoplay_blocked',
      tripCooldown: false
    };
  }

  const status = Number(error?.response?.status || error?.status || 0);
  if (status === 401 || status === 403) {
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      reason: 'auth',
      tripCooldown: false
    };
  }

  if (status === 429) {
    const headers = error?.response?.headers || error?.headers;
    const scope = String(
      getHeaderCaseInsensitive(headers, 'x-ratelimit-scope') || ''
    )
      .trim()
      .toLowerCase();
    const retryAfterMs = parseRetryAfterMs(headers);
    const minCooldown =
      scope === 'month' || scope === 'global-day'
        ? CLOUD_TTS_COOLDOWN_QUOTA_MS
        : CLOUD_TTS_COOLDOWN_MINUTE_MS;
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      reason: 'rate_limit',
      tripCooldown: true,
      transient: false,
      immediateCooldownMs: Math.max(minCooldown, retryAfterMs)
    };
  }

  const isTimeout = Boolean(
    error?.isTimeout === true ||
      errCode === 'AI_REQUEST_TIMEOUT' ||
      errCode === 'ECONNABORTED' ||
      errCode === 'ETIMEDOUT'
  );
  if (isTimeout) {
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      reason: 'timeout',
      tripCooldown: true,
      transient: true,
      immediateCooldownMs: 0
    };
  }

  if (status >= 500 && status <= 599) {
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      reason: 'cloud_error',
      tripCooldown: true,
      transient: true,
      immediateCooldownMs: 0
    };
  }

  const message = String(error?.message || '');
  const looksOffline =
    isOnline === false ||
    (!status &&
      (errCode === 'ERR_NETWORK' ||
        /network|offline|failed to fetch/i.test(message)));
  if (looksOffline) {
    return {
      action: 'fail',
      code: SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD,
      reason: isOnline === false ? 'offline' : 'network',
      tripCooldown: false
    };
  }

  return {
    action: 'fail',
    code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
    reason: 'cloud_error',
    tripCooldown: true,
    transient: true,
    immediateCooldownMs: 0
  };
}

export function normalizeCloudSpeechPayload({ text, rate, voice } = {}) {
  const trimmedText = String(text || '').trim();
  if (!trimmedText) return null;

  const payload = {
    text: trimmedText.slice(0, CLOUD_TTS_MAX_TEXT_LENGTH)
  };
  const numericRate = Number(rate);
  if (Number.isFinite(numericRate)) {
    payload.rate =
      Math.round(Math.max(0.5, Math.min(2, numericRate)) * 10) / 10;
  }
  const trimmedVoice = typeof voice === 'string' ? voice.trim().slice(0, 80) : '';
  if (trimmedVoice) {
    payload.voice = trimmedVoice;
  }
  return payload;
}

export function createCloudSpeechCache({
  maxEntries = CLOUD_TTS_CACHE_MAX_ENTRIES,
  maxBytes = CLOUD_TTS_CACHE_MAX_BYTES
} = {}) {
  const entries = new Map();
  let totalBytes = 0;

  const buildKey = ({ text, rate, voice } = {}) => {
    const normalizedText = String(text || '')
      .trim()
      .slice(0, CLOUD_TTS_MAX_TEXT_LENGTH);
    const numericRate = Number(rate);
    const rateKey = Number.isFinite(numericRate)
      ? String(Math.round(Math.max(0.5, Math.min(2, numericRate)) * 10) / 10)
      : '1';
    const voiceKey = typeof voice === 'string' ? voice.trim().slice(0, 80) : '';
    return `${normalizedText}|${rateKey}|${voiceKey}`;
  };

  const get = key => {
    if (!entries.has(key)) return null;
    const value = entries.get(key);
    entries.delete(key);
    entries.set(key, value);
    return value;
  };

  const set = (key, blob) => {
    if (!key || !blob) return false;
    const size = Number(blob.size) || 0;
    if (size <= 0 || size > maxBytes) return false;

    if (entries.has(key)) {
      const existing = entries.get(key);
      totalBytes -= existing.size;
      entries.delete(key);
    }

    entries.set(key, { blob, size });
    totalBytes += size;

    while (entries.size > maxEntries || totalBytes > maxBytes) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = entries.get(oldestKey);
      entries.delete(oldestKey);
      totalBytes -= oldest ? oldest.size : 0;
    }

    return true;
  };

  const clear = () => {
    entries.clear();
    totalBytes = 0;
  };

  return {
    buildKey,
    get,
    set,
    clear,
    has: key => entries.has(key),
    size: () => entries.size,
    bytes: () => totalBytes
  };
}

export function createCloudSpeechCircuitBreaker({
  now = () => Date.now(),
  transientFailureThreshold = CLOUD_TTS_TRANSIENT_FAILURE_THRESHOLD,
  transientCooldownMs = CLOUD_TTS_COOLDOWN_TRANSIENT_MS
} = {}) {
  let cooldownUntil = 0;
  let consecutiveTransientFailures = 0;
  let speechConfigured = null;

  const getState = () => {
    const current = now();
    const retryAfterMs = Math.max(0, cooldownUntil - current);
    return {
      cooldownUntil,
      isCoolingDown: retryAfterMs > 0,
      retryAfterMs,
      consecutiveTransientFailures,
      speechConfigured
    };
  };

  const recordSuccess = () => {
    cooldownUntil = 0;
    consecutiveTransientFailures = 0;
    speechConfigured = true;
  };

  const recordFailure = classified => {
    const current = now();
    if (classified && classified.immediateCooldownMs > 0) {
      cooldownUntil = Math.max(
        cooldownUntil,
        current + classified.immediateCooldownMs
      );
    } else if (classified && classified.transient) {
      consecutiveTransientFailures += 1;
      if (consecutiveTransientFailures >= transientFailureThreshold) {
        cooldownUntil = Math.max(cooldownUntil, current + transientCooldownMs);
      }
    }
    return getState();
  };

  const setSpeechConfigured = value => {
    speechConfigured = typeof value === 'boolean' ? value : null;
  };

  const reset = () => {
    cooldownUntil = 0;
    consecutiveTransientFailures = 0;
    speechConfigured = null;
  };

  return {
    getState,
    recordSuccess,
    recordFailure,
    setSpeechConfigured,
    reset
  };
}

export function createSpeechStatusChannel() {
  const listeners = new Set();
  let lastStatus = {
    status: 'idle',
    detail: null,
    source: null,
    cached: false,
    timestamp: 0
  };

  const notify = nextStatus => {
    lastStatus = nextStatus;
    listeners.forEach(listener => {
      try {
        listener(lastStatus);
      } catch (_) {
        // Isolate subscriber errors so speech delivery stays unaffected.
      }
    });
    return lastStatus;
  };

  return {
    getLastStatus: () => lastStatus,
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    reportSuccess({ source = 'local', cached = false, now = Date.now() } = {}) {
      return notify({
        status: 'succeeded',
        detail: null,
        source,
        cached: Boolean(cached),
        timestamp: now
      });
    },
    reportFailure(detail) {
      return notify({
        status: 'failed',
        detail,
        source: detail?.source || 'policy',
        cached: false,
        timestamp: detail?.timestamp || Date.now()
      });
    },
    clear() {
      return notify({
        status: 'idle',
        detail: null,
        source: null,
        cached: false,
        timestamp: 0
      });
    }
  };
}

export function normalizeSpeechFailureEvent(event, context = {}) {
  if (event && VALID_FAILURE_CODE_SET.has(event.code) && event.message) {
    return {
      code: event.code,
      message: event.message,
      hint: event.hint || '',
      canRetry: Boolean(event.canRetry),
      suggestLargeText: Boolean(event.suggestLargeText),
      suggestEnableCloud: Boolean(event.suggestEnableCloud),
      suggestLogin: Boolean(event.suggestLogin),
      source: event.source || context.source || 'policy',
      reason: event.reason || event.code,
      retryAfterMs: Math.max(0, Number(event.retryAfterMs) || 0),
      timestamp: Number.isFinite(event.timestamp) ? event.timestamp : Date.now()
    };
  }

  const reason = String(event?.reason || '').toLowerCase();
  let code = SPEECH_FAILURE_CODES.NO_VOICE_PACK;
  if (reason === 'autoplay_blocked' || reason === 'not-allowed') {
    code = SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED;
  } else if (reason === 'offline' || reason === 'network') {
    code = SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD;
  } else if (
    reason === 'rate_limit' ||
    reason === 'cloud_error' ||
    reason === 'cloud_busy' ||
    (event?.source === 'cloud' && reason === 'timeout')
  ) {
    code = SPEECH_FAILURE_CODES.CLOUD_BUSY;
  }

  return buildSpeechFailureDetail(code, {
    ...context,
    source: event?.source || context.source || 'local',
    reason: reason || code
  });
}
