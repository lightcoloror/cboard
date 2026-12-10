jest.mock('@redux-beacon/google-analytics-gtag', () => ({
  __esModule: true,
  default: jest.fn(() => jest.fn()),
  trackEvent: jest.fn(() => jest.fn())
}));
jest.mock('@redux-beacon/offline-web', () => jest.fn());
jest.mock('redux-beacon', () => ({ createMiddleware: jest.fn() }));
jest.mock('./constants', () => ({
  NODE_ENV: 'production',
  AZURE_INST_KEY: 'test-only'
}));
jest.mock('@microsoft/applicationinsights-web', () => ({
  ApplicationInsights: jest.fn().mockImplementation(() => ({
    loadAppInsights: jest.fn(),
    trackPageView: jest.fn(),
    trackEvent: jest.fn(),
    addDependencyInitializer: jest.fn()
  }))
}));

describe('care build external service isolation', () => {
  const original = process.env.REACT_APP_CARE_COLLABORATION;
  const originalLegacy = process.env.REACT_APP_ENABLE_LEGACY_SERVICES;
  afterEach(() => {
    if (originalLegacy === undefined)
      delete process.env.REACT_APP_ENABLE_LEGACY_SERVICES;
    else process.env.REACT_APP_ENABLE_LEGACY_SERVICES = originalLegacy;
    if (original === undefined) delete process.env.REACT_APP_CARE_COLLABORATION;
    else process.env.REACT_APP_CARE_COLLABORATION = original;
  });
  test.each(['true', 'false'])('telemetry follows care flag %s', async flag => {
    jest.resetModules();
    process.env.REACT_APP_ENABLE_LEGACY_SERVICES = 'true';
    process.env.REACT_APP_CARE_COLLABORATION = flag;
    const ga = require('@redux-beacon/google-analytics-gtag').default;
    const offline = require('@redux-beacon/offline-web');
    const middleware = require('./analytics').default;
    const { appInsights, initializeAppInsights } = require('./appInsights');
    const {
      ApplicationInsights
    } = require('@microsoft/applicationinsights-web');
    appInsights.trackEvent({ name: 'before initialization' });
    const initialization = initializeAppInsights();
    expect(initializeAppInsights()).toBe(initialization);
    expect(ApplicationInsights).not.toHaveBeenCalled();
    await initialization;
    if (flag === 'true') {
      expect(ga).not.toHaveBeenCalled();
      expect(offline).not.toHaveBeenCalled();
      appInsights.trackEvent({ name: 'disabled telemetry' });
      expect(ApplicationInsights).not.toHaveBeenCalled();
      const next = jest.fn(action => action);
      const action = { type: 'CARE_LOCAL_ACTION' };
      expect(middleware({})(next)(action)).toBe(action);
      expect(next).toHaveBeenCalledTimes(1);
    } else {
      expect(ga).toHaveBeenCalledTimes(1);
      expect(ApplicationInsights).toHaveBeenCalledTimes(1);
      const client = ApplicationInsights.mock.results[0].value;
      expect(client.loadAppInsights).toHaveBeenCalledTimes(1);
      expect(client.trackPageView).toHaveBeenCalledTimes(1);
      expect(client.trackEvent).not.toHaveBeenCalled();
      appInsights.trackEvent({ name: 'after initialization' });
      expect(client.trackEvent).toHaveBeenCalledWith({
        name: 'after initialization'
      });
    }
  });
});
