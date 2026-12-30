import { useEffect, useRef, useState } from 'react';

const isPortraitViewport = () => window.innerHeight >= window.innerWidth;
const SWIPE_MIN_DISTANCE = 40;

export function usePortraitViewport(active) {
  const [portrait, setPortrait] = useState(isPortraitViewport);
  useEffect(() => {
    if (!active) return undefined;
    const update = () => setPortrait(isPortraitViewport());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [active]);
  return portrait;
}

export function usePictureSwipe(active, onStep) {
  const gesture = useRef(null);
  const cancel = () => { gesture.current = null; };

  useEffect(() => {
    gesture.current = null;
  }, [active]);

  function start(source, id, x, y) {
    // Pointer and touch events can describe the same gesture.
    if (!gesture.current) gesture.current = { source, id, x, y };
  }

  function finish(source, id, x, y) {
    const first = gesture.current;
    if (!first || first.source !== source || first.id !== id) return;
    cancel();
    const dx = x - first.x;
    const dy = y - first.y;
    if (Math.abs(dx) >= SWIPE_MIN_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) {
      onStep(dx < 0 ? 1 : -1);
    }
  }

  if (!active) return {};

  return {
    onPointerDown: event => {
      if (event.isPrimary !== false && event.button === 0) {
        start('pointer', event.pointerId, event.clientX, event.clientY);
      }
    },
    onPointerUp: event =>
      finish('pointer', event.pointerId, event.clientX, event.clientY),
    onPointerCancel: cancel,
    onPointerLeave: () => {
      if (gesture.current?.source === 'pointer') cancel();
    },
    onTouchStart: event => {
      if (event.touches.length !== 1) {
        cancel();
        return;
      }
      const point = event.touches[0];
      start('touch', point.identifier, point.clientX, point.clientY);
    },
    onTouchEnd: event => {
      if (event.touches.length || gesture.current?.source !== 'touch') return;
      const point = Array.from(event.changedTouches).find(
        touch => touch.identifier === gesture.current.id
      );
      if (point) finish('touch', point.identifier, point.clientX, point.clientY);
    },
    onTouchCancel: cancel
  };
}
