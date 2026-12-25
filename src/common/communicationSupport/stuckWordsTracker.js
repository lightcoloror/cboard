import {
  getCommunicationStoragePort,
  getCommunicationStorageScopeKey
} from './localData';

export const STUCK_WORDS_STORAGE_KEY = 'tuyujia_stuck_words_v1';
export const STUCK_WORDS_SCHEMA_VERSION = 2;
export const STUCK_WORDS_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_STORED_EVENTS = 500;
export const MAX_STORED_RESOLUTIONS = 100;
export const MAX_RESOLUTION_REF_ID_LENGTH = 80;
export const TOP_LIMIT = 5;
export const MAX_STUCK_WORD_LENGTH = 24;
export const VALID_STUCK_WORD_SOURCES = Object.freeze([
  'clarify_mark',
  'missing_picture'
]);

export const STUCK_WORD_REASONS = Object.freeze([
  'missing_asset',
  'hard_to_find',
  'ambiguous_picture',
  'unclear_meaning'
]);

export const STUCK_WORD_REASON_LABELS = Object.freeze({
  missing_asset: '缺图',
  hard_to_find: '找不到已有图',
  ambiguous_picture: '图片混淆',
  unclear_meaning: '句意不清'
});

export const STUCK_WORD_RESOLUTION_ACTIONS = Object.freeze([
  'add_personal_photo',
  'replace_primary_image',
  'save_confirmed_explanation',
  'pin_shortcut_entry'
]);

export const STUCK_WORD_ACTION_LABELS = Object.freeze({
  add_personal_photo: '补个人图',
  replace_primary_image: '换个人主图',
  save_confirmed_explanation: '存已确认解释',
  pin_shortcut_entry: '设快捷入口'
});

export const VALID_RESOLUTION_ACTORS = Object.freeze([
  'patient',
  'approved_partner'
]);

export const VALID_RESOLUTION_STATUSES = Object.freeze(['active', 'reverted']);

export const STUCK_WORDS_MEDICAL_DISCLAIMER =
  '本机记录仅用于帮 TA 补图或换个更好懂的说法，不代表诊断或好转/恶化判断。';

const FUTURE_CLOCK_SKEW_MS = 60 * 1000;
const LETTER_CHARACTER_RE = /[\u3400-\u9fff\uf900-\ufaffa-zA-Z\u00c0-\u024f\u0400-\u04ff]/u;
const SEVEN_CONSECUTIVE_DIGITS_RE = /\d{7,}/;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;

function createDefaultState(enabled = true) {
  return {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(enabled),
    events: [],
    resolutions: []
  };
}

export function resolveStoragePort(storage) {
  if (storage !== undefined) return storage;
  try {
    return getCommunicationStoragePort();
  } catch (_) {
    try {
      return typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : null;
    } catch (__) {
      return null;
    }
  }
}

function resolveDefaultScopeKey() {
  try {
    return getCommunicationStorageScopeKey() || 'local';
  } catch (_) {
    return 'local';
  }
}

export function resolveStuckWordsScopeKey({ scopeKey, identity } = {}) {
  if (typeof scopeKey === 'string' && scopeKey.trim()) {
    return scopeKey.trim();
  }
  const patientId =
    identity && typeof identity.patientId === 'string'
      ? identity.patientId.trim()
      : '';
  const workspaceId =
    identity && typeof identity.workspaceId === 'string'
      ? identity.workspaceId.trim()
      : '';
  if (patientId || workspaceId) {
    return `${workspaceId || 'local'}:${patientId || 'local'}`;
  }
  return undefined;
}

function readPortScopeKey(storage) {
  if (!storage || typeof storage.getScopeKey !== 'function') {
    return '';
  }
  try {
    const value = storage.getScopeKey();
    return typeof value === 'string' ? value.trim() : '';
  } catch (_) {
    return '';
  }
}

function matchesPortIdentity(portScope, identity) {
  if (!portScope || !identity || typeof identity !== 'object') return false;
  const workspaceId =
    typeof identity.workspaceId === 'string'
      ? identity.workspaceId.trim()
      : '';
  const patientId =
    typeof identity.patientId === 'string' ? identity.patientId.trim() : '';
  if (!workspaceId && !patientId) return false;
  const suffix = `:${encodeURIComponent(
    workspaceId || 'unselected'
  )}:${encodeURIComponent(patientId || 'unselected')}:`;
  return portScope.endsWith(suffix);
}

export function buildScopedStorageKey(baseKey, scopeKey, storage, identity) {
  const portScope = readPortScopeKey(storage);
  const hasActivePortScope = Boolean(portScope && portScope !== 'local');
  const explicitScope = resolveStuckWordsScopeKey({ scopeKey, identity });

  // Care scoped storage ports already prepend "communication-v2:<acc>:<fam>:<prof>:".
  // Avoid stacking a second "communication-v2:" prefix when writing through them.
  if (hasActivePortScope) {
    if (
      explicitScope === undefined ||
      explicitScope === portScope ||
      explicitScope === portScope.replace(/:$/, '') ||
      (typeof explicitScope === 'string' &&
        explicitScope.startsWith('communication-v2:')) ||
      (scopeKey === undefined && matchesPortIdentity(portScope, identity))
    ) {
      return baseKey;
    }
    return `scope:${encodeURIComponent(explicitScope)}:${baseKey}`;
  }

  const effectiveScope =
    explicitScope !== undefined ? explicitScope : resolveDefaultScopeKey();
  if (!effectiveScope || effectiveScope === 'local') {
    return baseKey;
  }
  if (effectiveScope.endsWith(':')) {
    return `${effectiveScope}${baseKey}`;
  }
  return `communication-v2:${encodeURIComponent(effectiveScope)}:${baseKey}`;
}

export function getStuckWordsScopedKey(scopeKey, storage, identity) {
  return buildScopedStorageKey(
    STUCK_WORDS_STORAGE_KEY,
    scopeKey,
    storage,
    identity
  );
}

export function isValidStuckWordReason(reason) {
  return typeof reason === 'string' && STUCK_WORD_REASONS.includes(reason);
}

function normalizeReasonOrNull(reason) {
  if (reason === undefined || reason === null || reason === '') return null;
  return isValidStuckWordReason(reason) ? reason : null;
}

function sanitizeRefId(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned) return '';
  if (Array.from(cleaned).length > MAX_RESOLUTION_REF_ID_LENGTH) return '';
  if (SEVEN_CONSECUTIVE_DIGITS_RE.test(cleaned)) return '';
  return cleaned;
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
    valid.push({
      word,
      source: entry.source,
      ts,
      reason: normalizeReasonOrNull(entry.reason)
    });
  }

  if (valid.length <= MAX_STORED_EVENTS) return valid;
  return valid
    .slice()
    .sort((a, b) => a.ts - b.ts)
    .slice(-MAX_STORED_EVENTS);
}

export function normalizeStuckWordResolutions(resolutions) {
  if (!Array.isArray(resolutions)) return [];
  const valid = [];
  for (let i = 0; i < resolutions.length; i += 1) {
    const entry = resolutions[i];
    if (!entry || typeof entry !== 'object') continue;
    const word = sanitizeStuckWord(entry.word);
    if (!word) continue;
    if (!STUCK_WORD_RESOLUTION_ACTIONS.includes(entry.action)) continue;
    const refId = sanitizeRefId(entry.refId);
    if (!refId) continue;
    const actor = VALID_RESOLUTION_ACTORS.includes(entry.actor)
      ? entry.actor
      : 'approved_partner';
    const createdAt = Number.isFinite(entry.createdAt) ? entry.createdAt : 0;
    const status = VALID_RESOLUTION_STATUSES.includes(entry.status)
      ? entry.status
      : 'active';
    valid.push({
      word,
      reason: normalizeReasonOrNull(entry.reason),
      action: entry.action,
      refId,
      actor,
      createdAt,
      status
    });
  }
  if (valid.length <= MAX_STORED_RESOLUTIONS) return valid;
  return valid
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-MAX_STORED_RESOLUTIONS);
}

function writeStuckWordsState(state, { storage, scopeKey, identity } = {}) {
  const port = resolveStoragePort(storage);
  if (!port || typeof port.setItem !== 'function') return false;
  const key = getStuckWordsScopedKey(scopeKey, port, identity);
  const payload = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(state.enabled),
    events: Array.isArray(state.events)
      ? state.events.map(item => ({
          word: item.word,
          source: item.source,
          ts: item.ts,
          reason: normalizeReasonOrNull(item.reason)
        }))
      : [],
    resolutions: normalizeStuckWordResolutions(state.resolutions)
  };
  try {
    const result = port.setItem(key, JSON.stringify(payload));
    if (result === false) return false;
    return true;
  } catch (_) {
    return false;
  }
}

export function loadStuckWordsState({
  storage,
  scopeKey,
  identity,
  now = Date.now()
} = {}) {
  const port = resolveStoragePort(storage);
  if (!port || typeof port.getItem !== 'function') {
    return createDefaultState(true);
  }
  const key = getStuckWordsScopedKey(scopeKey, port, identity);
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
    const resolutions = normalizeStuckWordResolutions(parsed.resolutions);
    const nextState = {
      schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
      enabled,
      events: pruned,
      resolutions
    };
    if (
      Array.isArray(parsed.events) &&
      parsed.events.length !== pruned.length
    ) {
      writeStuckWordsState(nextState, { storage: port, scopeKey, identity });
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
    identity: params.identity,
    now: referenceNow
  });

  if (state.enabled !== true) {
    return { recorded: false, persisted: false, reason: 'disabled', state };
  }

  if (!VALID_STUCK_WORD_SOURCES.includes(params.source)) {
    return { recorded: false, persisted: false, reason: 'filtered', state };
  }

  if (
    params.reason !== undefined &&
    params.reason !== null &&
    params.reason !== '' &&
    !isValidStuckWordReason(params.reason)
  ) {
    return {
      recorded: false,
      persisted: false,
      reason: 'invalid_reason',
      state
    };
  }

  const sanitizedWord = sanitizeStuckWord(params.word, {
    blockedWords: params.blockedWords
  });
  if (!sanitizedWord) {
    return { recorded: false, persisted: false, reason: 'filtered', state };
  }

  const eventReason = normalizeReasonOrNull(params.reason);
  const nextEvents = pruneStuckWordEvents(
    [
      ...state.events,
      {
        word: sanitizedWord,
        source: params.source,
        ts: referenceNow,
        reason: eventReason
      }
    ],
    referenceNow
  );
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: true,
    events: nextEvents,
    resolutions: state.resolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage: params.storage,
    scopeKey: params.scopeKey,
    identity: params.identity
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
    reason: eventReason,
    state: nextState
  };
}

export function setStuckWordReason(
  wordOrOptions,
  maybeReason,
  maybeOptions = {}
) {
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
          reason: maybeReason
        };

  const referenceNow = Number.isFinite(params.now) ? params.now : Date.now();
  const state = loadStuckWordsState({
    storage: params.storage,
    scopeKey: params.scopeKey,
    identity: params.identity,
    now: referenceNow
  });

  if (
    params.reason !== null &&
    params.reason !== '' &&
    !isValidStuckWordReason(params.reason)
  ) {
    return {
      updated: false,
      persisted: false,
      reason: 'invalid_reason',
      state
    };
  }

  const sanitizedWord = sanitizeStuckWord(params.word);
  if (!sanitizedWord) {
    return {
      updated: false,
      persisted: false,
      reason: 'filtered',
      state
    };
  }

  const targetReason = normalizeReasonOrNull(params.reason);
  let matched = 0;
  const nextEvents = state.events.map(event => {
    if (event.word !== sanitizedWord) return event;
    matched += 1;
    return { ...event, reason: targetReason };
  });

  if (matched === 0) {
    return {
      updated: false,
      persisted: false,
      reason: 'not_found',
      state
    };
  }

  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(state.enabled),
    events: nextEvents,
    resolutions: state.resolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage: params.storage,
    scopeKey: params.scopeKey,
    identity: params.identity
  });
  if (!persisted) {
    return {
      updated: false,
      persisted: false,
      reason: 'storage_error',
      state
    };
  }
  return {
    updated: true,
    persisted: true,
    word: sanitizedWord,
    assignedReason: targetReason,
    matchedCount: matched,
    state: nextState
  };
}

export function recordStuckWordResolution({
  word,
  reason = null,
  action,
  refId,
  actor = 'approved_partner',
  confirmationStatus,
  storage,
  scopeKey,
  identity,
  now = Date.now()
} = {}) {
  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const state = loadStuckWordsState({
    storage,
    scopeKey,
    identity,
    now: referenceNow
  });

  const sanitizedWord = sanitizeStuckWord(word);
  if (!sanitizedWord) {
    return { recorded: false, persisted: false, reason: 'filtered', state };
  }

  if (!STUCK_WORD_RESOLUTION_ACTIONS.includes(action)) {
    return {
      recorded: false,
      persisted: false,
      reason: 'invalid_action',
      state
    };
  }

  if (
    reason !== undefined &&
    reason !== null &&
    reason !== '' &&
    !isValidStuckWordReason(reason)
  ) {
    return {
      recorded: false,
      persisted: false,
      reason: 'invalid_reason',
      state
    };
  }

  if (
    action === 'save_confirmed_explanation' &&
    confirmationStatus !== 'explicitly_confirmed'
  ) {
    return {
      recorded: false,
      persisted: false,
      reason: 'unconfirmed_explanation',
      state
    };
  }

  if (!VALID_RESOLUTION_ACTORS.includes(actor)) {
    return {
      recorded: false,
      persisted: false,
      reason: 'invalid_actor',
      state
    };
  }

  const cleanedRefId = sanitizeRefId(refId);
  if (!cleanedRefId) {
    return {
      recorded: false,
      persisted: false,
      reason: 'invalid_ref',
      state
    };
  }

  const resolution = {
    word: sanitizedWord,
    reason: normalizeReasonOrNull(reason),
    action,
    refId: cleanedRefId,
    actor,
    createdAt: referenceNow,
    status: 'active'
  };

  const nextResolutions = normalizeStuckWordResolutions([
    ...state.resolutions,
    resolution
  ]);
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(state.enabled),
    events: state.events,
    resolutions: nextResolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage,
    scopeKey,
    identity
  });
  if (!persisted) {
    return {
      recorded: false,
      persisted: false,
      reason: 'storage_error',
      state
    };
  }
  return {
    recorded: true,
    persisted: true,
    resolution,
    state: nextState
  };
}

export function revertStuckWordResolution({
  word,
  action,
  refId,
  storage,
  scopeKey,
  identity,
  now = Date.now()
} = {}) {
  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const state = loadStuckWordsState({
    storage,
    scopeKey,
    identity,
    now: referenceNow
  });
  const sanitizedWord = word ? sanitizeStuckWord(word) : '';
  const cleanedRefId = refId ? sanitizeRefId(refId) : '';

  let changed = false;
  const nextResolutions = state.resolutions.map(entry => {
    if (entry.status !== 'active') return entry;
    const matchWord = !sanitizedWord || entry.word === sanitizedWord;
    const matchAction = !action || entry.action === action;
    const matchRef = !cleanedRefId || entry.refId === cleanedRefId;
    if (matchWord && matchAction && matchRef) {
      changed = true;
      return { ...entry, status: 'reverted' };
    }
    return entry;
  });

  if (!changed) {
    return { reverted: false, persisted: false, reason: 'not_found', state };
  }

  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(state.enabled),
    events: state.events,
    resolutions: nextResolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage,
    scopeKey,
    identity
  });
  if (!persisted) {
    return {
      reverted: false,
      persisted: false,
      reason: 'storage_error',
      state
    };
  }
  return { reverted: true, persisted: true, state: nextState };
}

export function getStuckWordReasonMap(stateOrOptions, maybeOptions = {}) {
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
      identity: options.identity,
      now: Number.isFinite(options.now) ? options.now : Date.now()
    });
  }

  const referenceNow = Number.isFinite(options.now) ? options.now : Date.now();
  const activeEvents = pruneStuckWordEvents(
    Array.isArray(state) ? state : state.events,
    referenceNow
  );
  const map = new Map();
  const latestTs = new Map();

  activeEvents.forEach(event => {
    const prevTs = latestTs.has(event.word) ? latestTs.get(event.word) : -1;
    if (!map.has(event.word)) {
      map.set(event.word, event.reason || null);
      latestTs.set(event.word, event.ts);
      return;
    }
    if (event.reason && (event.ts >= prevTs || !map.get(event.word))) {
      map.set(event.word, event.reason);
      latestTs.set(event.word, event.ts);
    }
  });
  return map;
}

export function getStuckWordReasonCounts(state, { now = Date.now() } = {}) {
  const counts = {
    missing_asset: 0,
    hard_to_find: 0,
    ambiguous_picture: 0,
    unclear_meaning: 0,
    unannotated: 0
  };
  const reasonMap = getStuckWordReasonMap(state, { now });
  reasonMap.forEach(reason => {
    if (isValidStuckWordReason(reason)) {
      counts[reason] += 1;
    } else {
      counts.unannotated += 1;
    }
  });
  return counts;
}

export function getActiveStuckWordResolutions(state, { word } = {}) {
  const list = normalizeStuckWordResolutions(
    state && Array.isArray(state.resolutions) ? state.resolutions : []
  ).filter(item => item.status === 'active');
  if (!word) return list;
  const cleaned = sanitizeStuckWord(word);
  return cleaned ? list.filter(item => item.word === cleaned) : [];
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
      identity: options.identity,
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

  const filterReason = isValidStuckWordReason(options.reason)
    ? options.reason
    : null;
  const rawEvents = Array.isArray(state) ? state : state.events;
  const prunedEvents = pruneStuckWordEvents(rawEvents, referenceNow);
  const reasonMap = filterReason
    ? getStuckWordReasonMap(prunedEvents, { now: referenceNow })
    : null;
  const activeEvents = filterReason
    ? prunedEvents.filter(event => reasonMap.get(event.word) === filterReason)
    : prunedEvents;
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
  { storage, scopeKey, identity, now = Date.now() } = {}
) {
  const current = loadStuckWordsState({ storage, scopeKey, identity, now });
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(enabled),
    events: current.events,
    resolutions: current.resolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage,
    scopeKey,
    identity
  });
  if (!persisted) {
    return { ...current, persisted: false };
  }
  return { ...nextState, persisted: true };
}

export function clearStuckWords({
  storage,
  scopeKey,
  identity,
  now = Date.now(),
  includeResolutions = false
} = {}) {
  const current = loadStuckWordsState({ storage, scopeKey, identity, now });
  const nextState = {
    schemaVersion: STUCK_WORDS_SCHEMA_VERSION,
    enabled: Boolean(current.enabled),
    events: [],
    resolutions: includeResolutions ? [] : current.resolutions
  };
  const persisted = writeStuckWordsState(nextState, {
    storage,
    scopeKey,
    identity
  });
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
