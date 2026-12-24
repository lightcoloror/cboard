import React from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import useMediaQuery from '@material-ui/core/useMediaQuery';
import classNames from 'classnames';

const transitionProps = {
  onEnter: node => node.classList.add('BoardMotionDialog__entered'),
  onExit: node => node.classList.remove('BoardMotionDialog__entered')
};

export default function BoardMotionDialog({ className, ...props }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  return (
    <Dialog
      {...props}
      className={classNames('BoardMotionDialog', className)}
      transitionDuration={reduceMotion ? 0 : 340}
      TransitionProps={transitionProps}
    />
  );
}

BoardMotionDialog.propTypes = {
  className: PropTypes.string
};

BoardMotionDialog.defaultProps = {
  className: undefined
};
