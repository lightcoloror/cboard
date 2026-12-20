import {
  DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS,
  SELECTED_TILE_AUTO_READ_DELAYS
} from './communicationPreferences';

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function getTileSpeechText(tile) {
  if (!tile || typeof tile !== 'object') return '';
  const action = normalizeText(tile.action);
  if (action.startsWith('+')) return action.slice(1).trim();
  return normalizeText(tile.vocalization || tile.label);
}

function getTileIdentity(tile) {
  if (!tile || typeof tile !== 'object') return '';
  return JSON.stringify([
    normalizeText(tile.id),
    normalizeText(tile.boardId),
    normalizeText(tile.personId),
    normalizeText(tile.label),
    normalizeText(tile.vocalization),
    normalizeText(tile.image)
  ]);
}

export function normalizeSelectedTileAutoReadDelay(delaySeconds) {
  const numeric = Number(delaySeconds);
  return SELECTED_TILE_AUTO_READ_DELAYS.includes(numeric)
    ? numeric
    : DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS;
}

// Distinguishes a genuine patient append (e.g. tapping a tile or suggestion)
// from backspace, clear, reorder, replacement, or draft restoration.
export function isAppendedOutputSequence(previousOutput, nextOutput) {
  if (!Array.isArray(previousOutput) || !Array.isArray(nextOutput)) {
    return false;
  }
  if (nextOutput.length !== previousOutput.length + 1) return false;
  for (let i = 0; i < previousOutput.length; i += 1) {
    if (getTileIdentity(previousOutput[i]) !== getTileIdentity(nextOutput[i])) {
      return false;
    }
  }
  return true;
}

// S05: Auto-read only the person's own selected tiles in exact order.
// Never synthesizes sentences, drops negation, deduplicates repeats, or reads AI text.
export function buildSelectedTileAutoReadPlan(output, options = {}) {
  if (options.enabled !== true) return null;
  if (options.isReviewing === true) return null;
  if (!Array.isArray(output) || !output.length) return null;

  const segments = [];
  for (let i = 0; i < output.length; i += 1) {
    const tile = output[i];
    if (!tile || typeof tile !== 'object') return null;
    if (
      tile.needsDisambiguation === true ||
      tile.ambiguousPerson === true ||
      tile.unresolved === true
    ) {
      return null;
    }
    const text = getTileSpeechText(tile);
    if (!text) return null;
    segments.push({ text, tile });
  }

  const delaySeconds = normalizeSelectedTileAutoReadDelay(options.delaySeconds);
  return {
    delaySeconds,
    delayMs: delaySeconds * 1000,
    segments,
    text: segments.map(segment => segment.text).join(' ')
  };
}

export const SELECTED_TILE_AUTO_READ_STATUS = Object.freeze({
  idle: 'idle',
  waiting: 'waiting',
  paused: 'paused',
  triggered: 'triggered',
  cancelled: 'cancelled'
});

export function createSelectedTileAutoReadController({
  setTimer,
  clearTimer,
  getNow = () => Date.now(),
  onTrigger = () => {},
  onCancelPlayback = () => {},
  onStateChange = () => {}
}) {
  let timerId = null;
  let generation = 0;
  let active = false;
  let status = SELECTED_TILE_AUTO_READ_STATUS.idle;
  let currentPlan = null;
  let delayMs = 0;
  let remainingMs = 0;
  let timerStartedAt = 0;

  function snapshot() {
    return {
      status,
      delayMs,
      remainingMs,
      startedAt: timerStartedAt,
      plan: currentPlan
    };
  }

  function emit() {
    onStateChange(snapshot());
  }

  function clearPendingTimer() {
    if (timerId === null) return false;
    clearTimer(timerId);
    timerId = null;
    return true;
  }

  function startTimer(ms, scheduledGeneration) {
    timerStartedAt = getNow();
    remainingMs = ms;
    timerId = setTimer(async () => {
      // Any invalidated callback (cancel, reset, pause, unmount) is a strict no-op.
      if (generation !== scheduledGeneration) return;
      timerId = null;
      const planToPlay = currentPlan;
      if (!planToPlay) return;
      remainingMs = 0;
      active = true;
      status = SELECTED_TILE_AUTO_READ_STATUS.triggered;
      emit();
      try {
        await onTrigger(planToPlay, () => generation === scheduledGeneration);
      } catch (error) {
        // Speech adapters report user-facing errors.
      } finally {
        if (generation === scheduledGeneration) {
          active = false;
        }
      }
    }, ms);
  }

  function cancel({ stopActivePlayback = true, nextStatus } = {}) {
    const hadPending = clearPendingTimer();
    const hadActive = active;
    generation += 1;
    active = false;
    currentPlan = null;
    delayMs = 0;
    remainingMs = 0;
    timerStartedAt = 0;
    const targetStatus =
      nextStatus ||
      (hadPending || hadActive
        ? SELECTED_TILE_AUTO_READ_STATUS.cancelled
        : SELECTED_TILE_AUTO_READ_STATUS.idle);
    if (status !== targetStatus || hadPending || hadActive) {
      status = targetStatus;
      emit();
    }
    if (hadActive && stopActivePlayback) {
      onCancelPlayback();
    }
    return { hadPending, hadActive };
  }

  function schedule(plan) {
    cancel({ nextStatus: SELECTED_TILE_AUTO_READ_STATUS.idle });
    if (!plan || !plan.delayMs || !Array.isArray(plan.segments) || !plan.segments.length) {
      return false;
    }
    const scheduledGeneration = generation;
    currentPlan = plan;
    delayMs = plan.delayMs;
    status = SELECTED_TILE_AUTO_READ_STATUS.waiting;
    startTimer(plan.delayMs, scheduledGeneration);
    emit();
    return true;
  }

  function pause() {
    if (status !== SELECTED_TILE_AUTO_READ_STATUS.waiting || timerId === null) {
      return false;
    }
    const elapsed = Math.max(0, getNow() - timerStartedAt);
    clearPendingTimer();
    generation += 1;
    remainingMs = Math.max(1, remainingMs - elapsed);
    timerStartedAt = 0;
    status = SELECTED_TILE_AUTO_READ_STATUS.paused;
    emit();
    return true;
  }

  function resume() {
    if (
      status !== SELECTED_TILE_AUTO_READ_STATUS.paused ||
      !currentPlan ||
      remainingMs <= 0
    ) {
      return false;
    }
    const scheduledGeneration = generation;
    status = SELECTED_TILE_AUTO_READ_STATUS.waiting;
    startTimer(remainingMs, scheduledGeneration);
    emit();
    return true;
  }

  return {
    schedule,
    pause,
    resume,
    cancel,
    getState: snapshot,
    dispose() {
      cancel({ stopActivePlayback: true, nextStatus: SELECTED_TILE_AUTO_READ_STATUS.idle });
    }
  };
}
