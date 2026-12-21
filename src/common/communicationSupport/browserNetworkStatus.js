import { normalizeCommunicationNetworkStatus } from './networkStatus';

function resolveBrowserTarget() {
  return typeof window !== 'undefined' ? window : null;
}

function isWeakConnection(connection) {
  return Boolean(connection && (
    ['slow-2g', '2g', '3g'].includes(connection.effectiveType) ||
    connection.rtt >= 400 ||
    (connection.downlink > 0 && connection.downlink < 0.75)
  ));
}

export function createBrowserNetworkStatusPort(
  target = resolveBrowserTarget()
) {
  function getCurrent() {
    const isConnected =
      target && target.navigator && typeof target.navigator.onLine === 'boolean'
        ? target.navigator.onLine
        : undefined;

    return normalizeCommunicationNetworkStatus({
      isConnected,
      isWeak: isConnected === true && isWeakConnection(target.navigator.connection),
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
    const connection = target.navigator?.connection;
    connection?.addEventListener?.('change', handleChange);

    return () => {
      target.removeEventListener('online', handleChange);
      target.removeEventListener('offline', handleChange);
      connection?.removeEventListener?.('change', handleChange);
    };
  }

  return { getCurrent, subscribe };
}

export const browserNetworkStatusPort = createBrowserNetworkStatusPort();
