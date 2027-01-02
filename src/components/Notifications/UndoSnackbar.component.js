import React, { useEffect, useRef, useState } from 'react';
import {
  getUndoSnackbarState,
  subscribeUndoSnackbar,
  triggerUndoSnackbar
} from '../../common/communicationSupport/undoSnackbarBus';
import { reserveNotice } from './noticeSlot';

export default function UndoSnackbar() {
  const [state, setState] = useState(getUndoSnackbarState);
  const ownerRef = useRef({});

  useEffect(() => subscribeUndoSnackbar(setState), []);

  useEffect(() => {
    const owner = ownerRef.current;
    reserveNotice(owner, Boolean(state.open));
    return () => {
      reserveNotice(owner, false);
    };
  }, [state.open]);

  if (!state.open) return null;

  return (
    <div
      className="App__undoSnackbar"
      role="status"
      aria-live="polite"
      data-testid="undo-snackbar"
    >
      <span className="App__undoSnackbarText">{state.message}</span>
      <button
        type="button"
        className="App__undoSnackbarBtn"
        data-testid="undo-snackbar-action"
        onClick={() => triggerUndoSnackbar(state.id)}
      >
        {state.actionLabel}
      </button>
    </div>
  );
}
