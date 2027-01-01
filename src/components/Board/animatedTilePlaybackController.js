export const TAP_PLAY_MS = 2500;
export const PREVIEW_HOLD_MS = 350;

export function createAnimatedTilePlaybackController({
  onChange = () => {},
  schedule = setTimeout,
  cancel = clearTimeout
} = {}) {
  let active = null;
  let press = null;
  let skipReleaseTap = false;
  let playbackTimer;
  let reducedMotion = false;
  let allStill = false;

  function show(next) {
    cancel(playbackTimer);
    playbackTimer = undefined;
    if (active === next) return;
    active = next && Object.freeze(next);
    onChange(active);
  }

  function finishPress() {
    if (!press) return null;
    const finished = press;
    press = null;
    cancel(finished.timer);
    if (finished.held) show(null);
    return finished;
  }

  return {
    getActive: () => active,
    setMotion({ reduce = false, still = false }) {
      reducedMotion = reduce;
      allStill = still;
      if (reduce || still) show(null);
    },
    tap(tile) {
      if (reducedMotion || allStill || skipReleaseTap || press?.held) return;
      show({ tile, mode: 'tap' });
      const playback = active;
      playbackTimer = schedule(() => {
        if (active === playback) show(null);
      }, TAP_PLAY_MS);
    },
    mouseEnter(tile) {
      if (reducedMotion || allStill || press) return;
      show({ tile, mode: 'hover' });
    },
    mouseLeave(tile) {
      if (active?.tile === tile && ['hover', 'tap'].includes(active.mode)) show(null);
    },
    touchStart(tile, { id, x, y }, { confirmation = false } = {}) {
      finishPress();
      if (reducedMotion || allStill) return;
      const gesture = { tile, id, x, y, held: false, confirmation };
      press = gesture;
      gesture.timer = schedule(() => {
        if (press !== gesture || reducedMotion || allStill) return;
        gesture.held = true;
        show({ tile, mode: confirmation ? 'inline-hold' : 'preview' });
      }, PREVIEW_HOLD_MS);
    },
    touchMove({ id, x, y }, hitTest) {
      if (press?.id !== id) return false;
      if (press.held && !press.confirmation) {
        const tile = !reducedMotion && !allStill ? hitTest(x, y) : null;
        if (active?.tile !== tile) show(tile ? { tile, mode: 'preview' } : null);
        return true;
      }
      if (Math.hypot(x - press.x, y - press.y) >= 12) cancel(press.timer);
      return false;
    },
    touchEnd(id) {
      if (press?.id !== id) return false;
      const finished = finishPress();
      if (finished.held && finished.confirmation) {
        skipReleaseTap = true;
        Promise.resolve().then(() => { skipReleaseTap = false; });
      }
      return finished.held && !finished.confirmation;
    },
    touchCancel() {
      finishPress();
    },
    removeTile(tile) {
      if (press?.tile === tile && press.held && !press.confirmation) {
        show(null);
        return;
      }
      if (press?.tile === tile) finishPress();
      if (active?.tile === tile) show(null);
    },
    reset() {
      finishPress();
      show(null);
    }
  };
}

export function previewPlacement(anchor, viewport, panel, gap = 8) {
  if (panel.height > viewport.bottom - viewport.top ||
      panel.width > viewport.right - viewport.left) return null;
  const above = anchor.top - gap - panel.height;
  const side = above >= viewport.top ? 'above' : 'below';
  const desiredTop = side === 'above' ? above : anchor.bottom + gap;
  return {
    side,
    top: Math.max(viewport.top, Math.min(desiredTop, viewport.bottom - panel.height)),
    left: Math.max(viewport.left, Math.min(
      (anchor.left + anchor.right - panel.width) / 2, viewport.right - panel.width
    ))
  };
}

// Decode must return an immutable still (e.g. a PNG Blob), never an animated URL.
export function createFirstFrameCache(decode, limit = 64) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Invalid cache limit');
  const entries = new Map();
  return {
    get(sourceKey, source) {
      const cached = entries.get(sourceKey);
      if (cached) {
        entries.delete(sourceKey);
        entries.set(sourceKey, cached);
        return cached;
      }
      const pending = Promise.resolve().then(() => decode(source)).catch(error => {
        if (entries.get(sourceKey) === pending) entries.delete(sourceKey);
        throw error;
      });
      entries.set(sourceKey, pending);
      if (entries.size > limit) entries.delete(entries.keys().next().value);
      return pending;
    },
    clear: () => entries.clear()
  };
}
