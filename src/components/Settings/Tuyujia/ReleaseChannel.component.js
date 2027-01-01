import InlineSettings from '../InlineSettings';
import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { FormattedMessage } from 'react-intl';
import Button from '@material-ui/core/Button';
import Paper from '@material-ui/core/Paper';
import FullScreenDialog from '../../UI/FullScreenDialog';
import messages from './Tuyujia.messages';
import {
  checkForServiceWorkerUpdate,
  subscribeWaitingServiceWorker
} from '../../../registerServiceWorker';
import {
  isReleaseUpdateAvailable,
  loadRuntimeReleaseChannel,
  UPDATE_STATUS_MESSAGES,
  resolveReleaseChannel
} from './releaseChannel';
import './Tuyujia.css';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

function useReleaseChannelState() {
  const initialRelease = resolveReleaseChannel();
  const [release, setRelease] = useState(initialRelease);
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    let disposed = false;
    let checking = false;
    let controller;

    const check = async () => {
      if (disposed || checking || document.hidden) return;
      checking = true;
      controller =
        typeof AbortController === 'function' ? new AbortController() : null;
      try {
        const { manifest, release: resolved } = await loadRuntimeReleaseChannel({
          signal: controller ? controller.signal : undefined,
          force: true
        });
        if (disposed) return;
        if (manifest) {
          setRelease(prev =>
            prev.channel === resolved.channel &&
            prev.alternateUrl === resolved.alternateUrl &&
            prev.commit === resolved.commit &&
            prev.source === resolved.source &&
            prev.hasRuntimeManifest === resolved.hasRuntimeManifest
              ? prev
              : resolved
          );
          if (resolved.channelMismatch) {
            setHasUpdate(false);
          } else {
            const baselineCommit = initialRelease.commit || resolved.commit;
            setHasUpdate(
              isReleaseUpdateAvailable({
                currentCommit: baselineCommit,
                currentChannel: resolved.channel,
                latestManifest: manifest
              })
            );
          }
        }
      } catch {
        // Version checks stay silent when the device is offline or the host is unavailable.
      } finally {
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
  }, [initialRelease.commit]);

  return { release, hasUpdate };
}

export default function ReleaseChannelSettings({ history, onRefresh, embedded }) {
  const { release, hasUpdate } = useReleaseChannelState();
  const { channel, alternateUrl } = release;
  const isBeta = channel === 'beta';
  const [hasWaitingUpdate, setHasWaitingUpdate] = useState(false);
  const [updateStatus, setUpdateStatus] = useState(null);
  const busy = updateStatus === 'checking' || updateStatus === 'switching';

  useEffect(() => subscribeWaitingServiceWorker(
    update => setHasWaitingUpdate(update.hasWaitingUpdate)
  ), []);

  async function handleRefresh() {
    setUpdateStatus('checking');
    try {
      const result = await onRefresh({
        onSwitching: () => setUpdateStatus('switching')
      });
      setUpdateStatus(result?.status || null);
      if (result?.status === 'up-to-date' || result?.reason === 'no-waiting-worker') {
        setHasWaitingUpdate(false);
      }
    } catch (_) {
      setUpdateStatus('error');
    }
  }

  return (
    <SettingsFrame embedded={embedded}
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
          {embedded && release.commit && <span>当前版本 {release.commit.slice(0,7)}</span>}
          {embedded && !(hasUpdate || hasWaitingUpdate) && (
            <Button color="primary" onClick={handleRefresh} disabled={busy}>检查更新</Button>
          )}
          {(hasUpdate || hasWaitingUpdate) && (
            <Button color="primary" onClick={handleRefresh} disabled={busy}>
              <FormattedMessage {...messages.releaseRefresh} />
            </Button>
          )}
          {UPDATE_STATUS_MESSAGES[updateStatus]}
        </div>
      </Paper>
    </SettingsFrame>
  );
}

ReleaseChannelSettings.propTypes = {
  history: PropTypes.shape({ replace: PropTypes.func.isRequired }).isRequired,
  onRefresh: PropTypes.func
};

ReleaseChannelSettings.defaultProps = { onRefresh: checkForServiceWorkerUpdate };

function SettingsFrame({embedded, ...props}) {
  return embedded ? <InlineSettings {...props} /> : <FullScreenDialog {...props} />;
}
