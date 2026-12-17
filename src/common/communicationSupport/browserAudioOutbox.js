import {
  createAudioOutbox,
  createAudioOutboxTransport,
  createIndexedDbAudioOutboxStore,
  createOutboxHttpRequest
} from './audioOutbox';
import { browserTurnInterruptCoordinator } from './turnInterruptCoordinator';
import { applyCareRequestHeaders } from '../../api/api';

const GUEST = 'guest';

export function installBrowserAudioOutbox({
  window,
  document,
  store,
  persistor,
  apiUrl
}) {
  const Recognition = window.SpeechRecognition;
  if (!Recognition?.__isSenseVoice) return;
  const getIdentity = () => {
    if (!persistor.getState().bootstrapped) return null;
    const { userData } = store.getState().app;
    const accountId = userData?.id || userData?._id;
    if (accountId && userData.authToken) {
      return { scope: String(accountId), token: userData.authToken };
    }
    return Object.keys(userData || {}).length ? null : { scope: GUEST };
  };
  const getScope = () => getIdentity()?.scope;
  const request = createOutboxHttpRequest({
    getIdentity,
    fetch: window.fetch.bind(window)
  });
  const base = apiUrl.replace(/\/$/, '') + '/gpt/communication';
  const transport = createAudioOutboxTransport({
    request,
    base
  });
  // Unauthenticated Listen Numbers already uses the same-origin SenseVoice
  // endpoint. It accepts a complete WAV and has no resumable protocol.
  const directPath = Recognition.resolveEndpoint?.(window.location) || '/api/sensevoice?lang=auto';
  const outbox = createAudioOutbox({
    store: createIndexedDbAudioOutboxStore(window.indexedDB),
    transport: {
      ...transport,
      recognizeDirect: row =>
        request(
          directPath,
          {
            method: 'POST',
            body: row.blob,
            headers: { 'Content-Type': 'audio/wav' }
          },
          row.accountScope
        ),
      revoke: operation =>
        operation.accountScope === GUEST
          ? Promise.resolve({ revoked: true, opId: operation.opId })
          : transport.revoke(operation)
    },
    getScope
  });
  const coordinator = browserTurnInterruptCoordinator;
  coordinator.configure({
    enqueueRevocation: operation => outbox.enqueueRevocation(operation)
  });
  let scope;
  const scopedWake = () => {
    const next = getScope();
    if (scope === next) return;
    const previous = scope;
    scope = next;
    const active = window.__activeSenseVoiceRecognition;
    if (active) active.abort();
    else if (previous) coordinator.press();
    outbox.scopeChanged();
  };
  store.subscribe(scopedWake);
  persistor.subscribe(scopedWake);
  Recognition.configureOutbox({
    outbox,
    acknowledgeResult: ({ audioId, accountScope }) =>
      outbox.acknowledge(audioId, accountScope).catch(() => false),
    coordinator,
    getScope,
    directRecognition: accountScope => accountScope === GUEST,
    commitHeaders(audioId) {
      const headers = { 'Idempotency-Key': audioId };
      try {
        return applyCareRequestHeaders(
          {
            url: `${base}/audio-uploads/${encodeURIComponent(audioId)}/commit`,
            headers
          },
          apiUrl
        ).headers;
      } catch (_) {
        return headers;
      }
    },
    makeId: () => window.crypto.randomUUID()
  });
  outbox.attach(window, document);
}
