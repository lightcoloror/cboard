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
export const touchPoint = touch => ({
  id: touch.identifier,
  x: touch.clientX,
  y: touch.clientY
});

function AnimatedTilePreview({ tile }) {
  const [position, setPosition] = useState(null);
  const panel = React.useRef(null);
  useLayoutEffect(() => {
    function place() {
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft || 0;
      const top = viewport?.offsetTop || 0;
      const bounds = {
        left: left + 8, top: top + 8,
        right: left + (viewport?.width || window.innerWidth) - 8,
        bottom: top + (viewport?.height || window.innerHeight) - 8
      };
      setPosition(previewPlacement(
        tile.element.getBoundingClientRect(), bounds, panel.current.getBoundingClientRect()
      ));
    }
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [tile]);

  return createPortal(
    <div aria-hidden="true" className="AnimatedTilePreview" ref={panel}
      data-placement={position?.side}
      style={position ? { transform: `translate3d(${position.left}px, ${position.top}px, 0)` }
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
