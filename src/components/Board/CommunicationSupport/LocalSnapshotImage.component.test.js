/* global globalThis, URL, Blob */
import React from 'react';
import { mount } from 'enzyme';
import LocalSnapshotImage from './LocalSnapshotImage.component';

// Only the epoch reader is replaced (the component reads it at effect start and
// again after the async lookup). The component, the strict local-image finder
// in browserImageVerification and the CacheStorage reads below are the real
// implementations, so these tests observe the real lookup path and the real
// Blob/object-URL source instead of a mocked "available" answer.
jest.mock('../../../common/communicationSupport/imageOperationEpoch', () => ({
  currentImageOperationEpoch: () => globalThis.__snapshotImageEpoch || 0
}));

const HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
const PAGE =
  (globalThis.location && globalThis.location.href) || 'http://localhost/';
const CACHE_NAME = 'sw-precache-test-precache';
const SOURCE = '/symbols/arasaac/cat.png';
const KEY = new URL(`${SOURCE}?_sw-precache=${HASH}`, PAGE).href;
const OTHER_SOURCE = '/symbols/arasaac/dog.png';

const pngBlob = () =>
  new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

function imageResponse({ ok = true, blob = pngBlob() } = {}) {
  const response = {
    ok,
    status: ok ? 200 : 404,
    blob: jest.fn(async () => blob)
  };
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
    })
  };
}

function fakeCacheStorage({ direct, caches = {} } = {}) {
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

let objectUrlCount = 0;
const flush = async (times = 4) => {
  for (let index = 0; index < times; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
};
const waitFor = async (predicate, attempts = 20) => {
  for (let index = 0; index < attempts && !predicate(); index += 1) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return predicate();
};

describe('LocalSnapshotImage local-only rendering', () => {
  let originalCaches,
    originalFetch,
    originalCreateObjectURL,
    originalRevokeObjectURL;

  beforeEach(() => {
    originalCaches = globalThis.caches;
    originalFetch = globalThis.fetch;
    originalCreateObjectURL = URL.createObjectURL;
    originalRevokeObjectURL = URL.revokeObjectURL;
    objectUrlCount = 0;
    URL.createObjectURL = jest.fn(
      () => `blob:local-image-${(objectUrlCount += 1)}`
    );
    URL.revokeObjectURL = jest.fn();
    globalThis.__snapshotImageEpoch = 1;
  });

  afterEach(() => {
    if (originalCaches === undefined) delete globalThis.caches;
    else globalThis.caches = originalCaches;
    if (originalFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    delete globalThis.__snapshotImageEpoch;
  });

  test('renders local bytes stored only under the sw-precache revision key', async () => {
    const storage = fakeCacheStorage({
      caches: { [CACHE_NAME]: [{ url: KEY, response: imageResponse() }] }
    });
    globalThis.caches = storage;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    expect(wrapper.text()).toContain('正在检查本机图片');
    expect(wrapper.text()).not.toContain('本机图片暂不可用');
    await flush();
    wrapper.update();

    expect(storage.match).toHaveBeenCalledWith(SOURCE);
    expect(storage.keys).toHaveBeenCalled();
    expect(storage.open).toHaveBeenCalledWith(CACHE_NAME);
    expect(storage.opened.get(CACHE_NAME).match).toHaveBeenCalledWith({
      url: KEY
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL.mock.calls[0][0].size).toBeGreaterThan(0);
    expect(wrapper.find('img').prop('src')).toBe('blob:local-image-1');
    expect(wrapper.find('img').prop('alt')).toBe('猫');
    wrapper.find('img').simulate('load');
    wrapper.update();
    expect(wrapper.find('[role="status"]')).toHaveLength(0);

    wrapper.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-image-1');
  });

  test('a present direct response stays authoritative instead of a revision entry', async () => {
    const storage = fakeCacheStorage({
      direct: imageResponse({ blob: new Blob([], { type: 'image/png' }) }),
      caches: { [CACHE_NAME]: [{ url: KEY, response: imageResponse() }] }
    });
    globalThis.caches = storage;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    await flush();
    wrapper.update();

    expect(storage.match).toHaveBeenCalledWith(SOURCE);
    expect(storage.keys).not.toHaveBeenCalled();
    expect(storage.open).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(wrapper.find('img')).toHaveLength(0);
    expect(wrapper.text()).toContain('本机图片暂不可用');

    wrapper.unmount();
  });

  test('unknown business query or cross-origin keys are not read as local bytes', async () => {
    const mismatch = fakeCacheStorage({
      caches: {
        [CACHE_NAME]: [
          {
            url: new URL(
              `${SOURCE}?utm_source=board&_sw-precache=${HASH}`,
              PAGE
            ).href,
            response: imageResponse()
          }
        ]
      }
    });
    globalThis.caches = mismatch;
    const queried = mount(
      <LocalSnapshotImage src={`${SOURCE}?size=large`} alt="猫" />
    );
    await flush();
    queried.update();
    expect(queried.find('img')).toHaveLength(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    queried.unmount();

    const crossOrigin = fakeCacheStorage({
      caches: { [CACHE_NAME]: [{ url: KEY, response: imageResponse() }] }
    });
    globalThis.caches = crossOrigin;
    const remote = mount(
      <LocalSnapshotImage
        src="https://cdn.other.example/symbols/arasaac/cat.png"
        alt="猫"
      />
    );
    await flush();
    remote.update();
    expect(remote.find('img')).toHaveLength(0);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(crossOrigin.opened.get(CACHE_NAME).match).not.toHaveBeenCalled();
    remote.unmount();
  });

  test('embedded personal images still render directly without a cache read', async () => {
    const storage = fakeCacheStorage({ caches: {} });
    globalThis.caches = storage;
    const src = 'data:image/png;base64,iVBORw0KGgo=';
    const wrapper = mount(<LocalSnapshotImage src={src} alt="我" />);
    await flush(2);
    wrapper.update();

    expect(wrapper.find('img').prop('src')).toBe(src);
    expect(storage.match).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('an undecodable local blob falls back to the original-word prompt on img error', async () => {
    const storage = fakeCacheStorage({
      caches: { [CACHE_NAME]: [{ url: KEY, response: imageResponse() }] }
    });
    globalThis.caches = storage;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    await flush();
    wrapper.update();
    expect(wrapper.find('img')).toHaveLength(1);

    wrapper.find('img').simulate('error');
    wrapper.update();
    expect(wrapper.find('img')).toHaveLength(0);
    expect(wrapper.text()).toContain('本机图片暂不可用');
    wrapper.unmount();
  });

  test('a lookup resolving after unmount never creates an object URL', async () => {
    let resolveLookup;
    const storage = fakeCacheStorage({ direct: imageResponse() });
    storage.match.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveLookup = resolve;
        })
    );
    globalThis.caches = storage;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    expect(await waitFor(() => typeof resolveLookup === 'function')).toBe(true);

    wrapper.unmount();
    resolveLookup(imageResponse());
    await flush();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test('a newer image epoch discards the stale lookup result', async () => {
    let resolveLookup;
    const storage = fakeCacheStorage({ direct: imageResponse() });
    storage.match.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveLookup = resolve;
        })
    );
    globalThis.caches = storage;
    globalThis.__snapshotImageEpoch = 5;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    expect(await waitFor(() => typeof resolveLookup === 'function')).toBe(true);

    globalThis.__snapshotImageEpoch = 6;
    resolveLookup(imageResponse());
    await flush();
    wrapper.update();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(wrapper.find('img')).toHaveLength(0);
    expect(wrapper.text()).toContain('本机图片暂不可用');
    wrapper.unmount();
  });

  test('switching src discards the previous source result', async () => {
    let resolveFirst;
    const storage = fakeCacheStorage({ direct: imageResponse() });
    storage.match.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveFirst = resolve;
        })
    );
    globalThis.caches = storage;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    expect(await waitFor(() => typeof resolveFirst === 'function')).toBe(true);

    wrapper.setProps({ src: OTHER_SOURCE });
    await flush();
    wrapper.update();
    expect(wrapper.find('img').prop('src')).toBe('blob:local-image-1');

    resolveFirst(imageResponse());
    await flush();
    wrapper.update();
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(wrapper.find('img').prop('src')).toBe('blob:local-image-1');
    wrapper.unmount();
  });

  test('default local-only rendering never fetches and keeps allowPackaged off', async () => {
    const storage = fakeCacheStorage({ caches: {} });
    globalThis.caches = storage;
    const fetchSpy = jest.fn(() => {
      throw new Error('network must not be used');
    });
    globalThis.fetch = fetchSpy;
    const wrapper = mount(<LocalSnapshotImage src={SOURCE} alt="猫" />);
    await flush();
    wrapper.update();

    expect(wrapper.find('img')).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
    wrapper.unmount();

    const packaged = mount(
      <LocalSnapshotImage src={SOURCE} alt="猫" allowPackaged />
    );
    await flush();
    packaged.update();
    expect(packaged.find('img').prop('src')).toBe(SOURCE);
    packaged.unmount();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
