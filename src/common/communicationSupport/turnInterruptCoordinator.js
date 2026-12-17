export function isTurnResultAcceptable(state, result) {
  return Boolean(
    state &&
      result &&
      state.turnId === result.turnId &&
      state.generation === result.generation &&
      state.accountScope === (result.accountScope ?? state.accountScope) &&
      state.phase !== 'interrupting' &&
      state.phase !== 'revoked'
  );
}

export function createTurnInterruptCoordinator({
  tailMs = 250,
  delay = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = Date.now,
  makeId = () => crypto.randomUUID()
} = {}) {
  const activePlayback = new Set();
  let state = {
    turnId: null,
    generation: 0,
    accountScope: null,
    phase: 'idle'
  };
  let quietUntil = 0;
  let persistRevocation = () => {};
  let onError = () => {};

  const accepts = result => isTurnResultAcceptable(state, result);
  const canPlay = () =>
    state.phase === 'idle' || state.phase === 'waiting-result';

  function stopPlayback() {
    quietUntil = Math.max(quietUntil, now() + tailMs);
    const stops = [...activePlayback];
    activePlayback.clear();
    for (const stop of stops) {
      try {
        stop();
      } catch (error) {
        onError(error);
      }
    }
  }

  function revoke(previous, playedPrefix) {
    if (!previous.turnId || previous.phase === 'revoked') return;
    try {
      Promise.resolve(
        persistRevocation({
          accountScope: previous.accountScope,
          turnId: previous.turnId,
          generation: previous.generation,
          opId: makeId(),
          ...(playedPrefix ? { playedPrefix } : {})
        })
      ).catch(onError);
    } catch (error) {
      onError(error);
    }
  }

  return {
    accepts,
    canPlay,
    configure({ enqueueRevocation, reportError = () => {} }) {
      persistRevocation = enqueueRevocation;
      onError = reportError;
    },
    registerPlayback(stop) {
      if (!canPlay()) return null;
      activePlayback.add(stop);
      return () => activePlayback.delete(stop);
    },
    // Pointer down can stop sound before click activation. Keyboard activation
    // and direct Web Speech callers use the same stop path in beginCapture.
    press() {
      const previous = state;
      state = { ...previous, phase: 'interrupting' };
      stopPlayback();
      state = {
        turnId: null,
        accountScope: null,
        generation: previous.generation + 1,
        phase: 'idle'
      };
      revoke(previous);
    },
    beginCapture(accountScope, { playedPrefix } = {}) {
      const previous = state;
      state = { ...previous, phase: 'interrupting' };
      stopPlayback();
      const turn = {
        accountScope,
        turnId: makeId(),
        generation: previous.generation + 1
      };
      state = { ...turn, phase: 'tail' };
      revoke(previous, playedPrefix);
      return {
        ...turn,
        ready: async () => {
          while (accepts(turn) && now() < quietUntil) {
            await delay(quietUntil - now());
          }
          if (!accepts(turn) || state.phase !== 'tail') return false;
          state = { ...turn, phase: 'recording' };
          return true;
        }
      };
    },
    endCapture(turn) {
      if (accepts(turn)) state = { ...state, phase: 'waiting-result' };
    },
    abort(turn, { playedPrefix } = {}) {
      if (!accepts(turn)) return;
      const previous = state;
      state = { ...state, phase: 'interrupting' };
      stopPlayback();
      state = { ...state, generation: state.generation + 1, phase: 'revoked' };
      revoke(previous, playedPrefix);
      state = { ...state, turnId: null, phase: 'idle' };
    },
    playbackToken() {
      return {
        turnId: state.turnId,
        generation: state.generation,
        accountScope: state.accountScope
      };
    }
  };
}

export const browserTurnInterruptCoordinator = createTurnInterruptCoordinator();
