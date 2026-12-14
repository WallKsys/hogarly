import { callApi } from '@/lib/api';
import { installGlobalReporter, setErrorSender } from '@/lib/errorReport';

/** Desde que arranca la app, lo que se rompe va a `api`. */
export function startErrorReporting(): void {
  setErrorSender((input) => callApi('reportError', input));
  installGlobalReporter();
}
