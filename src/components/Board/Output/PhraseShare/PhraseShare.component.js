import React, { useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import { FormattedMessage } from 'react-intl';
import CopyIcon from '@material-ui/icons/FilterNone';
import ShareIcon from '@material-ui/icons/Share';
import CloseIcon from '@material-ui/icons/Close';
import ShareButton from '../SymbolOutput/ShareButton';
import IconButton from '../../../UI/IconButton';
import Button from '@material-ui/core/Button';
import messages from './PhraseShare.messages';

import './PhraseShare.css';
import PremiumFeature from '../../../PremiumFeature';

const PhraseShare = ({
  label,
  phrase,
  intl,
  open,
  fullScreen,
  onShareClick,
  onShareClose,
  onCopyPhrase,
  style,
  hidden,
  increaseOutputButtons
}) => {
  const [shareFailed, setShareFailed] = useState(false);

  function closeDialog() {
    setShareFailed(false);
    onShareClose();
  }

  async function sharePhrase() {
    setShareFailed(false);
    try {
      await navigator.share({ text: phrase });
      closeDialog();
    } catch (error) {
      if (error.name !== 'AbortError') setShareFailed(true);
    }
  }

  return (
    <React.Fragment>
      <ShareButton
        label={label}
        color="inherit"
        onClick={onShareClick}
        style={style}
        hidden={hidden}
        className={
          increaseOutputButtons ? 'Output__button__lg' : 'Output__button__sm'
        }
      />
      <Dialog
        open={open}
        onClose={closeDialog}
        fullScreen={fullScreen}
        className="SharePhraseDialog__container"
      >
        <DialogTitle className="SharePhraseDialog__title">
          <FormattedMessage {...messages.title} />

          <IconButton
            label={intl.formatMessage(messages.close)}
            onClick={closeDialog}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent className="SharePhraseDialog__content">
          <PremiumFeature>
            <div className="SharePhraseDialog__actions">
              <Button onClick={onCopyPhrase} color="primary" startIcon={<CopyIcon />}>
                <FormattedMessage {...messages.copyLink} />
              </Button>
              {typeof navigator.share === 'function' && (
                <Button onClick={sharePhrase} color="primary" startIcon={<ShareIcon />}>
                  <FormattedMessage {...messages.systemShare} />
                </Button>
              )}
            </div>
            {shareFailed && <p role="status"><FormattedMessage {...messages.shareFailed} /></p>}
          </PremiumFeature>
        </DialogContent>
      </Dialog>
    </React.Fragment>
  );
};

PhraseShare.defaultProps = {
  open: false,
  disabled: false,
  onShareClose: () => {},
  onCopyPhrase: () => {}
};

PhraseShare.propTypes = {
  open: PropTypes.bool,
  phrase: PropTypes.string.isRequired,
  onShareClose: PropTypes.func,
  onShareClick: PropTypes.func.isRequired,
  onCopyPhrase: PropTypes.func
};

export default PhraseShare;
