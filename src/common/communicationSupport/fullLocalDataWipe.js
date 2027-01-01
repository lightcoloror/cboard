export const CBOARD_DATABASES = Object.freeze([
  'cboard',
  'arasaac',
  'tuyujia-care-v1',
  'tuyujia-audio-outbox-v1'
]);

function deadline(promise, timeoutMs, code = () => 'timeout') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(code())), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function deleteDatabase(factory, name, timeoutMs, track) {
  let blocked = false;
  const deletion = new Promise((resolve, reject) => {
    const request = factory.deleteDatabase(name);
    request.onblocked = () => { blocked = true; };
    request.onerror = () => reject(new Error('database-delete-failed'));
    request.onsuccess = resolve;
  });
  return deadline(track(deletion), timeoutMs, () => blocked ? 'database-blocked' : 'timeout');
}

function probeDatabaseAbsent(factory, name, timeoutMs) {
  let creationAborted = false;
  const probe = new Promise((resolve, reject) => {
    const request = factory.open(name);
    request.onupgradeneeded = event => {
      creationAborted = event.oldVersion === 0;
      request.transaction.abort();
    };
    request.onerror = () => {
      if (creationAborted && request.error?.name === 'AbortError') resolve(true);
      else reject(new Error('database-probe-failed'));
    };
    request.onsuccess = () => {
      request.result.close();
      resolve(false);
    };
  });
  return deadline(probe, timeoutMs);
}

async function databaseNames(factory, timeoutMs) {
  const list = await deadline(factory.databases(), timeoutMs);
  if (!Array.isArray(list) || list.some(item => typeof item?.name !== 'string')) {
    throw new Error('database-list-unverified');
  }
  return list.map(item => item.name);
}

// This variant owns the entire origin. The adapter must gate all writers and
// keep them suspended after either result until a clean restart or retry.
export function createFullLocalDataWipe({
  originIsDedicated,
  prepareForWipe,
  getLocalStorage = () => window.localStorage,
  getSessionStorage = () => window.sessionStorage,
  getIndexedDB = () => window.indexedDB,
  getCaches = () => window.caches,
  databaseRegistry = CBOARD_DATABASES,
  extraStores = [],
  timeoutMs = 5000
} = {}) {
  let running;
  const pendingWrites = new Set();
  function track(promise) {
    const pending = Promise.resolve(promise);
    pendingWrites.add(pending);
    const remove = () => { pendingWrites.delete(pending); };
    pending.then(remove, remove);
    return pending;
  }
  async function wipe() {
    const errors = [];
    const verified = {};
    const attempt = async (location, operation) => {
      try {
        return await operation();
      } catch (error) {
        const knownCodes = ['timeout', 'database-blocked', 'database-delete-failed',
          'database-probe-failed', 'database-list-unverified', 'residual', 'unavailable',
          'writers-active', 'SecurityError'];
        const code = [error?.name, error?.message].find(value => knownCodes.includes(value));
        errors.push({ location, code: code || 'operation-failed' });
        return undefined;
      }
    };
    const expectEmpty = async (location, operation) => {
      await attempt(location, async () => {
        if (await operation() !== 0) throw new Error('residual');
        verified[location] = 0;
      });
    };
    if (pendingWrites.size) {
      const settled = await attempt('pendingWrites', async () => {
        // A timed-out browser request may still be running.
        await deadline(Promise.all([...pendingWrites].map(promise => promise.catch(() => {}))), timeoutMs);
        return true;
      });
      if (!settled) return { ok: false, verified, errors };
    }
    const ready = await attempt('writers', async () => {
      if (originIsDedicated !== true || typeof prepareForWipe !== 'function' ||
          !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 ||
          !Array.isArray(databaseRegistry) ||
          databaseRegistry.some(name => typeof name !== 'string' || !name) ||
          !Array.isArray(extraStores) || extraStores.some(store =>
            typeof store?.name !== 'string' || !store.name ||
            typeof store.clear !== 'function' || typeof store.count !== 'function') ||
          (typeof window !== 'undefined' && typeof window.openDatabase === 'function' &&
            !extraStores.some(store => store.name === 'cboard-websql'))) {
        throw new Error('unavailable');
      }
      if (await deadline(track(prepareForWipe()), timeoutMs) !== true) {
        throw new Error('writers-active');
      }
      return true;
    });
    if (!ready) return { ok: false, verified, errors };

    // A fallback driver may require its existing connection. Clear it first.
    for (const store of extraStores) {
      await attempt('extra:' + store.name, () => deadline(track(store.clear()), timeoutMs));
    }

    const webStores = [
      ['localStorage', getLocalStorage],
      ['sessionStorage', getSessionStorage]
    ];
    for (const [location, getStore] of webStores) {
      await attempt(location, () => getStore().clear());
    }

    const factory = await attempt('indexedDB', () => {
      const api = getIndexedDB();
      if (typeof api?.deleteDatabase !== 'function') throw new Error('unavailable');
      return api;
    });
    const names = new Set([...CBOARD_DATABASES, ...databaseRegistry]);
    const canEnumerate = typeof factory?.databases === 'function';
    if (factory) {
      if (canEnumerate) {
        for (const name of await attempt('indexedDB', () => databaseNames(factory, timeoutMs)) || []) {
          names.add(name);
        }
      }
      for (const name of names) {
        await attempt('indexedDB:' + name, () => deleteDatabase(factory, name, timeoutMs, track));
      }
    }

    const caches = await attempt('CacheStorage', () => {
      const api = getCaches();
      if (typeof api?.keys !== 'function' || typeof api?.delete !== 'function') {
        throw new Error('unavailable');
      }
      return api;
    });
    if (caches) {
      const keys = await attempt('CacheStorage', () => deadline(caches.keys(), timeoutMs));
      if (!Array.isArray(keys)) errors.push({ location: 'CacheStorage', code: 'unavailable' });
      for (const key of Array.isArray(keys) ? keys : []) {
        await attempt('CacheStorage', () => deadline(track(caches.delete(key)), timeoutMs));
      }
      await expectEmpty('CacheStorage', async () => {
        const remaining = await deadline(caches.keys(), timeoutMs);
        return Array.isArray(remaining) ? remaining.length : undefined;
      });
    }

    if (factory && canEnumerate) {
      await expectEmpty('indexedDB', async () => (await databaseNames(factory, timeoutMs)).length);
      if (verified.indexedDB === 0) {
        for (const name of names) verified['indexedDB:' + name] = 0;
      }
    } else if (factory) {
      for (const name of names) {
        await expectEmpty('indexedDB:' + name, async () =>
          await probeDatabaseAbsent(factory, name, timeoutMs) ? 0 : 1);
      }
    }
    for (const store of extraStores) {
      await expectEmpty('extra:' + store.name, () => deadline(store.count(), timeoutMs));
    }
    for (const [location, getStore] of webStores) {
      await expectEmpty(location, () => getStore().length);
    }
    return { ok: errors.length === 0, verified, errors };
  }
  return function clearLocalData() {
    if (!running) running = wipe().finally(() => { running = undefined; });
    return running;
  };
}
