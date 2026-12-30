import React from 'react';
import PropTypes from 'prop-types';
import PrintBoardIcon from '@material-ui/icons/Print';

import IconButton from '../IconButton';

const PrintBoardButton = ({ label, disabled, onClick, visibleLabel }) => (
  <IconButton visibleLabel={visibleLabel} label={label} disabled={disabled} onClick={onClick}>
    <PrintBoardIcon />
  </IconButton>
);

PrintBoardButton.propTypes = {
  label: PropTypes.string,
  visibleLabel: PropTypes.string,
  onClick: PropTypes.func,
  disabled: PropTypes.bool
};

export default PrintBoardButton;
