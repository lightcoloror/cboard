import { Blob } from 'buffer';
import { createAudioOutbox, createMemoryAudioOutboxStore } from './audioOutbox';
import {
  createTurnInterruptCoordinator,
  isTurnResultAcceptable
} from './turnInterruptCoordinator';

test('stops playing and queued speech immediately, increments generation, then opens after the tail', async () => {
  let now = 0;
  let finishTail;
  let sequence = 0;
  const order = [];
  const turns = createTurnInterruptCoordinator({
    tailMs: 250,
    now: () => now,
    makeId: () => `id-${++sequence}`,
    delay: ms =>
      new Promise(resolve => {
        finishTail = () => {
          now += ms;
          resolve();
        };
      })
  });
  const before = turns.playbackToken();
  turns.registerPlayback(() => {
    order.push('device stopped');
    expect(turns.accepts(before)).toBe(false);
  });
  turns.registerPlayback(() => {
    order.push('queue cleared');
  });
  turns.press();
  expect(order).toEqual(['device stopped', 'queue cleared']);
  expect(turns.playbackToken().generation).toBe(before.generation + 1);
  const next = turns.beginCapture('scope');
  const ready = next.ready().then(open => {
    if (open) order.push('microphone');
  });
  expect(turns.canPlay()).toBe(false);
  expect(turns.registerPlayback(jest.fn())).toBeNull();
  expect(order).toHaveLength(2);
  finishTail();
  await ready;
  expect(now).toBe(250);
  expect(order).toEqual(['device stopped', 'queue cleared', 'microphone']);
  turns.endCapture(next);
  expect(turns.canPlay()).toBe(true);
});

test('stale ASR and TTS callbacks, duplicate readiness and replaced tail waits are rejected', async () => {
  let sequence = 0;
  let now = 1;
  const gates = [];
  const turns = createTurnInterruptCoordinator({
    now: () => now,
    makeId: () => `id-${++sequence}`,
    delay: () =>
      new Promise(resolve => {
        gates.push(resolve);
      })
  });
  const old = turns.beginCapture('scope');
  const staleReady = old.ready();
  const next = turns.beginCapture('scope');
  const currentReady = next.ready();
  const accepted = jest.fn();
  if (turns.accepts(old)) accepted();
  expect(accepted).not.toHaveBeenCalled();
  expect(turns.accepts(next)).toBe(true);
  expect(isTurnResultAcceptable(next, { ...next, accountScope: 'other' })).toBe(
    false
  );
  expect(
    isTurnResultAcceptable(next, { ...next, generation: old.generation })
  ).toBe(false);
  now += 250;
  gates.forEach(resolve => resolve());
  await expect(staleReady).resolves.toBe(false);
  await expect(currentReady).resolves.toBe(true);
  await expect(next.ready()).resolves.toBe(false);
  turns.abort(next);
  expect(turns.accepts(next)).toBe(false);
});

test('offline revocation survives a restarted worker and replays the same opId ahead of all audio', async () => {
  let online = false;
  let sequence = 0;
  let now = 1000;
  const order = [];
  const store = createMemoryAudioOutboxStore();
  const makeId = () => `id-${++sequence}`;
  const revoke = jest.fn(async row => {
    order.push('revoke');
    if (revoke.mock.calls.length === 1) throw new TypeError('ACK lost');
    return { opId: row.opId, revoked: true };
  });
  const make = () =>
    createAudioOutbox({
      store,
      getScope: () => 'scope',
      online: () => online,
      now: () => now,
      hash: async () => 'fixture-hash',
      transport: {
        revoke,
        async init() {
          order.push('init');
          return { uploadOffset: 0 };
        },
        async put() {
          order.push('chunk');
          return { uploadOffset: 1 };
        },
        async commit() {
          return { audioReceipt: 'audio', recognitionId: 'asr' };
        },
        async result() {
          return { text: 'old turn' };
        }
      }
    });
  const offline = make();
  const turns = createTurnInterruptCoordinator({ tailMs: 0, makeId });
  turns.configure({ enqueueRevocation: op => offline.enqueueRevocation(op) });
  const old = turns.beginCapture('scope');
  await old.ready();
  await offline.enqueue(new Blob(['a']), {
    audioId: 'old-audio',
    accountScope: 'scope',
    draftId: old.turnId,
    draftGeneration: old.generation
  });
  turns.endCapture(old);
  const next = turns.beginCapture('scope', { playedPrefix: '已播' });
  await offline.wake();
  const pending = (await store.list('scope')).find(
    row => row.kind === 'control'
  );
  expect(pending).toMatchObject({
    turnId: old.turnId,
    generation: old.generation,
    playedPrefix: '已播'
  });
  expect(revoke).not.toHaveBeenCalled();
  online = true;
  const restarted = make();
  await restarted.wake();
  expect(order).toEqual(['revoke']);
  now += 1000;
  await restarted.wake();
  expect(order).toEqual(['revoke', 'revoke', 'init', 'chunk']);
  expect(revoke.mock.calls.map(([op]) => op.opId)).toEqual([
    pending.opId,
    pending.opId
  ]);
  expect(
    (await store.list('scope')).find(row => row.audioId === 'old-audio')
      .resultPayload
  ).toEqual({ text: 'old turn' });
  expect(turns.accepts(old)).toBe(false);
  expect(turns.accepts(next)).toBe(true);
});
