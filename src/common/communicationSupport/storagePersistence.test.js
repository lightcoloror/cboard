import assert from 'assert/strict';
import {
  getBackupReminder, readStorageEstimate, readStorageStatus, requestStoragePersistence
} from './storagePersistence.js';

test('status is passive, preserves storage manager receiver, and reports estimate', async () => {
  const manager = {
    granted: false,
    persisted() { return this.granted; },
    estimate: async () => ({ usage: 80, quota: 100 }),
    persist() { this.granted = true; return this.granted; }
  };
  assert.deepEqual(await readStorageStatus(manager), {
    persistence: 'not-granted',
    estimate: { usage: 80, quota: 100, availableBytes: 20, usedRatio: 0.8 }
  });
  assert.equal(manager.granted, false);
  assert.equal(await requestStoragePersistence(manager), 'granted');
});

test('denial, missing API, malformed estimates and exceptions remain distinct', async () => {
  assert.equal(await requestStoragePersistence({ persist: () => false }), 'not-granted');
  assert.equal(await requestStoragePersistence({}), 'unsupported');
  assert.equal(await requestStoragePersistence({ persist: () => undefined }), 'unknown');
  const reject = () => Promise.reject(new Error('fixture'));
  assert.deepEqual(await readStorageStatus({ persisted: reject, estimate: reject }),
    { persistence: 'unavailable', estimate: null });
  assert.equal(await requestStoragePersistence({ persist: reject }), 'unavailable');
  for (const fixture of [{ quota: 0, usage: 0 }, { quota: 2, usage: -1 }, { quota: 2 }]) {
    assert.equal(await readStorageEstimate({ estimate: () => fixture }), null);
  }
});

test('backup prompts require data, respect daily cooldown and retain OBZ and ZIP actions', () => {
  const now = 10 * 86_400_000;
  const base = { now, hasLocalData: true, status: { persistence: 'unsupported' } };
  assert.deepEqual(getBackupReminder(base), {
    reason: 'unprotected', actions: ['export-board-obz', 'backup-device-zip']
  });
  assert.equal(getBackupReminder({ ...base, hasLocalData: false }), null);
  assert.equal(getBackupReminder({ ...base, writeFailed: true, lastReminderAt: now - 1 }), null);
  assert.equal(getBackupReminder({ ...base, writeFailed: true }).reason, 'write-failed');
  assert.equal(getBackupReminder({
    ...base, status: { estimate: { usedRatio: 0.8, availableBytes: 100_000_000 } }
  }).reason, 'low-space');
  assert.equal(getBackupReminder({ ...base, lastBackupAt: 0, changedSinceDeviceBackup: false }), null);
  assert.equal(getBackupReminder({
    ...base, status: { persistence: 'granted' }, lastBackupAt: 0, changedSinceDeviceBackup: true
  }).reason, 'device-backup-due');
});
