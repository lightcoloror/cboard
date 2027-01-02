import React, { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { connect } from 'react-redux';
import { browserNetworkStatusPort } from '../../common/communicationSupport/browserNetworkStatus';
import { COMMUNICATION_NETWORK_AVAILABILITY } from '../../common/communicationSupport/networkStatus';
import { SYNC_STATUS } from '../Board/Board.constants';
import { isLogged } from '../App/App.selectors';

export function countPendingSyncBoards(state) {
  if (!state || !isLogged(state)) return 0;
  const syncMeta = state.board && state.board.syncMeta;
  if (!syncMeta || typeof syncMeta !== 'object') return 0;
  let count = 0;
  for (const meta of Object.values(syncMeta)) {
    if (meta && meta.status === SYNC_STATUS.PENDING) {
      count += 1;
    }
  }
  return count;
}

export function OfflineStatusBanner({
  pendingSyncCount = 0,
  networkPort = browserNetworkStatusPort,
  demoMode = false
}) {
  const [networkStatus, setNetworkStatus] = useState(() =>
    networkPort
      ? networkPort.getCurrent()
      : { availability: COMMUNICATION_NETWORK_AVAILABILITY.online }
  );

  useEffect(() => {
    if (!networkPort) return undefined;
    setNetworkStatus(networkPort.getCurrent());
    return networkPort.subscribe(next => {
      setNetworkStatus(next);
    });
  }, [networkPort]);

  const availability = networkStatus?.availability;
  const isOffline =
    availability === COMMUNICATION_NETWORK_AVAILABILITY.offline ||
    networkStatus?.isConnected === false;
  const isWeak =
    !isOffline &&
    (availability === COMMUNICATION_NETWORK_AVAILABILITY.weak ||
      Boolean(networkStatus?.isWeak));
  const pending = !demoMode && Number.isFinite(pendingSyncCount) && pendingSyncCount > 0
    ? pendingSyncCount
    : 0;

  if (!isOffline && !isWeak && pending === 0) {
    return null;
  }

  let stateKey = 'syncing';
  let message = `已恢复联网，待同步 ${pending} 项本地更改`;
  if (isOffline) {
    stateKey = 'offline';
    message = pending
      ? `当前离线：本地沟通与急救可正常使用，联网后自动同步（待同步 ${pending} 项）`
      : '当前离线：本地沟通与急救可正常使用，联网后自动同步';
  } else if (isWeak) {
    stateKey = 'weak';
    message = pending
      ? `当前网络较弱：本地沟通与急救可正常使用（待同步 ${pending} 项）`
      : '当前网络较弱：本地沟通与急救可正常使用';
  }

  return (
    <div
      className={`App__networkBanner App__networkBanner--${stateKey}`}
      role="status"
      aria-live="polite"
      data-testid="offline-status-banner"
      data-network-state={stateKey}
    >
      <span className="App__networkBannerDot" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

OfflineStatusBanner.propTypes = {
  pendingSyncCount: PropTypes.number,
  networkPort: PropTypes.shape({
    getCurrent: PropTypes.func.isRequired,
    subscribe: PropTypes.func.isRequired
  }),
  demoMode: PropTypes.bool
};

const mapStateToProps = (state, ownProps) => ({
  pendingSyncCount:
    typeof ownProps.pendingSyncCount === 'number'
      ? ownProps.pendingSyncCount
      : countPendingSyncBoards(state)
});

export default connect(mapStateToProps)(OfflineStatusBanner);
