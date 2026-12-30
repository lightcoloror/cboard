import {
  verifyBrowserLocalImage,
  prepareSelectedPackagedImages
} from './browserImageVerification';

const PAGE = 'https://board.example/';
const HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const SOURCE = '/symbols/arasaac/cat.png';
const KEY = `${PAGE}symbols/arasaac/cat.png?_sw-precache=${HASH}`;
const PRECACHE_NAME =
  'sw-precache-3.0.0-precache-ab12cd34-https://board.example/';

function imageResponse({
  ok = true,
  status = 200,
  size = 64,
  type = 'image/png'
} = {}) {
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
  Object.keys(caches).forEach(name =>
    opened.set(name, fakeCache(caches[name]))
  );
  return {
    opened,
    keys: jest.fn(async () => Object.keys(caches)),
    match: jest.fn(async () => direct),
    open: jest.fn(async name => opened.get(name)),
    put: jest.fn(),
    delete: jest.fn(),
    add: jest.fn(),
    addAll: jest.fn()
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
    {
      url: `${PAGE}symbols/arasaac/dog.png?_sw-precache=${HASH}`,
      response: imageResponse()
    },
    { url: KEY, response: imageResponse() }
  ];
  const cacheStorage = fakeCacheStorage({
    caches: { [PRECACHE_NAME]: entries }
  });
  const decode = decodeOk();

  const result = await verifyBrowserLocalImage(SOURCE, {
    cacheStorage,
    decode,
    baseUrl: PAGE
  });

  expect(result).toEqual({ status: 'available', width: 24, height: 16 });
  expect(cacheStorage.match).toHaveBeenCalledWith(SOURCE);
  expect(cacheStorage.open).toHaveBeenCalledWith(PRECACHE_NAME);
  expect(decode).toHaveBeenCalledWith('blob:local-image');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-image');
});

test('empty, non-successful or undecodable cache entries report corrupt while timeout reports check-failed', async () => {
  const decode = decodeOk();
  for (const response of [
    imageResponse({ size: 0 }),
    imageResponse({ ok: false, status: 404 })
  ]) {
    const cacheStorage = fakeCacheStorage({ direct: response });
    expect(
      (await verifyBrowserLocalImage(SOURCE, {
        cacheStorage,
        decode,
        baseUrl: PAGE
      })).status
    ).toBe('corrupt');
  }
  expect(decode).not.toHaveBeenCalled();

  const htmlEntry = fakeCacheStorage({
    caches: {
      [PRECACHE_NAME]: [
        { url: KEY, response: imageResponse({ type: 'text/html' }) }
      ]
    }
  });
  const htmlDecode = jest.fn(async () => {
    throw new Error('Image decode failed');
  });
  expect(
    (await verifyBrowserLocalImage(SOURCE, {
      cacheStorage: htmlEntry,
      decode: htmlDecode,
      baseUrl: PAGE
    })).status
  ).toBe('corrupt');

  const timedOutDecode = jest.fn(async () => {
    throw new Error('Image check timed out');
  });
  expect(
    (await verifyBrowserLocalImage(SOURCE, {
      cacheStorage: htmlEntry,
      decode: timedOutDecode,
      baseUrl: PAGE
    })).status
  ).toBe('check-failed');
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

test('prepare reuses the precache lookup and does not download an already precached image', async () => {
  const cacheStorage = fakeCacheStorage({
    caches: { [PRECACHE_NAME]: [{ url: KEY, response: imageResponse() }] }
  });
  const fetchImage = jest.fn(async () => imageResponse());

  const results = await prepareSelectedPackagedImages(
    [{ tile: { id: 'cat', image: SOURCE } }],
    { cacheStorage, fetchImage, decode: decodeOk(), baseUrl: PAGE }
  );

  expect(results).toEqual([{ source: SOURCE, status: 'existing-cache' }]);
  expect(fetchImage).not.toHaveBeenCalled();
});
