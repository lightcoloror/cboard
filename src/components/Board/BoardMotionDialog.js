import React from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import { Transition } from 'react-transition-group';
import classNames from 'classnames';

// Keep Dialog's focus and exit lifecycle without fading its entire surface.
export const instantBoardDialog = {
  TransitionComponent: Transition,
  transitionDuration: 0
};

// MUI v4 puts an unhandled aria-label on the presentation wrapper.
// The paper owns role="dialog" and must receive its accessible name.
export default function BoardMotionDialog({
  className, 'aria-label': label, PaperProps, ...props
}) {
  return (
    <Dialog
      {...props}
      PaperProps={label ? { ...PaperProps, 'aria-label': label } : PaperProps}
      className={classNames('BoardMotionDialog', className)}
      {...instantBoardDialog}
    />
  );
}

BoardMotionDialog.propTypes = {
  'aria-label': PropTypes.string,
  PaperProps: PropTypes.object,
  className: PropTypes.string
};

BoardMotionDialog.defaultProps = {
  className: undefined
};
