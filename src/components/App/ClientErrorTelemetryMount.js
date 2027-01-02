import { useEffect, useState } from 'react';
import {
  ANONYMOUS_ERROR_REPORTING_CHANGED_EVENT,
  getAnonymousErrorReportingEnabled,
  installGlobalErrorListeners
} from '../../common/communicationSupport/clientErrorTelemetry';

export default function ClientErrorTelemetryMount() {
  const [anonymousErrorReportingEnabled, setEnabled] = useState(
    getAnonymousErrorReportingEnabled
  );

  useEffect(() => {
    const sync = () => setEnabled(getAnonymousErrorReportingEnabled());
    window.addEventListener(ANONYMOUS_ERROR_REPORTING_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(ANONYMOUS_ERROR_REPORTING_CHANGED_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    return installGlobalErrorListeners({
      enabled: anonymousErrorReportingEnabled
    });
  }, [anonymousErrorReportingEnabled]);

  return null;
}
