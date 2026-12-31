import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import Dialog from '@material-ui/core/Dialog';
import Alert from '@material-ui/lab/Alert';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import { FormattedMessage } from 'react-intl';
import CopyIcon from '@material-ui/icons/FilterNone';
import CloseIcon from '@material-ui/icons/Close';
import ShareIcon from '@material-ui/icons/Share';
import IconButton from '../../UI/IconButton';
import Button from '@material-ui/core/Button';
import withMobileDialog from '@material-ui/core/withMobileDialog';
import messages from './BoardShare.messages';

import './BoardShare.css';
import PremiumFeature from '../../PremiumFeature';

export const BoardShare = ({
  label,
  url,
  intl,
  disabled,
  open,
  isOwnBoard,
  isPublic,
  isLogged,
  fullScreen,
  hideTrigger,
  onShareClick,
  visibleLabel,
  onShareClose,
  publishBoard,
  onCopyLink,
  onNativeShare
}) => {
  const handleNativeShare = async () => {
    if (typeof onNativeShare === 'function') {
      await onNativeShare(url);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: intl.formatMessage(messages.subject),
          text: intl.formatMessage(messages.body, { url }),
          url
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    if (typeof onCopyLink === 'function') {
      await onCopyLink();
    }
  };

  const canNativeShare =
    typeof onNativeShare === 'function' ||
    (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  return (
    <React.Fragment>
      {!hideTrigger && (
        <IconButton
          label={label}
          disabled={disabled || open}
          visibleLabel={visibleLabel}
          onClick={onShareClick}
        >
          <ShareIcon />
        </IconButton>
      )}

      <Dialog
        open={open}
        onClose={onShareClose}
        fullScreen={fullScreen}
        className="ShareDialog__container"
      >
        <DialogTitle className="ShareDialog__title">
          <FormattedMessage {...messages.title} />

          <IconButton
            label={intl.formatMessage(messages.close)}
            onClick={onShareClose}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent className="ShareDialog__content">
          <div className="ShareDialog__content__publish">
            {isLogged ? (
              <PremiumFeature>
                <Button
                  color="primary"
                  variant={isPublic ? 'outlined' : 'contained'}
                  onClick={publishBoard}
                  data-testid="board-share-publish-btn"
                >
                  {!isPublic ? (
                    <FormattedMessage {...messages.publishBoard} />
                  ) : (
                    <FormattedMessage {...messages.unpublishBoard} />
                  )}
                </Button>
              </PremiumFeature>
            ) : (
              <React.Fragment>
                <Alert severity="warning">
                  <FormattedMessage {...messages.unregisteredWarning} />
                </Alert>
                <Button
                  color="primary"
                  variant="contained"
                  component={Link}
                  to="/login-signup"
                >
                  <FormattedMessage {...messages.loginSignUp} />
                </Button>
              </React.Fragment>
            )}
          </div>
          {isLogged && (
            <div className="ShareDialog__socialIcons">
              <PremiumFeature>
                <Button
                  disabled={!isPublic}
                  onClick={onCopyLink}
                  color="primary"
                  data-testid="board-share-copy-link"
                >
                  <div className="ShareDialog__socialIcons__copyAction">
                    <div>
                      <CopyIcon />
                    </div>
                    <FormattedMessage {...messages.copyLink} />
                  </div>
                </Button>
                {canNativeShare && (
                  <Button
                    disabled={!isPublic}
                    onClick={handleNativeShare}
                    color="primary"
                    data-testid="board-share-native"
                  >
                    <div className="ShareDialog__socialIcons__copyAction">
                      <div>
                        <ShareIcon />
                      </div>
                      <span>系统分享</span>
                    </div>
                  </Button>
                )}
              </PremiumFeature>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </React.Fragment>
  );
};

BoardShare.defaultProps = {
  open: false,
  disabled: false,
  hideTrigger: false,
  onShareClose: () => {},
  onCopyLink: () => {}
};

BoardShare.propTypes = {
  open: PropTypes.bool,
  intl: PropTypes.object.isRequired,
  url: PropTypes.string.isRequired,
  hideTrigger: PropTypes.bool,
  onShareClose: PropTypes.func,
  onShareClick: PropTypes.func.isRequired,
  visibleLabel: PropTypes.string,
  onCopyLink: PropTypes.func.isRequired,
  onNativeShare: PropTypes.func
};

export default withMobileDialog()(BoardShare);
