import { appInsights } from './appInsights';

test('local diagnostics are safe without an external telemetry sink', () => {
  expect(() => appInsights.trackEvent({ name: 'fixture' })).not.toThrow();
  expect(() => appInsights.trackException({ exception: new Error('fixture') })).not.toThrow();
});
