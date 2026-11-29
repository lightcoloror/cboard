// Reuse the browser Fetch/AbortSignal contract for the explicit local provider.
// No result cache, credentials, photos, person IDs or request-body logging.
export function createContextInferenceRequester({ endpoint, fetchImpl } = {}) {
  if (!endpoint) return null;
  const base =
    typeof window !== 'undefined' ? window.location.href : 'http://localhost/';
  const url = new URL(endpoint, base);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (!local && url.origin !== new URL(base).origin)
  ) {
    throw new Error('Unsupported context inference origin');
  }
  return async (request, { signal } = {}) => {
    const send = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!send) throw new Error('Context transport unavailable');
    const response = await send(url.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      signal,
      body: JSON.stringify({
        inputText: request.inputText,
        registeredNames: request.registeredNames,
        requestId: request.requestId,
        policy: request.policy
      })
    });
    if (!response.ok) throw new Error('Context inference unavailable');
    return response.json();
  };
}

// Deployment opt-in: no new network destination is guessed at runtime.
export function configuredContextInferenceRequester() {
  try {
    return createContextInferenceRequester({
      endpoint: process.env.REACT_APP_COMMUNICATION_CONTEXT_URL
    });
  } catch (error) {
    return null;
  }
}
