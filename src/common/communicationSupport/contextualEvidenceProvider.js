// Temporary, synchronous contextual-evidence scope for the original receiver
// pipeline.
//
// This module is a pure, call-scoped provider. It stores no history, no result
// cache, no names and no inferred values. One active evidence record exists only
// while the caller's synchronous callback is running; nested scopes save and
// restore the previous slot inside a try/finally. A callback that returns a
// thenable is rejected so evidence, original text or names can never be held
// across an await.
//
// The caller supplies the record (see liveReceiverContext). This module never
// creates, repairs, re-tags, re-tokenizes or infers any field:
// lookupContextualEvidence returns the exact original record only when the
// active original text and the normalized current registered-name set both match
// strictly. Otherwise it returns null and the original conservative guard takes
// over.

let activeEvidence = null;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isThenable(value) {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof value.then === 'function'
  );
}

// Set normalization only: names are used as an identity set, so order and
// duplicate entries add no information. Names are never trimmed, rewritten or
// filtered, because that would change the registered identity set compared by
// the host adapter and could silently widen the evidence scope. A malformed
// entry makes the whole set unusable.
function normalizeRegisteredNameSet(value) {
  if (!Array.isArray(value)) return null;
  const set = new Set();
  for (const name of value) {
    if (typeof name !== 'string' || name.length === 0) return null;
    set.add(name);
  }
  return set;
}

// Run callback with exactly one temporary active evidence record. The previous
// slot is restored in finally, including when callback throws and including
// nested calls. Evidence is placed for the synchronous call stack only: this
// function never awaits and never stores the record anywhere else.
export function withContextualEvidence(evidence, callback) {
  if (typeof callback !== 'function') {
    throw new TypeError(
      'withContextualEvidence requires a synchronous callback function'
    );
  }

  const previousEvidence = activeEvidence;
  activeEvidence = evidence === undefined ? null : evidence;
  let result;
  try {
    result = callback();
  } finally {
    // Restore before any throw/return can be observed by the caller.
    activeEvidence = previousEvidence;
  }

  // A thenable would keep running after this function returns, while the
  // evidence slot is already restored. Reject that misuse instead of pretending
  // the context applies across an await or leaving stale evidence behind.
  if (isThenable(result)) {
    throw new TypeError(
      'withContextualEvidence callback must be synchronous; evidence cannot be held across an await'
    );
  }

  return result;
}

// The only read path. Returns the caller-supplied record object itself (never a
// copy, never a fabricated record) when the active original text is exactly the
// requested whole text and the normalized name sets are strictly equal. All
// other cases, including a missing/malformed active record, return null.
export function lookupContextualEvidence(inputText, registeredNames) {
  const record = activeEvidence;
  if (!isPlainObject(record)) return null;
  if (typeof inputText !== 'string' || inputText.length === 0) return null;
  if (record.inputText !== inputText) return null;

  const requestedNames = normalizeRegisteredNameSet(registeredNames);
  if (!requestedNames || requestedNames.size === 0) return null;

  const recordedNames = normalizeRegisteredNameSet(record.registeredNames);
  if (!recordedNames || recordedNames.size !== requestedNames.size) return null;

  for (const name of requestedNames) {
    if (!recordedNames.has(name)) return null;
  }

  return record;
}
