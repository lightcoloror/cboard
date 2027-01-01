import { acquireAccountMedia, mediaUploadLimitMessage, protectedAccountMediaUrl } from './accountMedia';
import { getStore } from '../store';

jest.mock('../store', () => ({ getStore: jest.fn() }));

const path = '/api/media/1f0c70b3-da88-4dd6-8ac4-c4c96d7d2619.gif';
const originalFetch = global.fetch;
const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
let listeners;
let switchUser;

beforeEach(() => {
  let userData = { id: 'first-account', authToken: 'session-one' };
  listeners = new Set();
  getStore.mockReturnValue({
    getState: () => ({ app: { userData } }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  });
  switchUser = next => {
    userData = next;
    [...listeners].forEach(listener => listener());
  };
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, blob: async () => new Blob(['test'], { type: 'image/gif' })
  });
  URL.createObjectURL = jest.fn().mockReturnValue('blob:local-preview');
  URL.revokeObjectURL = jest.fn();
});

afterAll(() => {
  global.fetch = originalFetch;
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

test('uses the same-origin media endpoint and shares the object URL only while in use', async () => {
  const first = acquireAccountMedia(path);
  const second = acquireAccountMedia(window.location.origin + path);
  expect(await first.ready).toEqual({ url: 'blob:local-preview', type: 'image/gif' });
  expect(await second.ready).toEqual(await first.ready);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(window.location.origin + path, expect.objectContaining({
    headers: { Authorization: 'Bearer session-one' }, cache: 'no-store', redirect: 'error'
  }));
  first.release();
  expect(first.current()).toBe(false);
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  second.release();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-preview');
});

test('switching accounts revokes rendered media and drops late bytes', async () => {
  const shown = acquireAccountMedia(path);
  await shown.ready;
  let completeLateDownload;
  fetch.mockImplementationOnce(() => new Promise(resolve => { completeLateDownload = resolve; }));
  const late = acquireAccountMedia('/api/media/late');
  switchUser({ id: 'second-account', authToken: 'session-two' });
  expect(shown.current()).toBe(false);
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
  completeLateDownload({ ok: true, blob: async () => new Blob(['late']) });
  expect(await late.ready).toBeNull();
  expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  const next = acquireAccountMedia(path);
  expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer session-two');
  shown.release();
  late.release();
  next.release();
});

test.each([
  'https://foreign.example/api/media/id', '/api/media/id?query=1',
  '/api/pictograms/arasaac/12/image', '/symbols/local.svg', 'data:image/gif;base64,AA'
])('leaves %s on its existing path', source => {
  expect(protectedAccountMediaUrl(source)).toBe('');
  expect(acquireAccountMedia(source)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('does not download protected media for a guest', () => {
  switchUser({});
  expect(acquireAccountMedia(path)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  ['MEDIA_FILE_TOO_LARGE', '5 MB'],
  ['MEDIA_QUOTA_EXCEEDED', '150 MB'],
  [undefined, '超出上限']
])('maps 413 %s to a Chinese upload hint', (code, expected) => {
  expect(mediaUploadLimitMessage({ response: { status: 413, data: { code } } })).toContain(expected);
});
