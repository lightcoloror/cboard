import { createCareSync } from './careSync';
import {
  careBoardChanges,
  projectCareBoards,
  queueCareBoards
} from './careProjection';
import { createCommunicationRepository } from './repository';
import { exportCareDeviceArchive } from './careDeviceArchive';
import { previewCareArchive } from './careArchiveImport';
import { addCareHandoff, careHandoffs, undoCareMove } from './careHandoff';

const board = {
  kind: 'board',
  id: 'daily',
  value: { name: '日常', tileIds: ['no', 'water'] },
  seq: 1,
  version: 1
};
const tile = id => ({
  kind: 'tile',
  id,
  value: { label: id },
  seq: 1,
  version: 1
});
const snapshot = {
  id: 'patient',
  familyId: 'family',
  permissions: ['read', 'library.edit'],
  cursor: 1,
  resources: [board, tile('no'), tile('water')]
};
function client(request, disk = new Map()) {
  let number = 0;
  return createCareSync({
    accountId: 'day',
    familyId: 'family',
    profileId: 'patient',
    currentAccount: () => 'day',
    newId: () => 'op-' + ++number,
    request,
    storage: {
      get: key => disk.get(key),
      set: (key, value) => disk.set(key, value)
    }
  });
}
const ack = op => ({
  operationId: op.operationId,
  resource: {
    id: op.resourceId,
    kind: op.kind,
    version: op.baseVersion + 1,
    value: op.value
  }
});

test('two cards can reuse one verified household photo without a second upload', async () => {
  const sha256 = 'a'.repeat(64);
  const imageId = 'image-' + sha256;
  const calls = [];
  const engine = client(async (path, method, op) => {
    if (method === 'GET') return snapshot;
    if (path.endsWith('/media')) {
      calls.push(op.mediaId);
      return { id: op.mediaId };
    }
    return ack(op);
  });
  await engine.sync();
  for (const key of ['day', 'night']) {
    const photo = {
      mediaId: key,
      sha256,
      type: 'image/png',
      data: 'same-pixels'
    };
    await engine.addBoardTile(
      'daily',
      key,
      { label: key, mediaId: key },
      photo
    );
  }
  const view = engine.view();
  expect(Object.keys(view.media)).toEqual([imageId]);
  expect(view.resources['tile:day'].value.mediaId).toBe(imageId);
  expect(view.resources['tile:night'].value.mediaId).toBe(imageId);
  await engine.sync();
  expect(calls).toEqual([imageId]);
  expect(engine.archive().queue).toEqual([]);
  expect(engine.archive().resources['board:daily'].value.tileIds).toEqual([
    'no',
    'water',
    'day',
    'night'
  ]);
});

test('a colliding private or mismatched image cannot be reassigned to a family card', async () => {
  const sha256 = 'b'.repeat(64);
  const engine = client(async () => snapshot);
  await engine.sync();
  await engine.addMedia({
    mediaId: 'image-' + sha256,
    sha256,
    visibility: 'private',
    data: 'original'
  });
  const before = engine.archive();
  await expect(
    engine.addBoardTile(
      'daily',
      'draft',
      { label: '新图片', mediaId: 'new' },
      { mediaId: 'new', sha256, data: 'other' }
    )
  ).rejects.toThrow();
  expect(engine.archive()).toEqual(before);
});

test('a failed photo insertion commits neither half, then retries as one durable board edit', async () => {
  const disk = new Map();
  const engine = client(async () => snapshot, disk);
  await engine.sync();
  const photo = { mediaId: 'day-photo', data: 'pixels' };
  const value = { label: '照片', mediaId: photo.mediaId };
  const insert = () => engine.addBoardTile('daily', 'portrait', value, photo);
  const baseline = engine.archive();
  const write = jest.spyOn(disk, 'set').mockImplementationOnce(() => {
    throw new Error('storage full');
  });
  await expect(insert()).rejects.toThrow('storage full');
  expect(engine.archive()).toEqual(baseline);
  expect(await engine.init()).toEqual(baseline);
  await insert();
  expect(write).toHaveBeenCalledTimes(2);
  const reopened = client(async () => snapshot, disk);
  const persisted = await reopened.init();
  expect(persisted.media[photo.mediaId]).toEqual({ ...photo, pending: true });
  expect(persisted.queue.map(op => op.kind)).toEqual(['tile', 'board']);
  expect(persisted.resources['board:daily'].value.tileIds).toEqual([
    'no',
    'water',
    'portrait'
  ]);
  expect(persisted.resources['tile:portrait'].value).toEqual(value);
  await expect(insert()).rejects.toThrow('重复');
  expect(write).toHaveBeenCalledTimes(2);
});

test('a reused operation ID cannot strand a separate note or drop a later queued edit', async () => {
  const engine = client(async (path, method, op) => {
    if (method === 'GET') return snapshot;
    if (op.operationId === 'op-1')
      throw Object.assign(new Error('reused'), {
        status: 409,
        data: { code: 'OPERATION_ID_REUSED' }
      });
    return ack(op);
  });
  await engine.sync();
  await engine.edit('tile', 'water', { label: '第一版' });
  await engine.edit('tile', 'water', { label: '第二版' });
  await addCareHandoff(engine, 'note', '晚班留言');
  await engine.sync();
  expect(engine.view().resources['handoff:note'].pending).toBeFalsy();
  const [conflict] = engine.view().conflicts;
  expect(conflict.reason).toBe('OPERATION_ID_REUSED');
  await engine.resolve(conflict.operation.operationId, 'server');
  const [next] = engine.view().conflicts;
  expect(next.operation.value.label).toBe('第二版');
  await engine.resolve(next.operation.operationId, 'local');
  await engine.sync();
  expect(engine.view().resources['tile:water'].value.label).toBe('第二版');
  expect(engine.view().queue).toEqual([]);
  expect(engine.view().conflicts).toEqual([]);
});

test('an offline message ID collision can retain both notes without rewriting the earlier one', async () => {
  const current = {
    kind: 'handoff',
    id: 'same',
    version: 1,
    value: { message: '白班', turn: 1 }
  };
  const engine = client(async (path, method, op) => {
    if (method === 'GET') return snapshot;
    if (op.resourceId === current.id)
      return { conflict: true, current, operationId: op.operationId };
    return ack(op);
  });
  await engine.sync();
  await addCareHandoff(engine, 'same', '晚班');
  await engine.sync();
  const [conflict] = engine.view().conflicts;
  await engine.resolve(conflict.operation.operationId, 'local');
  expect(engine.archive().queue[0].resourceId).not.toBe('same');
  expect(engine.archive().queue[0].baseVersion).toBe(0);
  await engine.sync();
  expect(
    careHandoffs(engine.view())
      .map(r => r.value.message)
      .sort()
  ).toEqual(['晚班', '白班']);
});

test('a delayed delta cannot rewind the cursor or conceal another caregiver’s photo', async () => {
  const photo = {
    ...tile('portrait'),
    value: { label: '照片', mediaId: 'img' }
  };
  const updated = {
    ...board,
    version: 2,
    seq: 2,
    value: { ...board.value, tileIds: [...board.value.tileIds, photo.id] }
  };
  const reads = [
    {
      ...snapshot,
      cursor: 2,
      resources: [...snapshot.resources.slice(1), updated, photo]
    },
    snapshot,
    { ...snapshot, cursor: 3, resources: [updated, board] }
  ];
  const engine = client(async path =>
    path.endsWith('/media/img')
      ? { data: 'pixels', type: 'image/png' }
      : reads.shift()
  );
  await engine.sync();
  await engine.sync();
  expect(engine.view().cursor).toBe(2);
  await engine.sync();
  const [projected] = projectCareBoards(engine.view());
  expect(projected.layout.tileIds).toEqual(['no', 'water', 'portrait']);
  expect(projected.tiles.find(t => t.id === 'portrait').image).toBe(
    'data:image/png;base64,pixels'
  );
});

test.each(['wrong operation', 'wrong resource', 'empty receipt'])(
  'keeps the original queued operation after a %s, then proceeds once on retry',
  async fault => {
    let fail = true;
    const engine = client(async (path, method, op) => {
      if (method === 'GET') return snapshot;
      const result = ack(op);
      if (!fail) return result;
      if (fault === 'empty receipt') return {};
      if (fault === 'wrong operation') result.operationId = 'old-operation';
      else result.resource.id = 'different';
      return result;
    });
    await engine.sync();
    await engine.edit('tile', 'photo', { label: '相片' });
    const pending = engine.archive().queue;
    await expect(engine.sync()).rejects.toThrow();
    expect(engine.archive().queue).toEqual(pending);
    expect(engine.archive().resources['tile:different']).toBeUndefined();
    fail = false;
    await engine.sync();
    expect(engine.archive().queue).toEqual([]);
    expect(engine.view().resources['tile:photo'].value.label).toBe('相片');
  }
);

test('a photo rejected for ID reuse stays on disk while an independent handoff still reaches the next shift', async () => {
  const posts = [];
  const engine = client(async (path, method, op) => {
    if (method === 'GET') return snapshot;
    if (path.endsWith('/media'))
      throw Object.assign(new Error('photo collision'), {
        status: 409,
        data: { code: 'MEDIA_ID_REUSED' }
      });
    posts.push(op.kind);
    return ack(op);
  });
  await engine.sync();
  await engine.addBoardTile(
    'daily',
    'portrait',
    { label: '照片', mediaId: 'img' },
    { mediaId: 'img', data: 'pixels' }
  );
  await addCareHandoff(engine, 'one', '晚班留言');
  await expect(engine.sync()).rejects.toMatchObject({ status: 409 });
  expect(posts).toEqual(['handoff']);
  expect(engine.archive().queue.map(op => op.kind)).toEqual(['tile', 'board']);
  expect(engine.archive().media.img).toMatchObject({
    data: 'pixels',
    pending: true
  });
  expect(careHandoffs(engine.view())[0].pending).toBeFalsy();
});

describe('shared photo ID collision', () => {
  const local = {
    mediaId: 'legacy',
    data: 'local-pixels',
    sha256: 'c'.repeat(64)
  };
  const replacement = 'photo-' + local.sha256;
  const remote = {
    ...tile('remote'),
    value: { label: '远端', mediaId: 'legacy' }
  };

  async function queued() {
    const disk = new Map();
    const io = { resources: [], uploads: [], posts: [] };
    const request = async (path, method, op) => {
      if (path.endsWith('/media/legacy')) return { data: 'remote-pixels' };
      if (method === 'GET') return { ...snapshot, resources: io.resources };
      if (path.endsWith('/media')) {
        io.uploads.push(op.mediaId);
        if (op.mediaId === 'legacy' || io.occupied)
          throw Object.assign(new Error('photo collision'), {
            status: 409,
            data: { code: 'MEDIA_ID_REUSED' }
          });
        if (io.offline) throw new Error('offline');
        return { id: op.mediaId };
      }
      io.posts.push(op);
      return ack(op);
    };
    const engine = client(request, disk);
    await engine.sync();
    await engine.addMedia(local);
    for (const id of ['one', 'two'])
      await engine.edit('tile', id, { label: id, mediaId: 'legacy' });
    io.resources = [remote];
    return { io, engine, disk, reopen: () => client(request, disk) };
  }

  it('rekeys every new card together, uploads once and keeps the remote bytes under the old ID', async () => {
    const { engine, io, reopen } = await queued();
    await engine.edit('board', 'daily', {
      name: '日常',
      tileIds: ['one', 'two']
    });
    const pending = engine.archive().queue;
    await expect(engine.sync()).resolves.toMatchObject({
      queue: [],
      conflicts: []
    });
    expect(io.uploads).toEqual(['legacy', replacement]);
    expect(io.posts).toEqual(
      pending.map(op =>
        op.kind === 'tile'
          ? { ...op, value: { ...op.value, mediaId: replacement } }
          : op
      )
    );
    const view = await reopen().init();
    expect(view.resources['tile:remote']).toEqual(remote);
    expect(view.media.legacy.data).toBe('remote-pixels');
    expect(view.media[replacement]).toEqual({
      ...local,
      mediaId: replacement,
      pending: false
    });
    expect(view.resources['board:daily'].value.tileIds).toEqual(['one', 'two']);
    for (const id of ['one', 'two'])
      expect(view.resources['tile:' + id].value.mediaId).toBe(replacement);
  });

  it('recovers a persisted uploadFailure on automatic sync, even across a second interruption', async () => {
    const { engine, io, reopen } = await queued();
    io.resources = [];
    await expect(engine.sync()).rejects.toMatchObject({ status: 409 });
    expect(engine.archive().media.legacy.uploadFailure.code).toBe(
      'MEDIA_ID_REUSED'
    );
    expect(io.posts).toEqual([]);
    io.resources = [remote];
    io.offline = true;
    const restarted = reopen();
    await expect(restarted.sync({ automatic: true })).rejects.toThrow(
      'offline'
    );
    const resumed = reopen();
    const state = await resumed.init();
    expect(state.queue.map(op => op.value.mediaId)).toEqual([
      replacement,
      replacement
    ]);
    expect(state.media[replacement]).toEqual({
      ...local,
      mediaId: replacement,
      pending: true
    });
    expect(io.posts).toEqual([]);
    io.offline = false;
    await resumed.sync({ automatic: true });
    expect(io.uploads).toEqual(['legacy', replacement, replacement]);
    expect(resumed.archive().queue).toEqual([]);
    expect(resumed.archive().media.legacy.data).toBe('remote-pixels');
    expect(resumed.archive().media[replacement].data).toBe(local.data);
  });

  it('keeps the local parent chain when a new card was edited again before either upload', async () => {
    const { engine, io } = await queued();
    await engine.edit('tile', 'one', { label: '改名', mediaId: 'legacy' });
    await engine.sync();
    expect(io.posts.map(op => op.value.mediaId)).toEqual([
      replacement,
      replacement,
      replacement
    ]);
    expect(io.posts[2].libraryParent).toBe(io.posts[0].operationId);
    expect(engine.archive().resources['tile:one'].value.label).toBe('改名');
  });

  it('follows a new card through an intervening edit with no photo', async () => {
    const { engine, io } = await queued();
    await engine.edit('tile', 'one', { label: '暂时无图' });
    await engine.edit('tile', 'one', { label: '恢复照片', mediaId: 'legacy' });
    await engine.sync();
    expect(io.posts.map(op => op.value.mediaId)).toEqual([
      replacement,
      replacement,
      undefined,
      replacement
    ]);
    expect(engine.archive().resources['tile:one'].version).toBe(3);
  });

  it('leaves both original references on disk if saving their new ID fails', async () => {
    const { engine, io, disk, reopen } = await queued();
    const previous = engine.archive();
    const write = jest.spyOn(disk, 'set').mockImplementation((key, raw) => {
      if (JSON.parse(raw).media[replacement]) throw new Error('storage full');
      return Map.prototype.set.call(disk, key, raw);
    });
    await expect(engine.sync()).rejects.toThrow('storage full');
    write.mockRestore();
    const resumed = reopen();
    await resumed.init();
    expect(resumed.archive().queue).toEqual(previous.queue);
    expect(resumed.archive().media).toEqual(previous.media);
    expect(io.posts).toEqual([]);
    await resumed.sync();
    expect(io.posts.map(op => op.value.mediaId)).toEqual([
      replacement,
      replacement
    ]);
    expect(resumed.archive().media.legacy.data).toBe('remote-pixels');
  });

  it.each([
    'existing card',
    'nested reference',
    'private photo',
    'taken target',
    'tombstone',
    'broken parent'
  ])('leaves every reference intact on ambiguity (%s)', async reason => {
    const { engine, io, disk, reopen } = await queued();
    if (reason === 'existing card') io.resources.push(tile('two'));
    if (reason === 'nested reference')
      await engine.edit('favorite', 'copy', {
        sentence: '收藏',
        tiles: [{ mediaId: 'legacy' }]
      });
    if (reason === 'private photo')
      await engine.addMedia({ ...local, visibility: 'private' });
    if (reason === 'taken target')
      await engine.addMedia({ mediaId: replacement, data: 'occupied' });
    if (reason === 'tombstone') io.resources = [{ ...remote, deleted: true }];
    if (reason === 'broken parent') {
      await engine.edit('tile', 'one', { label: '改名', mediaId: 'legacy' });
      const [key, raw] = [...disk][0];
      const saved = JSON.parse(raw);
      saved.queue[2].libraryParent = 'unknown';
      disk.set(key, JSON.stringify(saved));
      await engine.init();
    }
    const before = engine.archive();
    await expect(engine.sync()).rejects.toMatchObject({ status: 409 });
    const after = await reopen().init();
    expect(after.queue).toEqual(before.queue);
    expect(after.media.legacy).toMatchObject({
      ...before.media.legacy,
      uploadFailure: { code: 'MEDIA_ID_REUSED' }
    });
    expect(after.media[replacement]?.data).toBe(
      before.media[replacement]?.data
    );
    expect(io.posts).toEqual([]);
  });

  it('stops after a second collision and never sends a dependent card with the wrong photo', async () => {
    const { engine, io, reopen } = await queued();
    io.occupied = true;
    await expect(engine.sync()).rejects.toMatchObject({ status: 409 });
    const resumed = reopen();
    await expect(resumed.sync({ automatic: true })).rejects.toMatchObject({
      status: 409
    });
    expect(io.uploads).toEqual(['legacy', replacement]);
    expect(io.posts).toEqual([]);
    expect(resumed.archive().media[replacement]).toMatchObject({
      data: local.data,
      pending: true,
      uploadFailure: { code: 'MEDIA_ID_REUSED' }
    });
    expect(resumed.archive().media.legacy.data).toBe('remote-pixels');
    expect(resumed.archive().queue.map(op => op.value.mediaId)).toEqual([
      replacement,
      replacement
    ]);
  });
});

test('an unreadable handoff or order is rejected before a backup can hide the valid profile', async () => {
  const identity = { profileId: 'patient', familyId: 'family' };
  const malformed = [
    { kind: 'handoff', id: 'msg', value: { message: {}, turn: 1 }, version: 1 },
    { ...board, alternatives: [{ name: 'invalid' }] }
  ];
  for (const resource of malformed) {
    await expect(
      exportCareDeviceArchive(identity, { resources: { record: resource } })
    ).rejects.toThrow('备份');
  }
});

test('offline backup preserves a deliberate resolution and the unconfirmed versions it refers to', async () => {
  const alternatives = [{ label: '蓝杯' }, { label: '白杯' }];
  const record = {
    ...tile('water'),
    value: alternatives[0],
    alternatives,
    version: 3
  };
  const engine = client(async () => ({ ...snapshot, resources: [record] }));
  await engine.sync();
  await engine.edit('tile', 'water', alternatives[1], 'put', {
    baseVersion: 3,
    resolveAlternatives: true
  });
  const identity = { profileId: 'patient', familyId: 'family' };
  const archive = await exportCareDeviceArchive(identity, engine.archive());
  const preview = await previewCareArchive(archive, identity);
  expect(preview.resources[0].alternatives).toEqual(alternatives);
  expect(preview.queue[0]).toMatchObject({
    baseVersion: 3,
    resolveAlternatives: true,
    value: alternatives[1]
  });
});

test('an upload pause also holds later edits of that photo and its board, without stalling other messages', async () => {
  const calls = [];
  const engine = client(async (path, method, op) => {
    if (method === 'GET') return snapshot;
    if (path.endsWith('/media')) return { id: op.mediaId };
    calls.push(op.resourceId);
    return ack(op);
  });
  await engine.sync();
  await engine.addMedia({ mediaId: 'img', data: 'pixels' });
  await engine.edit('tile', 'portrait', { label: '照片', mediaId: 'img' });
  await engine.edit('tile', 'portrait', { label: '撤销图片' });
  await engine.edit('board', 'daily', {
    ...board.value,
    tileIds: ['portrait', 'no', 'water']
  });
  await engine.edit('favorite', 'separate', { sentence: '轮到晚班' });
  await engine.sync({ skipMediaUploads: true });
  expect(calls).toEqual(['separate']);
  expect(engine.archive().queue).toHaveLength(3);
  await engine.sync();
  expect(calls).toEqual(['separate', 'portrait', 'portrait', 'daily']);
  expect(engine.archive().queue).toHaveLength(0);
});

test('saving a stale single-board projection never deletes a newly received board or photo', async () => {
  const engine = client(async () => snapshot);
  await engine.sync();
  const baseline = projectCareBoards(engine.view());
  const edited = { ...baseline[0], name: '白班编辑' };
  const changes = careBoardChanges(engine.view(), baseline, [edited]);
  await engine.edit('tile', 'night', { label: '夜班照片' });
  await engine.edit('board', 'sleep', { name: '夜间', tileIds: ['night'] });
  await queueCareBoards(engine, [edited], undefined, changes);
  expect(engine.view().resources['board:daily'].value.name).toBe('白班编辑');
  expect(engine.archive().queue.filter(op => op.action === 'delete')).toEqual(
    []
  );
  expect(
    projectCareBoards(engine.view()).find(b => b.id === 'sleep').tiles[0].label
  ).toBe('夜班照片');
});

test('explicit removal is still queued once against the observed tile version', async () => {
  const engine = client(async () => snapshot);
  await engine.sync();
  const before = projectCareBoards(engine.view());
  const after = [{ ...before[0], tiles: before[0].tiles.slice(0, 1) }];
  const changes = careBoardChanges(engine.view(), before, after);
  await queueCareBoards(engine, after, undefined, changes);
  await queueCareBoards(engine, after, undefined, changes);
  expect(
    engine.archive().queue.map(op => [op.action, op.resourceId, op.baseVersion])
  ).toEqual([['put', 'daily', 1], ['delete', 'water', 1]]);
});

test('queuing a stale edit keeps the real revision, without rewriting unedited remote cards', async () => {
  const reads = [
    snapshot,
    {
      ...snapshot,
      cursor: 3,
      resources: [
        { ...tile('water'), version: 2, value: { label: '晚班水杯' } },
        {
          ...board,
          version: 2,
          value: { ...board.value, tileIds: ['water', 'no'] }
        }
      ]
    }
  ];
  const engine = client(async () => reads.shift());
  await engine.sync();
  const before = projectCareBoards(engine.view());
  const after = [{ ...before[0], name: '新名字' }];
  const changes = careBoardChanges(engine.view(), before, after);
  await engine.sync();
  await queueCareBoards(engine, after, undefined, changes);
  expect(engine.archive().queue).toEqual([
    expect.objectContaining({
      kind: 'board',
      baseVersion: 1,
      libraryParent: null,
      value: { name: '新名字', tileIds: ['no', 'water'] }
    })
  ]);
  expect(engine.view().resources['tile:water'].value.label).toBe('晚班水杯');
});

test('device restore retains the offline parent and explicit notes, never granting new permissions', async () => {
  const first = client(async () => snapshot);
  await first.sync();
  await first.edit('board', 'daily', {
    ...board.value,
    tileIds: ['water', 'no']
  });
  await undoCareMove(first, { boardId: 'daily', left: 'no', right: 'water' });
  await addCareHandoff(first, 'one', '请看图板');
  const identity = { profileId: 'patient', familyId: 'family' };
  const archive = await exportCareDeviceArchive(identity, first.archive());
  const preview = await previewCareArchive(archive, identity);
  expect(preview.queue[1].libraryParent).toBe(preview.queue[0].operationId);
  const second = client(async () => {
    throw new Error('offline');
  });
  await second.importPreview(preview);
  await second.importPreview(preview);
  expect(second.archive().queue).toEqual(first.archive().queue);
  expect(second.view().permissions).toEqual([]);
  expect(careHandoffs(second.view()).map(item => item.value.message)).toEqual([
    '请看图板'
  ]);
  expect(careHandoffs({ ...second.view(), locked: true })).toEqual([]);
  expect(
    careHandoffs({ ...second.view(), relationship: { role: 'patient' } })
  ).toEqual([]);
  await expect(addCareHandoff(second, 'one', '改写')).rejects.toThrow(
    '另写一条'
  );
});

test('128 skewed shift pairs retain device-only utterances while replaying only deliberately shared notes', async () => {
  for (let seed = 320800; seed < 320928; seed++) {
    for (const shift of ['day', 'night']) {
      const disk = new Map();
      let now = 1700000000000 + seed * (shift === 'day' ? 1 : -1);
      const storage = {
        getItem: k => disk.get(k) ?? null,
        setItem: (k, v) => disk.set(k, v)
      };
      const repo = createCommunicationRepository({ storage, now: () => now });
      const expected = [];
      const shared = [];
      const engine = client(async (path, method, op) => {
        if (method === 'GET') return snapshot;
        shared.push(op);
        return ack(op);
      }, disk);
      await engine.sync();
      for (let step = 0; step < 3; step++) {
        now -= seed % 1000;
        const id = [shift, seed, step].join('-');
        expected.push(id);
        repo.appendCommunicationHistory({
          id,
          direction: 'express',
          sentence: '本机-' + id
        });
        await addCareHandoff(engine, id, '交接-' + id);
        await addCareHandoff(engine, id, '交接-' + id);
      }
      await Promise.all([engine.sync(), engine.sync()]);
      const reopened = createCommunicationRepository({
        storage,
        now: () => now
      });
      expect(
        reopened
          .loadCommunicationHistory()
          .map(r => r.sentence)
          .sort()
      ).toEqual(expected.map(id => '本机-' + id));
      expect(
        shared.map(op => [op.kind, op.value.message, op.value.turn])
      ).toEqual(expected.map((id, i) => ['handoff', '交接-' + id, i + 1]));
      expect(JSON.stringify(shared)).not.toContain('本机-');
      expect(engine.archive().queue).toEqual([]);
    }
  }
}, 30000);
