import React from 'react';
import PropTypes from 'prop-types';
import Fade from '@material-ui/core/Fade';
import Dialog from '@material-ui/core/Dialog';
import { Transition } from 'react-transition-group';
import classNames from 'classnames';

export const BOARD_DIALOG_TRANSITION_MS = 200;

export function prefersReducedMotion() {
  return Boolean(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function getBoardDialogTransitionDuration() {
  return prefersReducedMotion() ? 0 : BOARD_DIALOG_TRANSITION_MS;
}

export const SmoothBoardTransition = React.forwardRef(function SmoothBoardTransition(
  {
    children,
    in: inProp,
    timeout,
    onEnter,
    onEntering,
    onEntered,
    onExit,
    onExiting,
    onExited,
    ...rest
  },
  ref
) {
  const effectiveTimeout = prefersReducedMotion()
    ? 0
    : timeout !== undefined
    ? timeout
    : BOARD_DIALOG_TRANSITION_MS;

  return (
    <Transition
      in={inProp}
      timeout={effectiveTimeout}
      appear
      onEnter={(node, isAppearing) => {
        if (node && !prefersReducedMotion()) {
          void node.offsetHeight;
        }
        if (typeof onEnter === 'function') onEnter(node, isAppearing);
      }}
      onEntering={onEntering}
      onEntered={onEntered}
      onExit={onExit}
      onExiting={onExiting}
      onExited={onExited}
      {...rest}
    >
      {(state, childProps) =>
        React.isValidElement(children)
          ? React.cloneElement(children, {
              ref,
              'data-motion-state': state,
              className: classNames(
                children.props.className,
                'BoardMotionSurface',
                `BoardMotionSurface--${state}`
              ),
              ...childProps
            })
          : children
      }
    </Transition>
  );
});

// Unified 200ms opacity + transform dialog lifecycle (respects prefers-reduced-motion).
export const smoothBoardDialog = {
  TransitionComponent: Fade,
  get transitionDuration() { return getBoardDialogTransitionDuration(); }
};

// Backwards-compatible alias used across Board & CommunicationSupport dialogs.
export const instantBoardDialog = smoothBoardDialog;

// MUI v4 puts an unhandled aria-label on the presentation wrapper.
// The paper owns role="dialog" and must receive its accessible name.
export default function BoardMotionDialog({
  className,
  'aria-label': label,
  PaperProps,
  transitionDuration,
  TransitionComponent = Fade,
  ...props
}) {
  const duration =
    transitionDuration !== undefined
      ? prefersReducedMotion()
        ? 0
        : transitionDuration
      : getBoardDialogTransitionDuration();

  return (
    <Dialog
      {...props}
      PaperProps={label ? { ...PaperProps, 'aria-label': label } : PaperProps}
      className={classNames('BoardMotionDialog', className)}
      TransitionComponent={TransitionComponent}
      transitionDuration={duration}
    />
  );
}

BoardMotionDialog.propTypes = {
  'aria-label': PropTypes.string,
  PaperProps: PropTypes.object,
  TransitionComponent: PropTypes.elementType,
  className: PropTypes.string,
  transitionDuration: PropTypes.oneOfType([
    PropTypes.number,
    PropTypes.shape({
      enter: PropTypes.number,
      exit: PropTypes.number
    })
  ])
};

BoardMotionDialog.defaultProps = {
  className: undefined,
  transitionDuration: undefined
};
