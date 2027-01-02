import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  OfflineStatusBanner,
  countPendingSyncBoards
} from './OfflineStatusBanner.component';
import { createBrowserNetworkStatusPort } from '../../common/communicationSupport/browserNetworkStatus';
import { SYNC_STATUS } from '../Board/Board.constants';

function createFakeNetworkTarget({ onLine = true, effectiveType = '4g' } = {}) {
  const target = new EventTarget();
  const connection = new EventTarget();
  connection.effectiveType = effectiveType;
  target.navigator = {
    onLine,
    connection
  };
  return { target, connection };
}

describe('Wave A #4: OfflineStatusBanner online/offline/weak/pending-sync', () => {
  test('shows offline prompt on offline event and auto-collapses when back online', () => {
    const { target } = createFakeNetworkTarget({ onLine: true });
    const port = createBrowserNetworkStatusPort(target);

    const wrapper = mount(<OfflineStatusBanner networkPort={port} pendingSyncCount={0} />);
    expect(wrapper.find('[data-testid="offline-status-banner"]').exists()).toBe(false);

    // Go offline
    act(() => {
      target.navigator.onLine = false;
      target.dispatchEvent(new Event('offline'));
    });
    wrapper.update();

    const banner = wrapper.find('[data-testid="offline-status-banner"]');
    expect(banner.exists()).toBe(true);
    expect(banner.prop('data-network-state')).toBe('offline');
    expect(banner.text()).toContain(
      '当前离线：本地沟通与急救可正常使用，联网后自动同步'
    );

    // Back online -> automatically collapses
    act(() => {
      target.navigator.onLine = true;
      target.dispatchEvent(new Event('online'));
    });
    wrapper.update();
    expect(wrapper.find('[data-testid="offline-status-banner"]').exists()).toBe(false);

    wrapper.unmount();
  });

  test('reflects pending sync count when offline or recovering online, and shows weak network state', () => {
    const { target, connection } = createFakeNetworkTarget({
      onLine: false,
      effectiveType: '4g'
    });
    const port = createBrowserNetworkStatusPort(target);

    const wrapper = mount(<OfflineStatusBanner networkPort={port} pendingSyncCount={2} />);
    expect(wrapper.find('[data-testid="offline-status-banner"]').text()).toContain(
      '当前离线：本地沟通与急救可正常使用，联网后自动同步（待同步 2 项）'
    );

    // Online with weak connection
    act(() => {
      target.navigator.onLine = true;
      connection.effectiveType = '2g';
      target.dispatchEvent(new Event('online'));
    });
    wrapper.update();
    expect(
      wrapper.find('[data-testid="offline-status-banner"]').prop('data-network-state')
    ).toBe('weak');
    expect(wrapper.find('[data-testid="offline-status-banner"]').text()).toContain(
      '当前网络较弱：本地沟通与急救可正常使用（待同步 2 项）'
    );

    // Good connection with pending items
    act(() => {
      connection.effectiveType = '4g';
      connection.dispatchEvent(new Event('change'));
    });
    wrapper.update();
    expect(
      wrapper.find('[data-testid="offline-status-banner"]').prop('data-network-state')
    ).toBe('syncing');
    expect(wrapper.find('[data-testid="offline-status-banner"]').text()).toContain(
      '待同步 2 项'
    );

    // Sync finished -> collapses
    wrapper.setProps({ pendingSyncCount: 0 });
    wrapper.update();
    expect(wrapper.find('[data-testid="offline-status-banner"]').exists()).toBe(false);

    wrapper.unmount();
  });

  test('countPendingSyncBoards counts pending boards only for logged-in users', () => {
    const syncMeta = {
      b1: { status: SYNC_STATUS.PENDING },
      b2: { status: SYNC_STATUS.SYNCED },
      b3: { status: SYNC_STATUS.PENDING, isDeleted: true }
    };
    expect(
      countPendingSyncBoards({
        app: { userData: {} },
        board: { syncMeta }
      })
    ).toBe(0);
    expect(
      countPendingSyncBoards({
        app: { userData: { email: 'care@example.test', id: 'u1' } },
        board: { syncMeta }
      })
    ).toBe(2);
  });
});
