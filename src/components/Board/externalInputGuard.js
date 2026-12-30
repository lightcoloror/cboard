/**
 * Unified external input (switch / keyboard / focus) safety guard & action map.
 * Scope: keyboard/HID-style switch compatibility, focus safety, repeat defense,
 * and lifecycle suspension. Does NOT cover eye-tracking, EMG, or BCI (R8).
 */

export const SAFE_SCANNER_ADVANCE_KEYCODES = Object.freeze([
  'spacebar',
  'rightArrow',
  'downArrow',
  32,
  39,
  40
]);

export const SAFE_SCANNER_MOVE_BACK_KEYCODES = Object.freeze([
  'leftArrow',
  'upArrow',
  37,
  38
]);

// Explicitly excludes 'backspace' / 8 to prevent Back/Delete from triggering Select.
export const SAFE_SCANNER_SELECT_KEYCODES = Object.freeze(['enter', 13]);

export const EXTERNAL_INPUT_ACTIONS = Object.freeze({
  NEXT: 'next',
  PREV: 'prev',
  SELECT: 'select',
  BACK: 'back',
  REJECT: 'reject',
  STOP_SPEECH: 'stopSpeech'
});

export const DEFAULT_EXTERNAL_ACTION_BINDINGS = Object.freeze({
  next: Object.freeze(['ArrowRight', 'ArrowDown', 'Tab']),
  prev: Object.freeze(['ArrowLeft', 'ArrowUp']),
  select: Object.freeze(['Enter']),
  back: Object.freeze(['Backspace']),
  reject: Object.freeze(['Delete', 'KeyX']),
  stopSpeech: Object.freeze(['MediaStop', 'Pause', 'F8'])
});

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]'
].join(', ');

export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tagName = String(target.tagName || '').toUpperCase();
  if (EDITABLE_TAGS.has(tagName)) {
    const inputType = String(target.type || '').toLowerCase();
    if (
      tagName === 'INPUT' &&
      (inputType === 'button' ||
        inputType === 'checkbox' ||
        inputType === 'radio' ||
        inputType === 'submit' ||
        inputType === 'reset')
    ) {
      return false;
    }
    return true;
  }
  if (target.isContentEditable) return true;
  const role =
    typeof target.getAttribute === 'function'
      ? target.getAttribute('role')
      : target.role;
  if (role === 'textbox' || role === 'combobox') return true;
  if (typeof target.closest === 'function') {
    if (
      target.closest(
        'input:not([type="button"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"], [role="textbox"]'
      )
    ) {
      return true;
    }
  }
  return false;
}

export function isInsideDialog(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest('[role="dialog"], [aria-modal="true"]'));
}

export function hasOpenDialog(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || typeof doc.querySelector !== 'function') return false;
  return Array.from(doc.querySelectorAll('[role="dialog"], [aria-modal="true"]'))
    .some(element => isVisibleControl(element));
}

export function shouldIgnoreKeyEvent(event) {
  if (!event) return true;
  return Boolean(
    event.repeat || event.isComposing || event.keyCode === 229
  );
}

export function isEscapeKey(event) {
  if (!event) return false;
  return (
    event.key === 'Escape' ||
    event.code === 'Escape' ||
    event.keyCode === 27
  );
}

export function isBackspaceKey(event) {
  if (!event) return false;
  return (
    event.key === 'Backspace' ||
    event.code === 'Backspace' ||
    event.keyCode === 8
  );
}

export function isSpaceKey(event) {
  if (!event) return false;
  return event.key === ' ' || event.code === 'Space' || event.keyCode === 32;
}

function isHorizontalArrowKey(event) {
  if (!event) return false;
  return (
    event.key === 'ArrowLeft' ||
    event.key === 'ArrowRight' ||
    event.code === 'ArrowLeft' ||
    event.code === 'ArrowRight' ||
    event.keyCode === 37 ||
    event.keyCode === 39
  );
}

function isNativeSpaceControl(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.tagName || '').toUpperCase();
  const type = String(target.type || '').toLowerCase();
  const role =
    typeof target.getAttribute === 'function'
      ? target.getAttribute('role')
      : target.role;
  if (tag === 'INPUT' && (type === 'checkbox' || type === 'radio')) {
    return true;
  }
  if (tag === 'SUMMARY') return true;
  if (role === 'switch' || role === 'checkbox' || role === 'radio') {
    return true;
  }
  if (
    typeof target.closest === 'function' &&
    target.closest('[role="switch"], [role="checkbox"], [role="radio"]')
  ) {
    return true;
  }
  return false;
}

function isNativeHorizontalArrowControl(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = String(target.tagName || '').toUpperCase();
  const type = String(target.type || '').toLowerCase();
  const role =
    typeof target.getAttribute === 'function'
      ? target.getAttribute('role')
      : target.role;
  if (tag === 'INPUT' && (type === 'radio' || type === 'range')) {
    return true;
  }
  if (role === 'switch' || role === 'slider' || role === 'radiogroup') {
    return true;
  }
  if (
    typeof target.closest === 'function' &&
    target.closest('[role="switch"], [role="slider"], [role="radiogroup"]')
  ) {
    return true;
  }
  return false;
}

function matchesBindingList(event, bindings) {
  if (!Array.isArray(bindings) || !bindings.length) return false;
  const key = event.key || '';
  const code = event.code || '';
  const lowerKey = key.toLowerCase();
  return bindings.some(binding => {
    if (typeof binding !== 'string') return false;
    if (code && code === binding) return true;
    if (key && key === binding) return true;
    if (binding.length === 1 && lowerKey === binding.toLowerCase()) return true;
    if (
      binding.startsWith('Key') &&
      binding.length === 4 &&
      lowerKey === binding.slice(3).toLowerCase()
    ) {
      return true;
    }
    if (binding === 'Space' && isSpaceKey(event)) return true;
    if (binding === 'Escape' && isEscapeKey(event)) return true;
    if (binding === 'Backspace' && isBackspaceKey(event)) return true;
    return false;
  });
}

/**
 * Resolves a DOM KeyboardEvent to one of the unified bidirectional AAC actions.
 * Returns null if the event should be ignored (repeat, IME, editable input, unmapped).
 */
export function resolveExternalInputAction(event, options = {}) {
  const {
    isSpeaking = false,
    isScannerActive = false,
    inDialog = false,
    allowSpaceNext = false,
    actionBindings = DEFAULT_EXTERNAL_ACTION_BINDINGS
  } = options;

  if (shouldIgnoreKeyEvent(event)) return null;

  const hasDisallowedModifier = Boolean(
    event.ctrlKey || event.metaKey || event.altKey
  );
  if (hasDisallowedModifier) return null;

  const stopBindings =
    actionBindings.stopSpeech || DEFAULT_EXTERNAL_ACTION_BINDINGS.stopSpeech;
  if (matchesBindingList(event, stopBindings)) {
    return EXTERNAL_INPUT_ACTIONS.STOP_SPEECH;
  }

  if (isEditableTarget(event.target)) return null;

  // Emergency stop priority: while speech is active, Escape stops speech first
  // instead of silently navigating away or getting swallowed by scanner select.
  if (isEscapeKey(event)) {
    if (isSpeaking) {
      return EXTERNAL_INPUT_ACTIONS.STOP_SPEECH;
    }
    if (inDialog || !isScannerActive) {
      return EXTERNAL_INPUT_ACTIONS.BACK;
    }
    // Scanner active outside dialog: reserve Escape exclusively for Esc x4 stop-scan.
    return null;
  }

  if (event.shiftKey && (event.key === 'Tab' || event.code === 'Tab')) {
    return EXTERNAL_INPUT_ACTIONS.PREV;
  }

  const rejectBindings =
    actionBindings.reject || DEFAULT_EXTERNAL_ACTION_BINDINGS.reject;
  if (matchesBindingList(event, rejectBindings)) {
    return EXTERNAL_INPUT_ACTIONS.REJECT;
  }

  const backBindings =
    actionBindings.back || DEFAULT_EXTERNAL_ACTION_BINDINGS.back;
  if (matchesBindingList(event, backBindings)) {
    return EXTERNAL_INPUT_ACTIONS.BACK;
  }

  const selectBindings =
    actionBindings.select || DEFAULT_EXTERNAL_ACTION_BINDINGS.select;
  if (matchesBindingList(event, selectBindings)) {
    return EXTERNAL_INPUT_ACTIONS.SELECT;
  }

  if (allowSpaceNext && isSpaceKey(event) && !isNativeSpaceControl(event.target)) {
    return EXTERNAL_INPUT_ACTIONS.NEXT;
  }

  const prevBindings =
    actionBindings.prev || DEFAULT_EXTERNAL_ACTION_BINDINGS.prev;
  if (matchesBindingList(event, prevBindings)) {
    return EXTERNAL_INPUT_ACTIONS.PREV;
  }

  const nextBindings =
    actionBindings.next || DEFAULT_EXTERNAL_ACTION_BINDINGS.next;
  if (matchesBindingList(event, nextBindings)) {
    return EXTERNAL_INPUT_ACTIONS.NEXT;
  }

  return null;
}

export function moveFocusWithinContainer(container, direction = 1) {
  if (!container || typeof container.querySelectorAll !== 'function') {
    return null;
  }
  const candidates = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    element =>
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      isVisibleControl(element, container)
  );
  if (!candidates.length) return null;

  const doc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
  const currentIndex = doc ? candidates.indexOf(doc.activeElement) : -1;
  const step = direction >= 0 ? 1 : -1;
  const nextIndex =
    currentIndex < 0
      ? step > 0
        ? 0
        : candidates.length - 1
      : (currentIndex + step + candidates.length) % candidates.length;
  const next = candidates[nextIndex];
  if (next && typeof next.focus === 'function') {
    next.focus();
  }
  return next;
}

function isVisibleControl(element, container) {
  if (element.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
  const view = element.ownerDocument.defaultView;
  for (let node = element; node && node !== container; node = node.parentElement) {
    const { display, visibility } = view.getComputedStyle(node);
    if (display === 'none' || visibility === 'hidden') return false;
  }
  return true;
}

export function consumeInput(event) {
  event.preventDefault();
  event.stopPropagation();
}

export function handleFocusAction(event, container, action) {
  if (action === EXTERNAL_INPUT_ACTIONS.NEXT || action === EXTERNAL_INPUT_ACTIONS.PREV) {
    if (isSpaceKey(event) && isNativeSpaceControl(event.target)) {
      return false;
    }
    if (
      isHorizontalArrowKey(event) &&
      isNativeHorizontalArrowControl(event.target)
    ) {
      return false;
    }
    if (!moveFocusWithinContainer(container, action === EXTERNAL_INPUT_ACTIONS.NEXT ? 1 : -1)) {
      return false;
    }
  } else if (action === EXTERNAL_INPUT_ACTIONS.SELECT) {
    const button = event.target.closest?.('button, [role="button"], a[href]');
    if (!button || !container.contains(button) ||
        button.matches(':disabled, [aria-disabled="true"]') ||
        !isVisibleControl(button, container)) return false;
    consumeInput(event);
    button.click();
    return true;
  } else {
    return false;
  }
  consumeInput(event);
  return true;
}

export function handleDialogInput(
  event,
  {
    onBack,
    onReject,
    onStop,
    isSpeaking,
    isScannerActive = false,
    allowSpaceNext = isScannerActive
  } = {}
) {
  // React portal events can bubble through a background dialog in the React tree.
  if (!event.currentTarget.contains(event.target)) return;
  const action = resolveExternalInputAction(event, {
    inDialog: true,
    isSpeaking,
    isScannerActive: Boolean(isScannerActive),
    allowSpaceNext: Boolean(allowSpaceNext)
  });
  const handler = {
    back: onBack,
    reject: onReject,
    stopSpeech: onStop
  }[action];
  if (handler) {
    consumeInput(event);
    handler();
  } else if (event.repeat && !isEditableTarget(event.target)) {
    consumeInput(event);
  } else if (isScannerActive || allowSpaceNext) {
    const scope = event.currentTarget.querySelector('[role="dialog"]') ||
      event.currentTarget;
    handleFocusAction(event, scope, action);
  }
}

/**
 * Attaches window/document/device lifecycle listeners that safely suspend
 * scanning and speech on blur, page hide, or external switch disconnect.
 * Never auto-resumes scanning or replays speech upon refocus.
 */
export function attachExternalInputLifecycle({
  win = typeof window !== 'undefined' ? window : null,
  doc = typeof document !== 'undefined' ? document : null,
  onSafeSuspend,
  onVisibilityRestored
} = {}) {
  const suspend = reason => {
    if (typeof onSafeSuspend === 'function') {
      onSafeSuspend(reason);
    }
  };

  const handleBlur = () => suspend('blur');
  const handlePageHide = () => suspend('pagehide');
  const handleGamepadDisconnected = () => suspend('gamepad-disconnected');
  const handleHidDisconnected = () => suspend('hid-disconnected');
  const handleVisibilityChange = () => {
    if (doc?.hidden) {
      suspend('hidden');
    } else if (typeof onVisibilityRestored === 'function') {
      onVisibilityRestored();
    }
  };

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener('blur', handleBlur);
    win.addEventListener('pagehide', handlePageHide);
    win.addEventListener('gamepaddisconnected', handleGamepadDisconnected);
  }
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', handleVisibilityChange);
  }
  const hid = win?.navigator?.hid;
  if (hid && typeof hid.addEventListener === 'function') {
    hid.addEventListener('disconnect', handleHidDisconnected);
  }

  return () => {
    if (win && typeof win.removeEventListener === 'function') {
      win.removeEventListener('blur', handleBlur);
      win.removeEventListener('pagehide', handlePageHide);
      win.removeEventListener('gamepaddisconnected', handleGamepadDisconnected);
    }
    if (doc && typeof doc.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (hid && typeof hid.removeEventListener === 'function') {
      hid.removeEventListener('disconnect', handleHidDisconnected);
    }
  };
}
