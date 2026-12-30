import {
  SELECTED_TILE_AUTO_READ_STATUS,
  buildSelectedTileAutoReadPlan,
  createSelectedTileAutoReadController,
  isAppendedOutputSequence,
  normalizeSelectedTileAutoReadDelay
} from './selectedTileAutoRead';

function createFakeScheduler() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const clearTimer = jest.fn(id => {
    timers.delete(id);
  });
  const setTimer = jest.fn((callback, delay) => {
    const id = nextId++;
    timers.set(id, { callback, runAt: now + delay, delay });
    return id;
  });
  return {
    setTimer,
    clearTimer,
    getNow: () => now,
    pendingCount: () => timers.size,
    async advanceBy(ms) {
      const target = now + ms;
      while (true) {
        let next = null;
        for (const [id, entry] of timers.entries()) {
          if (entry.runAt <= target && (!next || entry.runAt < next.runAt)) {
            next = { id, ...entry };
          }
        }
        if (!next) break;
        now = next.runAt;
        timers.delete(next.id);
        next.callback();
        await Promise.resolve();
      }
      now = target;
    }
  };
}

describe('S05 selected-tile auto-read', () => {
  test('stays strictly disabled by default and rejects non-boolean truthy flags', () => {
    const output = [{ id: 'water', label: '水' }];
    expect(buildSelectedTileAutoReadPlan(output)).toBeNull();
    expect(buildSelectedTileAutoReadPlan(output, { enabled: false })).toBeNull();
    expect(buildSelectedTileAutoReadPlan(output, { enabled: 'true' })).toBeNull();
    expect(buildSelectedTileAutoReadPlan(output, { enabled: 1 })).toBeNull();
    expect(
      buildSelectedTileAutoReadPlan(output, {
        enabled: true,
        isReviewing: true
      })
    ).toBeNull();
  });

  test('normalizes only allowed delays 5, 10, 15, 30 seconds and defaults to 15', () => {
    expect(normalizeSelectedTileAutoReadDelay(5)).toBe(5);
    expect(normalizeSelectedTileAutoReadDelay(10)).toBe(10);
    expect(normalizeSelectedTileAutoReadDelay(15)).toBe(15);
    expect(normalizeSelectedTileAutoReadDelay(30)).toBe(30);
    expect(normalizeSelectedTileAutoReadDelay(7)).toBe(15);
    expect(normalizeSelectedTileAutoReadDelay(0)).toBe(15);
    expect(normalizeSelectedTileAutoReadDelay(undefined)).toBe(15);
  });

  test('preserves exact order, negation, repeats and whole-sentence cards without synthesis', () => {
    const plan1 = buildSelectedTileAutoReadPlan(
      [{ id: 'me', label: '我' }, { id: 'water', label: '水' }],
      { enabled: true, delaySeconds: 5 }
    );
    expect(plan1.segments.map(s => s.text)).toEqual(['我', '水']);
    expect(plan1.delayMs).toBe(5000);

    const plan2 = buildSelectedTileAutoReadPlan(
      [{ id: 'no', label: '不要' }, { id: 'water', label: '水' }],
      { enabled: true, delaySeconds: 15 }
    );
    expect(plan2.segments.map(s => s.text)).toEqual(['不要', '水']);

    const plan3 = buildSelectedTileAutoReadPlan(
      [
        { id: 'drink-water', label: '喝水' },
        { id: 'drink-water', label: '喝水' }
      ],
      { enabled: true, delaySeconds: 10 }
    );
    expect(plan3.segments.map(s => s.text)).toEqual(['喝水', '喝水']);

    const plan4 = buildSelectedTileAutoReadPlan(
      [{ id: 'whole', label: '我想喝水', vocalization: '我想喝水' }],
      { enabled: true, delaySeconds: 30 }
    );
    expect(plan4.segments.map(s => s.text)).toEqual(['我想喝水']);
    expect(plan4.delayMs).toBe(30000);
  });

  test('blocks ambiguous, unresolved, empty or unreadable tile sequences', () => {
    expect(buildSelectedTileAutoReadPlan([], { enabled: true })).toBeNull();
    expect(
      buildSelectedTileAutoReadPlan(
        [{ id: 'p', label: '张三', ambiguousPerson: true }],
        { enabled: true }
      )
    ).toBeNull();
    expect(
      buildSelectedTileAutoReadPlan(
        [{ id: 'x', label: '未明', needsDisambiguation: true }],
        { enabled: true }
      )
    ).toBeNull();
    expect(
      buildSelectedTileAutoReadPlan([{ id: 'empty', label: '' }], {
        enabled: true
      })
    ).toBeNull();
  });

  test('distinguishes genuine appends from backspace, clear, reorder and replacement', () => {
    const a = { id: 'a', label: '我' };
    const b = { id: 'b', label: '水' };
    expect(isAppendedOutputSequence([], [a])).toBe(true);
    expect(isAppendedOutputSequence([a], [a, b])).toBe(true);
    expect(isAppendedOutputSequence([a], [a, a])).toBe(true);
    expect(isAppendedOutputSequence([a, b], [a])).toBe(false);
    expect(isAppendedOutputSequence([a], [])).toBe(false);
    expect(isAppendedOutputSequence([a, b], [b, a])).toBe(false);
    expect(isAppendedOutputSequence([a], [b])).toBe(false);
  });

  test('triggers once per round, resets on reschedule, pauses/resumes, cancels and disposes cleanly', async () => {
    const scheduler = createFakeScheduler();
    const onTrigger = jest.fn(() => Promise.resolve());
    const onCancelPlayback = jest.fn();
    const statuses = [];
    const controller = createSelectedTileAutoReadController({
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      getNow: scheduler.getNow,
      onTrigger,
      onCancelPlayback,
      onStateChange: state => statuses.push(state.status)
    });

    const plan1 = buildSelectedTileAutoReadPlan([{ id: 'me', label: '我' }], {
      enabled: true,
      delaySeconds: 5
    });
    const plan2 = buildSelectedTileAutoReadPlan(
      [{ id: 'me', label: '我' }, { id: 'water', label: '水' }],
      { enabled: true, delaySeconds: 5 }
    );

    controller.schedule(plan1);
    await scheduler.advanceBy(3000);
    expect(onTrigger).not.toHaveBeenCalled();

    // Reschedule resets full 5s countdown.
    controller.schedule(plan2);
    await scheduler.advanceBy(3000);
    expect(onTrigger).not.toHaveBeenCalled();

    // Pause preserves remaining 2s without firing.
    expect(controller.pause()).toBe(true);
    expect(controller.getState().status).toBe(
      SELECTED_TILE_AUTO_READ_STATUS.paused
    );
    await scheduler.advanceBy(10000);
    expect(onTrigger).not.toHaveBeenCalled();

    // Resume fires only after remaining 2s, once.
    expect(controller.resume()).toBe(true);
    await scheduler.advanceBy(1999);
    expect(onTrigger).not.toHaveBeenCalled();
    await scheduler.advanceBy(1);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onTrigger.mock.calls[0][0]).toBe(plan2);

    await scheduler.advanceBy(30000);
    expect(onTrigger).toHaveBeenCalledTimes(1);

    // Dispose cancels pending timer with zero leak.
    controller.schedule(plan1);
    expect(scheduler.pendingCount()).toBe(1);
    controller.dispose();
    expect(scheduler.pendingCount()).toBe(0);
    await scheduler.advanceBy(10000);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(statuses).toContain(SELECTED_TILE_AUTO_READ_STATUS.waiting);
    expect(statuses).toContain(SELECTED_TILE_AUTO_READ_STATUS.paused);
    expect(statuses).toContain(SELECTED_TILE_AUTO_READ_STATUS.triggered);
  });

  test('stops active playback when cancelled mid-read and invalidates stale callbacks', async () => {
    const scheduler = createFakeScheduler();
    let finishPlayback;
    let isCurrentRef;
    const onTrigger = jest.fn(
      (plan, isCurrent) =>
        new Promise(resolve => {
          isCurrentRef = isCurrent;
          finishPlayback = resolve;
        })
    );
    const onCancelPlayback = jest.fn();
    const controller = createSelectedTileAutoReadController({
      setTimer: scheduler.setTimer,
      clearTimer: scheduler.clearTimer,
      getNow: scheduler.getNow,
      onTrigger,
      onCancelPlayback
    });

    const plan = buildSelectedTileAutoReadPlan(
      [{ id: 'no', label: '不要' }, { id: 'water', label: '水' }],
      { enabled: true, delaySeconds: 5 }
    );
    controller.schedule(plan);
    await scheduler.advanceBy(5000);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(isCurrentRef()).toBe(true);

    expect(controller.cancel()).toEqual({ hadPending: false, hadActive: true });
    expect(onCancelPlayback).toHaveBeenCalledTimes(1);
    expect(isCurrentRef()).toBe(false);

    finishPlayback();
    await Promise.resolve();
  });
});
