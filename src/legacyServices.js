// Care subscriptions and AI accounting use the private family service.
// Upstream CBoard telemetry and payment integrations are opt-in only.
export const legacyServicesEnabled =
  process.env.REACT_APP_CARE_COLLABORATION === 'false';
