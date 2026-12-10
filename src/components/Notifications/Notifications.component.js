import React, { useCallback, useLayoutEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import Snackbar from '@material-ui/core/Snackbar';
import Alert from '@material-ui/lab/Alert';
import Button from '@material-ui/core/Button';
import { NOTIFICATION_DELAY } from './Notifications.constants';
import { FormattedMessage } from 'react-intl';
import messages from './Notifications.messages';
import { Link } from 'react-router-dom';

const propTypes = {
  config: PropTypes.object.isRequired,
  handleNotificationDismissal: PropTypes.func.isRequired,
  message: PropTypes.string.isRequired,
  open: PropTypes.bool.isRequired,
  kind: PropTypes.string
};

const TOP_BANNER_VAR = '--cboard-top-banner-offset';
const LOCAL_SPEECH_BANNER_DURATION = 4000;
const TOP_BANNER_SNACKBAR_STYLE = {
  top: 0,
  left: 0,
  right: 0,
  transform: 'none',
  maxWidth: 'none',
  width: '100%',
  padding: 0
};

function onRefreshPage() {
  window.location.reload(true);
}

function setTopBannerOffset(px) {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.style.setProperty(TOP_BANNER_VAR, px);
  }
}

const Notifications = ({
  config,
  handleNotificationDismissal,
  message,
  open,
  kind
}) => {
  const bannerRef = useRef(null);
  const snackbarRef = useRef(null);
  const syncTopBannerOffset = useCallback(
    () => {
      if (!open) {
        setTopBannerOffset('0px');
        return;
      }
      const snackEl = snackbarRef.current;
      const alertEl = bannerRef.current;
      const snackBottom =
        snackEl && typeof snackEl.getBoundingClientRect === 'function'
          ? snackEl.getBoundingClientRect().bottom
          : 0;
      const alertBottom =
        alertEl && typeof alertEl.getBoundingClientRect === 'function'
          ? alertEl.getBoundingClientRect().bottom
          : 0;
      // Prefer layout offsetHeight and viewport bottom so CSS Transition scale() never under-reports wrapped height.
      const measured = Math.ceil(
        Math.max(
          (snackEl && snackEl.offsetHeight) || 0,
          (alertEl && alertEl.offsetHeight) || 0,
          snackBottom,
          alertBottom
        )
      );
      setTopBannerOffset(`${measured > 0 ? measured : 44}px`);
    },
    [open]
  );

  useLayoutEffect(
    () => {
      syncTopBannerOffset();
      if (!open || typeof window === 'undefined') {
        return () => setTopBannerOffset('0px');
      }
      const rafId =
        typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(syncTopBannerOffset)
          : null;
      const timerId = window.setTimeout(syncTopBannerOffset, 50);
      let resizeObserver = null;
      if (typeof window.ResizeObserver === 'function') {
        resizeObserver = new window.ResizeObserver(syncTopBannerOffset);
        if (snackbarRef.current) resizeObserver.observe(snackbarRef.current);
        if (bannerRef.current) resizeObserver.observe(bannerRef.current);
      }
      window.addEventListener('resize', syncTopBannerOffset);
      return () => {
        if (
          rafId !== null &&
          typeof window.cancelAnimationFrame === 'function'
        ) {
          window.cancelAnimationFrame(rafId);
        }
        window.clearTimeout(timerId);
        if (resizeObserver) resizeObserver.disconnect();
        window.removeEventListener('resize', syncTopBannerOffset);
        setTopBannerOffset('0px');
      };
    },
    [open, kind, message, syncTopBannerOffset]
  );

  const childrenDependKind = kind => {
    if (!kind)
      return (
        <Alert
          ref={bannerRef}
          variant="filled"
          severity="info"
          onClose={handleNotificationDismissal}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            borderRadius: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <span id="message-id">{message}</span>
        </Alert>
      );
    if (kind === 'refresh')
      return (
        <Alert
          ref={bannerRef}
          elevation={6}
          variant="filled"
          onClose={handleNotificationDismissal}
          severity="info"
          style={{
            width: '100%',
            boxSizing: 'border-box',
            borderRadius: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          action={
            <Button variant="outlined" onClick={onRefreshPage}>
              <FormattedMessage {...messages.refreshPage} />
            </Button>
          }
        >
          <span id="message-id">{message}</span>
        </Alert>
      );
    if (kind === 'localSpeechUnavailable') {
      return (
        <Alert
          ref={bannerRef}
          variant="filled"
          severity="info"
          onClose={handleNotificationDismissal}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            borderRadius: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <FormattedMessage {...messages.localSpeechUnavailableAlert} />
        </Alert>
      );
    }
    if (kind === 'cloudSpeakError' || kind === 'cloudVoiceIsSeted') {
      const isCloudError = !!(kind === 'cloudSpeakError');
      return (
        <Alert
          ref={bannerRef}
          variant="filled"
          severity={isCloudError ? 'error' : 'info'}
          onClose={handleNotificationDismissal}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            borderRadius: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          action={
            isCloudError ? (
              <Button
                size="small"
                variant="outlined"
                style={{
                  color: 'white',
                  borderColor: 'white',
                  textAlign: 'center'
                }}
                component={Link}
                to="/settings/speech"
              >
                <FormattedMessage {...messages.changeVoiceOnError} />
              </Button>
            ) : null
          }
        >
          {isCloudError ? (
            <FormattedMessage {...messages.cloudSpeakErrorAlert} />
          ) : (
            <FormattedMessage {...messages.cloudVoiceIsSetedAlert} />
          )}
        </Alert>
      );
    }
  };

  const autoHideDuration =
    kind === 'localSpeechUnavailable'
      ? LOCAL_SPEECH_BANNER_DURATION
      : NOTIFICATION_DELAY;

  return (
    <Snackbar
      ref={snackbarRef}
      {...config}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      style={{
        ...(config && config.style ? config.style : {}),
        ...TOP_BANNER_SNACKBAR_STYLE
      }}
      TransitionProps={{
        ...(config && config.TransitionProps ? config.TransitionProps : {}),
        onEnter: syncTopBannerOffset,
        onEntering: syncTopBannerOffset,
        onEntered: syncTopBannerOffset,
        onExited: () => setTopBannerOffset('0px')
      }}
      open={open}
      ContentProps={{
        variant: 'elevation',
        'aria-describedby': 'message-id'
      }}
      message={<span id="message-id">{message}</span>}
      autoHideDuration={autoHideDuration}
      onClose={handleNotificationDismissal}
    >
      {childrenDependKind(kind)}
    </Snackbar>
  );
};

Notifications.propTypes = propTypes;

export default Notifications;
