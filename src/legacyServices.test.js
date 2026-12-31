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
    addDependencyInitializer: jest.fn()
  }))
}));

describe('care build external service isolation', () => {
  const original = process.env.REACT_APP_CARE_COLLABORATION;
  const originalGa = process.env.REACT_APP_GA_TRACKING_ID;
  afterEach(() => {
    if (original === undefined) delete process.env.REACT_APP_CARE_COLLABORATION;
    else process.env.REACT_APP_CARE_COLLABORATION = original;
    if (originalGa === undefined) delete process.env.REACT_APP_GA_TRACKING_ID;
    else process.env.REACT_APP_GA_TRACKING_ID = originalGa;
  });
  test.each([undefined, 'true', 'false'])(
    'telemetry follows care flag %s (default off)',
    flag => {
      jest.resetModules();
      if (flag === undefined) delete process.env.REACT_APP_CARE_COLLABORATION;
      else process.env.REACT_APP_CARE_COLLABORATION = flag;
      process.env.REACT_APP_GA_TRACKING_ID = 'test-ga-id';
      const ga = require('@redux-beacon/google-analytics-gtag').default;
      const offline = require('@redux-beacon/offline-web');
      const middleware = require('./analytics').default;
      const { appInsights, initializeAppInsights } = require('./appInsights');
      const {
        ApplicationInsights
      } = require('@microsoft/applicationinsights-web');
      initializeAppInsights();
      if (flag !== 'false') {
        expect(ga).not.toHaveBeenCalled();
        expect(offline).not.toHaveBeenCalled();
        expect(ApplicationInsights).not.toHaveBeenCalled();
        expect(() => appInsights.trackEvent({ name: 'noop' })).not.toThrow();
        expect(() => appInsights.trackException({ exception: new Error('x') })).not.toThrow();
        const next = jest.fn(action => action);
        const action = { type: 'CARE_LOCAL_ACTION' };
        expect(middleware({})(next)(action)).toBe(action);
        expect(next).toHaveBeenCalledTimes(1);
      } else {
        expect(ga).toHaveBeenCalledWith('test-ga-id');
        expect(appInsights.loadAppInsights).toHaveBeenCalledTimes(1);
      }
    }
  );
});
