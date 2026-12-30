/**
 * Regression coverage for the sw-precache key compatibility in
 * browserImageVerification.js. The module under test is imported from the real
 * implementation; no lookup or decoding logic is copied here.
 *
 * The project's real service-worker.tmpl precaches entries under
 * `<absolute-url>?_sw-precache=<hash>` in caches named `sw-precache-*`, while
 * application requests and the availability check use the plain URL. These
 * tests are synthetic: no browser, service worker or CacheStorage is started.
 */
import {
  verifyBrowserLocalImage,
  prepareSelectedPackagedImages
} from './browserImageVerification';

const PAGE = 'https://board.example/';
const HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const SOURCE = '/symbols/arasaac/cat.png';
const KEY = `${PAGE}symbols/arasaac/cat.png?_sw-precache=${HASH}`;
const PRECACHE_NAME = 'sw-precache-3.0.0-precache-ab12cd34-https://board.example/';

function imageResponse({ ok = true, status = 200, size = 64, type = 'image/png' } = {}) {
  const response = { ok, status, blob: jest.fn(async () => ({ size, type })) };
  response.clone = () => response;
  return response;
}

function fakeCache(entries) {
  return {
    keys: jest.fn(async () => entries.map(entry => ({ url: entry.url }))),
    match: jest.fn(async request => {
      const url = typeof request === 'string' ? request : request.url;
      const found = entries.find(entry => entry.url === url);
      return found ? found.response : undefined;
    }),
    put: jest.fn(),
    delete: jest.fn()
  };
}

function fakeCacheStorage({ caches = {}, direct } = {}) {
  const opened = new Map();
  Object.keys(caches).forEach(name => opened.set(name, fakeCache(caches[name])));
  return {
    opened,
    keys: jest.fn(async () => Object.keys(caches)),
    match: jest.fn(async () => direct),
    open: jest.fn(async name => opened.get(name)),
    put: jest.fn(),
    delete: jest.fn(),
    add: jest.fn(),
    addAll: jest.fn(),
    matchAll: jest.fn()
  };
}

const decodeOk = () => jest.fn(async () => ({ width: 24, height: 16 }));

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
beforeEach(() => {
  URL.createObjectURL = jest.fn(() => 'blob:local-image');
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

test('a precached image stored under the sw-precache hash key verifies from its local bytes', async () => {
  const entries = [
    { url: `${PAGE}symbols/arasaac/dog.png?_sw-precache=${HASH}`, response: imageResponse() },
    { url: KEY, response: imageResponse() }
  ];
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: entries } });
  const decode = decodeOk();

  const result = await verifyBrowserLocalImage(SOURCE, { cacheStorage, decode, baseUrl: PAGE });

  expect(result).toEqual({ status: 'available', width: 24, height: 16 });
  expect(cacheStorage.match).toHaveBeenCalledWith(SOURCE);
  expect(cacheStorage.open).toHaveBeenCalledWith(PRECACHE_NAME);
  expect(cacheStorage.opened.get(PRECACHE_NAME).match).toHaveBeenCalledWith({ url: KEY });
  expect(decode).toHaveBeenCalledWith('blob:local-image');
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-image');
});

test.each([
  'symbols/arasaac/cat.png',
  `${PAGE}symbols/arasaac/cat.png`
])('same-origin absolute and relative references both match the precache key: %s', async reference => {
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] } });
  const result = await verifyBrowserLocalImage(reference, { cacheStorage, decode: decodeOk(), baseUrl: PAGE });
  expect(result.status).toBe('available');
});

test('business query parameters must match exactly and are never ignored', async () => {
  const sourceWithQuery = '/symbols/arasaac/cat.png?size=large';
  const rejected = [
    `${PAGE}symbols/arasaac/cat.png?utm_source=board&_sw-precache=${HASH}`,
    `${PAGE}symbols/arasaac/cat.png?size=small&_sw-precache=${HASH}`,
    `${PAGE}symbols/arasaac/cat.png?size=large`
  ];
  for (const url of rejected) {
    const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url, response: imageResponse() }] } });
    const result = await verifyBrowserLocalImage(sourceWithQuery, { cacheStorage, decode: decodeOk(), baseUrl: PAGE });
    expect(result.status).toBe('not-cached');
  }

  const accepted = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [
    { url: `${PAGE}symbols/arasaac/cat.png?size=large&_sw-precache=${HASH}`, response: imageResponse() }
  ] } });
  const result = await verifyBrowserLocalImage(sourceWithQuery, { cacheStorage: accepted, decode: decodeOk(), baseUrl: PAGE });
  expect(result.status).toBe('available');
});

test('the md5 digest value is shape-checked only, never compared to a fixed list', async () => {
  const otherHash = '0123456789abcdef0123456789abcdef';
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [
    { url: `${PAGE}symbols/arasaac/cat.png?_sw-precache=${otherHash}`, response: imageResponse() }
  ] } });
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage, decode: decodeOk(), baseUrl: PAGE })).status)
    .toBe('available');
});

test.each([
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=1`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=${HASH}0`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=${HASH.slice(1)}`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=${'z'.repeat(32)}`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=${HASH}&_sw-precache=${HASH}`,
  `${PAGE}symbols/arasaac/cat.png?_sw-precache=&_sw-precache=${HASH}`
])('a cache-busting key that sw-precache would not generate is rejected: %s', async url => {
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url, response: imageResponse() }] } });
  const result = await verifyBrowserLocalImage(SOURCE, { cacheStorage, decode: decodeOk(), baseUrl: PAGE });
  expect(result).toEqual({ status: 'not-cached' });
});

test('other caches, cross-origin keys and cross-origin sources are never mapped to local bytes', async () => {
  const runtimeCache = fakeCacheStorage({ caches: { 'symbols-arasaac': [{ url: KEY, response: imageResponse() }] } });
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: runtimeCache, decode: decodeOk(), baseUrl: PAGE })).status)
    .toBe('not-cached');
  expect(runtimeCache.open).not.toHaveBeenCalled();

  const crossOriginKey = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [
    { url: `https://cdn.other.example/symbols/arasaac/cat.png?_sw-precache=${HASH}`, response: imageResponse() }
  ] } });
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: crossOriginKey, decode: decodeOk(), baseUrl: PAGE })).status)
    .toBe('not-cached');

  const crossOriginSource = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] } });
  expect((await verifyBrowserLocalImage('https://cdn.other.example/symbols/arasaac/cat.png', {
    cacheStorage: crossOriginSource, decode: decodeOk(), baseUrl: PAGE
  })).status).toBe('remote-only');
  expect(crossOriginSource.keys).not.toHaveBeenCalled();
});

test('a direct cache entry stays authoritative and incomplete caches degrade to direct matching', async () => {
  const direct = fakeCacheStorage({ direct: imageResponse() });
  const decode = decodeOk();
  const result = await verifyBrowserLocalImage(SOURCE, { cacheStorage: direct, decode, baseUrl: PAGE });
  expect(result).toEqual({ status: 'available', width: 24, height: 16 });
  expect(direct.keys).not.toHaveBeenCalled();
  expect(direct.open).not.toHaveBeenCalled();

  const minimal = { match: jest.fn(async () => undefined) };
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: minimal, decode: decodeOk(), baseUrl: PAGE })).status)
    .toBe('not-cached');
});

test('empty, non-successful or undecodable cache entries report corrupt while timeout reports check-failed', async () => {
  const decode = decodeOk();
  for (const response of [imageResponse({ size: 0 }), imageResponse({ ok: false, status: 404 })]) {
    const cacheStorage = fakeCacheStorage({ direct: response });
    expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage, decode, baseUrl: PAGE })).status).toBe('corrupt');
  }
  expect(decode).not.toHaveBeenCalled();

  const htmlEntry = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [
    { url: KEY, response: imageResponse({ type: 'text/html' }) }
  ] } });
  const htmlDecode = jest.fn(async () => { throw new Error('Image decode failed'); });
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: htmlEntry, decode: htmlDecode, baseUrl: PAGE })).status)
    .toBe('corrupt');
  expect(htmlDecode).toHaveBeenCalled();

  const timedOutDecode = jest.fn(async () => { throw new Error('Image check timed out'); });
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: htmlEntry, decode: timedOutDecode, baseUrl: PAGE })).status)
    .toBe('check-failed');
});

test('stalled CacheStorage reads time out to check-failed instead of blocking verification or preparation', async () => {
  const stalledCacheStorage = {
    match: jest.fn(() => new Promise(() => {})),
    keys: jest.fn(() => new Promise(() => {})),
    open: jest.fn(() => new Promise(() => {}))
  };
  const fetchImage = jest.fn(async () => imageResponse());

  const verified = await verifyBrowserLocalImage(SOURCE, {
    cacheStorage: stalledCacheStorage,
    decode: decodeOk(),
    baseUrl: PAGE,
    cacheTimeoutMs: 20
  });
  expect(verified).toEqual({ status: 'check-failed' });

  const prepared = await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    {
      cacheStorage: stalledCacheStorage,
      fetchImage,
      decode: decodeOk(),
      baseUrl: PAGE,
      cacheTimeoutMs: 20
    }
  );
  expect(prepared).toEqual([{ source: SOURCE, status: 'check-failed' }]);
  expect(fetchImage).not.toHaveBeenCalled();
});

test('a cache read failure is check-failed rather than assumed availability', async () => {
  const storageDenied = { match: jest.fn(async () => { throw new Error('storage denied'); }) };
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: storageDenied, decode: decodeOk() })).status)
    .toBe('check-failed');

  const keysDenied = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] } });
  keysDenied.keys.mockRejectedValue(new Error('storage denied'));
  expect((await verifyBrowserLocalImage(SOURCE, { cacheStorage: keysDenied, decode: decodeOk(), baseUrl: PAGE })).status)
    .toBe('check-failed');
});

test('availability checks are strictly local reads: no fetch, write or delete', async () => {
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] } });
  const hadFetch = Object.prototype.hasOwnProperty.call(globalThis, 'fetch');
  const originalFetch = globalThis.fetch;
  const fetchSpy = jest.fn(() => { throw new Error('network must not be used'); });
  globalThis.fetch = fetchSpy;
  try {
    const result = await verifyBrowserLocalImage(SOURCE, { cacheStorage, decode: decodeOk(), baseUrl: PAGE });
    expect(result.status).toBe('available');
  } finally {
    if (hadFetch) globalThis.fetch = originalFetch;
    else delete globalThis.fetch;
  }
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(cacheStorage.put).not.toHaveBeenCalled();
  expect(cacheStorage.delete).not.toHaveBeenCalled();
  expect(cacheStorage.add).not.toHaveBeenCalled();
  expect(cacheStorage.addAll).not.toHaveBeenCalled();
  const openedCache = cacheStorage.opened.get(PRECACHE_NAME);
  expect(openedCache.put).not.toHaveBeenCalled();
  expect(openedCache.delete).not.toHaveBeenCalled();
});

test('prepare reuses the precache lookup and does not download an already precached image', async () => {
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] } });
  const fetchImage = jest.fn(async () => imageResponse());

  const results = await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage, fetchImage, decode: decodeOk(), baseUrl: PAGE }
  );

  expect(results).toEqual([{ source: SOURCE, status: 'existing-cache' }]);
  expect(fetchImage).not.toHaveBeenCalled();
  expect(cacheStorage.put).not.toHaveBeenCalled();
});

test('prepare preserves an existing corrupt cache entry instead of overwriting it', async () => {
  const fetchImage = jest.fn(async () => imageResponse());

  const direct = fakeCacheStorage({ direct: imageResponse({ ok: false, status: 500 }) });
  expect(await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage: direct, fetchImage, decode: decodeOk(), baseUrl: PAGE }
  )).toEqual([{ source: SOURCE, status: 'existing-cache' }]);
  expect(fetchImage).not.toHaveBeenCalled();
  expect(direct.put).not.toHaveBeenCalled();

  const precached = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse({ size: 0 }) }] } });
  expect(await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage: precached, fetchImage, decode: decodeOk(), baseUrl: PAGE }
  )).toEqual([{ source: SOURCE, status: 'existing-cache' }]);
  expect(fetchImage).not.toHaveBeenCalled();
  expect(precached.put).not.toHaveBeenCalled();
});

test('prepare still downloads, stores and verifies final bytes when nothing is cached', async () => {
  const stored = new Map();
  const symbolsCache = {
    keys: jest.fn(async () => [...stored.keys()].map(url => ({ url }))),
    match: jest.fn(async request => stored.get(typeof request === 'string' ? request : request.url)),
    put: jest.fn(async (key, value) => { stored.set(typeof key === 'string' ? key : key.url, value); })
  };
  const cacheStorage = {
    keys: jest.fn(async () => []),
    match: jest.fn(async request => {
      const url = typeof request === 'string' ? request : request.url;
      return stored.get(url) || stored.get(new URL(url, PAGE).href);
    }),
    open: jest.fn(async () => symbolsCache)
  };
  const fetchImage = jest.fn(async () => imageResponse());
  const decode = decodeOk();

  const results = await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage, fetchImage, decode, baseUrl: PAGE }
  );

  expect(results).toEqual([{ source: SOURCE, status: 'available', width: 24, height: 16 }]);
  expect(fetchImage).toHaveBeenCalledTimes(1);
  expect(symbolsCache.put).toHaveBeenCalledTimes(1);
  expect(decode).toHaveBeenCalledTimes(2);
});

test('cancellation after the cache lookup stops before any download or write', async () => {
  const cacheStorage = fakeCacheStorage({ caches: {} });
  let current = true;
  cacheStorage.match.mockImplementation(async () => { current = false; return undefined; });
  const fetchImage = jest.fn(async () => imageResponse());

  const results = await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage, fetchImage, decode: decodeOk(), baseUrl: PAGE, isCurrent: () => current }
  );

  expect(results).toEqual([]);
  expect(fetchImage).not.toHaveBeenCalled();
  expect(cacheStorage.put).not.toHaveBeenCalled();
});

test('URL-encoded paths compare through URL normalization without losing the path', async () => {
  const cacheStorage = fakeCacheStorage({ caches: { [PRECACHE_NAME]: [
    { url: `${PAGE}symbols/arasaac/cat%20face.png?_sw-precache=${HASH}`, response: imageResponse() }
  ] } });
  const result = await verifyBrowserLocalImage('/symbols/arasaac/cat face.png', {
    cacheStorage, decode: decodeOk(), baseUrl: PAGE
  });
  expect(result.status).toBe('available');
});

test('non-cache references keep their existing classification', async () => {
  expect(await verifyBrowserLocalImage('blob:session-only', { decode: decodeOk() }))
    .toEqual({ status: 'temporary' });
  expect(await verifyBrowserLocalImage('data:image/png;base64,AAAA', {
    decode: jest.fn(async () => { throw new Error('decode failed'); })
  })).toEqual({ status: 'corrupt' });
  expect(await verifyBrowserLocalImage(SOURCE, { cacheStorage: null, decode: decodeOk() }))
    .toEqual({ status: 'unverified' });
});

test('the default Jellow nurse can be read from the offline image cache', async () => {
  const image = '/symbols/jellow/6308.png';
  const cacheStorage = fakeCacheStorage({ caches: {
    [PRECACHE_NAME]: [{ url: KEY.replace(SOURCE, image), response: imageResponse() }]
  } });
  const fetchImage = jest.fn();
  const result = await prepareSelectedPackagedImages(
    [{ tile: { id: 'S1SiXR9TXcFZ', image } }],
    { cacheStorage, fetchImage, decode: decodeOk(), baseUrl: PAGE }
  );
  expect(result).toEqual([{ source: image, status: 'existing-cache' }]);
  expect(fetchImage).not.toHaveBeenCalled();
});
