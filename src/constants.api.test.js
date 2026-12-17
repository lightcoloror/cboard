import { resolveApiUrl, API_URL } from './constants';

test('web default is same origin api and overrides retain trailing slash', () => {
  const location = new URL('https://app.tuyujia.com.cn/board/root');
  expect(resolveApiUrl(location, null, false)).toBe('https://app.tuyujia.com.cn/api/');
  expect(resolveApiUrl(location, 'https://example.test/custom', false)).toBe('https://example.test/custom/');
  expect(resolveApiUrl(location, 'https://example.test/custom/', false)).toBe('https://example.test/custom/');
  expect(resolveApiUrl(location, null, true)).toBe('https://api.app.cboard.io/');
  if (!process.env.REACT_APP_DEV_API_URL) expect(API_URL).toBe(`${window.location.origin}/api/`);
});

test('the environment override is used by the exported API_URL', () => {
  const old = process.env.REACT_APP_DEV_API_URL;
  try {
    process.env.REACT_APP_DEV_API_URL = 'https://override.example.test/base';
    jest.isolateModules(() => {
      jest.doMock('./cordova-util', () => ({ isCordova: () => false }));
      expect(require('./constants').API_URL).toBe('https://override.example.test/base/');
    });
  } finally {
    if (old === undefined) delete process.env.REACT_APP_DEV_API_URL;
    else process.env.REACT_APP_DEV_API_URL = old;
    jest.dontMock('./cordova-util');
  }
});
