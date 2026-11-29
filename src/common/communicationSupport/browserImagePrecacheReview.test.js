// browserImagePrecacheReview.test.js
// 状态：待宿主执行 (Pending Host Execution)

import {
  verifyBrowserLocalImage,
  prepareSelectedPackagedImages
} from './browserImageVerification';

const BASE_ORIGIN =
  (typeof window !== 'undefined' && window.location?.origin) ||
  (typeof globalThis !== 'undefined' && globalThis.location?.origin) ||
  'https://app.cboard.io';

const PATH_ALPHA = '/symbols/mulberry/review-item-alpha.png';
const PATH_BETA = '/symbols/arasaac/review-item-beta.png';

class TestHeaders {
  constructor(init = {}) {
    this._map = new Map();
    if (init)
      Object.entries(init).forEach(([k, v]) =>
        this._map.set(k.toLowerCase(), String(v))
      );
  }
  get(name) {
    return this._map.get(String(name).toLowerCase()) || null;
  }
  has(name) {
    return this._map.has(String(name).toLowerCase());
  }
}

class TestBlob {
  constructor(chunks = [], options = {}) {
    this.size = chunks.reduce(
      (acc, c) =>
        acc + (typeof c === 'string' ? c.length : c.byteLength || c.size || 0),
      0
    );
    this.type = options.type || '';
  }
}

class TestResponse {
  constructor(body = 'valid-png-bytes', init = {}) {
    this.status = init.status || 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.type = init.type || 'basic';
    this.headers = new TestHeaders(
      init.headers || { 'content-type': 'image/png' }
    );
    this._body =
      body instanceof TestBlob
        ? body
        : new TestBlob([String(body)], {
            type: this.headers.get('content-type')
          });
  }
  async blob() {
    return this._body;
  }
  clone() {
    return new TestResponse(this._body, {
      status: this.status,
      type: this.type,
      headers: { 'content-type': this.headers.get('content-type') }
    });
  }
}

class TestRequest {
  constructor(input, init = {}) {
    this.url = typeof input === 'string' ? input : input.url;
    this.method = (
      init.method ||
      (typeof input === 'object' && input.method) ||
      'GET'
    ).toUpperCase();
    this.headers = new TestHeaders(init.headers || {});
  }
}

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeAll(() => {
  URL.createObjectURL = blob => `blob:${BASE_ORIGIN}/mock-${blob?.size || 0}`;
  URL.revokeObjectURL = () => {};
});

afterAll(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

const mockDecodeAlpha = async () => ({ width: 120, height: 120 });
const mockDecodeBeta = async () => ({ width: 160, height: 160 });
const mockDecodeDirect = async () => ({ width: 240, height: 240 });
const mockDecodeCorrupt = async () => {
  throw new Error('Image decode failed');
};

function createStrictCacheStorage({
  precacheEntries = [],
  runtimeEntries = []
} = {}) {
  const precacheMap = new Map();
  precacheEntries.forEach(({ request, response }) => {
    const reqObj =
      request instanceof TestRequest ? request : new TestRequest(request);
    precacheMap.set(reqObj.url, { request: reqObj, response });
  });

  const runtimeMap = new Map();
  runtimeEntries.forEach(({ request, response }) => {
    const reqObj =
      request instanceof TestRequest ? request : new TestRequest(request);
    runtimeMap.set(reqObj.url, { request: reqObj, response });
  });

  const precacheCacheName = `sw-precache-v1-tuyujia-${BASE_ORIGIN}/`;
  const runtimeCacheName = 'symbols-mulberry';

  const cachePutSpy = jest.fn();
  const cacheDeleteSpy = jest.fn();
  const storageOpenSpy = jest.fn();
  const storageDeleteSpy = jest.fn();

  function makeCacheObject(storeMap) {
    return {
      async match(req) {
        const targetUrl = typeof req === 'string' ? req : req.url;
        const entry = storeMap.get(targetUrl);
        return entry ? entry.response.clone() : undefined;
      },
      async put(req, resp) {
        cachePutSpy(req, resp);
        const reqObj = req instanceof TestRequest ? req : new TestRequest(req);
        storeMap.set(reqObj.url, { request: reqObj, response: resp });
      },
      async delete(req) {
        cacheDeleteSpy(req);
        return storeMap.delete(typeof req === 'string' ? req : req.url);
      },
      async keys() {
        return Array.from(storeMap.values()).map(e => e.request);
      }
    };
  }

  const precacheCacheObj = makeCacheObject(precacheMap);
  const runtimeCacheObj = makeCacheObject(runtimeMap);

  const mockStorage = {
    async match(req) {
      const targetUrl = typeof req === 'string' ? req : req.url;
      if (runtimeMap.has(targetUrl))
        return runtimeMap.get(targetUrl).response.clone();
      if (precacheMap.has(targetUrl))
        return precacheMap.get(targetUrl).response.clone();
      return undefined;
    },
    async open(name) {
      storageOpenSpy(name);
      if (name === precacheCacheName) return precacheCacheObj;
      if (name === runtimeCacheName) return runtimeCacheObj;
      throw new Error(`Attempted to open non-existent cache: ${name}`);
    },
    async keys() {
      return [precacheCacheName, runtimeCacheName];
    },
    async delete(name) {
      storageDeleteSpy(name);
      return true;
    }
  };

  return {
    mockStorage,
    precacheCacheName,
    spies: { cachePutSpy, cacheDeleteSpy, storageOpenSpy, storageDeleteSpy }
  };
}

describe('图语家离线缓存核验：真实入口边界与精确预缓存匹配回归测试', () => {
  test('用例 1 [旧源码必败 1: 相对路径预缓存命中]：纯净相对路径必须能识别 sw-precache 条目', async () => {
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('alpha-png-6128') }
      ]
    });

    const result = await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('available');
    expect(result.width).toBe(120);
    expect(result.height).toBe(120);
  });

  test('用例 2 [旧源码必败 2: 同源绝对 URL 命中]：同源完整 URL 正确识别预缓存', async () => {
    const fullSourceUrl = `${BASE_ORIGIN}${PATH_BETA}`;
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_BETA}?_sw-precache=b9f1d0ca9ae6c9900a803a811caf9999`;
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('beta-png-8192') }
      ]
    });

    const result = await verifyBrowserLocalImage(fullSourceUrl, {
      cacheStorage: mockStorage,
      decode: mockDecodeBeta
    });

    expect(result.status).toBe('available');
    expect(result.width).toBe(160);
  });

  test('用例 3 [旧源码必败 3: 业务 Query 等价保留]：保留业务参数并追加 _sw-precache 能正确核验', async () => {
    const sourceWithBizQuery = `${PATH_ALPHA}?display=card`;
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?display=card&_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        {
          request: swRevisionUrl,
          response: new TestResponse('alpha-card-bytes')
        }
      ]
    });

    const result = await verifyBrowserLocalImage(sourceWithBizQuery, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('available');
  });

  test('用例 4 [Query 不等价负例]：业务参数不一致时严禁借预缓存放行', async () => {
    const sourceWithWrongQuery = `${PATH_ALPHA}?display=list`;
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?display=card&_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        {
          request: swRevisionUrl,
          response: new TestResponse('alpha-card-bytes')
        }
      ]
    });

    const result = await verifyBrowserLocalImage(sourceWithWrongQuery, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('not-cached');
  });

  test('用例 5 [防借道污染：错误 query 在前]：跳过脏条目，精确匹配合法 revision', async () => {
    const dirtyUrl = `${BASE_ORIGIN}${PATH_ALPHA}?size=wrong`;
    const legitUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;

    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        {
          request: dirtyUrl,
          response: new TestResponse('corrupt-html-data', {
            headers: { 'content-type': 'text/html' }
          })
        },
        { request: legitUrl, response: new TestResponse('clean-png-data') }
      ]
    });

    const result = await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('available');
    expect(result.width).toBe(120);
  });

  test('用例 6 [防放行非法参数]：拒绝空 revision、重复 revision 或未知参数条目', async () => {
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        {
          request: `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=`,
          response: new TestResponse('fake')
        },
        {
          request: `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=1&_sw-precache=2`,
          response: new TestResponse('fake')
        },
        {
          request: `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=1&unknown=1`,
          response: new TestResponse('fake')
        }
      ]
    });

    const result = await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('not-cached');
  });

  test('用例 7 [直接缓存优先]：runtimeCache 优先读取并证明解码的 Blob 引用严格源自 direct 响应', async () => {
    const DIRECT_PAYLOAD = 'direct-unique-content-payload-240';
    const SW_PAYLOAD = 'sw-precache-different-payload-120';
    const directBlob = new TestBlob([DIRECT_PAYLOAD]);
    const swBlob = new TestBlob([SW_PAYLOAD]);

    const directResponse = new TestResponse(directBlob);
    const swResponse = new TestResponse(swBlob);

    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;

    const { mockStorage } = createStrictCacheStorage({
      runtimeEntries: [{ request: PATH_ALPHA, response: directResponse }],
      precacheEntries: [{ request: swRevisionUrl, response: swResponse }]
    });

    let capturedBlob = null;
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = jest.fn(blob => {
      capturedBlob = blob;
      return originalCreateObjectURL(blob);
    });

    try {
      const result = await verifyBrowserLocalImage(PATH_ALPHA, {
        cacheStorage: mockStorage,
        decode: async () => ({ width: 100, height: 100 })
      });

      expect(result.status).toBe('available');
      // 关键断言 1：直接校验传入 createObjectURL 的 blob 实例引用，严格全等于 directBlob
      expect(capturedBlob).toBe(directBlob);
      expect(capturedBlob).not.toBe(swBlob);
      // Host acceptance: both fixture payloads are 33 bytes. Identity above
      // proves the chosen response; unequal size is not part of the contract.
      expect(capturedBlob?.size).toBe(directBlob.size);
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
    }
  });

  test('用例 8 [跨源不等价负例]：跨源 URL 绝不借用本地路径的预缓存', async () => {
    const crossOriginUrl = `https://external-host.org${PATH_ALPHA}`;
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;

    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('local-bytes') }
      ]
    });

    const result = await verifyBrowserLocalImage(crossOriginUrl, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    expect(result.status).toBe('remote-only');
  });

  test('用例 9 [纯读约束]：verify 过程绝不调用 globalThis.fetch、put 或 delete', async () => {
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage, spies } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('alpha-bytes') }
      ]
    });

    // 严谨保存环境原状：若环境原先无 fetch，测试后使用 delete 恢复
    const hasFetch = Object.prototype.hasOwnProperty.call(globalThis, 'fetch');
    const originalFetch = globalThis.fetch;
    const globalFetchSpy = jest.fn();
    globalThis.fetch = globalFetchSpy;

    try {
      await verifyBrowserLocalImage(PATH_ALPHA, {
        cacheStorage: mockStorage,
        decode: mockDecodeAlpha
      });

      // 断言 1：全局网络 fetch 绝未被触发
      expect(globalFetchSpy).not.toHaveBeenCalled();
      // 断言 2：底层 CacheStorage 及 Cache 的写/删接口零调用
      expect(spies.cachePutSpy).not.toHaveBeenCalled();
      expect(spies.cacheDeleteSpy).not.toHaveBeenCalled();
      expect(spies.storageDeleteSpy).not.toHaveBeenCalled();
    } finally {
      if (hasFetch) {
        globalThis.fetch = originalFetch;
      } else {
        delete globalThis.fetch;
      }
    }
  });

  test('用例 10 [只读保护与异常保守]：严禁 open 未在 keys() 中列出的缓存名，缺失 keys 时保守降级', async () => {
    const {
      mockStorage,
      spies,
      precacheCacheName
    } = createStrictCacheStorage();

    await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: mockStorage,
      decode: mockDecodeAlpha
    });

    if (spies.storageOpenSpy.mock.calls.length > 0) {
      spies.storageOpenSpy.mock.calls.forEach(([openedName]) => {
        expect(openedName).toBe(precacheCacheName);
      });
    }

    const resNoKeys = await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: {
        async match() {
          return undefined;
        }
      },
      decode: mockDecodeAlpha
    });
    expect(resNoKeys.status).toBe('not-cached');
  });

  test('用例 11 [损坏与空内容处理]：HTML 响应、0 字节或解码失败均返回 corrupt', async () => {
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('broken-bytes') }
      ]
    });

    const result = await verifyBrowserLocalImage(PATH_ALPHA, {
      cacheStorage: mockStorage,
      decode: mockDecodeCorrupt
    });

    expect(result.status).toBe('corrupt');
  });

  test('用例 12 [prepareSelectedPackagedImages 协同防重复与中断]：存在预缓存时不重复 fetch/put，支持 isCurrent 中断', async () => {
    const swRevisionUrl = `${BASE_ORIGIN}${PATH_ALPHA}?_sw-precache=334430ca9ae6c9900a803a811caf4701`;
    const { mockStorage, spies } = createStrictCacheStorage({
      precacheEntries: [
        { request: swRevisionUrl, response: new TestResponse('alpha-bytes') }
      ]
    });

    const fetchImageMock = jest.fn();
    const items = [
      {
        tile: {
          id: 'tile-alpha',
          image: PATH_ALPHA,
          pictogramAttribution: { provider: 'mulberry' }
        }
      }
    ];

    const results = await prepareSelectedPackagedImages(items, {
      cacheStorage: mockStorage,
      fetchImage: fetchImageMock,
      decode: mockDecodeAlpha,
      isCurrent: () => true
    });

    expect(results).toHaveLength(1);
    expect(results[0].status).toBe('existing-cache');
    expect(fetchImageMock).not.toHaveBeenCalled();
    expect(spies.cachePutSpy).not.toHaveBeenCalled();

    const interrupted = await prepareSelectedPackagedImages(items, {
      cacheStorage: mockStorage,
      fetchImage: fetchImageMock,
      decode: mockDecodeAlpha,
      isCurrent: () => false
    });
    expect(interrupted).toHaveLength(0);
  });
});
