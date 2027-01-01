import React, { createContext, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import useMediaQuery from '@material-ui/core/useMediaQuery';
import {
  createAnimatedTilePlaybackController,
  previewPlacement
} from './animatedTilePlaybackController';
import './AnimatedTilePlayback.css';

export const AnimatedPlaybackContext = createContext(null);
export const AnimatedTileContext = createContext(null);
const VIEWPORT_GAP = 8;
// 26px blur with an 8px downward offset. Leave room for its upper edge.
const SHADOW_TOP = 26;
export const touchPoint = touch => ({
  id: touch.identifier,
  x: touch.clientX,
  y: touch.clientY
});

function AnimatedTilePreview({ tile }) {
  const [position, setPosition] = useState(null);
  const panel = React.useRef(null);
  useLayoutEffect(() => {
    const header = tile.element.closest('.Board')?.querySelector('.Board__zoneABar');
    const alarm = header?.querySelector('.Board__alarmBtn');
    function place() {
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0;
      const top = viewport?.offsetTop || 0;
      const protectedBottom = Math.max(
        header?.getBoundingClientRect().bottom ?? top,
        alarm?.getBoundingClientRect().bottom ?? top
      );
      const bounds = {
        left: left + VIEWPORT_GAP,
        top: Math.max(top, protectedBottom + (header ? SHADOW_TOP : 0)) + VIEWPORT_GAP,
        right: left + (viewport?.width || window.innerWidth) - VIEWPORT_GAP,
        bottom: top + (viewport?.height || window.innerHeight) - VIEWPORT_GAP
      };
      setPosition(previewPlacement(
        tile.element.getBoundingClientRect(), bounds, panel.current.getBoundingClientRect()
      ));
    }
    place();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
    if (header) observer?.observe(header);
    if (alarm) observer?.observe(alarm);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [tile]);

  return createPortal(
    <div aria-hidden="true" className="AnimatedTilePreview" ref={panel}
      data-placement={position?.side}
      style={position ? { left: position.left, top: position.top }
        : { visibility: 'hidden' }}>
      <img key={tile.source} src={tile.source} alt="" data-tile-playing="" />
      <strong>{tile.label}</strong>
    </div>,
    document.body
  );
}

export default function AnimatedTilePlayback({ blocked, still, onPreview, children }) {
  const [active, setActive] = useState(null);
  const [player] = useState(() => {
    const tiles = new WeakMap();
    const controller = createAnimatedTilePlaybackController({
      onChange(next) {
        if (next?.mode === 'preview') onPreview();
        setActive(next);
      }
    });
    return { controller, tiles };
  });
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');

  useLayoutEffect(() => {
    player.controller.setMotion({ reduce, still: blocked || still });
  }, [player, reduce, still, blocked]);

  useLayoutEffect(() => {
    function move(event) {
      if (event.touches.length !== 1) {
        player.controller.touchCancel();
        return;
      }
      if (player.controller.touchMove(touchPoint(event.touches[0]), (x, y) => {
        const target = document.elementFromPoint(x, y)?.closest('button[data-tile-id]');
        return target && !target.disabled ? player.tiles.get(target) || null : null;
      }) && event.cancelable) {
        event.preventDefault();
      }
    }
    const stop = () => player.controller.reset();
    document.addEventListener('touchmove', move, { capture: true, passive: false });
    document.addEventListener('visibilitychange', stop);
    window.addEventListener('blur', stop);
    return () => {
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('blur', stop);
      stop();
    };
  }, [player]);

  const current = blocked || still || reduce ? null : active;
  const value = useMemo(() => ({ ...player, active: current }), [player, current]);
  return (
    <AnimatedPlaybackContext.Provider value={value}>
      {children}
      {current?.mode === 'preview' && <AnimatedTilePreview tile={current.tile} />}
    </AnimatedPlaybackContext.Provider>
  );
}
