import React, { useRef } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { Scannable } from 'react-scannable';

import { touchPressHandlers } from '../touchPressHandlers';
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
    ...other
  } = props;

  const touchStart = useRef(null);

  function trackTouch(event) {
    touchStart.current = event.touches.length === 1 ? event.touches[0] : null;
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
    const tap = isTap(touch);
    cancelTouch();
    if (tap && onClick && !button.disabled && event.cancelable &&
        button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) {
      // Use the same activation path as keyboard/scanning, suppressing a second compatibility click.
      event.preventDefault();
      button.click();
    }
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
        onClick={onClick}
        data-board-touch-release={touchRelease ? '' : undefined}
        onContextMenu={touchRelease ? event => event.preventDefault() : undefined}
        onTouchStart={touchRelease ? undefined : trackTouch}
        onTouchMove={event => {
          if (event.touches.length !== 1 || !isTap(event.touches[0])) cancelTouch();
        }}
        onTouchCancel={cancelTouch}
        onTouchEnd={touchRelease ? undefined : activateTouch}
        onPointerCancel={event => {
          touchPressHandlers.onPointerCancel(event);
          cancelTouch();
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
        {children}
      </button>
    </Scannable>
  );
};

Tile.propTypes = propTypes;
Tile.defaultProps = defaultProps;

export default Tile;
