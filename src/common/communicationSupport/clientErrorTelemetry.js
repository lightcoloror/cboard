import { API_URL } from '../../constants';
import { boardPreferenceStorage, isDemoMode } from '../../demoMode';
import { resolveReleaseChannel } from '../../components/Settings/Tuyujia/releaseChannel';

export const CLIENT_ERROR_LOG_STORAGE_KEY = 'tuyujia-client-error-log-v1';
export const ANONYMOUS_ERROR_REPORTING_KEY =
  'tuyujia-anonymous-error-reporting-v1';
export const ANONYMOUS_ERROR_REPORTING_CHANGED_EVENT =
  'tuyujia-anonymous-error-reporting-changed';
export const MAX_CLIENT_ERROR_LOGS = 30;
export const REPORT_MIN_INTERVAL_MS = 5000;
export const REPORT_DEDUPE_WINDOW_MS = 60000;
export const REPORT_WINDOW_MS = 5 * 60 * 1000;
export const REPORT_MAX_PER_WINDOW = 5;

const MAX_MESSAGE_LEN = 200;
const MAX_STACK_FRAMES = 6;
const MAX_STACK_LINE_LEN = 160;

const DATA_URI_RE =
  /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[^,\s"'<>)]*)*,[^\s"'<>)]*/gi;
const BLOB_URL_RE = /blob:[^\s"'<>)]+/gi;
const AUTH_HEADER_RE =
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}|\bAuthorization\s*[:=]\s*[^\s,;'"&}\]]+/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]*/g;
const SECRET_KV_RE =
  /\b(token|authToken|auth_token|password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?id|cookie)\s*[:=]\s*[^\s,;'"&}\]]+/gi;
const HTTP_URL_RE = /https?:\/\/[^\s"'<>()]+/gi;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const LONG_QUOTED_RE = /(["'])(?:\\.|(?!\1)[^\\\r\n]){24,}\1/g;
const CJK_RUN_RE = /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]+/g;
const LONG_DIGITS_RE = /\b\d{7,}\b/g;
const LONG_OPAQUE_TOKEN_RE = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9+/=_-]{32,}\b/g;
const WIN_USER_PATH_RE = /[A-Za-z]:\\Users\\[^\\\s]+/gi;
const POSIX_USER_PATH_RE = /\/(?:Users|home)\/[^/\s]+/g;

const reportState = {
  lastSentAt: 0,
  recentSignatures: new Map(),
  windowTimestamps: []
};

export function resetClientErrorTelemetryState() {
  reportState.lastSentAt = 0;
  reportState.recentSignatures.clear();
  reportState.windowTimestamps = [];
}

function getLogStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch (_) {
    // Restricted storage environment.
  }
  return null;
}

function getPrefStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  try {
    return boardPreferenceStorage();
  } catch (_) {
    return getLogStorage();
  }
}

function stripUrlQueryAndHash(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${sanitizeRoutePath(parsed.pathname)}`;
  } catch (_) {
    return rawUrl.replace(/[?#].*$/, '');
  }
}

export function sanitizeRoutePath(rawLocation) {
  let pathname = '/';
  if (typeof rawLocation === 'string') {
    const cleaned = rawLocation.trim();
    if (cleaned) {
      try {
        if (/^https?:\/\//i.test(cleaned)) {
          pathname = new URL(cleaned).pathname || '/';
        } else {
          pathname = cleaned.split(/[?#]/)[0] || '/';
        }
      } catch (_) {
        pathname = cleaned.split(/[?#]/)[0] || '/';
      }
    }
  } else if (rawLocation && typeof rawLocation.pathname === 'string') {
    pathname = rawLocation.pathname.split(/[?#]/)[0] || '/';
  } else if (typeof window !== 'undefined' && window.location) {
    pathname = String(window.location.pathname || '/').split(/[?#]/)[0] || '/';
  }

  if (!pathname.startsWith('/')) pathname = `/${pathname}`;

  const segments = pathname.split('/').map((segment, idx, arr) => {
    if (!segment) return '';
    const prev = arr[idx - 1];
    if (prev === 'activate' || prev === 'reset') return ':redacted';
    if (
      (prev === 'board' || prev === 'native-board') &&
      segment !== 'root'
    ) {
      return ':id';
    }
    if (
      EMAIL_RE.test(segment) ||
      CJK_RUN_RE.test(segment) ||
      segment.length >= 24
    ) {
      EMAIL_RE.lastIndex = 0;
      CJK_RUN_RE.lastIndex = 0;
      return ':redacted';
    }
    EMAIL_RE.lastIndex = 0;
    CJK_RUN_RE.lastIndex = 0;
    return segment;
  });

  const normalized = segments.join('/').replace(/\/{2,}/g, '/');
  return normalized || '/';
}

export function sanitizeErrorText(rawValue, maxLen = MAX_MESSAGE_LEN) {
  if (rawValue == null) return '';
  let text = String(rawValue);
  if (!text) return '';

  text = text
    .replace(DATA_URI_RE, '[REDACTED_DATA_URI]')
    .replace(BLOB_URL_RE, '[REDACTED_BLOB_URL]')
    .replace(AUTH_HEADER_RE, '[REDACTED_AUTH]')
    .replace(JWT_RE, '[REDACTED_TOKEN]')
    .replace(SECRET_KV_RE, '$1=[REDACTED]')
    .replace(HTTP_URL_RE, match => stripUrlQueryAndHash(match))
    .replace(EMAIL_RE, '[REDACTED_EMAIL]')
    .replace(WIN_USER_PATH_RE, '[REDACTED_PATH]')
    .replace(POSIX_USER_PATH_RE, '[REDACTED_PATH]')
    .replace(LONG_QUOTED_RE, '"[REDACTED_TEXT]"')
    .replace(CJK_RUN_RE, '[REDACTED_TEXT]')
    .replace(LONG_OPAQUE_TOKEN_RE, '[REDACTED_TOKEN]')
    .replace(LONG_DIGITS_RE, '[REDACTED_NUM]')
    .replace(/\s+/g, ' ')
    .trim();

  if (text.length > maxLen) {
    return `${text.slice(0, Math.max(0, maxLen - 1))}…`;
  }
  return text;
}

export function sanitizeStack(rawStack) {
  if (!rawStack) return '';
  const lines = String(rawStack)
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .slice(0, MAX_STACK_FRAMES)
    .map(line => sanitizeErrorText(line, MAX_STACK_LINE_LEN));
  return lines.join('\n');
}

function sanitizeErrorType(rawType) {
  const safe = String(rawType || 'Error').replace(/[^A-Za-z0-9_.-]/g, '');
  return (safe || 'Error').slice(0, 48);
}

export function getAppBuildIdentifier() {
  try {
    const release = resolveReleaseChannel();
    const channel = release?.channel || 'stable';
    const commit = release?.commit ? release.commit.slice(0, 7) : 'local';
    return `${channel}@${commit}`;
  } catch (_) {
    return 'unknown@local';
  }
}

export function getDeviceSummary(
  win = typeof window !== 'undefined' ? window : null
) {
  const nav = win?.navigator || {};
  const ua = String(nav.userAgent || '');
  let browser = 'unknown';
  const matchers = [
    [/Edg\/(\d+)/i, 'Edge'],
    [/Chrome\/(\d+)/i, 'Chrome'],
    [/Firefox\/(\d+)/i, 'Firefox'],
    [/Version\/(\d+).*Safari/i, 'Safari'],
    [/MicroMessenger\/(\d+)/i, 'WeChat']
  ];
  for (const [re, name] of matchers) {
    const m = re.exec(ua);
    if (m) {
      browser = `${name}/${m[1]}`;
      break;
    }
  }
  let os = 'unknown';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const width = Number.isFinite(win?.innerWidth) ? win.innerWidth : 0;
  const height = Number.isFinite(win?.innerHeight) ? win.innerHeight : 0;
  const language = String(nav.language || 'unknown')
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 16);

  return {
    browser,
    os,
    language: language || 'unknown',
    viewport: width && height ? `${width}x${height}` : 'unknown',
    online: nav.onLine !== false
  };
}

export function buildSanitizedErrorEntry({
  source = 'runtime',
  error,
  message,
  stack,
  componentStack,
  route,
  timestamp = new Date().toISOString(),
  win
} = {}) {
  const errObj = error && typeof error === 'object' ? error : null;
  const rawType = errObj?.name || (source === 'unhandledrejection' ? 'UnhandledRejection' : 'Error');
  const rawMessage =
    message ||
    errObj?.message ||
    (typeof error === 'string' ? error : '') ||
    'Unknown client error';
  const rawStack = stack || errObj?.stack || componentStack || '';

  return {
    timestamp: String(timestamp),
    appVersion: getAppBuildIdentifier(),
    route: sanitizeRoutePath(route),
    source: sanitizeErrorType(source),
    errorType: sanitizeErrorType(rawType),
    message: sanitizeErrorText(rawMessage, MAX_MESSAGE_LEN),
    stack: sanitizeStack(rawStack),
    device: getDeviceSummary(win)
  };
}

export function readClientErrorLogs(storageOverride) {
  const storage = getLogStorage(storageOverride);
  if (!storage) return [];
  try {
    const raw = storage.getItem(CLIENT_ERROR_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(item => item && typeof item === 'object')
      .slice(-MAX_CLIENT_ERROR_LOGS)
      .map(item => ({
        timestamp: String(item.timestamp || ''),
        appVersion: sanitizeErrorText(item.appVersion || '', 48),
        route: sanitizeRoutePath(item.route || '/'),
        source: sanitizeErrorType(item.source || 'runtime'),
        errorType: sanitizeErrorType(item.errorType || 'Error'),
        message: sanitizeErrorText(item.message || '', MAX_MESSAGE_LEN),
        stack: sanitizeStack(item.stack || ''),
        device:
          item.device && typeof item.device === 'object'
            ? {
                browser: sanitizeErrorText(item.device.browser || 'unknown', 32),
                os: sanitizeErrorText(item.device.os || 'unknown', 24),
                language: sanitizeErrorText(item.device.language || 'unknown', 16),
                viewport: sanitizeErrorText(item.device.viewport || 'unknown', 24),
                online: Boolean(item.device.online)
              }
            : getDeviceSummary()
      }));
  } catch (_) {
    return [];
  }
}

export function appendClientErrorLog(entry, storageOverride) {
  const storage = getLogStorage(storageOverride);
  if (!storage) return [];
  const existing = readClientErrorLogs(storage);
  const next = [...existing, entry].slice(-MAX_CLIENT_ERROR_LOGS);
  try {
    storage.setItem(CLIENT_ERROR_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch (_) {
    // Ignore quota or disabled storage errors.
  }
  return next;
}

export function getAnonymousErrorReportingEnabled(storageOverride) {
  const storage = getPrefStorage(storageOverride);
  if (!storage) return false;
  try {
    return storage.getItem(ANONYMOUS_ERROR_REPORTING_KEY) === 'true';
  } catch (_) {
    return false;
  }
}

export function setAnonymousErrorReportingEnabled(enabled, storageOverride) {
  const next = Boolean(enabled);
  const storage = getPrefStorage(storageOverride);
  if (!storage) return false;
  try {
    storage.setItem(ANONYMOUS_ERROR_REPORTING_KEY, next ? 'true' : 'false');
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof CustomEvent === 'function'
    ) {
      window.dispatchEvent(
        new CustomEvent(ANONYMOUS_ERROR_REPORTING_CHANGED_EVENT, {
          detail: { enabled: next }
        })
      );
    }
    return true;
  } catch (_) {
    return false;
  }
}

export function resolveClientErrorsEndpoint(apiUrl = API_URL) {
  const base = String(apiUrl || '/api/').replace(/\/+$/, '');
  return `${base}/client-errors`;
}

export function sendAnonymousErrorReport(
  entry,
  {
    apiUrl = API_URL,
    fetchImpl = typeof fetch === 'function' ? fetch : null,
    now = Date.now,
    storage,
    demoMode = isDemoMode()
  } = {}
) {
  if (demoMode || !getAnonymousErrorReportingEnabled(storage)) {
    return Promise.resolve({ sent: false, reason: 'disabled' });
  }
  if (typeof fetchImpl !== 'function') {
    return Promise.resolve({ sent: false, reason: 'no-fetch' });
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.resolve({ sent: false, reason: 'offline' });
  }

  const ts = now();
  reportState.windowTimestamps = reportState.windowTimestamps.filter(
    t => ts - t < REPORT_WINDOW_MS
  );
  if (
    ts - reportState.lastSentAt < REPORT_MIN_INTERVAL_MS ||
    reportState.windowTimestamps.length >= REPORT_MAX_PER_WINDOW
  ) {
    return Promise.resolve({ sent: false, reason: 'throttled' });
  }

  const signature = `${entry.source}|${entry.errorType}|${entry.message}`;
  const lastSigTs = reportState.recentSignatures.get(signature) || 0;
  if (ts - lastSigTs < REPORT_DEDUPE_WINDOW_MS) {
    return Promise.resolve({ sent: false, reason: 'deduplicated' });
  }

  reportState.lastSentAt = ts;
  reportState.recentSignatures.set(signature, ts);
  reportState.windowTimestamps.push(ts);

  // Trim signature map to keep memory bounded.
  if (reportState.recentSignatures.size > 40) {
    const oldestKey = reportState.recentSignatures.keys().next().value;
    reportState.recentSignatures.delete(oldestKey);
  }

  const endpoint = resolveClientErrorsEndpoint(apiUrl);
  try {
    return Promise.resolve(
      fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        keepalive: true,
        body: JSON.stringify(entry)
      })
    )
      .then(res => ({ sent: Boolean(res && res.ok !== false) }))
      .catch(() => ({ sent: false, reason: 'network-error' }));
  } catch (_) {
    return Promise.resolve({ sent: false, reason: 'network-error' });
  }
}

export function recordClientError(input, options = {}) {
  const entry = buildSanitizedErrorEntry(input);
  appendClientErrorLog(entry, options.storage);
  void sendAnonymousErrorReport(entry, options);
  return entry;
}

export function formatDiagnosticsForCopy({ storage, win } = {}) {
  const logs = readClientErrorLogs(storage);
  const payload = {
    schema: 'tuyujia-sanitized-diagnostics-v1',
    exportedAt: new Date().toISOString(),
    appVersion: getAppBuildIdentifier(),
    route: sanitizeRoutePath(win?.location),
    device: getDeviceSummary(win),
    anonymousReportingEnabled: getAnonymousErrorReportingEnabled(storage),
    recentErrorCount: logs.length,
    recentErrors: logs
  };
  return JSON.stringify(payload, null, 2);
}

export async function copySanitizedDiagnostics({
  storage,
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null
} = {}) {
  const text = formatDiagnosticsForCopy({ storage, win });
  try {
    if (win?.navigator?.clipboard?.writeText) {
      await win.navigator.clipboard.writeText(text);
      return { ok: true, text };
    }
  } catch (_) {
    // Fall through to legacy execCommand copy.
  }

  if (doc && typeof doc.createElement === 'function' && doc.body) {
    let area = null;
    try {
      area = doc.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      area.style.pointerEvents = 'none';
      doc.body.appendChild(area);
      area.select();
      const copied =
        typeof doc.execCommand === 'function' && doc.execCommand('copy');
      if (copied) return { ok: true, text };
    } catch (_) {
      // Ignore fallback failure.
    } finally {
      if (area && area.parentNode) area.parentNode.removeChild(area);
    }
  }

  return { ok: false, text };
}

const activeWindowListeners = new WeakMap();

export function installGlobalErrorListeners({
  win = typeof window !== 'undefined' ? window : null,
  storage,
  fetchImpl,
  apiUrl,
  enabled
} = {}) {
  if (
    !win ||
    typeof win.addEventListener !== 'function' ||
    typeof win.removeEventListener !== 'function'
  ) {
    return () => {};
  }

  const priorCleanup = activeWindowListeners.get(win);
  if (typeof priorCleanup === 'function') {
    priorCleanup();
  }

  const handleError = event => {
    const err = event?.error || null;
    const msg = event?.message || err?.message || 'Unhandled window error';
    const fallbackStack = event?.filename
      ? `at ${event.filename}:${event.lineno || 0}:${event.colno || 0}`
      : '';
    recordClientError(
      {
        source: 'window-error',
        error: err,
        message: msg,
        stack: err?.stack || fallbackStack,
        win
      },
      { storage, fetchImpl, apiUrl, demoMode: enabled === false ? true : undefined }
    );
  };

  const handleRejection = event => {
    const reason = event?.reason;
    const isError = reason && typeof reason === 'object';
    recordClientError(
      {
        source: 'unhandledrejection',
        error: isError ? reason : null,
        message: isError
          ? reason.message || String(reason.name || 'UnhandledRejection')
          : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection',
        stack: isError ? reason.stack : '',
        win
      },
      { storage, fetchImpl, apiUrl, demoMode: enabled === false ? true : undefined }
    );
  };

  win.addEventListener('error', handleError);
  win.addEventListener('unhandledrejection', handleRejection);
  const cleanup = () => {
    win.removeEventListener('error', handleError);
    win.removeEventListener('unhandledrejection', handleRejection);
    if (activeWindowListeners.get(win) === cleanup) {
      activeWindowListeners.delete(win);
    }
  };
  activeWindowListeners.set(win, cleanup);
  return cleanup;
}
