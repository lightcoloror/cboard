import { useRef, useReducer } from 'react';
import {
  createExplicitConfirmationState,
  reduceExplicitConfirmation
} from './explicitConfirmationStateMachine';

let lastTurn = 0;

export function useExplicitConfirmation(scope, snapshot, invalidateKey = '') {
  const context = useRef(null);
  const [, render] = useReducer(value => value + 1, 0);
  const key = JSON.stringify(snapshot);
  if (!context.current || context.current.scope !== scope) {
    context.current = {
      scope, key, invalidateKey, eventNumber: 0,
      state: createExplicitConfirmationState({ turnId: ++lastTurn, snapshot })
    };
  } else if (context.current.key !== key || context.current.invalidateKey !== invalidateKey) {
    const resetClarification = context.current.invalidateKey !== invalidateKey;
    context.current.key = key;
    context.current.invalidateKey = invalidateKey;
    apply('UPDATE_INPUT_OR_CANDIDATES', { snapshot, resetClarification });
  }

  function apply(type, details, expected = context.current.state) {
    const current = context.current;
    const event = {
      ...details, type, turnId: expected.turnId, revision: expected.revision,
      eventId: ++current.eventNumber
    };
    const previous = current.state;
    current.state = reduceExplicitConfirmation(previous, event);
    if (current.state !== previous && type === 'UPDATE_INPUT_OR_CANDIDATES') {
      current.key = JSON.stringify(details.snapshot);
    }
    return current.state;
  }

  return {
    state: context.current.state,
    current: () => context.current.state,
    matches: snapshot => context.current.key === JSON.stringify(snapshot),
    send(type, details, expected) {
      const next = apply(type, details, expected);
      if (type !== 'UPDATE_INPUT_OR_CANDIDATES' || details.refresh) render();
      return next;
    }
  };
}
