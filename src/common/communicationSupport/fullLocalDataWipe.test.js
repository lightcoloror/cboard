import assert from 'assert/strict';
import { CBOARD_DATABASES, createFullLocalDataWipe } from './fullLocalDataWipe.js';

function makeFixture({ enumerate = true, blocked = false, leftoverCache = false } = {}) {
  const events = [];
  const databases = new Set(CBOARD_DATABASES);
  const cacheNames = new Set(['application-fixture', 'media-fixture']);
  const blockedRequests = [];
  const local = { length: 2, clear() { events.push('local'); this.length = 0; } };
  const session = { length: 1, clear() { events.push('session'); this.length = 0; } };
  const factory = {
    deleteDatabase(name) {
      events.push('delete:' + name);
      const request = {};
      const finish = () => { databases.delete(name); request.onsuccess(); };
      queueMicrotask(() => {
        if (blocked && name === 'tuyujia-audio-outbox-v1') {
          blockedRequests.push(finish);
          request.onblocked();
        } else {
          finish();
        }
      });
      return request;
    },
    open(name) {
      const request = {
        transaction: { abort() { request.error = { name: 'AbortError' }; } },
        result: { close() {} }
      };
      queueMicrotask(() => {
        if (databases.has(name)) request.onsuccess();
        else {
          request.onupgradeneeded({ oldVersion: 0 });
          request.onerror();
        }
      });
      return request;
    }
  };
  if (enumerate) factory.databases = async () => [...databases].map(name => ({ name }));
  const caches = {
    keys: async () => [...cacheNames],
    delete: async name => leftoverCache ? true : cacheNames.delete(name)
  };
  return {
    databases, factory, events, options: {
      originIsDedicated: true,
      prepareForWipe: async () => { events.push('paused'); return true; },
      getLocalStorage: () => local,
      getSessionStorage: () => session,
      getIndexedDB: () => factory,
      getCaches: () => caches,
      timeoutMs: 20
    },
    unblock() {
      blocked = false;
      blockedRequests.splice(0).forEach(finish => finish());
    }
  };
}

test('pauses before clearing and verifies both Web Storage areas, each database and all caches', async () => {
  const { options, databases, events } = makeFixture();
  databases.add('future-app-fixture');
  let legacyCount = 1;
  const wipe = createFullLocalDataWipe({
    ...options,
    extraStores: [{ name: 'legacy-fixture', clear() { legacyCount = 0; }, count: () => legacyCount }]
  });
  const active = wipe();
  assert.equal(wipe(), active);
  assert.deepEqual(await active, {
    ok: true,
    verified: {
      localStorage: 0, sessionStorage: 0, CacheStorage: 0, indexedDB: 0,
      'indexedDB:cboard': 0, 'indexedDB:arasaac': 0, 'indexedDB:tuyujia-care-v1': 0,
      'indexedDB:tuyujia-audio-outbox-v1': 0, 'indexedDB:future-app-fixture': 0,
      'extra:legacy-fixture': 0
    },
    errors: []
  });
  assert.deepEqual(events.slice(0, 3), ['paused', 'local', 'session']);
});

test('shared origin and missing writer acknowledgements prevent every destructive call', async () => {
  const { options, events } = makeFixture();
  for (const overrides of [{ originIsDedicated: false }, { prepareForWipe: () => false }]) {
    const result = await createFullLocalDataWipe({ ...options, ...overrides })();
    assert.equal(result.ok, false);
    assert.deepEqual(result.verified, {});
  }
  assert.deepEqual(events, []);
});

test('unavailable Web Storage and a lying cache deletion both fail, other stores are verified', async () => {
  const { options } = makeFixture({ leftoverCache: true });
  const result = await createFullLocalDataWipe({
    ...options,
    getLocalStorage: () => { throw new DOMException('fixture', 'SecurityError'); }
  })();
  assert.equal(result.ok, false);
  assert.equal(result.verified.indexedDB, 0);
  assert.ok(result.errors.some(error => error.location === 'localStorage' && error.code === 'SecurityError'));
  assert.ok(result.errors.some(error => error.location === 'CacheStorage' && error.code === 'residual'));
});

test('fallback probes abort creation and independently detect an existing leftover', async () => {
  const { options, factory, databases } = makeFixture({ enumerate: false });
  const first = await createFullLocalDataWipe(options)();
  assert.equal(first.ok, true);
  assert.equal(databases.size, 0);
  const originalDelete = factory.deleteDatabase;
  factory.deleteDatabase = name => {
    if (name !== 'historical-fixture') return originalDelete(name);
    const request = {};
    queueMicrotask(() => request.onsuccess());
    return request;
  };
  databases.add('historical-fixture');
  const second = await createFullLocalDataWipe({
    ...options, databaseRegistry: ['historical-fixture']
  })();
  assert.equal(second.ok, false);
  assert.ok(second.errors.some(error => error.location === 'indexedDB:historical-fixture'));
  assert.ok(databases.has('historical-fixture'));
});

test('blocked deletion fails and a retry waits for the old request before clearing again', async () => {
  const { options, events, unblock } = makeFixture({ blocked: true });
  const wipe = createFullLocalDataWipe(options);
  const failed = await wipe();
  assert.equal(failed.ok, false);
  assert.ok(failed.errors.some(error => error.code === 'database-blocked'));
  const repeat = await wipe();
  assert.deepEqual(repeat.errors, [{ location: 'pendingWrites', code: 'timeout' }]);
  assert.equal(events.filter(event => event === 'paused').length, 1);
  unblock();
  assert.equal((await wipe()).ok, true);
});
