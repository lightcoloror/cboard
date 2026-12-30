import { normalizeCommunicationNetworkStatus } from './networkStatus';

function resolveBrowserTarget() {
  return typeof window !== 'undefined' ? window : null;
}

export function isWeakConnection(connection) {
  try {
    return Boolean(connection && (
      ['slow-2g', '2g', '3g'].includes(connection.effectiveType || connection.type) ||
      connection.rtt >= 400 ||
      (connection.downlink > 0 && connection.downlink < 0.75)
    ));
  } catch (_) {
    return false;
  }
}

// WebViews may expose Network Information but deny access to its getters.
export function browserConnection(target) {
  try {
    return target?.navigator?.connection;
  } catch (_) {
    return null;
  }
}

export function createBrowserNetworkStatusPort(
  target = resolveBrowserTarget()
) {
  function getCurrent() {
    let isConnected;
    try {
      const online = target?.navigator?.onLine;
      if (typeof online === 'boolean') isConnected = online;
    } catch (_) {
      // A restricted WebView may expose a throwing getter instead of a flag.
    }

    return normalizeCommunicationNetworkStatus({
      isConnected,
      isWeak: isConnected === true && isWeakConnection(browserConnection(target)),
      networkType:
        typeof isConnected === 'boolean'
          ? isConnected
            ? 'browser'
            : 'none'
          : 'unknown'
    });
  }

  function subscribe(listener) {
    if (
      !target ||
      typeof target.addEventListener !== 'function' ||
      typeof target.removeEventListener !== 'function'
    ) {
      return () => {};
    }

    const handleChange = () => listener(getCurrent());
    target.addEventListener('online', handleChange);
    target.addEventListener('offline', handleChange);
    const connection = browserConnection(target);
    let listening = false;
    try {
      if (typeof connection?.addEventListener === 'function' &&
          typeof connection.removeEventListener === 'function') {
        connection.addEventListener('change', handleChange);
        listening = true;
      }
    } catch (_) {
      // Online/offline events and action-time samples still work.
    }

    return () => {
      target.removeEventListener('online', handleChange);
      target.removeEventListener('offline', handleChange);
      if (listening) connection.removeEventListener('change', handleChange);
    };
  }

  return { getCurrent, subscribe };
}

export const browserNetworkStatusPort = createBrowserNetworkStatusPort();
