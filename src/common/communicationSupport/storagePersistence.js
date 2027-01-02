const DAY_MS = 24 * 60 * 60 * 1000;
const LOW_SPACE_BYTES = 5 * 1024 * 1024;
export const BACKUP_STALE_DAYS = 7;
export const BACKUP_MAX_AGE_DAYS = 30;
export const DEVICE_BACKUP_META_KEY = 'tuyujia-device-backup-meta-v1';
export const DEVICE_BACKUP_CHANGED_EVENT = 'tuyujia-device-backup-meta-changed';

function getDefaultLocalStorage() {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function normalizeTimestamp(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : null;
}

function dispatchBackupMetaChanged(meta) {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.dispatchEvent === 'function' &&
      typeof window.CustomEvent === 'function'
    ) {
      window.dispatchEvent(
        new window.CustomEvent(DEVICE_BACKUP_CHANGED_EVENT, { detail: meta })
      );
    }
  } catch {
    // Ignore event dispatch failures in restricted environments.
  }
}

export function loadDeviceBackupMeta(storage = getDefaultLocalStorage()) {
  const empty = {
    lastBackupAt: null,
    lastVerifiedBackupAt: null,
    lastDataMutationAt: null,
    lastVerifiedStats: null
  };
  try {
    const raw = storage?.getItem?.(DEVICE_BACKUP_META_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return empty;
    }
    return {
      lastBackupAt: normalizeTimestamp(parsed.lastBackupAt),
      lastVerifiedBackupAt: normalizeTimestamp(parsed.lastVerifiedBackupAt),
      lastDataMutationAt: normalizeTimestamp(parsed.lastDataMutationAt),
      lastVerifiedStats:
        parsed.lastVerifiedStats && typeof parsed.lastVerifiedStats === 'object'
          ? parsed.lastVerifiedStats
          : null
    };
  } catch {
    return empty;
  }
}

function saveDeviceBackupMeta(meta, storage = getDefaultLocalStorage()) {
  try {
    storage?.setItem?.(DEVICE_BACKUP_META_KEY, JSON.stringify(meta));
    dispatchBackupMetaChanged(meta);
    return true;
  } catch {
    return false;
  }
}

export function recordDeviceDataMutation(
  at = Date.now(),
  storage = getDefaultLocalStorage()
) {
  const timestamp = normalizeTimestamp(at) || Date.now();
  const current = loadDeviceBackupMeta(storage);
  if (
    Number.isFinite(current.lastDataMutationAt) &&
    current.lastDataMutationAt >= timestamp
  ) {
    return current;
  }
  const next = {
    ...current,
    lastDataMutationAt: timestamp
  };
  saveDeviceBackupMeta(next, storage);
  return next;
}

export function recordVerifiedDeviceBackup(
  { at = Date.now(), stats = null, verified = true } = {},
  storage = getDefaultLocalStorage()
) {
  const timestamp = normalizeTimestamp(at) || Date.now();
  const current = loadDeviceBackupMeta(storage);
  const next = {
    ...current,
    lastBackupAt: timestamp,
    lastVerifiedBackupAt: verified ? timestamp : current.lastVerifiedBackupAt,
    lastVerifiedStats: verified ? stats : current.lastVerifiedStats
  };
  saveDeviceBackupMeta(next, storage);
  return next;
}

export function getBackupHealthState({
  hasLocalData = false,
  meta = loadDeviceBackupMeta(),
  status = null,
  now = Date.now()
} = {}) {
  const lastBackupAt = normalizeTimestamp(meta?.lastBackupAt);
  const lastVerifiedBackupAt = normalizeTimestamp(meta?.lastVerifiedBackupAt);
  const lastDataMutationAt = normalizeTimestamp(meta?.lastDataMutationAt);
  const verifiedAt = lastVerifiedBackupAt;
  const changedSinceDeviceBackup = Boolean(
    hasLocalData &&
      (!Number.isFinite(verifiedAt) ||
        (Number.isFinite(lastDataMutationAt) &&
          lastDataMutationAt > verifiedAt))
  );
  const lowSpace = Boolean(
    status?.estimate &&
      (status.estimate.usedRatio >= 0.8 ||
        status.estimate.availableBytes < LOW_SPACE_BYTES)
  );
  const staleByChange = Boolean(
    Number.isFinite(verifiedAt) &&
      changedSinceDeviceBackup &&
      now - verifiedAt >= BACKUP_STALE_DAYS * DAY_MS
  );
  const staleByAge = Boolean(
    Number.isFinite(verifiedAt) &&
      now - verifiedAt >= BACKUP_MAX_AGE_DAYS * DAY_MS
  );
  const state = !Number.isFinite(verifiedAt)
    ? 'unbacked'
    : staleByChange || staleByAge || lowSpace
    ? 'stale'
    : 'healthy';
  const label =
    state === 'unbacked'
      ? '未备份'
      : state === 'stale'
      ? '过期提醒'
      : '正常';
  return {
    state,
    label,
    hasLocalData: Boolean(hasLocalData),
    lastBackupAt,
    lastVerifiedBackupAt,
    lastDataMutationAt,
    changedSinceDeviceBackup,
    lowSpace,
    persistenceGranted: status?.persistence === 'granted'
  };
}

export function isNonStandaloneSafari(
  nav = typeof navigator === 'undefined' ? undefined : navigator,
  win = typeof window === 'undefined' ? undefined : window
) {
  try {
    const ua = String(nav?.userAgent || '');
    if (!ua) return false;
    const isAppleWebKit = /AppleWebKit/i.test(ua);
    const isOtherBrowser =
      /Chrome|CriOS|FxiOS|Edg|EdgiOS|OPiOS|OPR|Android|MicroMessenger/i.test(
        ua
      );
    const isSafariLike =
      (/Safari/i.test(ua) && !isOtherBrowser) ||
      (/iPhone|iPad|iPod/i.test(ua) && isAppleWebKit && !isOtherBrowser);
    if (!isSafariLike) return false;
    const isStandalone = Boolean(
      nav?.standalone === true ||
        win?.matchMedia?.('(display-mode: standalone)')?.matches
    );
    return !isStandalone;
  } catch {
    return false;
  }
}

function getStorageManager() {
  try {
    return typeof navigator === 'undefined' ? undefined : navigator.storage;
  } catch {
    return undefined;
  }
}

async function persistenceStatus(storage, method) {
  try {
    if (typeof storage?.[method] !== 'function') return 'unsupported';
    const value = await storage[method]();
    if (value === true) return 'granted';
    if (value === false) return 'not-granted';
    return 'unknown';
  } catch {
    return 'unavailable';
  }
}

export async function readStorageEstimate(storage = getStorageManager()) {
  try {
    const estimate = await storage?.estimate?.();
    const { usage, quota } = estimate || {};
    if (!Number.isFinite(usage) || usage < 0 || !Number.isFinite(quota) || quota <= 0) {
      return null;
    }
    return {
      usage,
      quota,
      availableBytes: Math.max(0, quota - usage),
      usedRatio: usage / quota
    };
  } catch {
    return null;
  }
}

export async function readStorageStatus(storage = getStorageManager()) {
  const [persistence, estimate] = await Promise.all([
    persistenceStatus(storage, 'persisted'),
    readStorageEstimate(storage)
  ]);
  return { persistence, estimate };
}

// Call directly from the caregiver's explicit protection button.
export function requestStoragePersistence(storage = getStorageManager()) {
  return persistenceStatus(storage, 'persist');
}

export function getBackupReminder({
  status,
  hasLocalData,
  changedSinceDeviceBackup,
  lastBackupAt,
  lastReminderAt,
  writeFailed = false,
  now = Date.now()
} = {}) {
  if (!hasLocalData || (Number.isFinite(lastReminderAt) && now - lastReminderAt < DAY_MS)) {
    return null;
  }
  const lowSpace = status?.estimate &&
    (status.estimate.usedRatio >= 0.8 || status.estimate.availableBytes < LOW_SPACE_BYTES);
  const backupDue = !Number.isFinite(lastBackupAt) ||
    (changedSinceDeviceBackup && now - lastBackupAt >= 7 * DAY_MS);
  const reason = writeFailed ? 'write-failed'
    : lowSpace ? 'low-space'
    : backupDue && status?.persistence !== 'granted' ? 'unprotected'
    : backupDue ? 'device-backup-due'
    : null;
  if (!reason) return null;
  return { reason, actions: ['export-board-obz', 'backup-device-zip'] };
}
