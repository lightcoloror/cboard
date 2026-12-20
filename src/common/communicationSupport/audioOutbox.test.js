import { Blob } from 'buffer';
import { createHash } from 'crypto';
import { runInThisContext } from 'vm';
import { indexedDB } from 'fake-indexeddb';
import {
  AUDIO_OUTBOX_STATES as S,
  createAudioOutbox,
  createAudioOutboxTransport,
  createIndexedDbAudioOutboxStore,
  createMemoryAudioOutboxStore,
  createOutboxHttpRequest
} from './audioOutbox';

const scope = 'account-a';
const audio = new Blob(['abcdefgh'], { type: 'audio/wav' });
const meta = {
  accountScope: scope,
  audioId: 'audio-1',
  draftId: 'turn-1',
  draftGeneration: 3
};
const hash = async blob =>
  createHash('sha256')
    .update(Buffer.from(await blob.arrayBuffer()))
    .digest('hex');
let dbSequence = 0;

function fixture(store = createMemoryAudioOutboxStore()) {
  let now = 1000;
  let online = true;
  let activeScope = scope;
  let offset = 0;
  const events = [];
  const receipt = { audioReceipt: 'receipt', recognitionId: 'recognition' };
  const transport = {
    init: jest.fn(async () => ({ uploadOffset: offset })),
    status: jest.fn(async () => ({ uploadOffset: offset })),
    put: jest.fn(async (row, chunk) => {
      offset = Math.max(offset, row.uploadOffset + chunk.size);
      return { uploadOffset: offset };
    }),
    commit: jest.fn(async () => receipt),
    result: jest.fn(async () => ({ text: '识别文本' })),
    revoke: jest.fn(async row => ({ opId: row.opId, revoked: true }))
  };
  const make = (storage = store) => {
    const outbox = createAudioOutbox({
      store: storage,
      transport,
      getScope: () => activeScope,
      now: () => now,
      hash,
      online: () => online,
      chunkBytes: 4
    });
    outbox.subscribe(event => {
      events.push(event.status);
    });
    return outbox;
  };
  return {
    make,
    receipt,
    store,
    events,
    transport,
    setOffset: value => {
      offset = value;
    },
    offline: () => {
      online = false;
    },
    online: () => {
      online = true;
    },
    setScope: value => {
      activeScope = value;
    },
    advance: ms => {
      now += ms;
    },
    row: async () =>
      (await store.list(scope)).find(row => row.audioId === meta.audioId)
  };
}

test('persists a WAV atomically, walks all eight states and clears the Blob after storing the result', async () => {
  const f = fixture();
  const outbox = f.make();
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY, blob: audio });
  await expect(outbox.acknowledge(meta.audioId)).resolves.toBe(true);
  expect(
    f.events.filter((value, index) => f.events.indexOf(value) === index)
  ).toEqual([
    S.STAGING,
    S.READY,
    S.UPLOADING,
    S.UPLOADED,
    S.RECOGNIZING,
    S.RESULT_READY,
    S.GC_PENDING,
    S.DONE
  ]);
  expect(await f.row()).toMatchObject({
    ...meta,
    ...f.receipt,
    totalBytes: 8,
    uploadOffset: 8,
    sha256: await hash(audio),
    resultPayload: { text: '识别文本' },
    status: S.DONE
  });
  expect((await f.row()).blob).toBeUndefined();
  expect(f.transport.put.mock.calls.map(([row]) => row.uploadOffset)).toEqual([
    0,
    4
  ]);
});

test('a new IndexedDB connection recovers an offline recording', async () => {
  // Jest's jsdom realm omits structuredClone. Node's clone handles the same
  // Blob representation used by the fixture and fake IndexedDB.
  const originalClone = global.structuredClone;
  global.structuredClone = runInThisContext('structuredClone');
  try {
    const name = `audio-outbox-test-${++dbSequence}`;
    const store = createIndexedDbAudioOutboxStore(indexedDB, name);
    const f = fixture(store);
    f.offline();
    const original = f.make();
    await original.enqueue(audio, meta);
    await original.wake();
    expect(await f.row()).toMatchObject({
      status: S.READY,
      blob: expect.anything()
    });
    expect(f.transport.init).not.toHaveBeenCalled();
    f.online();
    const recovered = f.make(createIndexedDbAudioOutboxStore(indexedDB, name));
    await recovered.wake();
    expect(await f.row()).toMatchObject({ status: S.RESULT_READY, uploadOffset: 8, blob: expect.anything() });
    const pending = jest.fn();
    const nextPage = f.make(createIndexedDbAudioOutboxStore(indexedDB, name));
    nextPage.subscribePendingResults(pending);
    await nextPage.wake();
    expect(pending).toHaveBeenLastCalledWith([{ audioId: meta.audioId, accountScope: scope, text: '识别文本' }]);
    await nextPage.acknowledge(meta.audioId);
    expect(pending).toHaveBeenLastCalledWith([]);
    expect(await f.row()).toMatchObject({ status: S.DONE });
    expect((await f.row()).blob).toBeUndefined();
  } finally {
    global.structuredClone = originalClone;
  }
});

test('expired leases are reclaimed and a delayed owner cannot overwrite a newer receipt', async () => {
  const f = fixture();
  let release;
  let signalStarted;
  const started = new Promise(resolve => {
    signalStarted = resolve;
  });
  f.transport.init.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        release = resolve;
        signalStarted();
      })
  );
  const first = f.make();
  await first.enqueue(audio, meta);
  await started;
  const claimed = await f.row();
  expect(claimed.leaseGeneration).toBeGreaterThan(0);
  const restarted = f.make();
  await restarted.wake();
  expect(f.transport.init).toHaveBeenCalledTimes(1);
  f.advance(60001);
  await restarted.wake();
  const done = await f.row();
  release({ uploadOffset: 0 });
  await first.wake();
  expect(await f.row()).toEqual(done);
  expect(done.status).toBe(S.RESULT_READY);
  expect(done.leaseGeneration).toBeGreaterThan(claimed.leaseGeneration);
});

test('retries the same chunk and commit after their ACKs are lost', async () => {
  const f = fixture();
  const outbox = f.make();
  f.transport.put.mockImplementationOnce(async () => {
    f.setOffset(4);
    throw new TypeError('Connection reset after chunk commit');
  });
  f.transport.commit.mockRejectedValueOnce(
    Object.assign(new Error('commit timeout'), { status: 503 })
  );
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(await f.row()).toMatchObject({
    status: S.RETRY_WAIT,
    uploadOffset: 0,
    blob: audio
  });
  f.advance(1000);
  await outbox.wake();
  expect(await f.row()).toMatchObject({
    status: S.RETRY_WAIT,
    uploadOffset: 8,
    blob: audio
  });
  f.advance(1000);
  await outbox.wake();
  expect(f.transport.put.mock.calls.map(([row]) => row.uploadOffset)).toEqual([
    0,
    0,
    4
  ]);
  expect(f.transport.commit.mock.calls.map(([row]) => row.audioId)).toEqual([
    'audio-1',
    'audio-1'
  ]);
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY, ...f.receipt });
});

test('queries the authoritative offset after a PUT conflict and resumes at that byte', async () => {
  const f = fixture();
  f.transport.put.mockImplementationOnce(async () => {
    f.setOffset(6);
    throw Object.assign(new Error('offset conflict'), { status: 409 });
  });
  const outbox = f.make();
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(f.transport.status).toHaveBeenCalledTimes(1);
  expect(
    f.transport.put.mock.calls.map(([row, chunk]) => [
      row.uploadOffset,
      chunk.size
    ])
  ).toEqual([[0, 4], [6, 2]]);
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY });
});

test('quota exhaustion pauses new recording and preserves older rows and the current WAV for manual retry', async () => {
  const store = createMemoryAudioOutboxStore();
  const f = fixture(store);
  f.offline();
  const outbox = f.make();
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  const update = store.update;
  const quota = Object.assign(new Error('storage full'), {
    name: 'QuotaExceededError'
  });
  store.update = jest.fn(async (key, change) => {
    if (key.includes('audio-2')) throw quota;
    return update(key, change);
  });
  await expect(
    outbox.enqueue(audio, { ...meta, audioId: 'audio-2' })
  ).rejects.toBe(quota);
  expect(outbox.canRecord()).toBe(false);
  expect(await f.row()).toMatchObject({ blob: audio, status: S.READY });
  expect(f.events).toContain('QUOTA_PAUSED');
  f.setScope('account-b');
  expect(outbox.canRecord()).toBe(true);
  await outbox.retry();
  f.setScope(scope);
  expect(outbox.canRecord()).toBe(false);
  store.update = update;
  await outbox.retry();
  expect(outbox.canRecord()).toBe(true);
  expect((await store.list(scope)).map(row => row.audioId)).toEqual([
    'audio-1',
    'audio-2'
  ]);
});

test('GC can recover after a failed deletion and a restart between deletion and DONE', async () => {
  const base = createMemoryAudioOutboxStore();
  let failDelete = true;
  let failDone = true;
  const store = {
    list: base.list,
    update(key, transform) {
      return base.update(key, previous => {
        const next = transform(previous);
        if (
          next?.status === S.GC_PENDING &&
          !next.blob &&
          previous.blob &&
          failDelete
        ) {
          failDelete = false;
          throw new Error('Blob deletion failed');
        }
        if (next?.status === S.DONE && failDone) {
          failDone = false;
          throw new Error('Restart before DONE');
        }
        return next;
      });
    }
  };
  const f = fixture(store);
  const outbox = f.make();
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  await outbox.acknowledge(meta.audioId);
  expect(await f.row()).toMatchObject({
    status: S.RETRY_WAIT,
    resumeStatus: S.GC_PENDING,
    blob: audio,
    resultPayload: { text: '识别文本' }
  });
  f.advance(100000);
  await f.make().wake();
  expect(await f.row()).toMatchObject({
    status: S.RETRY_WAIT,
    resumeStatus: S.GC_PENDING
  });
  expect((await f.row()).blob).toBeUndefined();
  f.advance(100000);
  await f.make().wake();
  expect(await f.row()).toMatchObject({
    status: S.DONE,
    resultPayload: { text: '识别文本' }
  });
  expect(f.transport.result).toHaveBeenCalledTimes(1);
});

test('keeps a failed recording in its original account and scopes retry to the current account', async () => {
  const f = fixture();
  const outbox = f.make();
  f.transport.init.mockRejectedValueOnce(
    Object.assign(new Error('forbidden'), { status: 403 })
  );
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(await f.row()).toMatchObject({ status: S.BLOCKED, blob: audio });
  f.setScope('account-b');
  await outbox.retry();
  expect(f.transport.init).toHaveBeenCalledTimes(1);
  f.setScope(scope);
  await outbox.retry();
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY });
});

test('Wave 2 API uses resource-specific POST, binary PUT and GET status to resume recognition', async () => {
  const request = jest
    .fn()
    .mockResolvedValueOnce({ uploadOffset: 0 })
    .mockResolvedValueOnce({ uploadOffset: 8 })
    .mockResolvedValueOnce({ recognitionId: 'r', recognitionStatus: 'queued' })
    .mockResolvedValueOnce({
      recognitionId: 'r',
      recognitionStatus: 'completed',
      recognitionResult: { text: 'ok' }
    });
  const transport = createAudioOutboxTransport({
    request,
    base: '/gpt/communication'
  });
  const row = {
    ...meta,
    blob: audio,
    sha256: 'archive-sha',
    totalBytes: 8,
    uploadOffset: 0,
    recognitionId: 'r'
  };
  await transport.init(row);
  await transport.put(row, audio, 'chunk-sha');
  expect(await transport.result(row)).toEqual({ text: 'ok' });
  expect(request.mock.calls[0]).toEqual([
    '/gpt/communication/audio-uploads/audio-1',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        sha256: 'archive-sha',
        totalBytes: 8,
        contentType: 'audio/wav',
        turnId: 'turn-1',
        generation: 3
      })
    }),
    scope
  ]);
  expect(request.mock.calls[1][1]).toMatchObject({
    method: 'PUT',
    body: audio,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Upload-Offset': '0',
      'X-Chunk-Sha256': 'chunk-sha'
    }
  });
  expect(request.mock.calls[2][1]).toBeUndefined();
  expect(request.mock.calls[3][0]).toMatch(/\/commit$/);
});

test('429 preserves retry delay and uses only the current account credentials', async () => {
  const fetch = jest.fn(async () => ({
    ok: false,
    status: 429,
    headers: { get: () => '7' }
  }));
  const request = createOutboxHttpRequest({
    getIdentity: () => ({ scope, token: 'fixture' }),
    fetch
  });
  await expect(request('/test', {}, 'account-b')).rejects.toMatchObject({
    status: 425
  });
  expect(fetch).not.toHaveBeenCalled();
  await expect(request('/test', {}, scope)).rejects.toMatchObject({
    status: 429,
    retryAfter: 7000
  });
  expect(fetch.mock.calls[0][1].headers).toEqual({
    Authorization: 'Bearer fixture'
  });
});

test.each([{ code: 'TURN_REVOKED' }, { error: { code: 'TURN_REVOKED' } }])(
  'preserves the turn revocation code from HTTP 409 (%j)',
  async body => {
    const request = createOutboxHttpRequest({
      getIdentity: () => ({ scope, token: 'fixture' }),
      fetch: async () => ({
        ok: false, status: 409, json: async () => body
      })
    });
    await expect(request('/test', {}, scope)).rejects.toMatchObject({
      status: 409, code: 'TURN_REVOKED'
    });
  }
);

test('a sealed revoked recording completes without delivering a transcript', async () => {
  const request = jest.fn(async () => ({
    recognitionId: 'r',
    recognitionStatus: 'revoked',
    recognitionResult: { text: 'superseded' }
  }));
  const transport = createAudioOutboxTransport({
    request,
    base: '/gpt/communication'
  });
  await expect(
    transport.result({ ...meta, recognitionId: 'r' })
  ).resolves.toEqual({ revoked: true });
});

test('the attached worker recovers on startup, online, and visible transitions', async () => {
  const f = fixture();
  f.offline();
  const outbox = f.make();
  const windowEvents = new EventTarget();
  const documentEvents = Object.assign(new EventTarget(), { hidden: true });
  const detach = outbox.attach(windowEvents, documentEvents);
  try {
    await outbox.enqueue(audio, meta);
    await outbox.wake();
    expect(await f.row()).toMatchObject({ status: S.READY });
    f.online();
    windowEvents.dispatchEvent(new Event('online'));
    await outbox.wake();
    expect(await f.row()).toMatchObject({ status: S.RESULT_READY });

    f.offline();
    await outbox.enqueue(audio, { ...meta, audioId: 'audio-2' });
    await outbox.wake();
    f.online();
    documentEvents.hidden = false;
    documentEvents.dispatchEvent(new Event('visibilitychange'));
    await outbox.wake();
    expect(
      (await f.store.list(scope)).every(row => row.status === S.RESULT_READY)
    ).toBe(true);
  } finally {
    detach();
  }
});

test.each(['init', 'put', 'commit', 'result'])('cleans a revoked upload during %s without recovering a transcript', async step => {
  const f = fixture();
  const outbox = f.make();
  const pending = jest.fn();
  outbox.subscribePendingResults(pending);
  f.transport[step].mockRejectedValueOnce({ status: 409, code: 'TURN_REVOKED' });
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(await f.row()).toMatchObject({ status: S.DONE, resultPayload: { revoked: true }, blob: undefined });
  expect(pending.mock.calls.every(([results]) => results.length === 0)).toBe(true);
});

test.each(['put', 'commit', 'result'])('rebuilds the upload from byte zero after %s loses its session', async step => {
  const f = fixture();
  const outbox = f.make();
  f.transport[step].mockImplementationOnce(async () => {
    f.setOffset(0);
    throw { status: 404, code: 'UPLOAD_NOT_FOUND' };
  });
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(f.transport.init.mock.calls.map(([row]) => row.uploadOffset)).toEqual([0, 0]);
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY, blob: audio, ...f.receipt });
});

test('persistent missing sessions back off and explicit abandon releases the WAV offline', async () => {
  const f = fixture();
  const outbox = f.make();
  f.transport.put.mockRejectedValue({ status: 404, code: 'UPLOAD_NOT_FOUND' });
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  expect(f.transport.init).toHaveBeenCalledTimes(2);
  expect(await f.row()).toMatchObject({ status: S.RETRY_WAIT, resumeStatus: S.READY, blob: audio });
  f.setScope('account-b');
  await expect(outbox.abandon(meta.audioId, scope)).resolves.toBe(false);
  f.setScope(scope);
  f.offline();
  await expect(outbox.abandon(meta.audioId)).resolves.toBe(true);
  expect(await f.row()).toMatchObject({ status: S.DONE, blob: undefined, resultPayload: null });
});

test.each([true, false])('legacy GC without acknowledgement returns its result (WAV present: %s)', async hasBlob => {
  const f = fixture();
  const outbox = f.make();
  await outbox.enqueue(audio, meta);
  await outbox.wake();
  const row = await f.row();
  await f.store.update(row.key, current => ({
    ...current, status: S.GC_PENDING, blob: hasBlob ? audio : undefined
  }));
  const restarted = f.make();
  const pending = jest.fn();
  restarted.subscribePendingResults(pending);
  await restarted.wake();
  expect(await f.row()).toMatchObject({ status: S.RESULT_READY, blob: hasBlob ? audio : undefined });
  expect(pending).toHaveBeenLastCalledWith([{ audioId: meta.audioId, accountScope: scope, text: '识别文本' }]);
  await restarted.acknowledge(meta.audioId);
  expect(await f.row()).toMatchObject({ status: S.DONE, blob: undefined });
});

test('uses one Omni request across duplicate enqueue and wake, with no ASR send on success', async () => {
  const f = fixture();
  f.transport.recognizeOmni = jest.fn(async () => ({ text: '想喝水', concepts: ['补水'] }));
  const outbox = f.make();
  await Promise.all([
    outbox.enqueue(audio, { ...meta, omniEligible: true }),
    outbox.enqueue(audio, { ...meta, omniEligible: true })
  ]);
  await Promise.all([outbox.wake(), outbox.wake()]);
  expect(f.transport.recognizeOmni).toHaveBeenCalledTimes(1);
  expect(f.transport.init).not.toHaveBeenCalled();
  expect((await f.row()).resultPayload).toEqual({ text: '想喝水', concepts: ['补水'] });
});

test('falls back to one resumable ASR session after Omni is unavailable', async () => {
  const f = fixture();
  f.transport.recognizeOmni = jest.fn(async () => null);
  const outbox = f.make();
  await outbox.enqueue(audio, { ...meta, omniEligible: true });
  await outbox.wake();
  await outbox.retry();
  expect(f.transport.recognizeOmni).toHaveBeenCalledTimes(1);
  expect(f.transport.init).toHaveBeenCalledTimes(1);
  expect(f.transport.commit).toHaveBeenCalledTimes(1);
  expect((await f.row()).resultPayload).toEqual({ text: '识别文本' });
});

test.each(['revoke', 'scope change'])('discards a late Omni success after %s', async operation => {
  const f = fixture();
  let finish;
  let started;
  const start = new Promise(resolve => { started = resolve; });
  f.transport.recognizeOmni = jest.fn((row, signal) => {
    started(signal);
    return new Promise(resolve => { finish = resolve; });
  });
  const outbox = f.make();
  const results = [];
  outbox.subscribePendingResults(rows => results.push(...rows));
  await outbox.enqueue(audio, { ...meta, omniEligible: true });
  const signal = await start;
  if (operation === 'revoke') {
    await outbox.enqueueRevocation({
      accountScope: scope, turnId: meta.draftId, generation: meta.draftGeneration, opId: 'cancel-fixture'
    });
  } else {
    f.setScope('another-account');
    outbox.scopeChanged();
  }
  expect(signal.aborted).toBe(true);
  finish({ text: '迟到结果', concepts: ['迟到'] });
  await outbox.wake();
  expect(results).toEqual([]);
  expect((await f.row()).resultPayload?.text).toBeUndefined();
  expect(f.transport.init).not.toHaveBeenCalled();
});
