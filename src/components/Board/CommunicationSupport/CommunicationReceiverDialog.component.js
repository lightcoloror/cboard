import React from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from '../BoardMotionDialog';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import PatientVisualIcon from './PatientVisualIcons';

export default function CommunicationReceiverDialog({
  open,
  onClose,
  title,
  subtitle,
  closeLabel,
  inline,
  children
}) {
  if (inline) return <div hidden={!open}>{children}</div>;
  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={open}
      onClose={onClose}
      aria-labelledby="communication-receiver-title"
    >
      <DialogTitle id="communication-receiver-title">
        <div className="CommunicationSupportPanel__receiverHeader">
          <Button
            color="primary"
            variant="contained"
            onClick={onClose}
            startIcon={<PatientVisualIcon kind="back" size={18} />}
            style={{ minWidth: 48, minHeight: 48 }}
          >
            {closeLabel}
          </Button>
          <div>
            <strong>{title}</strong>
            <p className="CommunicationSupportPanel__receiverSubtitle">
              {subtitle}
            </p>
          </div>
        </div>
      </DialogTitle>
      <DialogContent className="CommunicationSupportPanel__receiverScreen">
        {children}
      </DialogContent>
    </Dialog>
  );
}

CommunicationReceiverDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string.isRequired,
  subtitle: PropTypes.string.isRequired,
  closeLabel: PropTypes.string.isRequired,
  children: PropTypes.node,
  inline: PropTypes.bool
};

CommunicationReceiverDialog.defaultProps = {
  open: false,
  inline: false,
  children: null
};
