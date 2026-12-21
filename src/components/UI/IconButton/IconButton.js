import React, { Fragment } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Tooltip from '@material-ui/core/Tooltip';
import MUIIconButton from '@material-ui/core/IconButton';

const propTypes = {
  /**
   *
   */
  children: PropTypes.node.isRequired,
  /**
   *
   */
  component: PropTypes.oneOfType([
    PropTypes.func,
    PropTypes.object,
    PropTypes.string
  ]),
  /**
   *
   */
  disabled: PropTypes.bool,
  /**
   *
   */
  label: PropTypes.string.isRequired,
  visibleLabel: PropTypes.string,
  className: PropTypes.string,
  id: PropTypes.string,
  /**
   *
   */
  onClick: PropTypes.func,
  /**
   *
   */
  to: PropTypes.string
};

function IconButton({ children, component, to, label, visibleLabel, disabled, onClick, className, id }) {
  const child = React.Children.only(children);

  const iconButtonProps = {
    id,
    className,
    component,
    disabled,
    onClick,
    to,
    'aria-label': label,
    color: 'inherit'
  };

  if (visibleLabel) {
    return (
      <Button
        {...iconButtonProps}
        className={['IconButton--withLabel', className].filter(Boolean).join(' ')}
        aria-label={visibleLabel}
        {...(to ? { role: 'link' } : {})}
        startIcon={child}
      >
        <span>{visibleLabel}</span>
      </Button>
    );
  }

  const disableIconButtondStyle = {
    color: 'rgba(255, 255, 255, 0.26)'
  };

  return (
    <Fragment>
      {disabled ? (
        <MUIIconButton {...iconButtonProps} style={disableIconButtondStyle}>
          {child}
        </MUIIconButton>
      ) : (
        <Tooltip placement="bottom" title={label}>
          <MUIIconButton {...iconButtonProps}>{child}</MUIIconButton>
        </Tooltip>
      )}
    </Fragment>
  );
}

IconButton.propTypes = propTypes;

export default IconButton;
