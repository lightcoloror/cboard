import {
  DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT,
  PERSONAL_IMAGE_PREFERENCE_SCOPE,
  getPersonalImagePreferencesForIdentity,
  normalizePersonalImagePreferences,
  upsertPersonalImagePreference
} from './personalImagePreferences';
import { createDevicePrivatePictogramAttribution } from './pictogramAttribution';
import {
  buildScopedStorageKey,
  isValidStuckWordReason,
  recordStuckWordResolution,
  resolveStoragePort,
  sanitizeStuckWord
} from './stuckWordsTracker';

export const PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY =
  'cboard_communication_personal_image_preferences';
export const CONFIRMED_EXPLANATIONS_STORAGE_KEY =
  'tuyujia_confirmed_explanations_v1';
export const STUCK_WORD_SHORTCUTS_STORAGE_KEY =
  'tuyujia_stuck_word_shortcuts_v1';

export const MAX_CONFIRMED_EXPLANATIONS = 100;
export const MAX_CONFIRMED_EXPLANATION_LENGTH = 120;
export const MAX_SHORTCUT_ENTRIES = 50;

const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/g;
const HAS_CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const SAFE_DATA_IMAGE_URL_RE = /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_LOCAL_IMAGE_PATH_RE = /^\/(?!\/)[A-Za-z0-9._\-/]+\.(?:png|jpe?g|gif|webp|svg)$/i;

export function isSafeLocalPersonalImageUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || HAS_CONTROL_CHARS_RE.test(trimmed)) return false;
  if (SAFE_DATA_IMAGE_URL_RE.test(trimmed)) return true;
  if (
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    trimmed.includes(':')
  ) {
    return false;
  }
  return SAFE_LOCAL_IMAGE_PATH_RE.test(trimmed);
}

function resolvePersonalImageStorageKey(scopeKey, port) {
  if (typeof scopeKey === 'string' && scopeKey.trim()) {
    return buildScopedStorageKey(
      PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY,
      scopeKey,
      port
    );
  }
  // Match repository.js: keep the bare key and let the storage port apply Care
  // scope prefixing while identity isolation lives inside each preference entry.
  return PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY;
}

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function sanitizeShortText(raw, maxLength) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (Array.from(cleaned).length > maxLength) return '';
  return cleaned;
}

function createDeterministicRefId(prefix, seed, timestamp) {
  let hash = 2166136261;
  const text = `${prefix}:${seed}:${timestamp}`;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}_${(hash >>> 0).toString(36)}`;
}

function writeJsonSafe(port, key, value) {
  if (!port || typeof port.setItem !== 'function') return false;
  try {
    const result = port.setItem(key, JSON.stringify(value));
    if (result === false) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function readRawSafe(port, key) {
  if (!port || typeof port.getItem !== 'function') {
    return { readable: false, raw: null };
  }
  try {
    return { readable: true, raw: port.getItem(key) };
  } catch (_) {
    return { readable: false, raw: null };
  }
}

function restoreRawSafe(port, key, snapshot) {
  if (!port || !snapshot || !snapshot.readable) return false;
  try {
    if (snapshot.raw === null || snapshot.raw === undefined) {
      if (typeof port.removeItem === 'function') {
        const result = port.removeItem(key);
        return result !== false;
      }
      if (typeof port.setItem === 'function') {
        const result = port.setItem(key, JSON.stringify([]));
        return result !== false;
      }
      return false;
    }
    if (typeof port.setItem !== 'function') return false;
    const result = port.setItem(key, snapshot.raw);
    return result !== false;
  } catch (_) {
    return false;
  }
}

function readJsonArraySafe(port, key) {
  if (!port || typeof port.getItem !== 'function') return [];
  try {
    const raw = port.getItem(key);
    if (!raw || typeof raw !== 'string') return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export function loadScopedPersonalImagePreferences({
  storage,
  scopeKey,
  identity
} = {}) {
  const port = resolveStoragePort(storage);
  const key = resolvePersonalImageStorageKey(scopeKey, port);
  const all = normalizePersonalImagePreferences(readJsonArraySafe(port, key));
  if (identity && identity.patientId && identity.workspaceId) {
    return getPersonalImagePreferencesForIdentity(all, identity);
  }
  return all;
}

export function saveStuckWordPersonalImage({
  mode = 'add_personal_photo',
  word,
  reason = null,
  tileId,
  boardId = '',
  labelSnapshot = '',
  image,
  identity,
  actor = 'approved_partner',
  preferences,
  onSavePreference,
  onRollbackPreference,
  storage,
  scopeKey,
  now = Date.now()
} = {}) {
  if (mode !== 'add_personal_photo' && mode !== 'replace_primary_image') {
    return { saved: false, persisted: false, reason: 'invalid_action' };
  }
  if (
    reason !== undefined &&
    reason !== null &&
    reason !== '' &&
    !isValidStuckWordReason(reason)
  ) {
    return { saved: false, persisted: false, reason: 'invalid_reason' };
  }

  const sanitizedWord = sanitizeStuckWord(word);
  if (!sanitizedWord) {
    return { saved: false, persisted: false, reason: 'filtered' };
  }

  const normalizedTileId = normalizeText(tileId);
  const normalizedBoardId = normalizeText(boardId);
  const normalizedImage = normalizeText(image);
  const normalizedLabel =
    sanitizeShortText(labelSnapshot, 40) || sanitizedWord;

  if (!normalizedTileId || !normalizedImage) {
    return { saved: false, persisted: false, reason: 'missing_fields' };
  }
  if (!isSafeLocalPersonalImageUrl(normalizedImage)) {
    return { saved: false, persisted: false, reason: 'invalid_image' };
  }

  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const entry = {
    tileId: normalizedTileId,
    boardId: normalizedBoardId,
    labelSnapshot: normalizedLabel,
    image: normalizedImage,
    scope: PERSONAL_IMAGE_PREFERENCE_SCOPE,
    pictogramAttribution: createDevicePrivatePictogramAttribution({
      boardId: normalizedBoardId,
      tileId: normalizedTileId,
      label: normalizedLabel
    })
  };

  let preferenceSaved = false;
  let nextPreferences = null;
  let rollbackPreference = null;
  const usedCallback = typeof onSavePreference === 'function';

  if (usedCallback) {
    const existingList = Array.isArray(preferences) ? preferences : [];
    const previousEntry =
      existingList.find(
        item =>
          item &&
          normalizeText(item.tileId) === normalizedTileId &&
          normalizeText(item.boardId) === normalizedBoardId
      ) || null;
    try {
      preferenceSaved = Boolean(
        onSavePreference(entry, { localOnly: true })
      );
    } catch (_) {
      preferenceSaved = false;
    }
    if (!preferenceSaved) {
      return { saved: false, persisted: false, reason: 'storage_error' };
    }
    rollbackPreference = () => {
      if (typeof onRollbackPreference === 'function') {
        try {
          return Boolean(
            onRollbackPreference({
              tileId: normalizedTileId,
              boardId: normalizedBoardId,
              previousEntry,
              localOnly: true
            })
          );
        } catch (_) {
          return false;
        }
      }
      if (previousEntry) {
        try {
          return Boolean(onSavePreference(previousEntry, { localOnly: true }));
        } catch (_) {
          return false;
        }
      }
      return false;
    };
  } else {
    const patientId = normalizeText(identity && identity.patientId);
    const workspaceId = normalizeText(identity && identity.workspaceId);
    if (!patientId || !workspaceId) {
      return { saved: false, persisted: false, reason: 'missing_identity' };
    }
    const port = resolveStoragePort(storage);
    const prefKey = resolvePersonalImageStorageKey(scopeKey, port);
    const rawBefore = readRawSafe(port, prefKey);
    const storedPreferences = readJsonArraySafe(port, prefKey);
    const basePreferences =
      storedPreferences.length > 0
        ? storedPreferences
        : Array.isArray(preferences)
        ? preferences
        : [];
    try {
      nextPreferences = upsertPersonalImagePreference(basePreferences, entry, {
        identity: { patientId, workspaceId },
        now: () => referenceNow
      }).slice(0, DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT);
    } catch (_) {
      return { saved: false, persisted: false, reason: 'missing_fields' };
    }
    preferenceSaved = writeJsonSafe(port, prefKey, nextPreferences);
    if (!preferenceSaved) {
      return { saved: false, persisted: false, reason: 'storage_error' };
    }
    rollbackPreference = () => restoreRawSafe(port, prefKey, rawBefore);
  }

  const refId = createDeterministicRefId(
    'pref',
    `${normalizedBoardId}:${normalizedTileId}:${mode}`,
    referenceNow
  );
  const resResult = recordStuckWordResolution({
    word: sanitizedWord,
    reason,
    action: mode,
    refId,
    actor,
    storage,
    scopeKey,
    identity,
    now: referenceNow
  });
  if (!resResult.persisted) {
    const rolledBack = rollbackPreference ? rollbackPreference() : false;
    return {
      saved: false,
      persisted: false,
      reason: resResult.reason || 'storage_error',
      rolledBack,
      imageSaved: !rolledBack && preferenceSaved,
      refId
    };
  }
  return {
    saved: true,
    persisted: true,
    refId,
    preference: entry,
    preferences: nextPreferences,
    resolution: resResult.resolution,
    state: resResult.state
  };
}

export function loadConfirmedExplanations({
  storage,
  scopeKey,
  identity
} = {}) {
  const port = resolveStoragePort(storage);
  const key = buildScopedStorageKey(
    CONFIRMED_EXPLANATIONS_STORAGE_KEY,
    scopeKey,
    port,
    identity
  );
  return readJsonArraySafe(port, key).filter(
    item =>
      item &&
      typeof item === 'object' &&
      item.confirmationStatus === 'explicitly_confirmed' &&
      typeof item.id === 'string' &&
      typeof item.text === 'string'
  );
}

export function saveConfirmedExplanation({
  word,
  reason = null,
  explanation,
  confirmationStatus,
  tileId = '',
  boardId = '',
  actor = 'patient',
  storage,
  scopeKey,
  identity,
  now = Date.now()
} = {}) {
  // Hard gate: never persist unconfirmed guesses or timeouts as confirmed explanations.
  if (confirmationStatus !== 'explicitly_confirmed') {
    return {
      saved: false,
      persisted: false,
      reason: 'unconfirmed_explanation'
    };
  }
  if (
    reason !== undefined &&
    reason !== null &&
    reason !== '' &&
    !isValidStuckWordReason(reason)
  ) {
    return { saved: false, persisted: false, reason: 'invalid_reason' };
  }

  const sanitizedWord = sanitizeStuckWord(word);
  if (!sanitizedWord) {
    return { saved: false, persisted: false, reason: 'filtered' };
  }

  const cleanedText = sanitizeShortText(
    explanation,
    MAX_CONFIRMED_EXPLANATION_LENGTH
  );
  if (!cleanedText) {
    return { saved: false, persisted: false, reason: 'invalid_explanation' };
  }

  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const refId = createDeterministicRefId(
    'exp',
    `${sanitizedWord}:${cleanedText}`,
    referenceNow
  );
  const record = {
    id: refId,
    word: sanitizedWord,
    tileId: normalizeText(tileId),
    boardId: normalizeText(boardId),
    text: cleanedText,
    confirmationStatus: 'explicitly_confirmed',
    actor: actor === 'approved_partner' ? 'approved_partner' : 'patient',
    createdAt: referenceNow
  };

  const port = resolveStoragePort(storage);
  const key = buildScopedStorageKey(
    CONFIRMED_EXPLANATIONS_STORAGE_KEY,
    scopeKey,
    port,
    identity
  );
  const rawBefore = readRawSafe(port, key);
  const existing = loadConfirmedExplanations({ storage: port, scopeKey, identity });
  const nextList = [...existing.filter(item => item.id !== refId), record].slice(
    -MAX_CONFIRMED_EXPLANATIONS
  );

  if (!writeJsonSafe(port, key, nextList)) {
    return { saved: false, persisted: false, reason: 'storage_error' };
  }

  const resResult = recordStuckWordResolution({
    word: sanitizedWord,
    reason,
    action: 'save_confirmed_explanation',
    refId,
    actor: record.actor,
    confirmationStatus: 'explicitly_confirmed',
    storage: port,
    scopeKey,
    identity,
    now: referenceNow
  });
  if (!resResult.persisted) {
    const rolledBack = restoreRawSafe(port, key, rawBefore);
    return {
      saved: false,
      persisted: false,
      reason: resResult.reason || 'storage_error',
      rolledBack,
      refId
    };
  }
  return {
    saved: true,
    persisted: true,
    refId,
    record,
    resolution: resResult.resolution,
    state: resResult.state
  };
}

export function loadShortcutEntries({ storage, scopeKey, identity } = {}) {
  const port = resolveStoragePort(storage);
  const key = buildScopedStorageKey(
    STUCK_WORD_SHORTCUTS_STORAGE_KEY,
    scopeKey,
    port,
    identity
  );
  return readJsonArraySafe(port, key).filter(
    item =>
      item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.tileId === 'string' &&
      item.tileId.trim()
  );
}

// Appends a reference to an independent shortcut list; never reorders or edits any board/tiles.
export function pinShortcutEntry({
  word,
  reason = null,
  tileId,
  boardId = '',
  label = '',
  actor = 'approved_partner',
  storage,
  scopeKey,
  identity,
  now = Date.now()
} = {}) {
  if (
    reason !== undefined &&
    reason !== null &&
    reason !== '' &&
    !isValidStuckWordReason(reason)
  ) {
    return { pinned: false, persisted: false, reason: 'invalid_reason' };
  }

  const sanitizedWord = sanitizeStuckWord(word);
  if (!sanitizedWord) {
    return { pinned: false, persisted: false, reason: 'filtered' };
  }

  const normalizedTileId = normalizeText(tileId);
  const normalizedBoardId = normalizeText(boardId);
  if (!normalizedTileId) {
    return { pinned: false, persisted: false, reason: 'missing_fields' };
  }

  const normalizedLabel = sanitizeShortText(label, 40) || sanitizedWord;
  const referenceNow = Number.isFinite(now) ? now : Date.now();
  const entryKey = `${normalizedBoardId}:${normalizedTileId}`;

  const port = resolveStoragePort(storage);
  const key = buildScopedStorageKey(
    STUCK_WORD_SHORTCUTS_STORAGE_KEY,
    scopeKey,
    port,
    identity
  );
  const rawBefore = readRawSafe(port, key);
  const existing = loadShortcutEntries({ storage: port, scopeKey, identity });
  const duplicate = existing.find(
    item => `${normalizeText(item.boardId)}:${normalizeText(item.tileId)}` === entryKey
  );

  let entry;
  let nextList;
  if (duplicate) {
    entry = duplicate;
    nextList = existing;
  } else {
    const refId = createDeterministicRefId('sc', entryKey, referenceNow);
    entry = {
      id: refId,
      tileId: normalizedTileId,
      boardId: normalizedBoardId,
      label: normalizedLabel,
      pinnedAt: referenceNow
    };
    nextList = [...existing, entry].slice(-MAX_SHORTCUT_ENTRIES);
    if (!writeJsonSafe(port, key, nextList)) {
      return { pinned: false, persisted: false, reason: 'storage_error' };
    }
  }

  const resResult = recordStuckWordResolution({
    word: sanitizedWord,
    reason,
    action: 'pin_shortcut_entry',
    refId: entry.id,
    actor,
    storage: port,
    scopeKey,
    identity,
    now: referenceNow
  });
  if (!resResult.persisted) {
    const rolledBack = duplicate
      ? true
      : restoreRawSafe(port, key, rawBefore);
    return {
      pinned: false,
      persisted: false,
      reason: resResult.reason || 'storage_error',
      rolledBack,
      refId: entry.id,
      entry
    };
  }
  return {
    pinned: true,
    persisted: true,
    duplicate: Boolean(duplicate),
    refId: entry.id,
    entry,
    shortcuts: nextList,
    resolution: resResult.resolution,
    state: resResult.state
  };
}
