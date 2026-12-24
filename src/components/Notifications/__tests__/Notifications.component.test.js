import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import Snackbar from '@material-ui/core/Snackbar';
import Alert from '@material-ui/lab/Alert';
import OfflinePinIcon from '@material-ui/icons/OfflinePin';
import { shallowMatchSnapshot } from '../../../common/test_utils';
import Notifications from '../Notifications.component';
import { NOTIFICATION_DELAY } from '../Notifications.constants';

const COMPONENT_PROPS = {
  config: {},
  handleNotificationDismissal: () => {},
  message: 'hhh',
  open: true,
  showQueuedNotificationIfAny: () => {}
};

describe('Notifications tests', () => {
  test('default renderer', () => {
    shallowMatchSnapshot(<Notifications {...COMPONENT_PROPS} />);
  });

  test('offline readiness uses an SVG status icon and occupies layout space', () => {
    jest.useFakeTimers();
    const onClose = jest.fn();
    const wrapper = mount(
      <Notifications {...COMPONENT_PROPS} kind="offlineReady"
        handleNotificationDismissal={onClose} />
    );
    try {
      expect(wrapper.find(Snackbar)).toHaveLength(0);
      expect(wrapper.find(Alert).prop('className')).toBe('App__offlineReadyBanner');
      expect(wrapper.find(Alert).prop('role')).toBe('status');
      expect(wrapper.find(Alert).prop('icon').type).toBe(OfflinePinIcon);
      act(() => jest.advanceTimersByTime(NOTIFICATION_DELAY));
      expect(onClose).toHaveBeenCalledWith(undefined, 'timeout');
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });
});
