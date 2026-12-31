import { NODE_ENV, AZURE_INST_KEY } from './constants';
import { legacyServicesEnabled } from './legacyServices';

const shouldEnableAppInsights =
  legacyServicesEnabled && Boolean(AZURE_INST_KEY);

const createNoopAppInsights = () => ({
  loadAppInsights() {},
  trackPageView() {},
  trackEvent() {},
  trackException() {},
  addDependencyInitializer() {},
  setAuthenticatedUserContext() {},
  clearAuthenticatedUserContext() {}
});

export const appInsights = shouldEnableAppInsights
  ? new (require('@microsoft/applicationinsights-web').ApplicationInsights)({
      config: {
        disableTelemetry: NODE_ENV === 'development',
        instrumentationKey: AZURE_INST_KEY,
        enableAutoRouteTracking: true,
        loggingLevelTelemetry: 2,
        enableCorsCorrelation: true,
        enableRequestHeaderTracking: true,
        enableResponseHeaderTracking: true,
        enableAjaxErrorStatusText: true,
        correlationHeaderExcludedDomains: [
          '*.google-analytics.com',
          'globalsymbols.com',
          '*.arasaac.org',
          'mulberrysymbols.org',
          'madaportal.org',
          '*.doubleclick.net',
          'pagead2.googlesyndication.com',
          'eastus.tts.speech.microsoft.com',
          'cbuilder.cboard.io',
          'cbuilder.qa.cboard.io'
        ]
      }
    })
  : createNoopAppInsights();

const initializeAppInsights = () => {
  if (!shouldEnableAppInsights) return;
  appInsights.loadAppInsights();
  appInsights.trackPageView();
};
// Debug - Register getSubscriber() http request origin
if (shouldEnableAppInsights) {
  appInsights.addDependencyInitializer(dependencyTelemetry => {
    const requestOrigin =
      dependencyTelemetry?.item?.properties?.requestHeaders?.requestOrigin;
    if (requestOrigin) {
      dependencyTelemetry.item.properties.requestOrigin = requestOrigin;
    }
  });
}

export { initializeAppInsights };
