import React, { useRef } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import CommunicationNetworkStatusNotice from './CommunicationNetworkStatusNotice.component';

export default function CommunicationWorkspaceDrawer({
  open, onClose, title, panelClass, returnFocusRef, children
}) {
  const scrollRef = useRef(null);
  function resetScroll() {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }

  function restoreFocus() {
    const trigger = returnFocusRef.current;
    returnFocusRef.current = null;
    trigger?.focus?.({ preventScroll: true });
  }

  return (
    <Dialog
      fullScreen
      keepMounted
      open={open}
      onClose={onClose}
      scroll="paper"
      TransitionProps={{ onEnter: resetScroll, onExited: restoreFocus }}
      classes={{ paper: 'CommunicationSupportPanel__workspacePaper' }}
      aria-labelledby="communication-workspace-title"
    >
      <DialogTitle className="CommunicationSupportPanel__drawerTitle" disableTypography>
        <div className="CommunicationSupportPanel__receiverHeader">
          <Button color="primary" variant="contained" onClick={onClose} style={{ minHeight: 44, minWidth: 44 }}>
            返回图卡
          </Button>
          <strong id="communication-workspace-title">{title}</strong>
        </div>
        {open && <CommunicationNetworkStatusNotice />}
      </DialogTitle>
      <DialogContent ref={scrollRef} className="CommunicationSupportPanel__drawerScroll">
        <div className={panelClass}>{children}</div>
      </DialogContent>
    </Dialog>
  );
}

CommunicationWorkspaceDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  title: PropTypes.string.isRequired,
  panelClass: PropTypes.string.isRequired,
  returnFocusRef: PropTypes.shape({ current: PropTypes.object }).isRequired,
  children: PropTypes.node.isRequired
};
