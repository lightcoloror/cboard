export const UNDO_SNACKBAR_DURATION_MS = 5000;

const CLOSED_STATE = Object.freeze({
  open: false,
  id: null,
  message: '',
  actionLabel: '撤销'
});

let currentEntry = null;
let sequence = 0;
const listeners = new Set();

function snapshot() {
  if (!currentEntry) return CLOSED_STATE;
  return {
    open: true,
    id: currentEntry.id,
    message: currentEntry.message,
    actionLabel: currentEntry.actionLabel
  };
}

function notify() {
  const state = snapshot();
  listeners.forEach(listener => {
    try {
      listener(state);
    } catch (_) {}
  });
}

function runCallbackSafely(fn) {
  if (typeof fn !== 'function') return;
  try {
    const result = fn();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch (_) {}
}

function clearEntry(entry, { runExpire = false } = {}) {
  if (!entry) return;
  if (entry.timer !== null) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  const expireFn = runExpire ? entry.onExpire : null;
  entry.onUndo = null;
  entry.onExpire = null;
  if (currentEntry === entry) {
    currentEntry = null;
    notify();
  }
  runCallbackSafely(expireFn);
}

export function showUndoSnackbar({
  message,
  actionLabel = '撤销',
  durationMs = UNDO_SNACKBAR_DURATION_MS,
  onUndo,
  onExpire
} = {}) {
  if (!message || typeof onUndo !== 'function') return null;

  if (currentEntry) {
    clearEntry(currentEntry, { runExpire: true });
  }

  const safeDuration =
    Number.isFinite(durationMs) && durationMs > 0
      ? durationMs
      : UNDO_SNACKBAR_DURATION_MS;

  const id = ++sequence;
  const entry = {
    id,
    message: String(message),
    actionLabel: String(actionLabel || '撤销'),
    onUndo,
    onExpire: typeof onExpire === 'function' ? onExpire : null,
    expiresAt: Date.now() + safeDuration,
    timer: null
  };

  entry.timer = setTimeout(() => {
    if (currentEntry === entry) {
      clearEntry(entry, { runExpire: true });
    }
  }, safeDuration);

  currentEntry = entry;
  notify();
  return id;
}

export function triggerUndoSnackbar(expectedId) {
  const entry = currentEntry;
  if (!entry) return false;
  if (expectedId != null && entry.id !== expectedId) return false;
  if (Number.isFinite(entry.expiresAt) && Date.now() >= entry.expiresAt) {
    clearEntry(entry, { runExpire: true });
    return false;
  }

  const undoFn = entry.onUndo;
  clearEntry(entry, { runExpire: false });
  runCallbackSafely(undoFn);
  return true;
}

export function dismissUndoSnackbar(expectedId, { expire = true } = {}) {
  const entry = currentEntry;
  if (!entry) return false;
  if (expectedId != null && entry.id !== expectedId) return false;

  clearEntry(entry, { runExpire: Boolean(expire) });
  return true;
}

export function getUndoSnackbarState() {
  return snapshot();
}

export function subscribeUndoSnackbar(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  listener(snapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function resetUndoSnackbarBus() {
  if (currentEntry) {
    clearEntry(currentEntry, { runExpire: false });
  }
}
