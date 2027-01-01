import React, { useRef } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import ExpressImeIcon from './ExpressImeIcons';
import { shouldIgnoreKeyEvent } from './externalInputGuard';

const SWIPE_THRESHOLD_PX = 24;

/**
 * Isomorphic 84% / 16% Asymmetric Big-Icon Switch Bar (used in L1 Zone A & L4 Zone D).
 * - Active 84% side: Big flow/category SVG icon + small auxiliary label.
 * - Inactive side shows its icon and can also show its label for the main communication modes.
 * - Supports 3-way switching: click whole bar, click 16% icon, or horizontal drag >= 24px.
 */
export default function AsymmetricModeSwitch({
  id,
  className,
  ariaLabel,
  value,
  leftOption,
  rightOption,
  showInactiveLabel,
  onChange
}) {
  const gestureRef = useRef(null);
  const swipedRef = useRef(false);
  const isRightActive = value === rightOption.key;

  function selectKey(nextKey) {
    if (nextKey && nextKey !== value) {
      onChange(nextKey);
    }
  }

  function toggle() {
    onChange(isRightActive ? leftOption.key : rightOption.key);
  }

  function handlePointerDown(event) {
    gestureRef.current = {
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId
    };
    swipedRef.current = false;
  }

  function handlePointerMove(event) {
    const g = gestureRef.current;
    if (!g) return;
    if (
      event.pointerId !== undefined &&
      g.pointerId !== undefined &&
      event.pointerId !== g.pointerId
    ) {
      return;
    }
    const dx = event.clientX - g.x;
    const dy = Math.abs(event.clientY - g.y);
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > dy) {
      swipedRef.current = true;
      gestureRef.current = null;
      selectKey(dx > 0 ? rightOption.key : leftOption.key);
    }
  }

  function handlePointerEnd() {
    gestureRef.current = null;
  }

  function handleTouchStart(event) {
    if (!event.touches || event.touches.length !== 1) return;
    gestureRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY
    };
    swipedRef.current = false;
  }

  function handleTouchMove(event) {
    const g = gestureRef.current;
    if (!g || !event.touches || event.touches.length !== 1) return;
    const dx = event.touches[0].clientX - g.x;
    const dy = Math.abs(event.touches[0].clientY - g.y);
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > dy) {
      swipedRef.current = true;
      gestureRef.current = null;
      selectKey(dx > 0 ? rightOption.key : leftOption.key);
    }
  }

  function handleClick(event) {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    const seg = event.target?.closest?.('[data-switch-key]');
    const clickedKey = seg?.getAttribute?.('data-switch-key');
    if (clickedKey && clickedKey !== value) {
      selectKey(clickedKey);
    } else {
      toggle();
    }
  }

  function handleKeyDown(event) {
    if (shouldIgnoreKeyEvent(event)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectKey(rightOption.key);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectKey(leftOption.key);
    }
  }

  function renderSegment(option, active) {
    return (
      <div
        key={option.key}
        data-switch-key={option.key}
        aria-label={option.ariaLabel || option.label}
        className={classNames(
          'ExpressImeSwitch__seg',
          option.className,
          active ? 'is-active' : 'is-inactive'
        )}
      >
        <ExpressImeIcon
          kind={active ? option.activeIcon : option.inactiveIcon}
          className="ExpressImeSwitch__icon"
        />
        {(active || showInactiveLabel) && (
          <span className="ExpressImeSwitch__label">{option.label}</span>
        )}
      </div>
    );
  }

  return (
    <div
      id={id}
      role="switch"
      tabIndex={0}
      aria-checked={isRightActive}
      aria-label={ariaLabel}
      className={classNames('ExpressImeSwitch', className)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handlePointerEnd}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {renderSegment(leftOption, !isRightActive)}
      {renderSegment(rightOption, isRightActive)}
    </div>
  );
}

const optionShape = PropTypes.shape({
  key: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  ariaLabel: PropTypes.string,
  activeIcon: PropTypes.string.isRequired,
  inactiveIcon: PropTypes.string.isRequired,
  className: PropTypes.string
});

AsymmetricModeSwitch.propTypes = {
  id: PropTypes.string,
  className: PropTypes.string,
  ariaLabel: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  leftOption: optionShape.isRequired,
  rightOption: optionShape.isRequired,
  showInactiveLabel: PropTypes.bool,
  onChange: PropTypes.func.isRequired
};

AsymmetricModeSwitch.defaultProps = {
  id: undefined,
  className: '',
  showInactiveLabel: false
};
