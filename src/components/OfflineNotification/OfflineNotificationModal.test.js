import React from 'react';
import { mount } from 'enzyme';
import { IntlProvider, addLocaleData } from 'react-intl';
import zhLocaleData from 'react-intl/locale-data/zh';
import { OfflineNotificationModal } from './OfflineNotificationModal';
import zhCN from '../../translations/zh-CN.json';

jest.unmock('react-intl');
addLocaleData(zhLocaleData);

describe('OfflineNotificationModal', () => {
  test('renders localized Chinese title and button with valid aria-labelledby when a logged-in user goes offline', () => {
    function Harness({ isConnected }) {
      return (
        <IntlProvider locale="zh-CN" messages={zhCN}>
          <OfflineNotificationModal isConnected={isConnected} isLoggedIn />
        </IntlProvider>
      );
    }

    const wrapper = mount(<Harness isConnected />);
    try {
      expect(wrapper.find('ForwardRef(Dialog)').prop('open')).toBe(false);

      wrapper.setProps({ isConnected: false });
      wrapper.update();

      const dialog = wrapper.find('ForwardRef(Dialog)');
      expect(dialog.prop('open')).toBe(true);
      expect(dialog.prop('aria-labelledby')).toBe(
        'offline-notification-dialog'
      );
      const heading = dialog.find('#offline-notification-dialog').first();
      expect(heading.exists()).toBe(true);
      expect(heading.text()).toBe('当前已离线');
      expect(dialog.text()).toContain(
        '离线期间的本机沟通与修改会保存在当前设备'
      );
      expect(dialog.text()).toContain('知道了');
      expect(dialog.text()).not.toContain("You're Offline");
      expect(dialog.text()).not.toContain('Got it');

      dialog
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '知道了')
        .first()
        .simulate('click');
      wrapper.update();
      expect(wrapper.find('ForwardRef(Dialog)').prop('open')).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });
});
