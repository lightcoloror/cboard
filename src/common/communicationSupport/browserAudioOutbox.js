import {
  createAudioOutbox,
  createAudioOutboxTransport,
  createIndexedDbAudioOutboxStore,
  createOutboxHttpRequest
} from './audioOutbox';
import { browserTurnInterruptCoordinator } from './turnInterruptCoordinator';
import { applyCareRequestHeaders } from '../../api/api';

const GUEST = 'guest';
const OMNI_TIMEOUT_MS = 9000;

export function createOmniAudioRecognizer({ request, base }) {
  return async (row, signal) => {
    if (row.accountScope === GUEST || signal.aborted) return null;
    try {
      const health = await request(`${base}/health`, { signal }, row.accountScope);
      if (signal.aborted || health?.omniAudioConfigured !== true) return null;

      const body = new FormData();
      body.append('audio', row.blob, 'communication.wav');
      // Match the Stable endpoint contract without sending device vocabulary.
      body.append('pictogramVocabulary', '[]');
      const url = `${base}/omni-audio`;
      const headers = {
        ...row.commitHeaders,
        'Idempotency-Key': row.audioId,
        'X-Turn-Id': row.draftId,
        'X-Turn-Generation': String(row.draftGeneration)
      };
      const current = applyCareRequestHeaders({ url, headers: { 'Idempotency-Key': row.audioId } }, base).headers;
      if (['X-Care-Profile-Id', 'X-Care-Funding-Id'].some(key => current[key] !== headers[key]))
        return null;
      const result = await request(url, { method: 'POST', body, signal, headers }, row.accountScope);
      const text = typeof result?.transcript === 'string' ? result.transcript.trim() : '';
      if (signal.aborted || !text || result.needClarify) return null;
      const concepts = Array.isArray(result.concepts)
        ? result.concepts.filter(term => typeof term === 'string')
            .map(term => term.trim()).filter(Boolean).slice(0, 12)
        : [];
      return { text, concepts };
    } catch (error) {
      if (error.code === 'TURN_REVOKED') throw error;
      // Older servers, unavailable models and timeouts use resumable ASR.
      return null;
    }
  };
}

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
  const recognizeOmni = createOmniAudioRecognizer({
    request: createOutboxHttpRequest({
      getIdentity,
      fetch: window.fetch.bind(window),
      timeoutMs: OMNI_TIMEOUT_MS
    }),
    base
  });
  const transport = createAudioOutboxTransport({
    request,
    base
  });
  // Unauthenticated Listen Numbers already uses the same-origin SenseVoice
  // endpoint. It accepts a complete WAV and has no resumable protocol.
  const resolveDirectPath = recognitionLanguage => {
    if (typeof Recognition.resolveEndpoint === 'function') {
      return Recognition.resolveEndpoint(window.location, recognitionLanguage);
    }
    const normalized = String(recognitionLanguage || '')
      .trim()
      .toLowerCase();
    const lang =
      normalized === 'yue' ||
      normalized === 'yue-hk' ||
      normalized === 'yue-hant-hk' ||
      normalized === 'zh-hk'
        ? 'yue'
        : 'auto';
    return `/api/sensevoice?lang=${lang}`;
  };
  const outbox = createAudioOutbox({
    store: createIndexedDbAudioOutboxStore(window.indexedDB),
    transport: {
      ...transport,
      recognizeOmni,
      recognizeDirect: row =>
        request(
          resolveDirectPath(row.recognitionLanguage),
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
  window.addEventListener('care-profile-selected', () => {
    window.__activeSenseVoiceRecognition?.abort();
  });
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
