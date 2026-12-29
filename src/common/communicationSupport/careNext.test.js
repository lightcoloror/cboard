import JSZip from 'jszip';
import { createCareSync } from './careSync';
import { exportCareDeviceArchive } from './careDeviceArchive';
import { previewCareArchive } from './careArchiveImport';
import { createScopedCommunicationStorage } from './scopedCommunicationStorage';
import {
  normalizeCommunicationHistory,
  buildCommunicationSupportCloudSettings,
  mergeCommunicationSupportSettings
} from './storage';
import { buildConfirmedReceiverSyncPayload } from './receiverSync';
import { encryptPrivateArchive } from './privateArchiveEncryption';
import { normalizeCommunicationSavedPhrases } from './storage';

function client(request, disk = {}, options = {}) {
  let serial = 0;
  return createCareSync({
    accountId: 'account',
    familyId: 'family',
    profileId: 'patient',
    currentAccount: () => 'account',
    newId: () => `op-${++serial}`,
    request,
    ...options,
    storage: {
      get: async k => disk[k],
      set: async (k, v) => {
        disk[k] = v;
      }
    }
  });
}
const tile = {
  kind: 'tile',
  id: 'water',
  version: 1,
  seq: 1,
  deleted: false,
  value: { label: '喝水' }
};
const board = {
  kind: 'board',
  id: 'daily',
  version: 1,
  seq: 1,
  deleted: false,
  value: { name: '日常', tileIds: ['water'] }
};
const snapshot = {
  familyId: 'family',
  cursor: 1,
  resources: [tile, board],
  permissions: ['read', 'library.edit']
};

it.each(['INVALID_MEDIA', 'INVALID_IMAGE', 'MEDIA_CHECKSUM_MISMATCH'])(
  'retains media after %s without repeating automatic upload after restart',
  async code => {
    const disk = {};
    let rejected = true;
    const request = jest.fn(async (path, method, body) => {
      if (method === 'POST' && path.endsWith('/media')) {
        if (rejected && body.mediaId === 'invalid')
          throw { status: 400, data: { code } };
        return { id: body.mediaId };
      }
      if (method === 'POST')
        return {
          resource: {
            kind: body.kind,
            id: body.resourceId,
            value: body.value,
            version: 1
          }
        };
      return { ...snapshot, resources: [] };
    });
    const engine = client(request, disk);
    await engine.init();
    await engine.sync();
    await engine.addMedia({ mediaId: 'invalid', data: 'local-original' });
    await engine.edit('tile', 'dependent', { mediaId: 'invalid' });
    await engine.addMedia({ mediaId: 'valid', data: 'other-image' });
    await engine.edit('tile', 'independent', { mediaId: 'valid' });
    await expect(engine.sync()).rejects.toMatchObject({
      status: 400,
      data: { code }
    });
    expect(engine.archive().media.valid.pending).toBe(false);
    const restarted = client(request, disk);
    await restarted.init();
    request.mockClear();
    await expect(restarted.sync({ automatic: true })).rejects.toMatchObject({
      data: { code }
    });
    expect(request.mock.calls.every(([, method]) => method === 'GET')).toBe(
      true
    );
    expect(restarted.archive().media.invalid.data).toBe('local-original');
    expect(restarted.archive().queue).toHaveLength(1);
    rejected = false;
    await restarted.sync();
    expect(restarted.archive().media.invalid.pending).toBe(false);
    expect(restarted.archive().media.invalid.uploadFailure).toBeUndefined();
    expect(restarted.archive().queue).toHaveLength(0);
    const sent = request.mock.calls.find(
      ([path, method]) => method === 'POST' && path.endsWith('/media')
    )[2];
    expect(sent.uploadFailure).toBeUndefined();
  }
);

it('continues unrelated edits and downloads when media quota is full, retaining dependent edits across restart', async () => {
  const disk = {};
  const quotaError = {
    status: 413,
    data: { code: 'FAMILY_MEDIA_QUOTA_EXCEEDED' }
  };
  let remoteAvailable = false;
  let quotaFull = true;
  const request = jest.fn(async (path, method, body) => {
    if (method === 'POST' && path.endsWith('/media')) {
      if (quotaFull) throw quotaError;
      return { id: body.mediaId };
    }
    if (method === 'POST')
      return {
        resource: {
          kind: body.kind,
          id: body.resourceId,
          value: body.value,
          version: 1
        }
      };
    if (path.endsWith('/media/remote')) return { data: 'remote-image' };
    return {
      ...snapshot,
      permissions: [...snapshot.permissions, 'preferences.edit'],
      resources: remoteAvailable
        ? [{ ...tile, value: { mediaId: 'remote' } }]
        : []
    };
  });
  const engine = client(request, disk);
  await engine.init();
  await engine.sync();
  await engine.addMedia({ mediaId: 'pending', data: 'local-image' });
  await engine.edit('tile', 'new', { mediaId: 'pending' });
  await engine.edit('preference', 'font', { size: 24 });
  remoteAvailable = true;
  await expect(engine.sync()).rejects.toBe(quotaError);
  const commands = request.mock.calls.filter(
    ([path, method]) => method === 'POST' && path.endsWith('/commands')
  );
  expect(commands.map(([, , body]) => body.kind)).toEqual(['preference']);
  expect(engine.archive().media.pending.pending).toBe(true);
  expect(engine.archive().media.remote.pending).toBe(false);
  const restarted = client(request, disk);
  await restarted.init();
  expect(restarted.archive().queue.map(op => op.resourceId)).toEqual(['new']);
  expect(restarted.archive().media.pending.data).toBe('local-image');
  request.mockClear();
  await expect(restarted.sync({ automatic: true })).rejects.toMatchObject(
    quotaError
  );
  expect(request.mock.calls.every(([, method]) => method === 'GET')).toBe(true);
  await restarted.sync({ skipMediaUploads: true });
  expect(request.mock.calls.every(([, method]) => method === 'GET')).toBe(true);
  expect(restarted.archive().media.pending.pending).toBe(true);
  quotaFull = false;
  await restarted.sync();
  expect(restarted.archive().media.pending.pending).toBe(false);
  expect(restarted.archive().mediaQuotaPaused).toBe(false);
  expect(restarted.archive().queue).toHaveLength(0);
  // The manual retry may have happened in another view. An already-open
  // workspace must reload that persisted recovery state before its next
  // automatic sync.
  await engine.addMedia({ mediaId: 'after-recovery', data: 'new-local-image' });
  request.mockClear();
  await engine.sync({ automatic: true });
  expect(
    request.mock.calls.some(
      ([path, method, body]) =>
        method === 'POST' &&
        path.endsWith('/media') &&
        body.mediaId === 'after-recovery'
    )
  ).toBe(true);
  expect(engine.archive().media['after-recovery'].pending).toBe(false);
});

it('keeps a cloud tombstone visible over unsent edits when subscription uploads are paused', async () => {
  const disk = {};
  let deleted = false;
  const request = jest.fn(async () => ({
    ...snapshot,
    cursor: deleted ? 2 : 1,
    entitlements: { syncWrite: !deleted },
    resources: deleted
      ? [{ ...tile, version: 2, deleted: true, value: null }]
      : [tile]
  }));
  const engine = client(request, disk);
  await engine.init();
  await engine.sync();
  await engine.edit('tile', 'water', { label: '尚未上传的编辑' });
  deleted = true;
  await engine.sync();
  expect(engine.view().resources['tile:water'].deleted).toBe(true);
  expect(engine.archive().queue[0].value.label).toBe('尚未上传的编辑');
  expect(request.mock.calls.every(([, method]) => method === 'GET')).toBe(true);
  const restarted = client(request, disk);
  await restarted.init();
  expect(restarted.view().resources['tile:water'].deleted).toBe(true);
  expect(restarted.archive().queue).toHaveLength(1);
});

it('applies a deletion learned from the upload conflict and retains the local edit', async () => {
  const removed = { ...tile, version: 2, deleted: true, value: null };
  const engine = client(async (path, method) =>
    method === 'GET' ? snapshot : { conflict: true, current: removed }
  );
  await engine.init();
  await engine.sync();
  await engine.edit('tile', 'water', { label: '删除前的离线编辑' });
  await engine.sync();
  expect(engine.view().resources['tile:water']).toEqual(removed);
  expect(engine.view().queue).toHaveLength(0);
  expect(engine.view().conflicts[0].operation.value.label).toBe(
    '删除前的离线编辑'
  );
});

it.each(['favorite', 'personalFavorite'])(
  'retains deletion and local conflict across restart for %s',
  async kind => {
    const disk = {};
    const original = { id: 'phrase', version: 1, value: { sentence: '喝水' } };
    const removed = { ...original, version: 2, deleted: true, value: null };
    const writes = [];
    const request = async (path, method, body) => {
      if (method === 'GET') {
        if (path.endsWith('/favorites')) return { items: [original] };
        return {
          ...snapshot,
          resources: kind === 'favorite' ? [{ ...original, kind }] : []
        };
      }
      writes.push({ path, body });
      throw Object.assign(new Error('conflict'), {
        status: 409,
        data: {
          conflict: true,
          current: kind === 'favorite' ? { ...removed, kind } : removed
        }
      });
    };
    const options = { personalFavorites: kind === 'personalFavorite' };
    const engine = client(request, disk, options);
    await engine.init();
    await engine.sync();
    await engine.edit(kind, 'phrase', { sentence: '保留离线收藏编辑' });
    await engine.sync();
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe(
      `/care/profiles/patient/${
        kind === 'personalFavorite' ? 'favorites' : 'commands'
      }`
    );
    expect(engine.view().resources[`${kind}:phrase`].deleted).toBe(true);
    const restarted = client(request, disk, options);
    await restarted.init();
    const conflict = restarted.view().conflicts[0];
    expect(conflict.operation.value.sentence).toBe('保留离线收藏编辑');
    await expect(
      restarted.resolve(conflict.operation.operationId, 'local')
    ).rejects.toThrow('云端已删除');
    expect(restarted.view().conflicts).toHaveLength(1);
    await restarted.resolve(conflict.operation.operationId, 'server');
    expect(restarted.view().conflicts).toHaveLength(0);
    expect(restarted.view().resources[`${kind}:phrase`].deleted).toBe(true);
    expect(restarted.view().queue).toHaveLength(0);
    expect(writes).toHaveLength(1);
  }
);

it('retains denied favorite edits across restart without blocking or retrying unrelated edits', async () => {
  const disk = {};
  const shared = {
    kind: 'favorite',
    id: 'shared',
    version: 1,
    seq: 1,
    value: { sentence: '共享原文' }
  };
  const writes = [];
  const request = async (path, method, body) => {
    if (method === 'GET') return { ...snapshot, resources: [shared, tile] };
    writes.push(body);
    if (body.kind === 'favorite')
      throw Object.assign(new Error('forbidden'), {
        status: 403,
        data: { code: 'FAVORITE_ADMIN_REQUIRED' }
      });
    return { resource: { ...tile, version: 2, value: body.value } };
  };
  const first = client(request, disk);
  await first.init();
  await first.sync();
  await first.edit('favorite', 'shared', { sentence: '保留待处理修改' });
  await first.edit('tile', 'water', { label: '合法图库编辑' });
  await first.sync();
  expect(writes).toHaveLength(2);
  expect(first.view().queue).toHaveLength(0);
  expect(first.view().conflicts).toEqual([
    expect.objectContaining({
      reason: 'FAVORITE_ADMIN_REQUIRED',
      current: shared,
      operation: expect.objectContaining({
        value: { sentence: '保留待处理修改' }
      })
    })
  ]);
  const restarted = client(request, disk);
  await restarted.init();
  await restarted.sync();
  expect(writes).toHaveLength(2);
  expect(restarted.view().conflicts).toHaveLength(1);
  expect(restarted.view().locked).toBe(false);
});

it('still stops all writes and locks the profile when access is revoked during upload', async () => {
  const writes = [];
  const request = async (path, method, body) => {
    if (method === 'GET') return snapshot;
    writes.push(body);
    throw Object.assign(new Error('revoked'), {
      status: 403,
      data: { code: 'PROFILE_ACCESS_DENIED' }
    });
  };
  const engine = client(request);
  await engine.init();
  await engine.sync();
  await engine.edit('favorite', 'new', { sentence: '待同步' });
  await engine.edit('tile', 'water', { label: '不应提交' });
  await expect(engine.sync()).rejects.toMatchObject({ status: 403 });
  expect(writes).toHaveLength(1);
  expect(engine.view().locked).toBe(true);
});

it('retains the optional original-update intent across a crash and reports its partial failure separately', async () => {
  const disk = {};
  let failOriginal = true;
  const shared = {
    kind: 'favorite',
    id: 'shared',
    version: 1,
    seq: 1,
    value: { sentence: '旧内容' },
    source: { owner: 'member', id: 'original', version: 1 }
  };
  const request = async (path, method, body) => {
    if (method === 'GET')
      return { ...snapshot, owner: true, resources: [shared] };
    if (path.endsWith('/favorite-original')) {
      if (failOriginal)
        throw Object.assign(new Error('original changed'), {
          status: 409,
          data: { current: { version: 2, value: { sentence: '成员修改' } } }
        });
      return { resource: { id: 'original', version: 3 } };
    }
    return { resource: { ...shared, version: 2, value: body.value } };
  };
  const before = client(request, disk);
  await before.init();
  await before.sync();
  await before.edit('favorite', 'shared', { sentence: '家庭修改' }, 'put', {
    updateOriginal: true
  });
  const after = client(request, disk);
  await after.init();
  await after.sync();
  expect(after.view().queue).toHaveLength(0);
  expect(after.view().originalUpdates[0].error).toBe(
    'ORIGINAL_UPDATE_CONFLICT'
  );
  failOriginal = false;
  await after.resolveOriginal(
    after.view().originalUpdates[0].operationId,
    'local'
  );
  await after.sync();
  expect(after.view().originalUpdates).toHaveLength(0);
});

it('restores a password-encrypted archive on a blank offline device and keeps favorites beyond history retention', async () => {
  const original = client(async () => snapshot);
  await original.init();
  await original.sync();
  const bytes = await exportCareDeviceArchive(
    { profileId: 'patient', familyId: 'family' },
    original.archive()
  );
  const encrypted = await encryptPrivateArchive({
    data: bytes,
    passphrase: 'synthetic-password-2026',
    randomBytes: length => new Uint8Array(length).fill(7)
  });
  const preview = await previewCareArchive(
    encrypted,
    null,
    'synthetic-password-2026'
  );
  const offline = client(async () => {
    throw Object.assign(new Error('offline'), { status: 401 });
  });
  await offline.init();
  await offline.importPreview(preview);
  await expect(offline.sync()).rejects.toThrow('offline');
  expect(offline.view().resources['tile:water'].value.label).toBe('喝水');
  expect(offline.view().permissions).toEqual([]);
  expect(
    normalizeCommunicationSavedPhrases(
      Array.from({ length: 151 }, (_, i) => ({
        id: `saved-${i}`,
        sentence: `收藏${i}`,
        createdAt: i + 1
      }))
    )
  ).toHaveLength(151);
});

it('keeps the latest fifty completed records and sends no history through either old upload route', () => {
  const history = Array.from({ length: 51 }, (_, i) => ({
    id: `h${i}`,
    sentence: `合成表达${i}`,
    direction: 'express',
    createdAt: i + 1
  }));
  const favorite = { id: 'favorite', sentence: '长期收藏', createdAt: 1 };
  expect(
    normalizeCommunicationHistory([
      ...history,
      { id: 'draft', sentence: '草稿', recordStatus: 'draft', createdAt: 999 }
    ])
  ).toHaveLength(50);
  const payload = buildCommunicationSupportCloudSettings([favorite], history);
  expect(payload.history).toEqual([]);
  expect(payload.savedPhrases[0].sentence).toBe('长期收藏');
  expect(buildConfirmedReceiverSyncPayload(history)).toEqual([]);
  expect(
    mergeCommunicationSupportSettings({ history: [] }, { history }).history
  ).toEqual([]);
});

it('never reads another account or the guest fallback after an account switch', () => {
  const disk = { history: 'guest' };
  let accountId = 'A';
  const scoped = createScopedCommunicationStorage(
    {
      getItem: k => disk[k],
      setItem: (k, v) => {
        disk[k] = v;
      },
      removeItem: k => {
        delete disk[k];
      }
    },
    () => ({ accountId, familyId: 'family', profileId: 'patient' })
  );
  expect(scoped.getItem('history')).toBeUndefined();
  scoped.setItem('history', 'A-only');
  accountId = 'B';
  expect(scoped.getItem('history')).toBeUndefined();
  scoped.setItem('history', 'B-only');
  accountId = 'A';
  expect(scoped.getItem('history')).toBe('A-only');
  expect(disk.history).toBe('guest');
});

it('retains offline edits in the download grace period and distinguishes login, expiry and revocation', async () => {
  let response = snapshot,
    error = null;
  const calls = [];
  const engine = client(async (_, method) => {
    calls.push(method);
    if (error) throw error;
    return response;
  });
  await engine.init();
  await engine.sync();
  await engine.edit('tile', 'water', { label: '本地修改' });
  response = {
    ...snapshot,
    entitlements: { syncWrite: false, download: true }
  };
  calls.length = 0;
  await engine.sync();
  expect(calls).toEqual(['GET']);
  expect(engine.view().queue).toHaveLength(1);
  for (const e of [
    { status: 401 },
    { status: 403, data: { code: 'SUBSCRIPTION_EXPIRED' } },
    { status: 429, data: { code: 'AI_QUOTA_EXCEEDED' } }
  ]) {
    error = e;
    await expect(engine.sync()).rejects.toBe(e);
    expect(engine.view().locked).toBe(false);
  }
  error = { status: 403, data: { code: 'PROFILE_ACCESS_DENIED' } };
  await expect(engine.sync()).rejects.toBe(error);
  expect(engine.view().locked).toBe(true);
  expect(engine.view().resources).toEqual({});
});

it('restores stable IDs and pending operations offline without restoring authorization or duplicating tiles', async () => {
  const first = client(async () => snapshot);
  await first.init();
  await first.sync();
  await first.edit('tile', 'water', { label: '备份中的离线修改' });
  const bytes = await exportCareDeviceArchive(
    { familyId: 'family', profileId: 'patient', token: 'do-not-export' },
    first.archive()
  );
  const zip = await JSZip.loadAsync(bytes);
  const manifest = JSON.parse(
    await zip.file('care-device.json').async('string')
  );
  expect(manifest.token).toBeUndefined();
  expect(manifest.permissions).toBeUndefined();
  expect(manifest.resources[0].id).toBe('water');
  const preview = await previewCareArchive(bytes, {
    familyId: 'family',
    profileId: 'patient'
  });
  const restored = client(async () => {
    throw new Error('offline');
  });
  await restored.init();
  await restored.importPreview(preview);
  await restored.importPreview(preview);
  expect(restored.view().permissions).toEqual([]);
  expect(restored.view().queue).toHaveLength(1);
  expect(restored.view().resources['tile:water'].value.label).toBe(
    '备份中的离线修改'
  );
  await expect(
    previewCareArchive(bytes, { familyId: 'family', profileId: 'someone-else' })
  ).rejects.toThrow('另一患者');
  zip.file(
    'care-device.json',
    JSON.stringify({ ...manifest, profileId: 'tampered' })
  );
  await expect(
    previewCareArchive(await zip.generateAsync({ type: 'uint8array' }), null)
  ).rejects.toThrow('校验');
});

it('preserves local messages and flushes exactly one queued change on each of 100 reconnects', async () => {
  const { createCommunicationRepository } = require('./repository');
  const disk = new Map();
  const repo = createCommunicationRepository({ storage: {
    getItem: key => disk.get(key) ?? null,
    setItem: (key, value) => disk.set(key, value)
  } });
  let online = true;
  const received = [];
  const clientSync = client(async (path, method, op) => {
    if (!online) throw new Error('offline');
    if (method === 'GET') return { ...snapshot, resources: [] };
    received.push(op);
    return { resource: { kind: op.kind, id: op.resourceId, version: 1, value: op.value } };
  });
  await clientSync.init();
  await clientSync.sync();
  const expected = [];
  for (let i = 0; i < 100; i++) {
    online = false;
    const id = 'round-' + i;
    expected.push(id);
    repo.appendCommunicationHistory({ id, direction: 'express', sentence: id, createdAt: 1000 + i });
    await clientSync.edit('tile', id, { label: id });
    await expect(clientSync.sync()).rejects.toThrow('offline');
    expect(clientSync.archive().queue.map(op => op.resourceId)).toEqual([id]);
    online = true;
    await Promise.all([clientSync.sync(), clientSync.sync()]);
    expect(clientSync.archive().queue).toEqual([]);
    expect(received.map(op => op.resourceId)).toEqual(expected);
    // History intentionally retains the latest 50, never uploaded by Care.
    expect(repo.loadCommunicationHistory().map(row => row.id).sort())
      .toEqual(expected.slice(-50).sort());
  }
  expect(new Set(received.map(op => op.operationId)).size).toBe(100);
}, 30000);
