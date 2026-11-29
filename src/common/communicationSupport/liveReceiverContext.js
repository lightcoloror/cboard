// Optional asynchronous LTP context layer for the original receiver pipeline.
//
// This module is only an orchestration layer around the unchanged synchronous
// `buildReceiverLoopState` flow. It does not tokenize, tag, invent dictionaries,
// infer identity/action/understood, change the UI or persist anything. An
// externally supplied `requestContext` may provide one native LTP record for the
// exact original text and current registered-name set; that record is exposed
// only inside a single synchronous `withContextualEvidence` callback so the
// existing contextual person-boundary adapter can read it during the original
// build. Every failure returns the local baseline (or `null` when the run is
// stale); no record, name list or text is cached, and no old prediction is
// silently reused.

import {
  buildReceiverLoopState,
  createReceiverReviewId
} from './receiverPipeline';
import { buildCommunicationTileCatalog } from './symbolMatching';
import { getPersonalPersonTerms } from './personalPeople';
import { withContextualEvidence } from './contextualEvidenceProvider';

const POLICY_POS = 'pos';
const POLICY_DEP = 'dep';
const DEFAULT_TIMEOUT_MS = 4000;
const MAX_TIMEOUT_MS = 2147483647;
const OFFSET_UNIT_UTF16 = 'utf16';
const TIMEOUT_ERROR_MESSAGE = 'live-receiver context request timed out';

const STATUS_DISABLED = 'disabled';
const STATUS_READY = 'ready';
const STATUS_UNAVAILABLE = 'unavailable';

// Private settlement value for an explicit local cancellation. It is raced
// against the provider promise so a request that never settles (and ignores its
// AbortSignal) can still release this run promptly. The run maps this value to
// null; cancellation is never reported as a normal result or as `unavailable`.
const CANCELED = Symbol('live-receiver-canceled');

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

// The original pipeline accepts an options object. A non-object argument is a
// caller/mode error: fall back to an empty options object instead of throwing or
// forwarding a value the original code cannot read.
function normalizeOptions(options) {
  return isPlainObject(options) ? options : {};
}

// A bounded timeout is part of the operation contract. Invalid values fall back
// to the documented default rather than disabling the safeguard; the upper bound
// keeps the timer within the platform's setTimeout range.
function normalizeTimeout(value) {
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(Math.floor(value), MAX_TIMEOUT_MS);
}

// Current registered full names are reused from the product's own private-person
// metadata. Only the set shape is normalized here (order/duplicates); the text of
// a name is never trimmed or rewritten. A malformed entry makes the set
// unusable, which conservatively disables the request.
function normalizeRegisteredNames(terms) {
  if (!Array.isArray(terms)) return null;
  const names = [];
  const seen = new Set();
  for (const term of terms) {
    if (typeof term !== 'string' || term.length === 0) return null;
    if (seen.has(term)) continue;
    seen.add(term);
    names.push(term);
  }
  return names;
}

function hasSameRegisteredNameSet(recordedNames, expectedNames) {
  if (!Array.isArray(recordedNames)) return false;
  const recorded = new Set();
  for (const name of recordedNames) {
    if (typeof name !== 'string' || name.length === 0) return false;
    recorded.add(name);
  }
  const expected = new Set(expectedNames);
  if (recorded.size !== expected.size) return false;
  for (const name of expected) {
    if (!recorded.has(name)) return false;
  }
  return true;
}

// Validate only the fixed request/record contract described by the task: the
// returned record must describe this exact request (request id, whole original
// text, current name set, policy) and carry model identity/revision plus the
// fixed UTF-16 offset contract. The record's token/POS/DEP internals are not
// re-validated or rewritten here; the existing contextual person-boundary adapter
// owns that check. A malformed record is treated as unavailable, never repaired.
function isValidContextRecord(record, request) {
  if (!isPlainObject(record)) return false;
  if (record.requestId !== request.requestId) return false;
  if (record.inputText !== request.inputText) return false;
  if (record.policy !== request.policy) return false;
  if (
    !hasSameRegisteredNameSet(record.registeredNames, request.registeredNames)
  ) {
    return false;
  }
  if (!isNonEmptyString(record.modelId)) return false;
  if (!isNonEmptyString(record.modelRevision)) return false;
  if (!isNonEmptyString(record.inferenceId)) return false;
  if (record.offsetUnit !== OFFSET_UNIT_UTF16) return false;
  return true;
}

// Return the original state object plus a small inference status. The record,
// names, tokens and original text are deliberately not attached.
function withInference(state, inference) {
  return { ...state, contextInference: inference };
}

export function createLiveReceiverOperation({
  requestContext,
  policy = POLICY_POS,
  timeoutMs = DEFAULT_TIMEOUT_MS
} = {}) {
  // Per-operation generation. A newer run or cancel() invalidates older runs.
  let generation = 0;
  // The request currently owned by this operation, used only so a newer run or
  // cancel() can abort that exact request/timer. It never stores a result.
  let activeRequest = null;

  const effectivePolicy =
    policy === POLICY_POS || policy === POLICY_DEP ? policy : null;
  const effectiveTimeout = normalizeTimeout(timeoutMs);

  // One cancellation channel per run. The provider Promise is never trusted to
  // honor AbortSignal: cancel()/a newer run resolves this channel directly, which
  // settles Promise.race even when the HTTP adapter hangs forever. The channel
  // resolves (not rejects) with a private sentinel to avoid manufacturing an
  // unhandled rejection; the awaiting run recognizes it and returns null, so
  // cancellation is neither a normal local result nor `unavailable`.
  function createRequestControl(runGeneration) {
    let cancellationSettled = false;
    let resolveCancellation = null;
    const cancellation = new Promise(resolve => {
      resolveCancellation = resolve;
    });
    const control = {
      generation: runGeneration,
      controller:
        typeof AbortController === 'function' ? new AbortController() : null,
      cancellation,
      timer: null,
      cancelTimeout() {
        if (control.timer === null) return;
        clearTimeout(control.timer);
        control.timer = null;
      },
      cancel() {
        // Guaranteed settlement path first, then best-effort signal/timer cleanup.
        if (!cancellationSettled) {
          cancellationSettled = true;
          resolveCancellation(CANCELED);
        }
        control.cancelTimeout();
        if (control.controller) {
          try {
            if (!control.controller.signal.aborted) control.controller.abort();
          } catch (error) {
            // Abort is best effort. The cancellation channel above is the
            // guaranteed settlement path and keeps the run bounded.
          }
        }
      }
    };
    return control;
  }

  function abortActiveRequest() {
    const active = activeRequest;
    if (!active) return;
    // Detach first so this run's finally cannot clear a newer run.
    activeRequest = null;
    // Settle the current run's race before doing best-effort abort/timer cleanup.
    // This is the guaranteed path for a provider that hangs and ignores AbortSignal.
    active.cancel();
  }

  // Both the operation generation and the caller's optional scope predicate must
  // agree before a result may be returned. A throwing predicate is treated as
  // not current: returning null is safer than returning stale state.
  function isRunCurrent(runGeneration, options) {
    if (runGeneration !== generation) return false;
    const predicate = options.isCurrent;
    if (typeof predicate !== 'function') return true;
    try {
      return predicate() === true;
    } catch (error) {
      return false;
    }
  }

  async function run(inputText, boards, options = {}) {
    // Allocate the new version first, then invalidate/abort the previous run.
    // The old run sees the generation mismatch after its await and returns null.
    const runGeneration = ++generation;
    abortActiveRequest();

    const safeOptions = normalizeOptions(options);

    // 1) Local baseline first, using the original synchronous pipeline unchanged.
    // If the original flow cannot produce a state, return null rather than a
    // fabricated/partial receiver state.
    let baseline;
    try {
      baseline = buildReceiverLoopState(inputText, boards, safeOptions);
    } catch (error) {
      return null;
    }
    if (!isPlainObject(baseline)) return null;

    // 2) Stale runs never return or write a state.
    if (!isRunCurrent(runGeneration, safeOptions)) return null;

    // 3) No request when the mode/interface is unusable. This is decided only by
    // the request dependency, policy and currently registered-name presence; no
    // sentence, action word or test phrase can trigger or suppress a request.
    if (typeof requestContext !== 'function' || effectivePolicy === null) {
      return withInference(baseline, { status: STATUS_DISABLED });
    }

    let registeredNames;
    try {
      registeredNames = normalizeRegisteredNames(
        getPersonalPersonTerms(
          buildCommunicationTileCatalog(boards, safeOptions.intl)
        )
      );
    } catch (error) {
      // Unusable board/registration data: keep the local baseline, send nothing.
      return withInference(baseline, { status: STATUS_DISABLED });
    }

    if (
      !registeredNames ||
      registeredNames.length === 0 ||
      typeof inputText !== 'string' ||
      inputText.length === 0 ||
      !registeredNames.some(name => inputText.includes(name))
    ) {
      return withInference(baseline, { status: STATUS_DISABLED });
    }

    // 4) A fresh request per normal run: no historical result is read and no
    // request-derived value is cached. The payload carries no image, person id or
    // private token.
    const requestId = createReceiverReviewId('ltp');
    const request = {
      inputText,
      registeredNames: registeredNames.slice(),
      requestId,
      policy: effectivePolicy
    };

    const control = createRequestControl(runGeneration);
    activeRequest = control;

    try {
      // requestContext may be synchronous or may resolve asynchronously; wrapping
      // in Promise.resolve().then() also turns a synchronous throw into a
      // rejection handled by the same fallback path.
      const requestPromise = Promise.resolve().then(() =>
        requestContext(request, {
          signal: control.controller ? control.controller.signal : undefined
        })
      );

      const timeoutPromise = new Promise((resolve, reject) => {
        control.timer = setTimeout(() => {
          control.timer = null;
          // Timeout aborts this request only; other jobs/operations are untouched.
          if (control.controller) {
            try {
              if (!control.controller.signal.aborted)
                control.controller.abort();
            } catch (error) {
              // Abort is best effort; the local baseline is still returned.
            }
          }
          reject(new Error(TIMEOUT_ERROR_MESSAGE));
        }, effectiveTimeout);
      });

      let record;
      try {
        // The cancellation channel is an explicit settlement path: even a
        // provider Promise that never settles and ignores AbortSignal cannot keep
        // this run pending after cancel()/a newer run.
        record = await Promise.race([
          requestPromise,
          timeoutPromise,
          control.cancellation
        ]);
      } catch (error) {
        // Rejection/abort/timeout: never retry. A stale run returns null; the
        // current run falls back to its own local baseline with a status.
        if (!isRunCurrent(runGeneration, safeOptions)) return null;
        return withInference(baseline, { status: STATUS_UNAVAILABLE });
      }

      // Cancellation is not a local prediction and not `unavailable`; the old run
      // must return null without touching any output.
      if (record === CANCELED) return null;

      if (!isRunCurrent(runGeneration, safeOptions)) return null;

      // 5) Invalid/mismatched record: no fabrication, no old prediction reuse.
      if (!isValidContextRecord(record, request)) {
        return withInference(baseline, { status: STATUS_UNAVAILABLE });
      }

      // 6) The only place the record becomes visible: one synchronous callback
      // stack around the original single build. Nothing survives the finally.
      let nextState;
      try {
        nextState = withContextualEvidence(record, () =>
          buildReceiverLoopState(inputText, boards, safeOptions)
        );
      } catch (error) {
        // Provider/original failure: keep the local baseline, no infinite retry.
        if (!isRunCurrent(runGeneration, safeOptions)) return null;
        return withInference(baseline, { status: STATUS_UNAVAILABLE });
      }

      if (!isRunCurrent(runGeneration, safeOptions)) return null;
      if (!isPlainObject(nextState)) {
        return withInference(baseline, { status: STATUS_UNAVAILABLE });
      }

      // Ready means only that a contract-valid record was active during the
      // synchronous rebuild. It is not an identity/action/understood inference and
      // not a claim that the boundary evidence changed the result.
      return withInference(nextState, {
        status: STATUS_READY,
        requestId,
        inferenceId: record.inferenceId,
        modelRevision: record.modelRevision
      });
    } finally {
      // Always clean this run's own timer, and only detach this run's own request
      // control. A newer run's state/timer/cancellation channel must never be
      // cleared here, even if this old run settles after the newer one starts.
      control.cancelTimeout();
      if (activeRequest === control) {
        activeRequest = null;
      }
    }
  }

  function cancel() {
    // Invalidate any run started so far, then abort only this operation's
    // current HTTP request. Other operations/jobs keep running.
    generation += 1;
    abortActiveRequest();
  }

  return { run, cancel };
}
