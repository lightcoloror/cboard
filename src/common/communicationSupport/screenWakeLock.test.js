import {
  createScreenWakeLockController,
  isScreenWakeLockSupported,
  shouldHoldCommunicationWakeLock
} from './screenWakeLock';

function createMockSentinel() {
  const listeners = new Map();
  const sentinel = {
    released: false,
    release: jest.fn(() => {
      sentinel.released = true;
      const handlers = listeners.get('release') || [];
      handlers.slice().forEach(fn => fn());
      return Promise.resolve();
    }),
    addEventListener: jest.fn((type, handler) => {
      const list = listeners.get(type) || [];
      list.push(handler);
      listeners.set(type, list);
    }),
    removeEventListener: jest.fn((type, handler) => {
      const list = listeners.get(type) || [];
      listeners.set(type, list.filter(fn => fn !== handler));
    }),
    triggerSystemRelease() {
      sentinel.released = true;
      const handlers = listeners.get('release') || [];
      handlers.slice().forEach(fn => fn());
    }
  };
  return sentinel;
}

function createFakeEnv({ supported = true, requestImpl } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const doc = {
    visibilityState: 'visible',
    addEventListener: jest.fn((type, fn) => {
      docListeners.set(type, [...(docListeners.get(type) || []), fn]);
    }),
    removeEventListener: jest.fn((type, fn) => {
      docListeners.set(
        type,
        (docListeners.get(type) || []).filter(h => h !== fn)
      );
    }),
    emit(type) {
      (docListeners.get(type) || []).slice().forEach(fn => fn());
    }
  };
  const win = {
    addEventListener: jest.fn((type, fn) => {
      winListeners.set(type, [...(winListeners.get(type) || []), fn]);
    }),
    removeEventListener: jest.fn((type, fn) => {
      winListeners.set(
        type,
        (winListeners.get(type) || []).filter(h => h !== fn)
      );
    }),
    emit(type) {
      (winListeners.get(type) || []).slice().forEach(fn => fn());
    }
  };
  const request = jest.fn(
    requestImpl || (() => Promise.resolve(createMockSentinel()))
  );
  const nav = supported ? { wakeLock: { request } } : {};
  return { doc, win, nav, request };
}

describe('U1 Screen Wake Lock pure rules & controller', () => {
  test('U1-T01: holds wake lock across all 5 active face-to-face communication scopes and deduplicates sentinel', async () => {
    const base = {
      keepScreenAwakeEnabled: true,
      isBoardMounted: true,
      visibilityState: 'visible',
      coreMode: 'express'
    };
    expect(shouldHoldCommunicationWakeLock(base)).toBe(true);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, coreMode: 'receive' })
    ).toBe(true);
    expect(
      shouldHoldCommunicationWakeLock({
        ...base,
        clarificationActive: true,
        managementOpen: true
      })
    ).toBe(true);
    expect(
      shouldHoldCommunicationWakeLock({
        ...base,
        emergencyOpen: true,
        isBoardEditing: true
      })
    ).toBe(true);
    expect(
      shouldHoldCommunicationWakeLock({
        ...base,
        passportOpen: true,
        accessibilityOpen: true
      })
    ).toBe(true);

    const sentinel = createMockSentinel();
    const env = createFakeEnv({ requestImpl: () => Promise.resolve(sentinel) });
    const controller = createScreenWakeLockController({
      getNavigator: () => env.nav,
      doc: env.doc,
      win: env.win
    });

    await expect(controller.sync(true)).resolves.toBe(true);
    await expect(controller.sync(true)).resolves.toBe(true);
    expect(env.request).toHaveBeenCalledTimes(1);
    expect(env.request).toHaveBeenCalledWith('screen');
    expect(controller.getState()).toMatchObject({
      status: 'active',
      active: true,
      supported: true
    });
    controller.dispose();
  });

  test('U1-T02: releases wake lock immediately when entering management, accessibility, board editing, or welcome guide', async () => {
    const base = {
      keepScreenAwakeEnabled: true,
      isBoardMounted: true,
      visibilityState: 'visible',
      coreMode: 'express'
    };
    expect(
      shouldHoldCommunicationWakeLock({ ...base, managementOpen: true })
    ).toBe(false);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, accessibilityOpen: true })
    ).toBe(false);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, isBoardEditing: true })
    ).toBe(false);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, welcomeOpen: true })
    ).toBe(false);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, keepScreenAwakeEnabled: false })
    ).toBe(false);
    expect(
      shouldHoldCommunicationWakeLock({ ...base, isBoardMounted: false })
    ).toBe(false);

    const sentinel = createMockSentinel();
    const env = createFakeEnv({ requestImpl: () => Promise.resolve(sentinel) });
    const controller = createScreenWakeLockController({
      getNavigator: () => env.nav,
      doc: env.doc,
      win: env.win
    });

    await controller.sync(true);
    expect(sentinel.release).toHaveBeenCalledTimes(0);

    await controller.sync(false);
    expect(sentinel.release).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(false);
    controller.dispose();
  });

  test('U1-T03: releases lock on visibilitychange(hidden) and re-acquires on visibilitychange(visible)', async () => {
    const sentinels = [createMockSentinel(), createMockSentinel()];
    let idx = 0;
    const env = createFakeEnv({
      requestImpl: () => Promise.resolve(sentinels[idx++])
    });
    const controller = createScreenWakeLockController({
      getNavigator: () => env.nav,
      doc: env.doc,
      win: env.win
    });

    await controller.sync(true);
    expect(env.request).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(true);

    env.doc.visibilityState = 'hidden';
    env.doc.emit('visibilitychange');
    expect(sentinels[0].release).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(false);

    env.doc.visibilityState = 'visible';
    env.doc.emit('visibilitychange');
    await Promise.resolve();
    await Promise.resolve();
    expect(env.request).toHaveBeenCalledTimes(2);
    expect(controller.getState().active).toBe(true);

    controller.dispose();
    expect(sentinels[1].release).toHaveBeenCalledTimes(1);
  });

  test('U1-T04: prevents orphan wake-lock leak when sync(false) or dispose() happens while request() is in-flight', async () => {
    let resolveFirst;
    let resolveSecond;
    const firstSentinel = createMockSentinel();
    const secondSentinel = createMockSentinel();
    let call = 0;
    const env = createFakeEnv({
      requestImpl: () =>
        new Promise(resolve => {
          call += 1;
          if (call === 1) resolveFirst = resolve;
          else resolveSecond = resolve;
        })
    });
    const controller = createScreenWakeLockController({
      getNavigator: () => env.nav,
      doc: env.doc,
      win: env.win
    });

    const p1 = controller.sync(true);
    await controller.sync(false);
    resolveFirst(firstSentinel);
    await p1;

    expect(firstSentinel.release).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(false);

    const p2 = controller.sync(true);
    controller.dispose();
    resolveSecond(secondSentinel);
    await p2;

    expect(secondSentinel.release).toHaveBeenCalledTimes(1);
    expect(controller.getState().active).toBe(false);
  });

  test('U1-T05: absorbs passive OS release event without looping and re-acquires on next visible event', async () => {
    const first = createMockSentinel();
    const second = createMockSentinel();
    let count = 0;
    const env = createFakeEnv({
      requestImpl: () => Promise.resolve(count++ === 0 ? first : second)
    });
    const controller = createScreenWakeLockController({
      getNavigator: () => env.nav,
      doc: env.doc,
      win: env.win
    });

    await controller.sync(true);
    expect(env.request).toHaveBeenCalledTimes(1);

    first.triggerSystemRelease();
    expect(env.request).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toMatchObject({
      status: 'idle',
      active: false
    });

    env.doc.visibilityState = 'visible';
    env.doc.emit('visibilitychange');
    await Promise.resolve();
    await Promise.resolve();
    expect(env.request).toHaveBeenCalledTimes(2);
    expect(controller.getState().active).toBe(true);
    controller.dispose();
  });

  test('U1-T06: degrades silently with zero console.error when API is missing or throws NotAllowedError', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(isScreenWakeLockSupported({})).toBe(false);
      const unsupportedEnv = createFakeEnv({ supported: false });
      const unsupportedCtrl = createScreenWakeLockController({
        getNavigator: () => unsupportedEnv.nav,
        doc: unsupportedEnv.doc,
        win: unsupportedEnv.win
      });
      await expect(unsupportedCtrl.sync(true)).resolves.toBe(false);
      expect(unsupportedCtrl.getState()).toMatchObject({
        status: 'unsupported',
        supported: false,
        active: false
      });
      unsupportedCtrl.dispose();

      const rejectedEnv = createFakeEnv({
        requestImpl: () =>
          Promise.reject(
            Object.assign(new Error('Battery Saver'), {
              name: 'NotAllowedError'
            })
          )
      });
      const rejectedCtrl = createScreenWakeLockController({
        getNavigator: () => rejectedEnv.nav,
        doc: rejectedEnv.doc,
        win: rejectedEnv.win
      });
      await expect(rejectedCtrl.sync(true)).resolves.toBe(false);
      expect(rejectedCtrl.getState()).toMatchObject({
        status: 'unavailable',
        supported: true,
        active: false
      });
      expect(errorSpy).not.toHaveBeenCalled();
      rejectedCtrl.dispose();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
