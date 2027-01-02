import { useEffect, useRef } from 'react';

export function isScreenWakeLockSupported(
  nav = typeof window !== 'undefined' ? window.navigator : undefined
) {
  return Boolean(
    nav &&
      nav.wakeLock &&
      typeof nav.wakeLock.request === 'function'
  );
}

export function shouldHoldCommunicationWakeLock({
  keepScreenAwakeEnabled = true,
  isBoardMounted = false,
  visibilityState = 'visible',
  coreMode = 'express',
  emergencyOpen = false,
  clarificationActive = false,
  passportOpen = false,
  managementOpen = false,
  accessibilityOpen = false,
  isBoardEditing = false,
  welcomeOpen = false
} = {}) {
  if (!keepScreenAwakeEnabled || !isBoardMounted) return false;
  if (visibilityState !== 'visible') return false;

  if (emergencyOpen || clarificationActive || passportOpen) return true;

  if (managementOpen || accessibilityOpen || isBoardEditing || welcomeOpen) {
    return false;
  }

  return coreMode === 'express' || coreMode === 'receive';
}

export function createScreenWakeLockController({
  getNavigator = () =>
    typeof window !== 'undefined' ? window.navigator : undefined,
  doc = typeof document !== 'undefined' ? document : null,
  win = typeof window !== 'undefined' ? window : null,
  onStateChange = null
} = {}) {
  let desired = false;
  let disposed = false;
  let generation = 0;
  let sentinel = null;
  let sentinelReleaseHandler = null;
  let inFlightPromise = null;
  let inFlightGeneration = 0;
  let status = isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported';

  function notify(nextStatus) {
    status = nextStatus;
    if (typeof onStateChange === 'function') {
      try {
        onStateChange(getState());
      } catch (_) {}
    }
  }

  function detachSentinel(target) {
    if (!target) return;
    if (sentinelReleaseHandler && typeof target.removeEventListener === 'function') {
      try {
        target.removeEventListener('release', sentinelReleaseHandler);
      } catch (_) {}
    }
    if (target === sentinel) {
      sentinel = null;
      sentinelReleaseHandler = null;
    }
  }

  function releaseCurrentSentinel() {
    generation += 1;
    inFlightPromise = null;
    inFlightGeneration = 0;
    const current = sentinel;
    detachSentinel(current);
    if (current && current.released !== true && typeof current.release === 'function') {
      try {
        const result = current.release();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch (_) {}
    }
  }

  function getVisibilityState() {
    if (!doc || typeof doc.visibilityState !== 'string') return 'visible';
    return doc.visibilityState;
  }

  function acquire() {
    const nav = getNavigator();
    if (!isScreenWakeLockSupported(nav)) {
      releaseCurrentSentinel();
      notify('unsupported');
      return Promise.resolve(false);
    }

    if (disposed || !desired || getVisibilityState() !== 'visible') {
      releaseCurrentSentinel();
      notify('idle');
      return Promise.resolve(false);
    }

    if (sentinel && sentinel.released !== true) {
      if (status !== 'active') notify('active');
      return Promise.resolve(true);
    }

    if (inFlightPromise && inFlightGeneration === generation) {
      return inFlightPromise;
    }

    const requestGen = ++generation;
    inFlightGeneration = requestGen;

    let requestPromise;
    try {
      requestPromise = Promise.resolve(nav.wakeLock.request('screen'));
    } catch (_) {
      inFlightPromise = null;
      notify('unavailable');
      return Promise.resolve(false);
    }

    const tracked = requestPromise.then(
      newSentinel => {
        if (inFlightPromise === tracked) {
          inFlightPromise = null;
        }
        const stillValid =
          !disposed &&
          desired &&
          requestGen === generation &&
          getVisibilityState() === 'visible';

        if (!stillValid) {
          if (newSentinel && typeof newSentinel.release === 'function') {
            try {
              const rel = newSentinel.release();
              if (rel && typeof rel.catch === 'function') {
                rel.catch(() => {});
              }
            } catch (_) {}
          }
          if (!sentinel) {
            notify(isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported');
          }
          return false;
        }

        detachSentinel(sentinel);
        sentinel = newSentinel;
        sentinelReleaseHandler = () => {
          if (sentinel === newSentinel) {
            detachSentinel(newSentinel);
            if (!disposed) {
              notify('idle');
            }
          }
        };
        if (newSentinel && typeof newSentinel.addEventListener === 'function') {
          try {
            newSentinel.addEventListener('release', sentinelReleaseHandler);
          } catch (_) {}
        }
        notify('active');
        return true;
      },
      () => {
        if (inFlightPromise === tracked) {
          inFlightPromise = null;
        }
        if (!disposed && requestGen === generation) {
          notify('unavailable');
        }
        return false;
      }
    );

    inFlightPromise = tracked;
    return tracked;
  }

  function handleVisibilityChange() {
    if (disposed) return;
    if (getVisibilityState() !== 'visible') {
      releaseCurrentSentinel();
      notify(isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported');
      return;
    }
    if (desired) {
      acquire();
    }
  }

  function handlePageHide() {
    if (disposed) return;
    releaseCurrentSentinel();
    notify(isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported');
  }

  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', handleVisibilityChange);
  }
  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('pagehide', handlePageHide);
  }

  function sync(desiredActive) {
    if (disposed) return Promise.resolve(false);
    desired = Boolean(desiredActive);
    if (!desired) {
      releaseCurrentSentinel();
      notify(isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported');
      return Promise.resolve(false);
    }
    return acquire();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    desired = false;
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('pagehide', handlePageHide);
    }
    releaseCurrentSentinel();
    notify(isScreenWakeLockSupported(getNavigator()) ? 'idle' : 'unsupported');
  }

  function getState() {
    const supported = isScreenWakeLockSupported(getNavigator());
    return {
      status: supported ? status : 'unsupported',
      supported,
      desired,
      active: Boolean(sentinel && sentinel.released !== true)
    };
  }

  return {
    sync,
    dispose,
    getState
  };
}

export function useScreenWakeLock(active, options) {
  const controllerRef = useRef(null);

  useEffect(() => {
    const controller = createScreenWakeLockController(options);
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
    // Controller lifecycle is bound to component mount/unmount; active changes sync below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (controllerRef.current) {
      controllerRef.current.sync(Boolean(active));
    }
  }, [active]);
}
