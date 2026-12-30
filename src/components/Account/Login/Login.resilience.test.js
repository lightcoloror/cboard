import { logout } from './Login.actions';
import { LOGOUT } from './Login.constants';

jest.mock('../../App/App.actions', () => ({
  updateNavigationSettings: () => ({ type: 'TEST_NAV' }),
  setUnloggedUserLocation: () => ({ type: 'TEST_LOCATION' }),
  updateUnloggedUserLocation: () => ({ type: 'TEST_REFRESH' })
}));

describe('W21 logout must not reset a later login or hang the local exit', () => {
  let originalFetch, originalAbort;
  const state = token => ({ app: { userData: { authToken: token } } });
  beforeEach(() => {
    originalFetch = global.fetch;
    originalAbort = global.AbortController;
    global.fetch = jest.fn();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
  });
  afterEach(() => {
    global.fetch = originalFetch;
    global.AbortController = originalAbort;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('never dispatches the board-clearing logout after an account change', async () => {
    const dispatch = jest.fn();
    let token = 'first';
    global.fetch.mockImplementation(async () => {
      token = 'second';
      return { ok: true };
    });
    await logout()(dispatch, () => state(token));
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does not send an offline logout and still clears the local account', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const dispatch = jest.fn();
    global.fetch.mockResolvedValue({ ok: true });
    await logout()(dispatch, () => state('offline'));
    expect(global.fetch).not.toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: LOGOUT });
  });

  it('bounds revocation on older browsers without AbortController', async () => {
    jest.useFakeTimers();
    global.AbortController = undefined;
    global.fetch.mockImplementation(() => new Promise(() => {}));
    const dispatch = jest.fn();
    const pending = logout()(dispatch, () => state('old'));
    jest.advanceTimersByTime(10000);
    await pending;
    expect(window.alert).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: LOGOUT });
    expect(jest.getTimerCount()).toBe(0);
  });
});
