import { boardPreferenceStorage } from '../../demoMode';
import { getPersonalImagePreferencesForIdentity } from './personalImagePreferences';

function getCommunicationStorageScopeKey() {
  try {
    const localDataModule = require('./localData');
    return typeof localDataModule?.getCommunicationStorageScopeKey ===
      'function'
      ? localDataModule.getCommunicationStorageScopeKey()
      : 'local';
  } catch (_) {
    return 'local';
  }
}

export const COMM_METHOD_PREFS_STORAGE_PREFIX = 'tuyujia-comm-method-prefs:';
export const COMM_METHOD_ACTIVE_PROFILE_PREFIX =
  'tuyujia-comm-method-active-profile:';
export const COMM_METHOD_PROFILES_INDEX_PREFIX =
  'tuyujia-comm-method-profiles:';
export const COMM_METHOD_SCANNER_OWNER_PREFIX =
  'tuyujia-comm-method-scanner-owner:';

export const COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT =
  'tuyujia-comm-method-preferences-changed';

export const DEFAULT_COMMUNICATION_METHOD_PROFILE_ID = 'default';
export const COMMUNICATION_INPUT_MODES = Object.freeze(['direct', 'scan']);
export const FEWER_CANDIDATES_LIMIT = 2;

export const MEDICAL_SUBTYPE_GUARD_MESSAGE =
  '只记录好用的沟通办法，请勿填写医学分型或诊断标签';

// Product redline: NEVER label or categorize people by medical subtypes or diagnostic labels.
export const FORBIDDEN_MEDICAL_SUBTYPE_RE = /(?:运动性失语|感觉性失语|混合性失语|完全性失语|全失语|传导性失语|命名性失语|经皮质|皮质下失语|失语分型|医学分型|临床分型|诊断标签|确诊|重度失语|中度失语|轻度失语|患者分型|病理分型|Broca|Wernicke|global\s*aphasia|anomic\s*aphasia|conduction\s*aphasia)/i;

export const BUILTIN_COMMUNICATION_METHOD_PROFILES = Object.freeze([
  Object.freeze({ id: 'default', label: '默认档案' }),
  Object.freeze({ id: 'profile-a', label: '档案 A' }),
  Object.freeze({ id: 'profile-b', label: '档案 B' })
]);

const BUILTIN_PROFILE_MAP = new Map(
  BUILTIN_COMMUNICATION_METHOD_PROFILES.map(item => [item.id, item.label])
);

export const DEFAULT_COMMUNICATION_METHOD_PREFERENCES = Object.freeze({
  schemaVersion: 1,
  preferRealPhotos: false,
  shortPhraseSegmentation: false,
  fewerCandidates: false,
  inputMode: 'direct'
});

export const COMMUNICATION_METHOD_OPTION_COPY = Object.freeze({
  preferRealPhotos: Object.freeze({
    id: 'prefer-real-photos',
    key: 'preferRealPhotos',
    iconKind: 'home',
    tone: 'green',
    title: '优先看已保存的实拍照片',
    subtitle: '本机存过家里拍的照片时优先展示，熟悉图卡顺序和位置完全不变',
    passportTitle: '看熟悉的实拍照片更容易认出',
    passportSubtitle: '有家里拍过的照片时，请优先指照片给我看',
    spokenText: '看平时熟悉的真实照片，我更容易认出来。'
  }),
  shortPhraseSegmentation: Object.freeze({
    id: 'short-phrase-segmentation',
    key: 'shortPhraseSegmentation',
    iconKind: 'pagedSentence',
    tone: 'peach',
    title: '长句子分成短句看',
    subtitle: '长句和对方说的话按短句分段展示，一句一句慢慢看',
    passportTitle: '长句子请分成短句说',
    passportSubtitle: '一句一句分开讲，我更容易听清和看明白',
    spokenText: '对我说话请分成短句，一句一句慢慢来。'
  }),
  fewerCandidates: Object.freeze({
    id: 'fewer-candidates',
    key: 'fewerCandidates',
    iconKind: 'singleCard',
    tone: 'lavender',
    title: '减少候选句数量（最多 2 句）',
    subtitle: '整理成句时只露最贴近的 2 句，降低看屏挑选负担，随时可换一批',
    passportTitle: '每次只给我看两三个选项',
    passportSubtitle: '一次看的选项少一点，我更容易看清和指认',
    spokenText: '每次请只给我看两三个选项，不要一次列太多。'
  }),
  inputModeDirect: Object.freeze({
    id: 'input-mode-direct',
    value: 'direct',
    iconKind: 'passportPointCard',
    tone: 'pink',
    title: '手指直接指认',
    subtitle: '自己看准图卡直接点按，不开启自动轮流高亮'
  }),
  inputModeScan: Object.freeze({
    id: 'input-mode-scan',
    value: 'scan',
    iconKind: 'play',
    tone: 'yellow',
    title: '开关自动扫描',
    subtitle: '高亮框按原位置轮流走，配按键选图，主屏随时可急停，不挪动图卡位置',
    passportTitle: '我用开关扫描选图，请等高亮框走到那张卡',
    passportSubtitle: '图卡仍在熟悉位置，请给我一点时间按开关确认',
    spokenText: '我正在用开关扫描选图，请等高亮框走到那张卡。'
  })
});

// WeakMap isolates write-failure session fallback strictly to the failing storage object.
const degradedStateByStorage = new WeakMap();
const nullStorageDegradedMap = new Map();

function getDegradedMap(store) {
  if (!store || typeof store !== 'object') {
    return nullStorageDegradedMap;
  }
  let map = degradedStateByStorage.get(store);
  if (!map) {
    map = new Map();
    degradedStateByStorage.set(store, map);
  }
  return map;
}

function resolveBrowserStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return typeof window !== 'undefined' ? boardPreferenceStorage() : null;
  } catch (_) {
    return null;
  }
}

function resolveSafeScopeKey(scopeKey) {
  if (typeof scopeKey === 'string' && scopeKey.trim()) {
    return scopeKey.trim();
  }
  try {
    const resolved = getCommunicationStorageScopeKey();
    return String(resolved || 'local').trim() || 'local';
  } catch (_) {
    return 'local';
  }
}

export function containsMedicalSubtypeLabel(text) {
  return FORBIDDEN_MEDICAL_SUBTYPE_RE.test(String(text || '').trim());
}

export function normalizeCommunicationMethodProfileId(profileId) {
  const raw = String(profileId === undefined || profileId === null ? '' : profileId).trim();
  if (!raw || containsMedicalSubtypeLabel(raw)) {
    return DEFAULT_COMMUNICATION_METHOD_PROFILE_ID;
  }
  const sanitized = raw
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return sanitized || DEFAULT_COMMUNICATION_METHOD_PROFILE_ID;
}

export function normalizeCommunicationMethodProfileLabel(label, fallbackId) {
  const safeId = normalizeCommunicationMethodProfileId(fallbackId);
  const clean = String(label === undefined || label === null ? '' : label)
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || containsMedicalSubtypeLabel(clean)) {
    return BUILTIN_PROFILE_MAP.get(safeId) || `档案 ${safeId}`;
  }
  return Array.from(clean).slice(0, 20).join('');
}

export function getCommunicationMethodActiveProfileStorageKey(scopeKey) {
  return `${COMM_METHOD_ACTIVE_PROFILE_PREFIX}${resolveSafeScopeKey(scopeKey)}`;
}

export function getCommunicationMethodProfilesIndexStorageKey(scopeKey) {
  return `${COMM_METHOD_PROFILES_INDEX_PREFIX}${resolveSafeScopeKey(scopeKey)}`;
}

export function getCommunicationMethodPrefsStorageKey(scopeKey, profileId) {
  const safeScope = resolveSafeScopeKey(scopeKey);
  const safeProfile = normalizeCommunicationMethodProfileId(profileId);
  return `${COMM_METHOD_PREFS_STORAGE_PREFIX}${safeScope}:${safeProfile}`;
}

function readStorageRaw(store, key) {
  const degradedMap = getDegradedMap(store);
  if (degradedMap.has(key)) {
    return degradedMap.get(key);
  }
  if (!store || typeof store.getItem !== 'function') {
    return null;
  }
  try {
    return store.getItem(key);
  } catch (_) {
    return null;
  }
}

function writeStorageRaw(store, key, value) {
  const degradedMap = getDegradedMap(store);
  if (!store || typeof store.setItem !== 'function') {
    degradedMap.set(key, value);
    return false;
  }
  try {
    store.setItem(key, value);
    degradedMap.delete(key);
    return true;
  } catch (_) {
    degradedMap.set(key, value);
    return false;
  }
}

export function getCommunicationMethodScannerOwnerStorageKey(scopeKey) {
  const safeScope = resolveSafeScopeKey(scopeKey);
  return `${COMM_METHOD_SCANNER_OWNER_PREFIX}${safeScope}`;
}

export function isCommunicationMethodScannerOwner({
  storage,
  scopeKey
} = {}) {
  const store = resolveBrowserStorage(storage);
  return (
    readStorageRaw(
      store,
      getCommunicationMethodScannerOwnerStorageKey(scopeKey)
    ) === '1'
  );
}

export function setCommunicationMethodScannerOwner(
  owned,
  { storage, scopeKey } = {}
) {
  const store = resolveBrowserStorage(storage);
  const key = getCommunicationMethodScannerOwnerStorageKey(scopeKey);
  if (owned) {
    return writeStorageRaw(store, key, '1');
  }
  return removeStorageRaw(store, key);
}

function removeStorageRaw(store, key) {
  const degradedMap = getDegradedMap(store);
  degradedMap.delete(key);
  if (!store || typeof store.removeItem !== 'function') {
    degradedMap.set(key, null);
    return false;
  }
  try {
    store.removeItem(key);
    degradedMap.delete(key);
    return true;
  } catch (_) {
    degradedMap.set(key, null);
    return false;
  }
}

function emitPreferencesChanged(detail, silent = false) {
  if (
    silent ||
    typeof window === 'undefined' ||
    typeof window.dispatchEvent !== 'function' ||
    typeof window.CustomEvent !== 'function'
  ) {
    return;
  }
  window.dispatchEvent(
    new window.CustomEvent(COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT, {
      detail
    })
  );
}

export function getActiveCommunicationMethodProfileId({
  storage,
  scopeKey
} = {}) {
  const store = resolveBrowserStorage(storage);
  const raw = readStorageRaw(
    store,
    getCommunicationMethodActiveProfileStorageKey(scopeKey)
  );
  if (!raw) return DEFAULT_COMMUNICATION_METHOD_PROFILE_ID;
  return normalizeCommunicationMethodProfileId(raw);
}

function readCustomProfilesList(store, scopeKey) {
  const raw = readStorageRaw(
    store,
    getCommunicationMethodProfilesIndexStorageKey(scopeKey)
  );
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set(BUILTIN_PROFILE_MAP.keys());
    const result = [];
    parsed.forEach(entry => {
      const id = normalizeCommunicationMethodProfileId(
        typeof entry === 'string' ? entry : entry && entry.id
      );
      if (!id || seen.has(id)) return;
      seen.add(id);
      result.push({
        id,
        label: normalizeCommunicationMethodProfileLabel(
          entry && typeof entry === 'object' ? entry.label : '',
          id
        )
      });
    });
    return result.slice(0, 12);
  } catch (_) {
    return [];
  }
}

function ensureCustomProfileIndexed(store, scopeKey, profileId, profileLabel) {
  const safeId = normalizeCommunicationMethodProfileId(profileId);
  if (BUILTIN_PROFILE_MAP.has(safeId)) return true;
  const existing = readCustomProfilesList(store, scopeKey);
  const label = normalizeCommunicationMethodProfileLabel(profileLabel, safeId);
  const foundIdx = existing.findIndex(item => item.id === safeId);
  if (foundIdx >= 0 && (!profileLabel || existing[foundIdx].label === label)) {
    return true;
  }
  const next =
    foundIdx >= 0
      ? existing.map((item, idx) => (idx === foundIdx ? { id: safeId, label } : item))
      : [...existing, { id: safeId, label }].slice(0, 12);
  return writeStorageRaw(
    store,
    getCommunicationMethodProfilesIndexStorageKey(scopeKey),
    JSON.stringify(next)
  );
}

export function listCommunicationMethodProfiles({ storage, scopeKey } = {}) {
  const store = resolveBrowserStorage(storage);
  const custom = readCustomProfilesList(store, scopeKey);
  const activeId = getActiveCommunicationMethodProfileId({ storage: store, scopeKey });
  const combined = BUILTIN_COMMUNICATION_METHOD_PROFILES.map(item => ({
    id: item.id,
    label: item.label
  })).concat(custom);

  if (!combined.some(item => item.id === activeId)) {
    combined.push({
      id: activeId,
      label: normalizeCommunicationMethodProfileLabel('', activeId)
    });
  }
  return combined;
}

export function normalizeCommunicationMethodPreferences(
  raw,
  profileId = DEFAULT_COMMUNICATION_METHOD_PROFILE_ID
) {
  const safeProfileId = normalizeCommunicationMethodProfileId(profileId);
  const input = raw && typeof raw === 'object' ? raw : {};
  const inputMode = COMMUNICATION_INPUT_MODES.includes(input.inputMode)
    ? input.inputMode
    : DEFAULT_COMMUNICATION_METHOD_PREFERENCES.inputMode;

  return {
    schemaVersion: 1,
    profileId: safeProfileId,
    preferRealPhotos: input.preferRealPhotos === true,
    shortPhraseSegmentation: input.shortPhraseSegmentation === true,
    fewerCandidates: input.fewerCandidates === true,
    inputMode
  };
}

export function hasStoredCommunicationMethodPreferences({
  storage,
  scopeKey,
  profileId
} = {}) {
  const store = resolveBrowserStorage(storage);
  const targetId = profileId
    ? normalizeCommunicationMethodProfileId(profileId)
    : getActiveCommunicationMethodProfileId({ storage: store, scopeKey });
  const raw = readStorageRaw(
    store,
    getCommunicationMethodPrefsStorageKey(scopeKey, targetId)
  );
  return Boolean(raw);
}

export function loadCommunicationMethodPreferences({
  storage,
  scopeKey,
  profileId
} = {}) {
  const store = resolveBrowserStorage(storage);
  const targetId = profileId
    ? normalizeCommunicationMethodProfileId(profileId)
    : getActiveCommunicationMethodProfileId({ storage: store, scopeKey });
  const raw = readStorageRaw(
    store,
    getCommunicationMethodPrefsStorageKey(scopeKey, targetId)
  );
  if (!raw) {
    return normalizeCommunicationMethodPreferences(null, targetId);
  }
  try {
    return normalizeCommunicationMethodPreferences(JSON.parse(raw), targetId);
  } catch (_) {
    return normalizeCommunicationMethodPreferences(null, targetId);
  }
}

export function validateCommunicationMethodPreferencesDraft(draft = {}) {
  if (draft && typeof draft === 'object') {
    const labelCandidates = [
      draft.profileLabel,
      draft.diagnosis,
      draft.medicalSubtype,
      draft.aphasiaType
    ];
    if (
      labelCandidates.some(
        val => typeof val === 'string' && containsMedicalSubtypeLabel(val)
      )
    ) {
      return {
        ok: false,
        code: 'FORBIDDEN_MEDICAL_SUBTYPE',
        error: MEDICAL_SUBTYPE_GUARD_MESSAGE
      };
    }
  }
  return { ok: true };
}

export function saveCommunicationMethodPreferences(
  draft,
  { storage, scopeKey, profileId, profileLabel, silent = false } = {}
) {
  const check = validateCommunicationMethodPreferencesDraft({
    ...(draft && typeof draft === 'object' ? draft : {}),
    ...(profileLabel !== undefined ? { profileLabel } : {})
  });
  if (!check.ok) {
    return check;
  }
  if (profileId && containsMedicalSubtypeLabel(profileId)) {
    return {
      ok: false,
      code: 'FORBIDDEN_MEDICAL_SUBTYPE',
      error: MEDICAL_SUBTYPE_GUARD_MESSAGE
    };
  }

  const store = resolveBrowserStorage(storage);
  const targetId = profileId
    ? normalizeCommunicationMethodProfileId(profileId)
    : getActiveCommunicationMethodProfileId({ storage: store, scopeKey });
  const normalized = normalizeCommunicationMethodPreferences(draft, targetId);
  const persistedPayload = {
    schemaVersion: 1,
    preferRealPhotos: normalized.preferRealPhotos,
    shortPhraseSegmentation: normalized.shortPhraseSegmentation,
    fewerCandidates: normalized.fewerCandidates,
    inputMode: normalized.inputMode
  };

  const wrotePrefs = writeStorageRaw(
    store,
    getCommunicationMethodPrefsStorageKey(scopeKey, targetId),
    JSON.stringify(persistedPayload)
  );
  const indexed = ensureCustomProfileIndexed(
    store,
    scopeKey,
    targetId,
    profileLabel
  );
  const activeId = getActiveCommunicationMethodProfileId({
    storage: store,
    scopeKey
  });

  if (targetId === activeId) {
    emitPreferencesChanged(
      {
        profileId: targetId,
        preferences: normalized,
        hasStoredRecord: true,
        degraded: !(wrotePrefs && indexed)
      },
      silent
    );
  }

  if (!wrotePrefs || !indexed) {
    return {
      ok: false,
      degraded: true,
      code: 'STORAGE_UNAVAILABLE',
      error: '本机存储暂时受限，当前沟通偏好已在本次会话中生效',
      value: normalized
    };
  }

  return {
    ok: true,
    degraded: false,
    value: normalized
  };
}

export function updateCommunicationMethodPreferences(changes, options = {}) {
  const current = loadCommunicationMethodPreferences(options);
  return saveCommunicationMethodPreferences(
    {
      ...current,
      ...(changes && typeof changes === 'object' ? changes : {})
    },
    options
  );
}

export function switchCommunicationMethodProfile(
  nextProfileId,
  { storage, scopeKey, profileLabel, silent = false } = {}
) {
  if (
    containsMedicalSubtypeLabel(nextProfileId) ||
    containsMedicalSubtypeLabel(profileLabel)
  ) {
    return {
      ok: false,
      code: 'FORBIDDEN_MEDICAL_SUBTYPE',
      error: MEDICAL_SUBTYPE_GUARD_MESSAGE
    };
  }

  const store = resolveBrowserStorage(storage);
  const safeId = normalizeCommunicationMethodProfileId(nextProfileId);
  const wroteActive = writeStorageRaw(
    store,
    getCommunicationMethodActiveProfileStorageKey(scopeKey),
    safeId
  );
  const indexed = ensureCustomProfileIndexed(
    store,
    scopeKey,
    safeId,
    profileLabel
  );
  const preferences = loadCommunicationMethodPreferences({
    storage: store,
    scopeKey,
    profileId: safeId
  });
  const hasStoredRecord = hasStoredCommunicationMethodPreferences({
    storage: store,
    scopeKey,
    profileId: safeId
  });

  emitPreferencesChanged(
    {
      profileId: safeId,
      preferences,
      hasStoredRecord,
      switchedProfile: true,
      degraded: !(wroteActive && indexed)
    },
    silent
  );

  if (!wroteActive || !indexed) {
    return {
      ok: false,
      degraded: true,
      code: 'STORAGE_UNAVAILABLE',
      error: '本机存储暂时受限，档案切换已在本次会话中生效',
      profileId: safeId,
      value: preferences,
      hasStoredRecord
    };
  }

  return {
    ok: true,
    degraded: false,
    profileId: safeId,
    value: preferences,
    hasStoredRecord
  };
}

export function resetCommunicationMethodPreferences({
  storage,
  scopeKey,
  profileId,
  silent = false
} = {}) {
  const store = resolveBrowserStorage(storage);
  const activeId = getActiveCommunicationMethodProfileId({
    storage: store,
    scopeKey
  });
  const targetId = profileId
    ? normalizeCommunicationMethodProfileId(profileId)
    : activeId;
  const removed = removeStorageRaw(
    store,
    getCommunicationMethodPrefsStorageKey(scopeKey, targetId)
  );
  const resetValue = normalizeCommunicationMethodPreferences(null, targetId);

  if (targetId === activeId) {
    emitPreferencesChanged(
      {
        profileId: targetId,
        preferences: resetValue,
        hasStoredRecord: false,
        reset: true,
        degraded: !removed
      },
      silent
    );
  }

  if (!removed) {
    return {
      ok: false,
      degraded: true,
      code: 'STORAGE_UNAVAILABLE',
      error: '本机存储暂时受限，当前档案已在本次会话中恢复默认',
      profileId: targetId,
      value: resetValue
    };
  }

  return {
    ok: true,
    degraded: false,
    profileId: targetId,
    value: resetValue
  };
}

export function clearAllCommunicationMethodPreferences({
  storage,
  scopeKey,
  allScopes = false
} = {}) {
  const store = resolveBrowserStorage(storage);
  const degradedMap = getDegradedMap(store);
  if (allScopes) {
    degradedMap.clear();
  }
  if (!store) return;

  try {
    if (!allScopes) {
      const profiles = listCommunicationMethodProfiles({
        storage: store,
        scopeKey
      });
      profiles.forEach(profile => {
        removeStorageRaw(
          store,
          getCommunicationMethodPrefsStorageKey(scopeKey, profile.id)
        );
      });
      removeStorageRaw(
        store,
        getCommunicationMethodProfilesIndexStorageKey(scopeKey)
      );
      removeStorageRaw(
        store,
        getCommunicationMethodActiveProfileStorageKey(scopeKey)
      );
      removeStorageRaw(
        store,
        getCommunicationMethodScannerOwnerStorageKey(scopeKey)
      );
      return;
    }

    const prefixes = [
      COMM_METHOD_PREFS_STORAGE_PREFIX,
      COMM_METHOD_ACTIVE_PROFILE_PREFIX,
      COMM_METHOD_PROFILES_INDEX_PREFIX,
      COMM_METHOD_SCANNER_OWNER_PREFIX
    ];
    if (typeof store.length === 'number' && typeof store.key === 'function') {
      const keysToRemove = [];
      for (let i = 0; i < store.length; i += 1) {
        const key = store.key(i);
        if (
          typeof key === 'string' &&
          prefixes.some(prefix => key.startsWith(prefix))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(key => store.removeItem?.(key));
    } else {
      clearAllCommunicationMethodPreferences({
        storage: store,
        scopeKey,
        allScopes: false
      });
      clearAllCommunicationMethodPreferences({
        storage: store,
        scopeKey: 'local',
        allScopes: false
      });
    }
  } catch (_) {}
}

export function createCommunicationMethodPreferencesStore({
  storage,
  getScopeKey = getCommunicationStorageScopeKey
} = {}) {
  const resolveOpts = (extra = {}) => ({
    storage,
    scopeKey:
      extra.scopeKey !== undefined
        ? extra.scopeKey
        : typeof getScopeKey === 'function'
        ? getScopeKey()
        : 'local',
    ...extra
  });

  return {
    getActiveProfileId: opts =>
      getActiveCommunicationMethodProfileId(resolveOpts(opts)),
    listProfiles: opts => listCommunicationMethodProfiles(resolveOpts(opts)),
    hasStored: opts => hasStoredCommunicationMethodPreferences(resolveOpts(opts)),
    load: opts => loadCommunicationMethodPreferences(resolveOpts(opts)),
    save: (draft, opts) =>
      saveCommunicationMethodPreferences(draft, resolveOpts(opts)),
    update: (changes, opts) =>
      updateCommunicationMethodPreferences(changes, resolveOpts(opts)),
    switchProfile: (nextProfileId, opts) =>
      switchCommunicationMethodProfile(nextProfileId, resolveOpts(opts)),
    reset: opts => resetCommunicationMethodPreferences(resolveOpts(opts)),
    clearAll: opts => clearAllCommunicationMethodPreferences(resolveOpts(opts))
  };
}

/**
 * Pure visual projection for saved real photos when `preferRealPhotos` is true.
 * Strictly preserves array length, item IDs, item labels, loadBoard targets, and slot order.
 */
export function resolveItemsWithRealPhotoPreference(
  items,
  {
    preferRealPhotos = false,
    personalImagePreferences = [],
    personalImageIdentity = null,
    boards = [],
    boardId = ''
  } = {}
) {
  if (!Array.isArray(items)) return [];
  if (!preferRealPhotos) return items;

  const hasIdentity = Boolean(
    personalImageIdentity &&
      String(personalImageIdentity.patientId || '').trim() &&
      String(personalImageIdentity.workspaceId || '').trim()
  );
  const scopedPrefs = hasIdentity
    ? getPersonalImagePreferencesForIdentity(
        personalImagePreferences,
        personalImageIdentity
      )
    : [];

  const byBoardAndTile = new Map();
  const byTileOnly = new Map();
  const byLabel = new Map();

  scopedPrefs.forEach(pref => {
    const bId = String(pref.boardId || '').trim();
    const tId = String(pref.tileId || '').trim();
    const lbl = String(pref.labelSnapshot || '').trim();
    if (tId) {
      const composite = `${bId}:${tId}`;
      if (!byBoardAndTile.has(composite)) byBoardAndTile.set(composite, pref);
      if (!byTileOnly.has(tId)) byTileOnly.set(tId, pref);
    }
    if (lbl && !byLabel.has(lbl)) {
      byLabel.set(lbl, pref);
    }
  });

  const boardRealPhotoByTile = new Map();
  const boardRealPhotoByLabel = new Map();
  (Array.isArray(boards) ? boards : []).forEach(b => {
    if (!b || !Array.isArray(b.tiles)) return;
    b.tiles.forEach(t => {
      if (!t || typeof t !== 'object') return;
      const photo = String(t.realPhotoImage || t.savedRealPhoto || '').trim();
      if (!photo) return;
      const tId = String(t.id || '').trim();
      const tLbl = String(t.label || '').trim();
      if (tId && !boardRealPhotoByTile.has(tId)) {
        boardRealPhotoByTile.set(tId, photo);
      }
      if (tLbl && !boardRealPhotoByLabel.has(tLbl)) {
        boardRealPhotoByLabel.set(tLbl, photo);
      }
    });
  });

  let changed = false;
  const next = items.map(item => {
    if (!item || typeof item !== 'object') return item;
    const itemId = String(item.id || '').trim();
    const itemBoardId = String(boardId || item.boardId || '').trim();
    const itemLabel = String(item.label || '').trim();
    const directRealPhoto =
      String(item.realPhotoImage || item.savedRealPhoto || '').trim() ||
      (itemId && boardRealPhotoByTile.get(itemId)) ||
      (itemLabel && boardRealPhotoByLabel.get(itemLabel)) ||
      '';

    const matchedPref =
      (itemId && byBoardAndTile.get(`${itemBoardId}:${itemId}`)) ||
      (itemId && byBoardAndTile.get(`:${itemId}`)) ||
      (itemId && byTileOnly.get(itemId)) ||
      (itemLabel && byLabel.get(itemLabel)) ||
      null;

    const preferredImage =
      (matchedPref && matchedPref.image) || directRealPhoto || '';

    if (!preferredImage || preferredImage === item.image) {
      return item;
    }

    changed = true;
    return {
      ...item,
      image: preferredImage,
      ...(matchedPref && matchedPref.pictogramAttribution
        ? {
            pictogramAttribution: matchedPref.pictogramAttribution,
            attribution: matchedPref.pictogramAttribution
          }
        : {})
    };
  });

  return changed ? next : items;
}

export function resolveBoardsWithRealPhotoPreference(
  boards,
  {
    preferRealPhotos = false,
    personalImagePreferences = [],
    personalImageIdentity = null
  } = {}
) {
  if (!Array.isArray(boards) || !preferRealPhotos) {
    return Array.isArray(boards) ? boards : [];
  }
  let anyChanged = false;
  const projected = boards.map(board => {
    if (!board || !Array.isArray(board.tiles)) return board;
    const nextTiles = resolveItemsWithRealPhotoPreference(board.tiles, {
      preferRealPhotos: true,
      personalImagePreferences,
      personalImageIdentity,
      boardId: board.id
    });
    if (nextTiles === board.tiles) return board;
    anyChanged = true;
    return { ...board, tiles: nextTiles };
  });
  return anyChanged ? projected : boards;
}

/**
 * Pure clause splitter for `shortPhraseSegmentation`.
 * Never drops or reorders characters; decimals like 37.5 remain intact.
 */
export function segmentTextIntoShortPhrases(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return { segments: [], isSegmented: false };
  }
  const chars = Array.from(raw);
  const segments = [];
  let current = '';

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    current += ch;
    const prev = i > 0 ? chars[i - 1] : '';
    const next = i + 1 < chars.length ? chars[i + 1] : '';
    const isDecimalDot = ch === '.' && /\d/.test(prev) && /\d/.test(next);
    if (!isDecimalDot && /[，、；。！？,!;?\n]/.test(ch)) {
      if (current.trim()) {
        segments.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim()) {
    if (/^[，、；。！？,!;?]+$/.test(current.trim()) && segments.length > 0) {
      segments[segments.length - 1] += current.trim();
    } else {
      segments.push(current.trim());
    }
  }

  return {
    segments: segments.length ? segments : [raw],
    isSegmented: segments.length > 1
  };
}

export function applyFewerCandidatesPreference(
  candidates,
  { fewerCandidates = false, limit = FEWER_CANDIDATES_LIMIT } = {}
) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (!fewerCandidates) return list;
  const maxItems = Number.isInteger(limit) && limit > 0 ? limit : FEWER_CANDIDATES_LIMIT;
  return list.length > maxItems ? list.slice(0, maxItems) : list;
}

export function getCommunicationMethodPassportTips(preferences) {
  const normalized = normalizeCommunicationMethodPreferences(preferences);
  const tips = [];
  if (normalized.preferRealPhotos) {
    tips.push({
      id: COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.id,
      iconKind: COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.iconKind,
      tone: COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.tone,
      title: COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.passportTitle,
      subtitle:
        COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.passportSubtitle,
      spokenText: COMMUNICATION_METHOD_OPTION_COPY.preferRealPhotos.spokenText
    });
  }
  if (normalized.shortPhraseSegmentation) {
    tips.push({
      id: COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation.id,
      iconKind:
        COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation.iconKind,
      tone: COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation.tone,
      title:
        COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation.passportTitle,
      subtitle:
        COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation
          .passportSubtitle,
      spokenText:
        COMMUNICATION_METHOD_OPTION_COPY.shortPhraseSegmentation.spokenText
    });
  }
  if (normalized.fewerCandidates) {
    tips.push({
      id: COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.id,
      iconKind: COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.iconKind,
      tone: COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.tone,
      title: COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.passportTitle,
      subtitle:
        COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.passportSubtitle,
      spokenText: COMMUNICATION_METHOD_OPTION_COPY.fewerCandidates.spokenText
    });
  }
  if (normalized.inputMode === 'scan') {
    tips.push({
      id: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.id,
      iconKind: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.iconKind,
      tone: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.tone,
      title: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.passportTitle,
      subtitle: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.passportSubtitle,
      spokenText: COMMUNICATION_METHOD_OPTION_COPY.inputModeScan.spokenText
    });
  }
  return tips;
}
