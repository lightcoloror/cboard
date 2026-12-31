import register, {
  SW_ACTIVATED_UPDATE_EVENT,
  SW_AUTO_RELOAD_LOCK_KEY,
  SW_SKIP_WAITING_MESSAGE,
  SW_WAITING_UPDATE_EVENT,
  applyWaitingServiceWorker,
  checkForServiceWorkerUpdate,
  getWaitingServiceWorkerState,
  resetAutoReloadLockForTests,
  subscribeWaitingServiceWorker,
  unregister
} from '../registerServiceWorker';

const eventTarget = values => Object.assign(new EventTarget(), values);
const dispatch = (target, event) => target.dispatchEvent(new Event(event));

describe('registerServiceWorker readiness', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;
  const originalWorker = navigator.serviceWorker;
  const originalLocation = { ...window.location };
  let worker;
  let registration;
  let onUpdate;
  let onCached;
  let onReadiness;
  let stop;

  const flushPromises = async () => {
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
  };
  const makeWorker = (state = 'installing') =>
    eventTarget({
      state,
      scriptURL: `${window.location.origin}/service-worker.js`
    });
  const begin = async () => {
    stop = register(onUpdate, onCached, onReadiness);
    await flushPromises();
  };
  const latestStatus = () => onReadiness.mock.calls.slice(-1)[0][0].status;
  const install = (state = 'installing') => {
    const next = makeWorker(state);
    registration.installing = next;
    dispatch(registration, 'updatefound');
    return next;
  };
  const activate = next => {
    registration.installing = null;
    registration.active = next;
    next.state = 'activated';
    dispatch(next, 'statechange');
  };
  const control = next => {
    worker.controller = next;
    dispatch(worker, 'controllerchange');
  };

  beforeEach(() => {
    resetAutoReloadLockForTests();
    process.env.NODE_ENV = 'production';
    process.env.PUBLIC_URL = '/';
    Object.assign(window.location, originalLocation);
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      value: 'complete'
    });
    registration = eventTarget({
      unregister: jest.fn().mockResolvedValue(true)
    });
    worker = eventTarget({
      controller: null,
      register: jest.fn().mockResolvedValue(registration),
      getRegistration: jest.fn().mockResolvedValue(undefined),
      ready: Promise.resolve(registration)
    });
    navigator.serviceWorker = worker;
    onUpdate = jest.fn();
    onCached = jest.fn();
    onReadiness = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/javascript' }
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    if (stop) stop();
    stop = undefined;
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    navigator.serviceWorker = originalWorker;
    Object.assign(window.location, originalLocation);
    delete document.readyState;
    jest.restoreAllMocks();
  });

  it('waits beyond installation and activation until this page is controlled', async () => {
    await begin();
    expect(worker.register).toHaveBeenCalledWith(
      `${window.location.origin}/service-worker.js`,
      { updateViaCache: 'none' }
    );
    const next = install();
    next.state = 'installed';
    dispatch(next, 'statechange');
    expect(latestStatus()).toBe('preparing');
    expect(onCached).not.toHaveBeenCalled();
    activate(next);
    expect(latestStatus()).toBe('preparing');
    control(next);
    expect(latestStatus()).toBe('ready');
    expect(onCached).toHaveBeenCalledTimes(1);
    dispatch(next, 'statechange');
    dispatch(worker, 'controllerchange');
    expect(onCached).toHaveBeenCalledTimes(1);
    expect(onReadiness.mock.calls).toEqual([
      [{ status: 'preparing' }],
      [{ status: 'ready' }]
    ]);
  });

  it('also waits for activation when controllerchange arrives first', async () => {
    await begin();
    const next = install('activating');
    registration.active = next;
    control(next);
    expect(latestStatus()).toBe('preparing');
    activate(next);
    expect(latestStatus()).toBe('ready');
  });

  it('does not confuse an old controller with the new active worker at the same URL', async () => {
    worker.controller = makeWorker('activated');
    await begin();
    const next = install();
    activate(next);
    expect(latestStatus()).toBe('preparing');
    expect(onUpdate).not.toHaveBeenCalled();
    control(next);
    expect(latestStatus()).toBe('ready');
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('restores readiness for an existing controlled page without replaying notifications', async () => {
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    await begin();
    expect(latestStatus()).toBe('ready');
    expect(onCached).not.toHaveBeenCalled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('observes an installation already in progress when register resolves', async () => {
    registration.installing = makeWorker('installed');
    const next = registration.installing;
    await begin();
    expect(latestStatus()).toBe('preparing');
    activate(next);
    control(next);
    expect(latestStatus()).toBe('ready');
  });

  it('offers an update only after the new version has activated and taken control', async () => {
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    await begin();
    const next = install('installed');
    expect(onUpdate).not.toHaveBeenCalled();
    activate(next);
    expect(onUpdate).not.toHaveBeenCalled();
    control(next);
    dispatch(next, 'statechange');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onCached).not.toHaveBeenCalled();
  });

  it('reports a failed first installation instead of ready', async () => {
    await begin();
    const next = install();
    next.state = 'redundant';
    dispatch(next, 'statechange');
    expect(latestStatus()).toBe('error');
    expect(onCached).not.toHaveBeenCalled();
  });

  it('recognizes a later version update in the same initially uncontrolled page', async () => {
    await begin();
    const first = install();
    activate(first);
    control(first);
    const next = install();
    activate(next);
    control(next);
    expect(onCached).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('treats retirement of the old active worker as preparation, not a failed install', async () => {
    const old = makeWorker('activated');
    registration.active = old;
    worker.controller = old;
    await begin();
    const next = install('installed');
    next.state = 'activating';
    registration.active = next;
    old.state = 'redundant';
    dispatch(old, 'statechange');
    expect(latestStatus()).toBe('preparing');
    activate(next);
    control(next);
    expect(latestStatus()).toBe('ready');
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('preserves a working old version when an update installation fails', async () => {
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    await begin();
    const next = install();
    next.state = 'redundant';
    dispatch(next, 'statechange');
    expect(latestStatus()).toBe('ready');
    expect(registration.unregister).not.toHaveBeenCalled();
  });

  it('recovers the existing worker when offline registration fails', async () => {
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    worker.getRegistration.mockResolvedValue(registration);
    const failure = new TypeError('offline');
    worker.register.mockRejectedValue(failure);
    await begin();
    expect(latestStatus()).toBe('ready');
    expect(registration.unregister).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      'Error during service worker registration:',
      failure
    );
  });

  it('reports registration failure when no usable cache controller exists', async () => {
    worker.register.mockRejectedValue(new TypeError('offline'));
    await begin();
    expect(latestStatus()).toBe('error');
    expect(onCached).not.toHaveBeenCalled();
    expect(registration.unregister).not.toHaveBeenCalled();
  });

  it('forwards readiness and legacy callbacks through the localhost validation path', async () => {
    Object.assign(window.location, {
      hostname: 'localhost',
      origin: 'http://localhost',
      href: 'http://localhost/board/root'
    });
    await begin();
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost/service-worker.js'
    );
    const next = install();
    activate(next);
    control(next);
    expect(latestStatus()).toBe('ready');
    expect(onCached).toHaveBeenCalledTimes(1);
  });

  it('keeps a usable localhost worker when the script check fails', async () => {
    Object.assign(window.location, {
      hostname: 'localhost',
      origin: 'http://localhost',
      href: 'http://localhost/board/root'
    });
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    worker.getRegistration.mockResolvedValue(registration);
    global.fetch.mockResolvedValue({ ok: true, headers: { get: () => null } });
    await begin();
    expect(latestStatus()).toBe('ready');
    expect(worker.register).not.toHaveBeenCalled();
    expect(registration.unregister).not.toHaveBeenCalled();
  });

  it.each(['development', 'test'])(
    'reports unavailable in %s',
    async environment => {
      process.env.NODE_ENV = environment;
      await begin();
      expect(latestStatus()).toBe('unavailable');
      expect(worker.register).not.toHaveBeenCalled();
    }
  );

  it('reports unavailable when service workers are unsupported', async () => {
    navigator.serviceWorker = undefined;
    await begin();
    expect(latestStatus()).toBe('unavailable');
  });

  it('reports unavailable for cross-origin assets', async () => {
    process.env.PUBLIC_URL = 'https://different-origin.invalid/';
    await begin();
    expect(latestStatus()).toBe('unavailable');
    expect(worker.register).not.toHaveBeenCalled();
  });

  it('removes lifecycle listeners and stops callbacks when unmounted', async () => {
    await begin();
    const next = install();
    const removeControllerListener = jest.spyOn(worker, 'removeEventListener');
    const removeRegistrationListener = jest.spyOn(
      registration,
      'removeEventListener'
    );
    const removeWorkerListener = jest.spyOn(next, 'removeEventListener');
    stop();
    activate(next);
    control(next);
    expect(latestStatus()).toBe('preparing');
    expect(onCached).not.toHaveBeenCalled();
    expect(removeControllerListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function)
    );
    expect(removeRegistrationListener).toHaveBeenCalledWith(
      'updatefound',
      expect.any(Function)
    );
    expect(removeWorkerListener).toHaveBeenCalledWith(
      'statechange',
      expect.any(Function)
    );
  });

  it('cancels a pending page-load registration on unmount', async () => {
    Object.defineProperty(document, 'readyState', {
      configurable: true,
      value: 'loading'
    });
    await begin();
    stop();
    window.dispatchEvent(new Event('load'));
    await flushPromises();
    expect(worker.register).not.toHaveBeenCalled();
  });

  it('ignores registration resolving after unmount', async () => {
    let resolveRegistration;
    worker.register.mockReturnValue(
      new Promise(resolve => {
        resolveRegistration = resolve;
      })
    );
    await begin();
    stop();
    registration.active = makeWorker('activated');
    worker.controller = registration.active;
    resolveRegistration(registration);
    await flushPromises();
    expect(latestStatus()).toBe('preparing');
    expect(onCached).not.toHaveBeenCalled();
  });

  it('keeps the two-callback call signature supported', async () => {
    stop = register(onUpdate, onCached);
    await flushPromises();
    const next = install();
    activate(next);
    control(next);
    expect(onCached).toHaveBeenCalledTimes(1);
  });

  it('unregisters only through the explicit cleanup export', async () => {
    unregister();
    await flushPromises();
    expect(registration.unregister).toHaveBeenCalledTimes(1);
    expect(worker.register).not.toHaveBeenCalled();
  });

  describe('explicit update check', () => {
    beforeEach(() => {
      worker.controller = registration.active = makeWorker('activated');
      worker.getRegistration.mockResolvedValue(registration);
      registration.update = jest.fn().mockResolvedValue(registration);
      process.env.REACT_APP_RELEASE_COMMIT = 'a'.repeat(40);
      process.env.REACT_APP_RELEASE_CHANNEL = 'beta';
    });

    it('returns offline without touching the worker or fetching the manifest', async () => {
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      expect(await checkForServiceWorkerUpdate()).toEqual({ status: 'offline' });
      expect(worker.getRegistration).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it.each(['waiting', 'installing'])('activates a %s worker after saving and reloads only when it controls the page', async state => {
      const next = makeWorker(state === 'waiting' ? 'installed' : 'installing');
      next.postMessage = jest.fn();
      if (state === 'waiting') registration.waiting = next;
      else registration.update.mockImplementation(async () => {
        registration.installing = next;
        dispatch(registration, 'updatefound');
      });
      const beforeActivate = jest.fn();
      const onSwitching = jest.fn();
      const reloadPage = jest.fn();
      const result = checkForServiceWorkerUpdate({ beforeActivate, onSwitching, reloadPage });

      await flushPromises();
      if (state === 'installing') {
        expect(next.postMessage).not.toHaveBeenCalled();
        registration.waiting = next;
        registration.installing = null;
        next.state = 'installed';
        dispatch(next, 'statechange');
        await flushPromises();
      }
      expect(registration.update).toHaveBeenCalledTimes(1);
      expect(beforeActivate).toHaveBeenCalledTimes(1);
      expect(onSwitching).toHaveBeenCalledTimes(1);
      expect(next.postMessage).toHaveBeenCalledWith(SW_SKIP_WAITING_MESSAGE);
      dispatch(worker, 'controllerchange');
      expect(reloadPage).not.toHaveBeenCalled();
      activate(next);
      control(next);
      expect(await result).toMatchObject({ status: 'switching' });
      expect(reloadPage).toHaveBeenCalledTimes(1);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it.each([
      ['a', 'beta', 'up-to-date'],
      ['b', 'beta', 'switching'],
      ['b', 'stable', 'error']
    ])('validates a cache-busted manifest (%s, %s)', async (commit, channel, status) => {
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ channel, commit: commit.repeat(40) })
      });
      const beforeActivate = jest.fn();
      const reloadFreshPage = jest.fn();
      expect(await checkForServiceWorkerUpdate({ beforeActivate, reloadFreshPage }))
        .toEqual({ status });
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringMatching(/^\/version\.json\?ts=\d+$/),
        expect.objectContaining({ cache: 'no-store' })
      );
      expect(beforeActivate).toHaveBeenCalledTimes(status === 'switching' ? 1 : 0);
      expect(reloadFreshPage).toHaveBeenCalledTimes(status === 'switching' ? 1 : 0);
    });

    it('times out an unresponsive activation without reloading an old controller', async () => {
      jest.useFakeTimers();
      try {
        const next = makeWorker('installed');
        next.postMessage = jest.fn();
        registration.waiting = next;
        const reloadPage = jest.fn();
        const result = checkForServiceWorkerUpdate({ reloadPage });
        await flushPromises();
        expect(next.postMessage).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(8000);
        expect(await result).toEqual({ status: 'error', reason: 'activation-timeout' });
        control(next);
        expect(reloadPage).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('controlled waiting update notification and safe activation hook', () => {
    it('notifies waiting updates without auto-posting SKIP_WAITING or forcing a reload', async () => {
      const oldWorker = makeWorker('activated');
      registration.active = oldWorker;
      worker.controller = oldWorker;

      const onWaiting = jest.fn();
      const windowEvents = [];
      const onWindowWaiting = event => windowEvents.push(event.detail);
      window.addEventListener(SW_WAITING_UPDATE_EVENT, onWindowWaiting);

      try {
        stop = register(onUpdate, onCached, onReadiness, onWaiting);
        await flushPromises();

        const next = makeWorker('installing');
        next.postMessage = jest.fn();
        registration.installing = next;
        dispatch(registration, 'updatefound');

        next.state = 'installed';
        registration.installing = null;
        registration.waiting = next;
        dispatch(next, 'statechange');
        // Duplicate statechange must not spam repeated waiting events.
        dispatch(next, 'statechange');

        expect(onWaiting).toHaveBeenCalledTimes(1);
        expect(windowEvents).toHaveLength(1);
        expect(windowEvents[0].hasWaitingUpdate).toBe(true);
        expect(windowEvents[0].waitingWorker).toBe(next);
        expect(getWaitingServiceWorkerState().hasWaitingUpdate).toBe(true);
        expect(next.postMessage).not.toHaveBeenCalled();
        expect(onUpdate).not.toHaveBeenCalled();
      } finally {
        window.removeEventListener(SW_WAITING_UPDATE_EVENT, onWindowWaiting);
      }
    });

    it('does not emit a waiting update notification during a cold first installation', async () => {
      const onWaiting = jest.fn();
      stop = register(onUpdate, onCached, onReadiness, onWaiting);
      await flushPromises();

      const first = install('installing');
      first.state = 'installed';
      dispatch(first, 'statechange');

      expect(onWaiting).not.toHaveBeenCalled();
      expect(getWaitingServiceWorkerState().hasWaitingUpdate).toBe(false);
    });

    it('replays an already-waiting worker to late subscribers and flushes before controlled SKIP_WAITING', async () => {
      const oldWorker = makeWorker('activated');
      const waitingWorker = makeWorker('installed');
      const callOrder = [];
      waitingWorker.postMessage = jest.fn(message => {
        callOrder.push(['postMessage', message]);
        activate(waitingWorker);
        registration.waiting = null;
        control(waitingWorker);
      });

      registration.active = oldWorker;
      registration.waiting = waitingWorker;
      worker.controller = oldWorker;

      await begin();

      const subscriber = jest.fn();
      const unsubscribe = subscribeWaitingServiceWorker(subscriber);
      expect(subscriber).toHaveBeenCalledTimes(1);
      expect(subscriber.mock.calls[0][0].waitingWorker).toBe(waitingWorker);

      const activatedEvents = [];
      const onActivatedEvent = event => activatedEvents.push(event.detail);
      window.addEventListener(SW_ACTIVATED_UPDATE_EVENT, onActivatedEvent);
      const reloadPage = jest.fn(() => callOrder.push(['reload']));

      try {
        const result = await applyWaitingServiceWorker({
          beforeActivate: async () => {
            callOrder.push(['flushDrafts']);
          },
          reload: true,
          reloadPage
        });

        expect(result).toEqual({
          applied: true,
          controller: waitingWorker
        });
        expect(callOrder).toEqual([
          ['flushDrafts'],
          ['postMessage', SW_SKIP_WAITING_MESSAGE],
          ['reload']
        ]);
        expect(reloadPage).toHaveBeenCalledTimes(1);
        expect(activatedEvents).toEqual([
          { applied: true, controller: waitingWorker }
        ]);
        expect(getWaitingServiceWorkerState().hasWaitingUpdate).toBe(false);
      } finally {
        unsubscribe();
        window.removeEventListener(SW_ACTIVATED_UPDATE_EVENT, onActivatedEvent);
      }
    });

    it('aborts SKIP_WAITING if beforeActivate fails so unsaved patient input is preserved', async () => {
      const oldWorker = makeWorker('activated');
      const waitingWorker = makeWorker('installed');
      waitingWorker.postMessage = jest.fn();
      registration.active = oldWorker;
      registration.waiting = waitingWorker;
      worker.controller = oldWorker;

      await begin();

      const flushError = new Error('idb-flush-failed');
      const result = await applyWaitingServiceWorker({
        beforeActivate: async () => {
          throw flushError;
        }
      });

      expect(result).toEqual({
        applied: false,
        reason: 'before-activate-failed',
        error: flushError
      });
      expect(waitingWorker.postMessage).not.toHaveBeenCalled();
    });

    it('returns a safe no-op when applyWaitingServiceWorker is called with no waiting worker', async () => {
      registration.active = makeWorker('activated');
      worker.controller = registration.active;
      await begin();

      const result = await applyWaitingServiceWorker();
      expect(result).toEqual({
        applied: false,
        reason: 'no-waiting-worker'
      });
    });
  });

  describe('silent version check on startup and visibilitychange with reload-loop lock', () => {
    let originalReload;
    let reloadMock;

    beforeEach(() => {
      process.env.REACT_APP_RELEASE_COMMIT = 'a'.repeat(40);
      process.env.REACT_APP_RELEASE_CHANNEL = 'beta';
      reloadMock = jest.fn();
      originalReload = window.location.reload;
      Object.defineProperty(window.location, 'reload', {
        configurable: true,
        writable: true,
        value: reloadMock
      });
      registration.update = jest.fn().mockResolvedValue(registration);
    });

    afterEach(() => {
      Object.defineProperty(window.location, 'reload', {
        configurable: true,
        writable: true,
        value: originalReload
      });
      delete document.visibilityState;
    });

    it('auto-posts SKIP_WAITING and reloads once on startup when /version.json is newer and a waiting SW exists', async () => {
      const oldWorker = makeWorker('activated');
      const waitingWorker = makeWorker('installed');
      waitingWorker.postMessage = jest.fn(() => {
        activate(waitingWorker);
        registration.waiting = null;
        control(waitingWorker);
      });
      registration.active = oldWorker;
      registration.waiting = waitingWorker;
      worker.controller = oldWorker;

      const nextCommit = 'b'.repeat(40);
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ channel: 'beta', commit: nextCommit })
      });

      await begin();
      await flushPromises();

      expect(waitingWorker.postMessage).toHaveBeenCalledWith(
        SW_SKIP_WAITING_MESSAGE
      );
      expect(reloadMock).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(SW_AUTO_RELOAD_LOCK_KEY)).toBe(nextCommit);
    });

    it('checks /version.json when returning visible and blocks reload loops via sessionStorage lock', async () => {
      const oldWorker = makeWorker('activated');
      const waitingWorker = makeWorker('installed');
      waitingWorker.postMessage = jest.fn(() => {
        activate(waitingWorker);
        registration.waiting = null;
        control(waitingWorker);
      });
      registration.active = oldWorker;
      worker.controller = oldWorker;

      // Startup reports same version -> no reload
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ channel: 'beta', commit: 'a'.repeat(40) })
      });
      await begin();
      await flushPromises();
      expect(reloadMock).not.toHaveBeenCalled();

      // Hidden visibilitychange must be ignored
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden'
      });
      dispatch(document, 'visibilitychange');
      await flushPromises();
      expect(global.fetch).toHaveBeenCalledTimes(1);

      // Returning visible with a new version and waiting SW activates and reloads once
      const nextCommit = 'c'.repeat(40);
      registration.waiting = waitingWorker;
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => ({ channel: 'beta', commit: nextCommit })
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible'
      });
      dispatch(document, 'visibilitychange');
      await flushPromises();
      expect(waitingWorker.postMessage).toHaveBeenCalledTimes(1);
      expect(reloadMock).toHaveBeenCalledTimes(1);

      // A second visible event with the same commit is blocked by the anti-loop lock
      const anotherWaiting = makeWorker('installed');
      anotherWaiting.postMessage = jest.fn();
      registration.waiting = anotherWaiting;
      dispatch(document, 'visibilitychange');
      await flushPromises();
      expect(anotherWaiting.postMessage).not.toHaveBeenCalled();
      expect(reloadMock).toHaveBeenCalledTimes(1);
    });
  });
});
