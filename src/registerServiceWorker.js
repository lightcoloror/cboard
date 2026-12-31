import {
  fetchReleaseManifest,
  isReleaseCommit,
  normalizeReleaseChannel,
  refreshRelease
} from './components/Settings/Tuyujia/releaseChannel';

// The production worker precaches the page during install, then claims it during
// activation. A completed install alone does not make the current page offline-ready.

export const SW_SKIP_WAITING_MESSAGE = Object.freeze({ type: 'SKIP_WAITING' });
export const SW_WAITING_UPDATE_EVENT = 'tuyujia:sw-update-waiting';
export const SW_ACTIVATED_UPDATE_EVENT = 'tuyujia:sw-update-activated';
export const SW_AUTO_RELOAD_LOCK_KEY = 'tuyujia:sw-auto-reload-commit';

let activeWaitingContext = null;
let pendingUpgradePromise = null;
let inMemoryAutoReloadCommit = null;

function readAutoReloadLockCommit() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const stored = sessionStorage.getItem(SW_AUTO_RELOAD_LOCK_KEY);
      if (stored) return stored;
    }
  } catch (_) {}
  return inMemoryAutoReloadCommit;
}

function writeAutoReloadLockCommit(commit) {
  inMemoryAutoReloadCommit = commit;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SW_AUTO_RELOAD_LOCK_KEY, commit);
    }
  } catch (_) {}
}

export function resetAutoReloadLockForTests() {
  inMemoryAutoReloadCommit = null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(SW_AUTO_RELOAD_LOCK_KEY);
    }
  } catch (_) {}
}

function dispatchWindowCustomEvent(eventName, detail) {
  if (
    typeof window === 'undefined' ||
    typeof window.dispatchEvent !== 'function' ||
    typeof CustomEvent !== 'function'
  ) {
    return;
  }
  window.dispatchEvent(new CustomEvent(eventName, { detail }));
}

function getUsableWaitingWorker(registration, serviceWorker) {
  if (!registration || !serviceWorker || !serviceWorker.controller) {
    return null;
  }
  const candidate =
    (registration.waiting &&
      registration.waiting.state === 'installed' &&
      registration.waiting) ||
    (registration.installing &&
      registration.installing.state === 'installed' &&
      registration.installing) ||
    null;
  if (
    !candidate ||
    candidate === registration.active ||
    candidate === serviceWorker.controller
  ) {
    return null;
  }
  return candidate;
}

export function getWaitingServiceWorkerState() {
  const waitingWorker = activeWaitingContext
    ? getUsableWaitingWorker(
        activeWaitingContext.registration,
        activeWaitingContext.serviceWorker
      )
    : null;
  if (!waitingWorker) {
    activeWaitingContext = null;
  }
  return {
    hasWaitingUpdate: Boolean(waitingWorker),
    waitingWorker,
    registration: waitingWorker ? activeWaitingContext.registration : null,
    applyUpdate: options => applyWaitingServiceWorker(options)
  };
}

export function subscribeWaitingServiceWorker(listener) {
  if (typeof listener !== 'function') {
    return () => {};
  }
  const handleEvent = event => {
    if (event && event.detail) {
      listener(event.detail);
    }
  };
  if (
    typeof window !== 'undefined' &&
    typeof window.addEventListener === 'function'
  ) {
    window.addEventListener(SW_WAITING_UPDATE_EVENT, handleEvent);
  }
  const current = getWaitingServiceWorkerState();
  if (current.hasWaitingUpdate) {
    listener(current);
  }
  return () => {
    if (
      typeof window !== 'undefined' &&
      typeof window.removeEventListener === 'function'
    ) {
      window.removeEventListener(SW_WAITING_UPDATE_EVENT, handleEvent);
    }
  };
}

export async function applyWaitingServiceWorker(options = {}) {
  if (pendingUpgradePromise) {
    return pendingUpgradePromise;
  }

  const {
    beforeActivate,
    registration: checkedRegistration,
    onActivated,
    reload = false,
    reloadPage = () => {
      if (
        typeof window !== 'undefined' &&
        window.location &&
        typeof window.location.reload === 'function'
      ) {
        window.location.reload();
      }
    },
    timeoutMs = 8000
  } = options;

  const serviceWorker =
    (activeWaitingContext && activeWaitingContext.serviceWorker) ||
    (typeof navigator !== 'undefined' ? navigator.serviceWorker : null);
  let registration =
    checkedRegistration || (activeWaitingContext && activeWaitingContext.registration);
  let waitingWorker = getUsableWaitingWorker(registration, serviceWorker);

  if (
    !waitingWorker &&
    serviceWorker &&
    typeof serviceWorker.getRegistration === 'function'
  ) {
    try {
      registration = await serviceWorker.getRegistration();
      waitingWorker = getUsableWaitingWorker(registration, serviceWorker);
    } catch (_) {
      waitingWorker = null;
    }
  }

  if (!waitingWorker || typeof waitingWorker.postMessage !== 'function') {
    return { applied: false, reason: 'no-waiting-worker' };
  }

  const runActivation = async () => {
    if (typeof beforeActivate === 'function') {
      try {
        await beforeActivate();
      } catch (error) {
        return { applied: false, reason: 'before-activate-failed', error };
      }
    }

    // Re-verify after async beforeActivate (e.g. persistor.flush()) completes.
    if (
      waitingWorker.state === 'redundant' ||
      waitingWorker === (serviceWorker && serviceWorker.controller)
    ) {
      return { applied: false, reason: 'worker-no-longer-waiting' };
    }

    return new Promise(resolve => {
      let settled = false;
      let timer = null;

      const finish = result => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (
          serviceWorker &&
          typeof serviceWorker.removeEventListener === 'function'
        ) {
          serviceWorker.removeEventListener(
            'controllerchange',
            onControllerChange
          );
        }
        resolve(result);
      };

      const onControllerChange = () => {
        if (serviceWorker.controller !== waitingWorker) return;
        if (
          activeWaitingContext &&
          activeWaitingContext.waitingWorker === waitingWorker
        ) {
          activeWaitingContext = null;
        }
        const controller = (serviceWorker && serviceWorker.controller) || null;
        const payload = { applied: true, controller };
        dispatchWindowCustomEvent(SW_ACTIVATED_UPDATE_EVENT, payload);
        if (typeof onActivated === 'function') {
          onActivated(payload);
        }
        finish(payload);
        if (reload) reloadPage();
      };

      if (
        serviceWorker &&
        typeof serviceWorker.addEventListener === 'function'
      ) {
        serviceWorker.addEventListener('controllerchange', onControllerChange);
      }
      if (timeoutMs > 0) {
        timer = setTimeout(
          () => {
            if (serviceWorker.controller === waitingWorker) onControllerChange();
            else finish({ applied: false, reason: 'activation-timeout' });
          },
          timeoutMs
        );
      }

      try {
        waitingWorker.postMessage(SW_SKIP_WAITING_MESSAGE);
      } catch (error) {
        finish({ applied: false, reason: 'post-message-failed', error });
      }
    });
  };

  pendingUpgradePromise = runActivation().finally(() => {
    pendingUpgradePromise = null;
  });
  return pendingUpgradePromise;
}

function findWaitingUpdate(registration, serviceWorker, timeoutMs) {
  if (!registration || typeof registration.update !== 'function') {
    return Promise.resolve(getUsableWaitingWorker(registration, serviceWorker));
  }

  return new Promise((resolve, reject) => {
    let installing;
    let updateComplete = false;
    let settled = false;
    const initialController = serviceWorker.controller;
    const finish = (worker, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      registration.removeEventListener('updatefound', inspect);
      installing?.removeEventListener('statechange', inspect);
      if (error) reject(error);
      else resolve(worker);
    };
    function inspect() {
      if (settled) return;
      const waiting = getUsableWaitingWorker(registration, serviceWorker);
      if (waiting) {
        finish(waiting);
        return;
      }

      if (registration.installing && registration.installing !== installing) {
        installing?.removeEventListener('statechange', inspect);
        installing = registration.installing;
        installing.addEventListener('statechange', inspect);
      }
      if (updateComplete && (!initialController || !installing ||
        ['redundant', 'activated'].includes(installing.state))) {
        finish(null);
      }
    }

    const timer = setTimeout(
      () => finish(null, new Error('Service worker check timed out')),
      timeoutMs
    );
    registration.addEventListener('updatefound', inspect);
    Promise.resolve()
      .then(() => registration.update())
      .then(() => {
        updateComplete = true;
        inspect();
      }, () => {
        updateComplete = true;
        inspect();
      });
    inspect();
  });
}

export async function checkForServiceWorkerUpdate({
  beforeActivate,
  onSwitching,
  reloadPage = window.location.reload.bind(window.location),
  reloadFreshPage = refreshRelease,
  timeoutMs = 15000
} = {}) {
  if (navigator.onLine === false) return { status: 'offline' };

  try {
    const { serviceWorker } = navigator;
    const registration = activeWaitingContext?.registration ||
      await serviceWorker?.getRegistration?.();
    const waiting = await findWaitingUpdate(registration, serviceWorker, timeoutMs);
    if (waiting) {
      const result = await applyWaitingServiceWorker({
        registration,
        beforeActivate: async () => {
          await beforeActivate?.();
          onSwitching?.();
        },
        reload: true,
        reloadPage
      });
      return {
        status: result.applied ? 'switching' : 'error',
        reason: result.reason
      };
    }

    const manifest = await fetchReleaseManifest({ cacheBust: true });
    const currentCommit = process.env.REACT_APP_RELEASE_COMMIT;
    const channel = normalizeReleaseChannel(process.env.REACT_APP_RELEASE_CHANNEL);
    if (!isReleaseCommit(currentCommit) || !manifest?.commit ||
      (channel && manifest.channel !== channel)) {
      return { status: navigator.onLine === false ? 'offline' : 'error' };
    }
    if (manifest.commit === currentCommit.toLowerCase()) {
      return { status: 'up-to-date' };
    }

    await beforeActivate?.();
    onSwitching?.();
    reloadFreshPage();
    return { status: 'switching' };
  } catch (_) {
    return { status: navigator.onLine === false ? 'offline' : 'error' };
  }
}

export function runWhenPageLoaded(callback) {
  if (document.readyState === 'complete') {
    callback();
    return () => {};
  }

  window.addEventListener('load', callback, { once: true });
  return () => window.removeEventListener('load', callback);
}

export default function register(
  onNewContentAvailable = () => {},
  onContentCached = () => {},
  onReadinessChange = () => {},
  onWaitingContentAvailable = () => {}
) {
  let stopped = false;
  let registration;
  let failed = false;
  let lastStatus;
  let cachedNotified = false;
  let silentCheckInFlight = false;
  let discoveredNewCommit = null;
  const cleanups = [];
  const watched = new Set();
  const notifiedUpdates = new Set();
  const notifiedWaiting = new Set();
  const serviceWorker = navigator.serviceWorker;
  let pageVersion = serviceWorker && serviceWorker.controller;

  const report = status => {
    if (stopped || status === lastStatus) return;
    lastStatus = status;
    onReadinessChange({ status });
  };
  const cleanup = () => {
    stopped = true;
    if (
      activeWaitingContext &&
      activeWaitingContext.registration === registration
    ) {
      activeWaitingContext = null;
    }
    cleanups.forEach(remove => remove());
  };
  cleanup.applyWaitingUpdate = options => applyWaitingServiceWorker(options);
  cleanup.getWaitingState = getWaitingServiceWorkerState;

  const listen = (target, event, handler) => {
    target.addEventListener(event, handler);
    cleanups.push(() => target.removeEventListener(event, handler));
  };

  if (
    process.env.NODE_ENV !== 'production' ||
    !serviceWorker ||
    window.isSecureContext === false
  ) {
    report('unavailable');
    return cleanup;
  }

  const publicUrl = new URL(
    process.env.PUBLIC_URL || '/',
    window.location.href
  );
  if (publicUrl.origin !== window.location.origin) {
    report('unavailable');
    return cleanup;
  }
  const swUrl = new URL(
    `${publicUrl.pathname.replace(/\/$/, '')}/service-worker.js`,
    publicUrl.origin
  ).href;

  const activateWaitingForDiscoveredCommit = targetCommit => {
    if (stopped || !targetCommit) return;
    if (readAutoReloadLockCommit() === targetCommit) return;
    const waitingWorker = getUsableWaitingWorker(registration, serviceWorker);
    if (!waitingWorker) return;
    writeAutoReloadLockCommit(targetCommit);
    applyWaitingServiceWorker({
      registration,
      reload: true
    });
  };

  const checkSilentVersionAndActivate = async () => {
    if (stopped || silentCheckInFlight || navigator.onLine === false) return;
    const currentCommit = process.env.REACT_APP_RELEASE_COMMIT;
    if (!isReleaseCommit(currentCommit)) return;
    const channel = normalizeReleaseChannel(
      process.env.REACT_APP_RELEASE_CHANNEL
    );
    silentCheckInFlight = true;
    try {
      const manifest = await fetchReleaseManifest({
        cacheBust: true,
        timeoutMs: 5000
      });
      if (
        stopped ||
        !manifest?.commit ||
        (channel && manifest.channel !== channel)
      ) {
        return;
      }
      const latestCommit = manifest.commit.toLowerCase();
      if (latestCommit === currentCommit.toLowerCase()) return;
      discoveredNewCommit = latestCommit;
      if (readAutoReloadLockCommit() === latestCommit) return;

      if (
        !getUsableWaitingWorker(registration, serviceWorker) &&
        registration &&
        typeof registration.update === 'function'
      ) {
        try {
          await registration.update();
        } catch (_) {}
      }
      if (stopped) return;
      activateWaitingForDiscoveredCommit(latestCommit);
    } catch (_) {
      // Silent background check must never disturb offline or active communication.
    } finally {
      silentCheckInFlight = false;
    }
  };

  const notifyWaitingIfNeeded = () => {
    const waitingWorker = getUsableWaitingWorker(registration, serviceWorker);
    if (!waitingWorker) {
      if (
        activeWaitingContext &&
        activeWaitingContext.registration === registration
      ) {
        activeWaitingContext = null;
      }
      return;
    }
    activeWaitingContext = {
      waitingWorker,
      registration,
      serviceWorker
    };
    if (!notifiedWaiting.has(waitingWorker)) {
      notifiedWaiting.add(waitingWorker);
      const detail = {
        hasWaitingUpdate: true,
        waitingWorker,
        registration,
        applyUpdate: options => applyWaitingServiceWorker(options)
      };
      onWaitingContentAvailable(detail);
      dispatchWindowCustomEvent(SW_WAITING_UPDATE_EVENT, detail);
    }
    if (discoveredNewCommit) {
      activateWaitingForDiscoveredCommit(discoveredNewCommit);
    }
  };

  const watchWorker = worker => {
    if (!worker || watched.has(worker)) return;
    watched.add(worker);
    let previousState = worker.state;
    listen(worker, 'statechange', () => {
      // Retiring an already active version is a normal update transition.
      if (worker.state === 'redundant' && previousState !== 'activated') {
        failed = true;
      }
      previousState = worker.state;
      updateReadiness();
    });
  };
  const updateReadiness = () => {
    if (stopped) return;
    if (registration) {
      watchWorker(registration.installing);
      watchWorker(registration.waiting);
      watchWorker(registration.active);
    }
    notifyWaitingIfNeeded();
    const active = registration && registration.active;
    const ready =
      active &&
      active.state === 'activated' &&
      active === serviceWorker.controller &&
      active.scriptURL === swUrl;

    if (!ready) {
      report(failed ? 'error' : 'preparing');
      return;
    }

    report('ready');
    if (pageVersion && active !== pageVersion) {
      if (!notifiedUpdates.has(active)) {
        notifiedUpdates.add(active);
        onNewContentAvailable();
      }
    } else if (!pageVersion && !cachedNotified) {
      pageVersion = active;
      cachedNotified = true;
      onContentCached();
    }
  };
  const observeRegistration = next => {
    if (stopped || !next) return;
    registration = next;
    if (!watched.has(next)) {
      watched.add(next);
      listen(next, 'updatefound', () => {
        failed = false;
        updateReadiness();
      });
    }
    updateReadiness();
  };

  report('preparing');
  listen(serviceWorker, 'controllerchange', updateReadiness);
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkSilentVersionAndActivate();
      }
    });
  }
  cleanups.push(
    runWhenPageLoaded(() => {
      // Recover readiness on a reopen even when the network registration fails.
      // Never unregister a usable old worker as a side effect of that failure.
      if (typeof serviceWorker.getRegistration === 'function') {
        serviceWorker
          .getRegistration(swUrl)
          .then(existing => {
            if (!registration) observeRegistration(existing);
          })
          .catch(() => {});
      }

      const hostname = window.location.hostname;
      const isLocalhost =
        hostname === 'localhost' ||
        hostname === '[::1]' ||
        /^127(?:\.\d{1,3}){3}$/.test(hostname);
      const check = isLocalhost
        ? fetch(swUrl).then(response => {
            const contentType = response.headers.get('content-type') || '';
            if (!response.ok || !contentType.includes('javascript')) {
              throw new Error('Service worker script is unavailable');
            }
          })
        : Promise.resolve();

      check
        .then(() => {
          if (!stopped) {
            return serviceWorker.register(swUrl, { updateViaCache: 'none' });
          }
        })
        .then(next => {
          observeRegistration(next);
          checkSilentVersionAndActivate();
        })
        .catch(error => {
          if (stopped) return;
          failed = true;
          updateReadiness();
          console.error('Error during service worker registration:', error);
        });
    })
  );
  return cleanup;
}

export function unregister() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(registration => {
      registration.unregister();
    });
  }
}
