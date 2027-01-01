import { consumeInput, isEditableTarget, shouldIgnoreKeyEvent } from './externalInputGuard';

export function pictureKeys(event, step, read) {
  if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey ||
      event.shiftKey || isEditableTarget(event.target) ||
      shouldIgnoreKeyEvent(event.nativeEvent || event)) return false;
  const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (delta && step) {
    consumeInput(event);
    step(delta);
  } else if (event.key === ' ' && read) {
    consumeInput(event);
    read();
  } else return false;
  return true;
}

export function horizontalWheel(event) {
  const node = event.currentTarget;
  if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey ||
      Math.abs(event.deltaX) >= Math.abs(event.deltaY) ||
      node.scrollWidth <= node.clientWidth) return;
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientWidth : 1;
  node.scrollLeft += event.deltaY * unit;
  if (event.cancelable) event.preventDefault();
}
