import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import Button from '@material-ui/core/Button';
import Paper from '@material-ui/core/Paper';
import FullScreenDialog from '../../UI/FullScreenDialog';
import messages from './Tuyujia.messages';
import {
  getReleaseChannel,
  isReleaseCommit,
  refreshRelease
} from './releaseChannel';
import './Tuyujia.css';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

function useReleaseUpdate(channel, commit) {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(
    () => {
      if (!isReleaseCommit(commit)) return undefined;
      let disposed = false;
      let checking = false;
      let controller;

      const check = async () => {
        if (disposed || checking || document.hidden) return;
        checking = true;
        controller =
          typeof AbortController === 'function' ? new AbortController() : null;
        const timeout = controller
          ? setTimeout(() => controller.abort(), 10000)
          : null;
        try {
          const response = await fetch('/version.json', {
            cache: 'no-store',
            redirect: 'error',
            ...(controller ? { signal: controller.signal } : {})
          });
          if (!response.ok) return;
          const latest = await response.json();
          if (
            !disposed &&
            latest?.channel === channel &&
            isReleaseCommit(latest.commit)
          ) {
            setHasUpdate(latest.commit.toLowerCase() !== commit.toLowerCase());
          }
        } catch {
          // Version checks stay silent when the device is offline or the host is unavailable.
        } finally {
          clearTimeout(timeout);
          checking = false;
        }
      };

      check();
      const interval = setInterval(check, CHECK_INTERVAL_MS);
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
      return () => {
        disposed = true;
        clearInterval(interval);
        controller?.abort();
        document.removeEventListener('visibilitychange', check);
        window.removeEventListener('online', check);
      };
    },
    [channel, commit]
  );

  return hasUpdate;
}

export default function ReleaseChannelSettings({ history, onRefresh }) {
  const { channel, alternateUrl, commit } = getReleaseChannel();
  const isBeta = channel === 'beta';
  const hasUpdate = useReleaseUpdate(channel, commit);

  return (
    <FullScreenDialog
      open
      title={<FormattedMessage {...messages.releaseTitle} />}
      onClose={() => history.replace('/settings')}
    >
      <Paper className="TuyujiaSettings">
        <div className="TuyujiaSettings__channel">
          <FormattedMessage
            {...(isBeta ? messages.betaChannel : messages.stableChannel)}
          />
        </div>
        {alternateUrl && (
          <>
            <p className="TuyujiaSettings__summary">
              <FormattedMessage {...messages.releaseLocalData} />
            </p>
            <Button href={alternateUrl} variant="outlined">
              <FormattedMessage
                {...(isBeta ? messages.switchToStable : messages.switchToBeta)}
              />
            </Button>
          </>
        )}
        <div className="TuyujiaSettings__releaseUpdate" aria-live="polite">
          {hasUpdate && (
            <Button color="primary" onClick={onRefresh}>
              <FormattedMessage {...messages.releaseRefresh} />
            </Button>
          )}
        </div>
      </Paper>
    </FullScreenDialog>
  );
}

ReleaseChannelSettings.propTypes = {
  history: PropTypes.shape({ replace: PropTypes.func.isRequired }).isRequired,
  onRefresh: PropTypes.func
};

ReleaseChannelSettings.defaultProps = { onRefresh: refreshRelease };
