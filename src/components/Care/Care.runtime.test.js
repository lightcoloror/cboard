import { runtime } from './Care';
import { getStore } from '../../store';
import history from '../../history';
import {
  speak,
  cancelSpeech
} from '../../providers/SpeechProvider/SpeechProvider.actions';
jest.mock('../../providers/SpeechProvider/SpeechProvider.actions', () => ({
  speak: jest.fn((text, done, options) => ({
    type: 'SYNTHETIC_SPEAK',
    text,
    done,
    options
  })),
  cancelSpeech: jest.fn(() => ({ type: 'SYNTHETIC_CANCEL' })),
  changeRate: jest.fn(rate => ({ type: 'SYNTHETIC_RATE', rate }))
}));
jest.mock('../../history', () => ({ replace: jest.fn() }));
jest.mock('../../store', () => ({ getStore: jest.fn() }));
jest.mock('../../constants', () => ({ API_URL: 'http://synthetic.invalid' }));
jest.mock('../../common/communicationSupport/CarePanel', () => () => null);
jest.mock('../Account/Login/Login.actions', () => ({ logout: jest.fn() }));
jest.mock('../../common/communicationSupport/localData', () => ({
  configureCareLocalAccount: jest.fn()
}));
let account, sessionToken;
beforeEach(() => {
  account = 'first';
  sessionToken = 'synthetic';
  history.replace.mockClear();
  localStorage.clear();
  getStore.mockReturnValue({
    getState: () => ({
      app: { userData: { id: account, authToken: sessionToken } }
    }),
    dispatch: jest.fn()
  });
});
afterEach(() => jest.restoreAllMocks());

test('W21 offline skips transport; weak startup stops at 3s and preserves a 403 even with a hanging body', async () => {
  const previous = global.fetch;
  const connection = Object.getOwnPropertyDescriptor(navigator, 'connection');
  const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '3g' } });
  global.fetch = jest.fn(() => new Promise(() => {}));
  jest.useFakeTimers();
  try {
    await expect(runtime.request('/care/profiles', 'GET')).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(global.fetch).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    const waiting = expect(runtime.request('/care/profiles', 'GET'))
      .rejects.toMatchObject({ code: 'ETIMEDOUT' });
    jest.advanceTimersByTime(3000);
    await waiting;
    global.fetch.mockResolvedValueOnce({ status: 403, ok: false, json: () => new Promise(() => {}) });
    const denied = expect(runtime.request('/care/context', 'GET')).rejects.toMatchObject({ status: 403 });
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(3000);
    await denied;
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    global.fetch = previous;
    if (connection) Object.defineProperty(navigator, 'connection', connection);
    else delete navigator.connection;
    jest.useRealTimers();
  }
});
test('W21 a stale 4G hint cannot leave a startup read pending when fetch ignores abort', async () => {
  const previous = global.fetch;
  const connection = Object.getOwnPropertyDescriptor(navigator, 'connection');
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '4g' } });
  global.fetch = jest.fn(() => new Promise(() => {}));
  jest.useFakeTimers();
  try {
    const failed = jest.fn();
    const reading = runtime.request('/care/profiles', 'GET').catch(failed);
    jest.advanceTimersByTime(19999);
    await Promise.resolve();
    expect(failed).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    for (let step = 0; step < 5; step++) await Promise.resolve();
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ code: 'ETIMEDOUT' }));
    await reading;
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    jest.useRealTimers();
    if (connection) Object.defineProperty(navigator, 'connection', connection);
    else delete navigator.connection;
    global.fetch = previous;
  }
});

test('Care speech waits for the original SpeechProvider completion and forwards only an explicit rate override', async () => {
  let completed = false;
  const task = runtime.speak('第一句').then(() => {
    completed = true;
  });
  await Promise.resolve();
  expect(completed).toBe(false);
  expect(speak).toHaveBeenLastCalledWith('第一句', expect.any(Function), {});
  speak.mock.calls[speak.mock.calls.length - 1][1]();
  await task;
  expect(completed).toBe(true);
  const second = runtime.speak('第二句', 0.8);
  expect(speak).toHaveBeenLastCalledWith('第二句', expect.any(Function), {
    rate: 0.8
  });
  speak.mock.calls[speak.mock.calls.length - 1][1]();
  await second;
});

test('Care speech cancellation and provider errors settle without starting a successor', async () => {
  const first = runtime.speak('待取消');
  const cancelled = expect(first).rejects.toMatchObject({ name: 'AbortError' });
  runtime.cancelSpeech();
  await cancelled;
  expect(cancelSpeech).toHaveBeenCalled();
  const second = runtime.speak('失败');
  const failed = expect(second).rejects.toThrow('播报失败');
  speak.mock.calls[speak.mock.calls.length - 1][1]({ error: true });
  await failed;
});
test.each([['false', false], ['true', true]])(
  'restricted trial exposes existing funding selection only when text AI is explicitly %s',
  (flag, enabled) => {
    const previous = { ...process.env };
    try {
      process.env.REACT_APP_TUYUJIA_CLOUD_TRIAL = 'true';
      process.env.REACT_APP_CARE_AI_TRIAL = flag;
      jest.isolateModules(() => {
        expect(require('./Care').runtime.fundingEnabled).toBe(enabled);
      });
    } finally {
      process.env = previous;
    }
  }
);
test('waits for asynchronous logout before opening the login route', async () => {
  const previous = global.fetch;
  let finishLogout;
  const completed = new Promise(resolve => {
    finishLogout = resolve;
  });
  const logout = jest.spyOn(runtime, 'logout').mockReturnValue(completed);
  global.fetch = jest.fn(async () => ({
    ok: false,
    status: 401,
    json: async () => ({ code: 'AUTH_REQUIRED' })
  }));
  try {
    const pending = runtime.request('/care/profiles');
    const rejected = expect(pending).rejects.toMatchObject({ status: 401 });
    await Promise.resolve();
    await Promise.resolve();
    expect(logout).toHaveBeenCalledTimes(1);
    expect(history.replace).not.toHaveBeenCalled();
    finishLogout();
    await rejected;
    expect(history.replace).toHaveBeenCalledWith('/login-signup');
  } finally {
    global.fetch = previous;
  }
});
test.each(['switch', 'failure', 'null body'])(
  'W21 preserves access denial during bootstrap (%s)',
  async scenario => {
    const previous = global.fetch;
    const status = scenario === 'null body' ? 403 : 401;
    const logout = jest.spyOn(runtime, 'logout').mockImplementation(async () => {
      if (scenario === 'failure') throw new Error('synthetic local failure');
      account = 'replacement';
    });
    global.fetch = jest.fn(async () => ({
      ok: false, status, json: async () => scenario === 'null body' ? null : {}
    }));
    try {
      await expect(runtime.request('/care/context', 'GET')).rejects.toMatchObject({ status });
      expect(logout).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
      expect(history.replace).not.toHaveBeenCalled();
    } finally {
      global.fetch = previous;
    }
  }
);

test('anonymous Care navigation opens account entry without logging out or clearing local data', () => {
  const logout = jest.spyOn(runtime, 'logout');
  const before = localStorage.getItem('care-offline-selection-v1');
  runtime.openAccount();
  expect(history.replace).toHaveBeenCalledWith('/login-signup');
  expect(logout).not.toHaveBeenCalled();
  expect(localStorage.getItem('care-offline-selection-v1')).toBe(before);
});
test.each([401, 403, 503])(
  'preserves HTTP %s when an error body is not JSON',
  async status => {
    const previous = global.fetch;
    global.fetch = jest.fn(async () => ({
      ok: false,
      status,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      }
    }));
    try {
      await expect(runtime.request('/care/profiles')).rejects.toMatchObject({
        status,
        code: 'INVALID_RESPONSE'
      });
      expect(history.replace).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
    } finally {
      global.fetch = previous;
    }
  }
);
test.each(['unchanged', 'new-account', 'new-session'])(
  'only invalidates the initiating session for JSON 401 (%s)',
  async change => {
    const previous = global.fetch;
    global.fetch = jest.fn(async () => {
      if (change === 'new-account') account = 'second';
      if (change === 'new-session') sessionToken = 'new-token';
      return {
        ok: false,
        status: 401,
        json: async () => ({ code: 'AUTH_REQUIRED' })
      };
    });
    try {
      await expect(runtime.request('/care/profiles')).rejects.toMatchObject({
        status: 401
      });
      expect(getStore().dispatch).toHaveBeenCalledTimes(
        change === 'unchanged' ? 1 : 0
      );
      expect(history.replace).toHaveBeenCalledTimes(
        change === 'unchanged' ? 1 : 0
      );
    } finally {
      global.fetch = previous;
    }
  }
);
test.each([false, true])(
  'settings do not publish an old selection after account changes (offline=%s)',
  async offline => {
    const event = jest.spyOn(window, 'dispatchEvent');
    jest.spyOn(runtime, 'request').mockImplementation(async () => {
      account = 'second';
      if (offline) throw new Error('offline');
      return {};
    });
    await expect(
      runtime.selectProfile({ id: 'patient', familyId: 'family' })
    ).rejects.toMatchObject({ status: 401 });
    expect(localStorage.getItem('care-selection-v1:first')).toBeNull();
    expect(localStorage.getItem('care-selection-v1:second')).toBeNull();
    expect(event).not.toHaveBeenCalled();
  }
);
test('unchanged accounts retain offline selection support', async () => {
  jest.spyOn(runtime, 'request').mockRejectedValue(new Error('offline'));
  const profile = { id: 'patient', familyId: 'family' };
  await runtime.selectProfile(profile);
  expect(JSON.parse(localStorage.getItem('care-selection-v1:first'))).toEqual(
    profile
  );
});
test('a replaced session cannot publish its old profile relationship', async () => {
  const event = jest.spyOn(window, 'dispatchEvent');
  jest.spyOn(runtime, 'request').mockImplementation(async () => {
    sessionToken = 'replacement';
    return {};
  });
  await expect(
    runtime.selectProfile({
      id: 'patient',
      familyId: 'family',
      relationship: { role: 'patient' }
    })
  ).rejects.toMatchObject({ status: 401 });
  expect(localStorage.getItem('care-selection-v1:first')).toBeNull();
  expect(event).not.toHaveBeenCalled();
});

test.each([null, undefined, 'offline'])('speech rejection %p keeps a usable error', async reason => {
  jest.spyOn(runtime, 'speak').mockRejectedValueOnce(reason);
  await expect(runtime.speakExpression('水', [])).rejects.toThrow('播报失败');
});
