import { NODE_ENV, AZURE_INST_KEY } from './constants';
import { legacyServicesEnabled } from './legacyServices';

let client;
let initialization;

export const appInsights = {
  trackEvent: (...args) => client?.trackEvent(...args),
  trackException: (...args) => client?.trackException(...args),
  setAuthenticatedUserContext: (...args) =>
    client?.setAuthenticatedUserContext(...args),
  clearAuthenticatedUserContext: (...args) =>
    client?.clearAuthenticatedUserContext(...args)
};

export function initializeAppInsights() {
  if (!legacyServicesEnabled) return;
  if (!initialization) {
    initialization = import('@microsoft/applicationinsights-web')
      .then(({ ApplicationInsights }) => {
        const instance = new ApplicationInsights({
          config: {
            disableTelemetry: NODE_ENV === 'development',
            instrumentationKey: AZURE_INST_KEY,
            disablePageUnloadEvents: ['unload'],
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
        });
        instance.loadAppInsights();
        instance.addDependencyInitializer(dependencyTelemetry => {
          const requestOrigin =
            dependencyTelemetry?.item?.properties?.requestHeaders
              ?.requestOrigin;
          if (requestOrigin) {
            dependencyTelemetry.item.properties.requestOrigin = requestOrigin;
          }
        });
        instance.trackPageView();
        client = instance;
      })
      .catch(() => {
        initialization = undefined;
      });
  }
  return initialization;
}
