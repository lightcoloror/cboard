let pending = null;

export function rememberBoardOutput(scope, output) {
  pending = { scope, snapshot: JSON.stringify(output), entered: false };
}

export function markListenNumbersEntered() {
  if (pending) pending.entered = true;
}

export function consumeBoardOutput(scope, output) {
  const matches = Boolean(
    pending &&
      pending.entered &&
      pending.scope === scope &&
      pending.snapshot === JSON.stringify(output)
  );
  pending = null;
  return matches;
}
