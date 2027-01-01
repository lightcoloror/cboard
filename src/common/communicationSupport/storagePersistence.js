const DAY_MS = 24 * 60 * 60 * 1000;
const LOW_SPACE_BYTES = 5 * 1024 * 1024;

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
