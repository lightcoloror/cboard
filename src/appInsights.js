// Preserve the diagnostics interface for local callers without a telemetry sink.
export const appInsights = {
  trackEvent() {},
  trackException() {}
};
