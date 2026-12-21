const pressedAttribute = 'data-touch-pressed';

function getButton(event) {
  const button = event.target.closest?.('button');
  return event.currentTarget.contains(button) ? button : null;
}

function clearPress(event) {
  const button = getButton(event);
  if (button?.getAttribute(pressedAttribute) === String(event.pointerId)) {
    button.removeAttribute(pressedAttribute);
  }
}

// Mobile browsers can defer :active to distinguish a tap from scrolling.
export const touchPressHandlers = {
  onPointerDown(event) {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    const button = getButton(event);
    if (button && !button.disabled) {
      button.setAttribute(pressedAttribute, String(event.pointerId));
    }
  },
  onPointerUp: clearPress,
  onPointerCancel: clearPress,
  onLostPointerCapture: clearPress
};
