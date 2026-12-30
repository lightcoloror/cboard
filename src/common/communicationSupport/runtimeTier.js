import {
  browserConnection,
  browserNetworkStatusPort,
  isWeakConnection
} from './browserNetworkStatus';

export const OFFLINE = 0;
export const ECONOMY = 1;
export const FULL = 2;

const constrained = n => Number.isFinite(n) && n > 0 && n <= 2;

// This is an optimization hint, never authority to read or write. Unsupported
// capabilities retain the old path; a slow CPU alone cannot imply disconnection.
export function readRuntimeTier(target = typeof window === 'undefined' ? null : window) {
  try {
    const nav = target?.navigator;
    if (nav?.onLine === false) return OFFLINE;
    const link = browserConnection(target);
    if (link?.type === 'none') return OFFLINE;
    if (link?.saveData || isWeakConnection(link) ||
        constrained(nav?.deviceMemory) || constrained(nav?.hardwareConcurrency)) return ECONOMY;
  } catch (_) {
    return ECONOMY;
  }
  return FULL;
}

// Share one set of browser listeners across the app and all the icons. Always
// sample again at action time; WebViews can change state without a change event.
const subscribers = new Set();
let stop;
let previous;
function refresh() {
  const tier = readRuntimeTier();
  if (tier === previous) return;
  const prior = previous;
  previous = tier;
  subscribers.forEach(listener => listener(tier, prior));
}
export function subscribeRuntimeTier(listener) {
  if (!subscribers.size) {
    previous = readRuntimeTier();
    stop = browserNetworkStatusPort.subscribe(refresh);
  }
  subscribers.add(listener);
  refresh();
  return () => {
    subscribers.delete(listener);
    if (stop && !subscribers.size) {
      stop();
      stop = undefined;
    }
  };
}
