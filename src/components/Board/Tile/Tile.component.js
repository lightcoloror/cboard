import React, { useCallback, useContext, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { Scannable } from 'react-scannable';

import { touchPressHandlers } from '../touchPressHandlers';
import { AnimatedPlaybackContext, AnimatedTileContext, touchPoint } from '../AnimatedTilePlayback';
import './Tile.css';

const propTypes = {
  /**
   * Background color
   */
  backgroundColor: PropTypes.string,
  /**
   * Border color
   */
  borderColor: PropTypes.string,
  /**
   * Content of tile
   */
  children: PropTypes.node,
  /**
   * @ignore
   */
  className: PropTypes.string,
  /**
   * Type of tile
   */
  variant: PropTypes.oneOf(['button', 'folder', 'board']),
  /**
   * Unique id for the tile key, used for React reconciliation.
   * Should be unique among siblings.
   */
  id: PropTypes.string,
  onClick: PropTypes.func,
  touchRelease: PropTypes.bool
};

const defaultProps = {};

const Tile = props => {
  const {
    dark,
    backgroundColor,
    borderColor,
    children,
    className: classNameProp,
    variant,
    id,
    onClick,
    touchRelease,
    'data-tile-id': tileId,
    ...other
  } = props;

  const touchStart = useRef(null);
  const buttonRef = useRef(null);
  const suppressTouchClickUntil = useRef(0);
  const player = useContext(AnimatedPlaybackContext);
  const controller = player?.controller;
  const tiles = player?.tiles;
  const [media, setMedia] = useState(null);
  const registerMedia = useCallback(info => {
    const element = buttonRef.current;
    if (!element || !tiles) return undefined;
    const tile = { ...info, element };
    tiles.set(element, tile);
    setMedia(tile);
    return () => {
      tiles.delete(element);
      controller.removeTile(tile);
      setMedia(current => current === tile ? null : current);
    };
  }, [controller, tiles]);
  const playback = useMemo(() => ({
    registerMedia,
    playing: Boolean(media && player?.active?.tile === media && player.active.mode !== 'preview')
  }), [registerMedia, media, player?.active]);

  function trackTouch(event) {
    event.currentTarget.removeAttribute('data-touch-preview-departed');
    suppressTouchClickUntil.current = 0;
    touchStart.current = event.touches.length === 1 ? event.touches[0] : null;
    if (!touchStart.current) controller?.touchCancel();
    else if (media && !other.disabled) {
      controller.touchStart(media, touchPoint(touchStart.current), { confirmation: touchRelease });
    }
  }

  function cancelTouch() {
    touchStart.current = null;
  }

  function isTap(touch) {
    const start = touchStart.current;
    return start && touch && touch.identifier === start.identifier &&
      Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) < 12;
  }

  function activateTouch(event) {
    const touch = event.changedTouches[0];
    const button = event.currentTarget;
    button.removeAttribute('data-touch-preview-departed');
    const tap = isTap(touch);
    cancelTouch();
    if (touch && controller?.touchEnd(touch.identifier)) {
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      suppressTouchClickUntil.current = Date.now() + 750;
      return;
    }
    if (touchRelease) return;
    if (tap && onClick && !button.disabled && event.cancelable &&
        button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) {
      // Use the same activation path as keyboard/scanning, suppressing a second compatibility click.
      event.preventDefault();
      button.click();
    }
  }

  function activate(event) {
    const native = event.nativeEvent;
    if (Date.now() < suppressTouchClickUntil.current &&
        (native?.pointerType === 'touch' || native?.sourceCapabilities?.firesTouchEvents)) {
      event.preventDefault();
      event.stopPropagation();
      suppressTouchClickUntil.current = 0;
      return;
    }
    if (media && !other.disabled) controller.tap(media);
    onClick?.(event);
  }

  function cancelGesture() {
    buttonRef.current?.removeAttribute('data-touch-preview-departed');
    cancelTouch();
    controller?.touchCancel();
  }

  const folder = variant === 'folder';
  const className = classNames('Tile', classNameProp, {
    'Tile--folder': folder
  });

  const tileShapeClassName = classNames('TileShape', {
    'TileShape--folder': folder
  });

  const tileShapeStyles = {};

  if (borderColor) {
    tileShapeStyles.borderColor = borderColor;
    tileShapeStyles['--tile-border'] = borderColor;
  }

  if (backgroundColor) {
    tileShapeStyles.backgroundColor = backgroundColor;
  }

  const onSelect = (event, scannable, scanner) => {
    if (folder) {
      scanner.reset();
    }
  };

  return (
    <Scannable onSelect={onSelect} id={'scannable'}>
      <button
        data-dark={dark || undefined}
        className={className}
        type="button"
        key={id}
        {...touchPressHandlers}
        onClick={controller ? activate : onClick}
        ref={buttonRef}
        data-tile-id={tileId}
        data-animated-tile={media ? '' : undefined}
        data-board-touch-release={touchRelease ? '' : undefined}
        onContextMenu={touchRelease || media ? event => {
          if (touchRelease || touchStart.current || event.nativeEvent?.pointerType === 'touch') {
            event.preventDefault();
          }
        } : undefined}
        onTouchStart={!touchRelease || controller ? trackTouch : undefined}
        onTouchMove={event => {
          if (media && event.defaultPrevented && controller.getActive()?.tile !== media) {
            event.currentTarget.removeAttribute('data-touch-pressed');
            event.currentTarget.setAttribute('data-touch-preview-departed', '');
          }
          if (event.touches.length !== 1 || !isTap(event.touches[0])) cancelTouch();
        }}
        onTouchCancel={cancelGesture}
        onTouchEnd={!touchRelease || controller ? activateTouch : undefined}
        onPointerEnter={media ? event => {
          if (event.pointerType === 'mouse' && !other.disabled) controller.mouseEnter(media);
        } : undefined}
        onPointerLeave={media ? event => {
          if (event.pointerType === 'mouse') controller.mouseLeave(media);
        } : undefined}
        onPointerCancel={event => {
          touchPressHandlers.onPointerCancel(event);
          cancelGesture();
        }}
        {...other}
      >
        <div className={tileShapeClassName} style={tileShapeStyles} />
        {folder && (
          <svg
            className="Tile__folderBadge"
            viewBox="0 0 16 16"
            aria-hidden="true"
            focusable="false"
          >
            <path
              fill="#3D5A52"
              d="M1.5 3.5A1.5 1.5 0 0 1 3 2h3.3c.4 0 .8.2 1.1.5L8.4 3.7H13A1.5 1.5 0 0 1 14.5 5.2v7.3A1.5 1.5 0 0 1 13 14H3a1.5 1.5 0 0 1-1.5-1.5v-9Z"
            />
          </svg>
        )}
        {player && tileId ? (
          <AnimatedTileContext.Provider value={playback}>{children}</AnimatedTileContext.Provider>
        ) : children}
      </button>
    </Scannable>
  );
};

Tile.propTypes = propTypes;
Tile.defaultProps = defaultProps;

export default Tile;
