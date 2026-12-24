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

export default function BoardMotionDialog({ className, ...props }) {
  return (
    <Dialog
      {...props}
      className={classNames('BoardMotionDialog', className)}
      {...instantBoardDialog}
    />
  );
}

BoardMotionDialog.propTypes = {
  className: PropTypes.string
};

BoardMotionDialog.defaultProps = {
  className: undefined
};
