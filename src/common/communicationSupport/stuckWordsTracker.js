import { getCommunicationStorageScopeKey } from './localData';

export const STUCK_WORDS_STORAGE_KEY = 'tuyujia_stuck_words_v1';
export const STUCK_WORDS_SCHEMA_VERSION = 1;
export const STUCK_WORDS_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_STORED_EVENTS = 500;
export const TOP_LIMIT = 5;
export const MAX_STUCK_WORD_LENGTH = 24;
export const VALID_STUCK_WORD_SOURCES = ['clarify_mark', 'missing_picture'];

const FUTURE_CLOCK_SKEW_MS = 60 * 1000;
const LETTER_CHARACTER_RE = /[\u3400-\u9fff\uf900-\ufaffa-zA-Z\u00c0-\u024f\u0400-\u04ff]/u;
const SEVEN_CONSECUTIVE_DIGITS_RE = /\d{7,}/;

function createDefaultState(enabled = true) {
  return {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(enabled),
    events: []
  };
}

function resolveStoragePort(storage) {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : null;
  } catch (_) {
    return null;
  }
}

function resolveDefaultScopeKey() {
  try {
    return getCommunicationStorageScopeKey() || 'local';
  } catch (_) {
    return 'local';
  }
}

export function getStuckWordsScopedKey(scopeKey, storage) {
  if (
    scopeKey === undefined &&
    storage &&
    typeof storage.getScopeKey === 'function'
  ) {
    return STUCK_WORDS_STORAGE_KEY;
  }
  const effectiveScope =
    typeof scopeKey === 'string' ? scopeKey.trim() : resolveDefaultScopeKey();
  if (!effectiveScope || effectiveScope === 'local') {
    return STUCK_WORDS_STORAGE_KEY;
  }
  if (effectiveScope.endsWith(':')) {
    return `${effectiveScope}${STUCK_WORDS_STORAGE_KEY}`;
  }
  return `communication-v2:${encodeURIComponent(
    effectiveScope
  )}:${STUCK_WORDS_STORAGE_KEY}`;
}

function normalizeBlockedSet(blockedWords) {
  const result = new Set();
  if (!blockedWords) return result;
  const list =
    blockedWords instanceof Set
      ? Array.from(blockedWords)
      : Array.isArray(blockedWords)
      ? blockedWords
      : [];
  list.forEach(item => {
    if (typeof item !== 'string') return;
    const cleaned = item
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    if (cleaned) result.add(cleaned);
  });
  return result;
}

export function sanitizeStuckWord(raw, { blockedWords } = {}) {
  if (typeof raw !== 'string') return '';
  const normalized = raw
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (!normalized) return '';
  if (Array.from(normalized).length > MAX_STUCK_WORD_LENGTH) return '';
  if (!LETTER_CHARACTER_RE.test(normalized)) return '';
  if (SEVEN_CONSECUTIVE_DIGITS_RE.test(normalized)) return '';
  const compactDigits = normalized.replace(/[\s\-()]/g, '');
  if (SEVEN_CONSECUTIVE_DIGITS_RE.test(compactDigits)) return '';

  const blockedSet = normalizeBlockedSet(blockedWords);
  if (blockedSet.has(normalized)) return '';
  return normalized;
}

export function pruneStuckWordEvents(events, now = Date.now()) {
  if (!Array.isArray(events)) return [];
  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const valid = [];

  for (let i = 0; i < events.length; i += 1) {
    const entry = events[i];
    if (!entry || typeof entry !== 'object') continue;
    const ts = entry.ts;
    if (
      !Number.isFinite(ts) ||
      ts > referenceNow + FUTURE_CLOCK_SKEW_MS ||
      referenceNow - ts >= STUCK_WORDS_WINDOW_MS
    ) {
      continue;
    }
    if (!VALID_STUCK_WORD_SOURCES.includes(entry.source)) continue;
    const word = sanitizeStuckWord(entry.word);
    if (!word) continue;
    valid.push({ word, source: entry.source, ts });
  }

  if (valid.length <= MAX_STORED_EVENTS) return valid;
  return valid
    .slice()
    .sort((a, b) => a.ts - b.ts)
    .slice(-MAX_STORED_EVENTS);
}

function writeStuckWordsState(state, { storage, scopeKey } = {}) {
  const port = resolveStoragePort(storage);
  if (!port || typeof port.setItem !== 'function') return false;
  const key = getStuckWordsScopedKey(scopeKey, port);
  const payload = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(state.enabled),
    events: Array.isArray(state.events)
      ? state.events.map(item => ({
          word: item.word,
          source: item.source,
          ts: item.ts
        }))
      : []
  };
  try {
    port.setItem(key, JSON.stringify(payload));
    return true;
  } catch (_) {
    return false;
  }
}

export function loadStuckWordsState({
  storage,
  scopeKey,
  now = Date.now()
} = {}) {
  const port = resolveStoragePort(storage);
  if (!port || typeof port.getItem !== 'function') {
    return createDefaultState(true);
  }
  const key = getStuckWordsScopedKey(scopeKey, port);
  let raw = null;
  try {
    raw = port.getItem(key);
  } catch (_) {
    return createDefaultState(true);
  }
  if (!raw || typeof raw !== 'string') {
    return createDefaultState(true);
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createDefaultState(true);
    }
    const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : true;
    const pruned = pruneStuckWordEvents(parsed.events, now);
    const nextState = {
      schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
      enabled,
      events: pruned
    };
    if (
      Array.isArray(parsed.events) &&
      parsed.events.length !== pruned.length
    ) {
      writeStuckWordsState(nextState, { storage: port, scopeKey });
    }
    return nextState;
  } catch (_) {
    return createDefaultState(true);
  }
}

export function recordStuckWord(wordOrOptions, maybeSource, maybeOptions = {}) {
  const params =
    wordOrOptions &&
    typeof wordOrOptions === 'object' &&
    !Array.isArray(wordOrOptions)
      ? wordOrOptions
      : {
          ...(maybeOptions && typeof maybeOptions === 'object'
            ? maybeOptions
            : {}),
          word: wordOrOptions,
          source: maybeSource
        };

  const referenceNow = Number.isFinite(params.now) ? params.now : Date.now();
  const state = loadStuckWordsState({
    storage: params.storage,
    scopeKey: params.scopeKey,
    now: referenceNow
  });

  if (state.enabled !== true) {
    return { recorded: false, persisted: false, reason: 'disabled', state };
  }

  if (!VALID_STUCK_WORD_SOURCES.includes(params.source)) {
    return { recorded: false, persisted: false, reason: 'filtered', state };
  }

  const sanitizedWord = sanitizeStuckWord(params.word, {
    blockedWords: params.blockedWords
  });
  if (!sanitizedWord) {
    return { recorded: false, persisted: false, reason: 'filtered', state };
  }

  const nextEvents = pruneStuckWordEvents(
    [
      ...state.events,
      {
        word: sanitizedWord,
        source: params.source,
        ts: referenceNow
      }
    ],
    referenceNow
  );
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: true,
    events: nextEvents
  };
  const persisted = writeStuckWordsState(nextState, {
    storage: params.storage,
    scopeKey: params.scopeKey
  });
  if (!persisted) {
    return {
      recorded: false,
      persisted: false,
      reason: 'storage_error',
      word: sanitizedWord,
      source: params.source,
      state
    };
  }
  return {
    recorded: true,
    persisted: true,
    word: sanitizedWord,
    source: params.source,
    state: nextState
  };
}

export function getTopStuckWords(stateOrOptions, maybeOptions = {}) {
  let state = stateOrOptions;
  let options = maybeOptions || {};

  const isStateLike =
    Array.isArray(stateOrOptions) ||
    (stateOrOptions &&
      typeof stateOrOptions === 'object' &&
      Array.isArray(stateOrOptions.events));

  if (!isStateLike) {
    options =
      stateOrOptions && typeof stateOrOptions === 'object'
        ? stateOrOptions
        : maybeOptions || {};
    state = loadStuckWordsState({
      storage: options.storage,
      scopeKey: options.scopeKey,
      now: Number.isFinite(options.now) ? options.now : Date.now()
    });
  }

  const referenceNow = Number.isFinite(options.now) ? options.now : Date.now();
  const limit =
    options.limit === 0
      ? 0
      : Number.isInteger(options.limit) && options.limit > 0
      ? options.limit
      : TOP_LIMIT;
  if (limit === 0) return [];

  const rawEvents = Array.isArray(state) ? state : state.events;
  const activeEvents = pruneStuckWordEvents(rawEvents, referenceNow);
  const buckets = new Map();

  activeEvents.forEach(event => {
    let bucket = buckets.get(event.word);
    if (!bucket) {
      bucket = {
        word: event.word,
        count: 0,
        clarifyCount: 0,
        missingPictureCount: 0,
        lastSeenAt: event.ts
      };
      buckets.set(event.word, bucket);
    }
    bucket.count += 1;
    if (event.source === 'clarify_mark') {
      bucket.clarifyCount += 1;
    } else if (event.source === 'missing_picture') {
      bucket.missingPictureCount += 1;
    }
    if (event.ts > bucket.lastSeenAt) {
      bucket.lastSeenAt = event.ts;
    }
  });

  return Array.from(buckets.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastSeenAt !== a.lastSeenAt) return b.lastSeenAt - a.lastSeenAt;
      return a.word.localeCompare(b.word, 'zh-CN');
    })
    .slice(0, limit);
}

export function setStuckWordsEnabled(
  enabled,
  { storage, scopeKey, now = Date.now() } = {}
) {
  const current = loadStuckWordsState({ storage, scopeKey, now });
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(enabled),
    events: current.events
  };
  const persisted = writeStuckWordsState(nextState, { storage, scopeKey });
  if (!persisted) {
    return { ...current, persisted: false };
  }
  return { ...nextState, persisted: true };
}

export function clearStuckWords({ storage, scopeKey, now = Date.now() } = {}) {
  const current = loadStuckWordsState({ storage, scopeKey, now });
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(current.enabled),
    events: []
  };
  const persisted = writeStuckWordsState(nextState, { storage, scopeKey });
  if (!persisted) {
    return {
      cleared: false,
      persisted: false,
      reason: 'storage_error',
      state: current
    };
  }
  return { cleared: true, persisted: true, state: nextState };
}
