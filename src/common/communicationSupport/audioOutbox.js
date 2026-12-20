const STATES = Object.freeze({
  STAGING: 'STAGING',
  READY: 'READY',
  UPLOADING: 'UPLOADING',
  UPLOADED: 'UPLOADED',
  RECOGNIZING: 'RECOGNIZING',
  RESULT_READY: 'RESULT_READY',
  GC_PENDING: 'GC_PENDING',
  DONE: 'DONE',
  RETRY_WAIT: 'RETRY_WAIT',
  BLOCKED: 'BLOCKED'
});

export const AUDIO_OUTBOX_STATES = STATES;
const MAX_CHUNK_BYTES = 256 * 1024;
const LEASE_MS = 60_000;
const quotaExceeded = error => error?.name === 'QuotaExceededError';
const retryDelay = attempts => Math.min(60_000, 1000 * 2 ** Math.min(attempts - 1, 6));

export function createMemoryAudioOutboxStore() {
  const records = new Map();
  return {
    async list(scope) {
      return [...records.values()].filter(row => row.accountScope === scope);
    },
    async update(key, change) {
      const next = change(records.get(key));
      if (next === null) records.delete(key);
      else if (next !== undefined) records.set(key, next);
      return next;
    }
  };
}

// The row and its Blob live in the same record. All claims, transitions and
// deletes are read-modify-write transactions, including across open tabs.
export function createIndexedDbAudioOutboxStore(
  indexedDB,
  name = 'tuyujia-audio-outbox-v1'
) {
  let opening;
  const open = () => {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const request = indexedDB.open(name, 1);
        request.onupgradeneeded = () => {
          request.result
            .createObjectStore('outbox', { keyPath: 'key' })
            .createIndex('accountScope', 'accountScope');
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            opening = null;
          };
          resolve(db);
        };
      }).catch(error => {
        opening = null;
        throw error;
      });
    }
    return opening;
  };
  const transaction = async (mode, operation) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('outbox', mode);
      let result;
      let failure;
      const setResult = value => {
        result = value;
      };
      const run = action => () => {
        try {
          action();
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(failure || tx.error || new Error('Outbox transaction aborted'));
      operation(tx.objectStore('outbox'), setResult, run);
    });
  };
  return {
    list(scope) {
      return transaction('readonly', (store, result, run) => {
        const request = store.index('accountScope').getAll(scope);
        request.onsuccess = run(() => result(request.result));
      });
    },
    update(key, change) {
      return transaction('readwrite', (store, result, run) => {
        const request = store.get(key);
        request.onsuccess = run(() => {
          const next = change(request.result);
          if (next === null) store.delete(key);
          else if (next !== undefined) store.put(next);
          result(next);
        });
      });
    }
  };
}

export async function hashAudioBlob(blob) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    await blob.arrayBuffer()
  );
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

class OutboxError extends Error {
  constructor(message, status, retryAfter, code) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
    this.code = code;
  }
}

function isRetryable(error) {
  return (
    !error.status ||
    [408, 425, 429].includes(error.status) ||
    error.status >= 500
  );
}

function serverOffset(data, row) {
  const offset = data?.uploadOffset;
  if (!Number.isInteger(offset) || offset < 0 || offset > row.totalBytes) {
    throw new OutboxError('Invalid server upload offset', 422);
  }
  return offset;
}

export function createAudioOutbox({
  store,
  transport,
  getScope,
  hash = hashAudioBlob,
  now = Date.now,
  makeId = () => crypto.randomUUID(),
  online = () => typeof navigator === 'undefined' || navigator.onLine !== false,
  onError = () => {},
  chunkBytes = MAX_CHUNK_BYTES
}) {
  const subscribers = new Set();
  const recoveryListeners = new Set();
  const resultListeners = new Set();
  const quotaPausedScopes = new Set();
  let pendingResults = [];
  let pendingResultsKey = '';
  const waitingForStorage = new Map();
  const recentlyStaged = new Set();
  const seenTerminal = new Set();
  let channel;
  let running;
  let activeOmni;
  let requested = false;
  let timer;
  let attached = false;
  let recoveryAvailable = false;

  const reportRecovery = available => {
    if (available === recoveryAvailable) return;
    recoveryAvailable = available;
    recoveryListeners.forEach(listener => listener(available));
  };

  const reportResults = (scope, rows) => {
    const results = rows.filter(row =>
      row.kind === 'audio' && row.status === STATES.RESULT_READY &&
      typeof row.resultPayload?.text === 'string' && !row.resultPayload.revoked
    ).map(({ audioId, accountScope, resultPayload }) => ({
      audioId, accountScope, text: resultPayload.text
    }));
    const key = JSON.stringify([scope, results]);
    if (key === pendingResultsKey) return;
    pendingResultsKey = key;
    pendingResults = results;
    resultListeners.forEach(listener => listener(results));
  };

  const emit = (row, status = row.status) => {
    if (
      [
        STATES.RESULT_READY,
        STATES.GC_PENDING,
        STATES.DONE,
        STATES.BLOCKED
      ].includes(status)
    ) {
      seenTerminal.add(row.key);
    }
    const { blob, ...metadata } = row;
    subscribers.forEach(listener => {
      try {
        listener({ ...metadata, status });
      } catch (error) {
        onError(error);
      }
    });
  };
  const stage = async row => {
    try {
      const saved = await store.update(row.key, previous =>
        previous ? undefined : row
      );
      if (saved) emit(saved);
    } catch (error) {
      if (quotaExceeded(error)) {
        quotaPausedScopes.add(row.accountScope);
        emit(row, 'QUOTA_PAUSED');
      }
      if (quotaExceeded(error) || row.kind === 'control')
        waitingForStorage.set(row.key, row);
      throw error;
    }
  };
  const persistWaiting = async scope => {
    const localRows = [...waitingForStorage.values()].filter(
      row => row.accountScope === scope
    );
    for (const row of localRows) {
      try {
        await stage(row);
        waitingForStorage.delete(row.key);
      } catch (error) {
        if (quotaExceeded(error)) return;
        throw error;
      }
    }
    quotaPausedScopes.delete(scope);
  };
  const deadline = row => Math.max(row.leaseUntil || 0, row.nextAttemptAt || 0);
  const isPendingControl = row =>
    row.kind === 'control' && row.status !== STATES.DONE;
  const isStagingControl = scope =>
    [...recentlyStaged, ...waitingForStorage.values()].some(
      row => isPendingControl(row) && row.accountScope === scope
    );
  const canTransfer = async scope => {
    if (!online() || scope !== getScope() || isStagingControl(scope))
      return false;
    const rows = await store.list(scope);
    return (
      scope === getScope() &&
      !isStagingControl(scope) &&
      !rows.some(isPendingControl)
    );
  };
  const claim = row =>
    store.update(row.key, current => {
      if (
        !current ||
        current.status === STATES.DONE ||
        current.status === STATES.BLOCKED ||
        deadline(current) > now()
      )
        return undefined;
      return {
        ...current,
        status: current.resumeStatus || current.status,
        resumeStatus: null,
        leaseGeneration: current.leaseGeneration + 1,
        leaseUntil: now() + LEASE_MS
      };
    });
  const save = async (row, patch) => {
    const updated = await store.update(row.key, current => {
      if (!current || current.leaseGeneration !== row.leaseGeneration)
        return undefined;
      return { ...current, leaseUntil: 0, nextAttemptAt: 0, ...patch };
    });
    if (updated) {
      emit(updated);
      if ([STATES.RESULT_READY, STATES.BLOCKED].includes(updated.status)) {
        channel?.postMessage('changed');
      }
    }
    return updated;
  };
  const defer = async (row, error) => {
    const retry = isRetryable(error) && !quotaExceeded(error);
    const attempts = row.attempts + 1;
    const delay = error.retryAfter ?? retryDelay(attempts);
    if (quotaExceeded(error)) quotaPausedScopes.add(row.accountScope);
    await save(row, {
      status: retry ? STATES.RETRY_WAIT : STATES.BLOCKED,
      resumeStatus: row.status,
      nextAttemptAt: retry ? now() + delay : 0,
      attempts
    });
  };

  async function syncControl(row) {
    const ack = await transport.revoke(row);
    if (ack?.opId !== row.opId || ack.revoked !== true) {
      throw new OutboxError('Invalid turn revocation receipt', 422);
    }
    const matchesTurn = audio => audio.kind === 'audio' &&
      audio.accountScope === row.accountScope && audio.draftId === row.turnId &&
      audio.draftGeneration === row.generation;
    for (const [key, pending] of waitingForStorage) {
      if (matchesTurn(pending)) waitingForStorage.delete(key);
    }
    for (const audio of await store.list(row.accountScope)) {
      if (!matchesTurn(audio)) continue;
      await store.update(audio.key, current => {
        if (!current || [STATES.GC_PENDING, STATES.DONE].includes(current.status) ||
            (!current.directRecognition && !current.omniAttempted &&
              current.status !== STATES.RESULT_READY)) return undefined;
        return {
          ...current,
          resultPayload: { revoked: true },
          status: STATES.RESULT_READY,
          resumeStatus: null,
          leaseGeneration: current.leaseGeneration + 1,
          leaseUntil: 0,
          nextAttemptAt: 0
        };
      });
    }
    await save(row, { status: STATES.DONE });
  }

  async function tryOmni(row) {
    // Record the attempt before sending so retries and resumed leases can only
    // fall back to ASR. The existing audio lease still owns the result.
    const attempted = await store.update(row.key, current =>
      current?.leaseGeneration === row.leaseGeneration && !current.omniAttempted
        ? { ...current, omniAttempted: true }
        : undefined
    );
    if (!attempted) return;
    if (!(await canTransfer(row.accountScope))) {
      await save(row, {});
      return;
    }
    const controller = new AbortController();
    activeOmni = { row, controller };
    try {
      const result = await transport.recognizeOmni(row, controller.signal);
      const transferable = !controller.signal.aborted && await canTransfer(row.accountScope);
      if (result && transferable && !controller.signal.aborted) {
        await save(row, { resultPayload: result, status: STATES.RESULT_READY });
      } else {
        // Release the lease for the regular drain, which prioritizes pending
        // revocations and rechecks account/online state before any transfer.
        await save(row, {});
      }
    } finally {
      activeOmni = null;
    }
  }

  async function advance(row) {
    switch (row.status) {
      case STATES.STAGING: {
        const sha256 = await hash(row.blob);
        await save(row, { sha256, status: STATES.READY });
        break;
      }
      case STATES.READY: {
        if (row.directRecognition) {
          const result = await transport.recognizeDirect(row);
          if (typeof result?.text !== 'string') {
            throw new OutboxError('Invalid recognition result', 422);
          }
          await save(row, {
            resultPayload: result,
            status: STATES.RESULT_READY
          });
          break;
        }
        if (row.omniEligible && !row.omniAttempted && transport.recognizeOmni) {
          await tryOmni(row);
          break;
        }
        const session = await transport.init(row);
        await save(row, {
          uploadOffset: serverOffset(session, row),
          status: STATES.UPLOADING
        });
        break;
      }
      case STATES.UPLOADING: {
        if (row.uploadOffset === row.totalBytes) {
          const commit = await transport.commit(row);
          if (!commit?.audioReceipt || !commit.recognitionId) {
            throw new OutboxError(
              'Missing upload receipt or recognition ID',
              422
            );
          }
          await save(row, {
            audioReceipt: commit.audioReceipt,
            recognitionId: commit.recognitionId,
            status: STATES.UPLOADED
          });
          break;
        }
        const chunk = row.blob.slice(
          row.uploadOffset,
          row.uploadOffset + chunkBytes
        );
        const chunkSha256 = await hash(chunk);
        if (!(await canTransfer(row.accountScope))) {
          await save(row, {});
          break;
        }
        let offset;
        try {
          const ack = await transport.put(row, chunk, chunkSha256);
          offset = serverOffset(ack, row);
          if (offset < row.uploadOffset + chunk.size) {
            throw new OutboxError('Upload ACK did not advance offset', 409);
          }
        } catch (error) {
          if (error.status !== 409 || error.code === 'TURN_REVOKED')
            throw error;
          offset = serverOffset(await transport.status(row), row);
          if (offset === row.uploadOffset) {
            throw new OutboxError(
              'Server offset conflict did not resolve',
              425
            );
          }
        }
        await save(row, { uploadOffset: offset, attempts: row.rebuiltUploadSession ? row.attempts : 0 });
        break;
      }
      case STATES.UPLOADED:
        await save(row, { status: STATES.RECOGNIZING });
        break;
      case STATES.RECOGNIZING: {
        const result = await transport.result(row);
        if (result?.pending === true) {
          await save(row, { nextAttemptAt: now() + 1500 });
          break;
        }
        if (typeof result?.text !== 'string' && result?.revoked !== true) {
          throw new OutboxError('Invalid recognition result', 422);
        }
        await save(row, { resultPayload: result, status: STATES.RESULT_READY });
        break;
      }
      case STATES.RESULT_READY:
        if (row.resultPayload?.revoked) await save(row, { status: STATES.GC_PENDING });
        break;
      case STATES.GC_PENDING: {
        if (!row.cleanupAuthorized && !row.resultPayload?.revoked) {
          // Older workers entered GC_PENDING as soon as transcription finished.
          // Keep any remaining WAV and offer the unacknowledged text for recovery.
          const status = typeof row.resultPayload?.text === 'string' ? STATES.RESULT_READY : STATES.BLOCKED;
          await save(row, { status });
          break;
        }
        // A crash after removal re-enters GC_PENDING with no Blob and can finish.
        if (row.blob) {
          await save(row, { blob: undefined });
        } else {
          await save(row, { status: STATES.DONE });
        }
        break;
      }
      default:
        throw new OutboxError('Unexpected audio outbox state', 422);
    }
  }

  async function drain() {
    clearTimeout(timer);
    for (;;) {
      const scope = getScope();
      if (!scope) {
        reportRecovery(false);
        reportResults(null, []);
        return;
      }
      const rows = await store.list(scope);
      if (scope !== getScope()) continue;
      reportResults(scope, rows);
      reportRecovery(
        [...waitingForStorage.values()].some(
          row => row.accountScope === scope
        ) ||
          rows.some(
            row =>
              row.status === STATES.RETRY_WAIT || row.status === STATES.BLOCKED
          )
      );
      for (const row of rows) {
        if (row.kind !== 'audio' || seenTerminal.has(row.key)) continue;
        if (row.status === STATES.RESULT_READY) emit(row);
        else if (row.status === STATES.BLOCKED) emit(row);
      }
      const control = rows.filter(isPendingControl);
      const audio = rows.filter(
        row => row.kind === 'audio' && row.status !== STATES.DONE &&
          (row.status !== STATES.RESULT_READY || row.resultPayload?.revoked)
      );
      const localOnly = row =>
        [
          STATES.STAGING,
          STATES.UPLOADED,
          STATES.RESULT_READY,
          STATES.GC_PENDING
        ].includes(row.resumeStatus || row.status);
      const canSend = !control.length && !isStagingControl(scope) && online();
      const candidates = [
        ...(online() ? control : []),
        ...audio.filter(row => canSend || localOnly(row))
      ].filter(row => row.status !== STATES.BLOCKED);
      const next = candidates.find(row => deadline(row) <= now());
      if (!next) {
        const due = Math.min(...candidates.map(deadline));
        if (attached && Number.isFinite(due)) {
          timer = setTimeout(() => {
            void wake();
          }, Math.max(1, due - now()));
        }
        return;
      }
      const row = await claim(next);
      if (!row) continue;
      try {
        if (scope !== getScope()) throw new OutboxError('Account changed', 425);
        // Recheck after the claim, since a local interruption can arrive while
        // the claim transaction is pending.
        if (
          row.kind === 'audio' &&
          !localOnly(row) &&
          !(await canTransfer(scope))
        ) {
          await save(row, {});
        } else if (row.kind === 'control') {
          await syncControl(row);
        } else {
          await advance(row);
        }
      } catch (error) {
        if (row.kind === 'audio' && error.code === 'TURN_REVOKED') {
          await save(row, { resultPayload: { revoked: true }, status: STATES.RESULT_READY });
        } else if (row.blob && error.status === 404 && error.code === 'UPLOAD_NOT_FOUND' &&
            [STATES.UPLOADING, STATES.RECOGNIZING].includes(row.status)) {
          const attempts = row.rebuiltUploadSession ? row.attempts + 1 : 0;
          await save(row, {
            uploadOffset: 0,
            audioReceipt: null,
            recognitionId: null,
            rebuiltUploadSession: true,
            attempts,
            status: attempts ? STATES.RETRY_WAIT : STATES.READY,
            resumeStatus: attempts ? STATES.READY : null,
            nextAttemptAt: attempts ? now() + retryDelay(attempts) : 0
          });
        } else {
          await defer(row, error);
        }
      }
    }
  }
  const wake = () => {
    requested = true;
    if (!running) {
      running = Promise.resolve()
        .then(async () => {
          while (requested) {
            requested = false;
            await drain();
          }
        })
        .catch(onError)
        .finally(() => {
          running = null;
          if (requested) void wake();
        });
    }
    return running;
  };
  const submit = row => {
    recentlyStaged.add(row);
    return stage(row).finally(() => {
      recentlyStaged.delete(row);
      void wake();
    });
  };
  const makeRow = (kind, scope, id, status) => ({
    key: JSON.stringify([scope, kind, id]),
    kind,
    accountScope: scope,
    status,
    attempts: 0,
    leaseGeneration: 0,
    leaseUntil: 0,
    nextAttemptAt: 0
  });
  async function releaseAudio(audioId, discard, scope = getScope()) {
    if (!scope || scope !== getScope()) return false;
    const updated = await store.update(makeRow('audio', scope, audioId).key, row => {
      if (getScope() !== scope || !row ||
          (!discard && row.status !== STATES.RESULT_READY) ||
          [STATES.GC_PENDING, STATES.DONE].includes(row.status)) return undefined;
      return {
        ...row,
        status: STATES.GC_PENDING,
        cleanupAuthorized: true,
        ...(discard && { resultPayload: null }),
        resumeStatus: null,
        leaseGeneration: row.leaseGeneration + 1,
        leaseUntil: 0,
        nextAttemptAt: 0
      };
    });
    if (!updated) return false;
    emit(updated);
    channel?.postMessage('changed');
    await wake();
    return true;
  }
  return {
    canRecord: () => Boolean(getScope()) && !quotaPausedScopes.has(getScope()),
    acknowledge: (audioId, scope) => releaseAudio(audioId, false, scope),
    abandon: (audioId, scope) => releaseAudio(audioId, true, scope),
    subscribePendingResults(listener) {
      resultListeners.add(listener);
      listener(pendingResults.filter(result => result.accountScope === getScope()));
      void wake();
      return () => resultListeners.delete(listener);
    },
    subscribe(listener) {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    subscribeRecovery(listener) {
      recoveryListeners.add(listener);
      listener(recoveryAvailable);
      return () => recoveryListeners.delete(listener);
    },
    enqueue(blob, metadata) {
      if (!blob.size || !metadata.accountScope)
        return Promise.reject(new Error('Invalid captured audio'));
      const audioId = metadata.audioId || makeId();
      return submit({
        ...metadata,
        ...makeRow('audio', metadata.accountScope, audioId, STATES.STAGING),
        audioId,
        blob,
        totalBytes: blob.size,
        sha256: null,
        uploadOffset: 0,
        audioReceipt: null,
        recognitionId: null,
        resultPayload: null
      });
    },
    enqueueRevocation(operation) {
      const active = activeOmni?.row;
      if (active?.accountScope === operation.accountScope &&
          active.draftId === operation.turnId &&
          active.draftGeneration === operation.generation) {
        activeOmni.controller.abort();
      }
      return submit({
        ...operation,
        ...makeRow(
          'control',
          operation.accountScope,
          operation.opId,
          STATES.READY
        )
      });
    },
    wake,
    scopeChanged() {
      activeOmni?.controller.abort();
      reportResults(getScope(), []);
      reportRecovery(false);
      void wake();
    },
    async retry() {
      const scope = getScope();
      if (!scope) return;
      await persistWaiting(scope);
      for (const row of await store.list(scope)) {
        if (getScope() !== scope) return;
        seenTerminal.delete(row.key);
        await store.update(row.key, current => {
          if (!current || current.leaseUntil > now()) return undefined;
          if (
            current.status === STATES.RETRY_WAIT ||
            current.status === STATES.BLOCKED
          ) {
            return {
              ...current,
              status: current.resumeStatus,
              resumeStatus: null,
              nextAttemptAt: 0
            };
          }
          return undefined;
        });
      }
      await wake();
    },
    attach(window, document) {
      attached = true;
      const onOnline = () => {
        void wake();
      };
      const onVisible = () => {
        if (!document.hidden) void wake();
      };
      if (window.BroadcastChannel) {
        channel = new window.BroadcastChannel('tuyujia-audio-outbox');
        channel.onmessage = onOnline;
      }
      window.addEventListener('online', onOnline);
      document.addEventListener('visibilitychange', onVisible);
      void wake();
      return () => {
        attached = false;
        clearTimeout(timer);
        channel?.close();
        channel = null;
        window.removeEventListener('online', onOnline);
        document.removeEventListener('visibilitychange', onVisible);
      };
    }
  };
}

export function createAudioOutboxTransport({ request, base }) {
  const json = (method, data) => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const url = row => `${base}/audio-uploads/${encodeURIComponent(row.audioId)}`;
  const send = (row, path, options) => request(path, options, row.accountScope);
  const status = row => send(row, url(row));
  const commit = row =>
    send(row, `${url(row)}/commit`, {
      ...json('POST', {}),
      headers: { 'Content-Type': 'application/json', ...row.commitHeaders }
    });
  return {
    init: row =>
      send(
        row,
        url(row),
        json('POST', {
          sha256: row.sha256,
          totalBytes: row.totalBytes,
          contentType: row.blob.type,
          turnId: row.draftId,
          generation: row.draftGeneration
        })
      ),
    status,
    put: (row, chunk, chunkSha256) =>
      send(row, url(row), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Upload-Offset': String(row.uploadOffset),
          'X-Chunk-Sha256': chunkSha256
        },
        body: chunk
      }),
    commit,
    async result(row) {
      let session = await status(row);
      if (session.recognitionStatus === 'queued') session = await commit(row);
      if (session.recognitionId !== row.recognitionId) {
        throw new OutboxError('Recognition ID changed', 422);
      }
      if (session.recognitionStatus === 'completed')
        return session.recognitionResult;
      if (session.recognitionStatus === 'revoked') return { revoked: true };
      if (['queued', 'running'].includes(session.recognitionStatus))
        return { pending: true };
      throw new OutboxError('Recognition failed', 422);
    },
    revoke: ({ accountScope, turnId, generation, opId, playedPrefix }) =>
      send(
        { accountScope },
        `${base}/turns/${encodeURIComponent(turnId)}/interrupt`,
        json('POST', { generation, opId, playedPrefix })
      )
  };
}

export function createOutboxHttpRequest({
  getIdentity,
  fetch: fetchImpl,
  timeoutMs = 25000
}) {
  return async (url, options = {}, scope) => {
    const identity = getIdentity();
    if (identity?.scope !== scope)
      throw new OutboxError('Account changed', 425);
    const controller = new AbortController();
    const abort = () => controller.abort();
    const signal = options.signal;
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    try {
      const headers = { ...options.headers };
      if (identity.token) headers.Authorization = `Bearer ${identity.token}`;
      const response = await fetchImpl(url, {
        ...options,
        headers,
        signal: controller.signal
      });
      if (!response.ok) {
        const retryAfter = response.headers?.get('Retry-After');
        let delay;
        if (retryAfter) {
          const value = Number(retryAfter);
          delay = Number.isFinite(value)
            ? value * 1000
            : Date.parse(retryAfter) - Date.now();
          if (!Number.isFinite(delay)) delay = undefined;
          else delay = Math.max(1000, delay);
        }
        let code;
        if (response.status === 409) {
          const payload = await response.json().catch(() => null);
          code = payload?.code ?? payload?.error?.code;
        }
        throw new OutboxError(
          'Audio outbox request failed',
          response.status,
          delay,
          code
        );
      }
      if (response.status === 202) return { pending: true };
      return await response.json();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
}
