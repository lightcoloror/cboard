import React from 'react';
import { mount } from 'enzyme';
import Snackbar from '@material-ui/core/Snackbar';
import { IntlProvider } from 'react-intl';
import { shallowMatchSnapshot } from '../../../common/test_utils';
import Notifications from '../Notifications.component';

jest.unmock('react-intl');

const COMPONENT_PROPS = {
  config: {},
  handleNotificationDismissal: () => {},
  message: '内容已被缓存以供离线使用。',
  open: true
};
const TOP_BANNER_VAR = '--cboard-top-banner-offset';

describe('Notifications tests', () => {
  let wrapper;

  afterEach(() => {
    if (wrapper) wrapper.unmount();
    wrapper = undefined;
    jest.restoreAllMocks();
    document.documentElement.style.removeProperty(TOP_BANNER_VAR);
  });

  test('default renderer', () => {
    shallowMatchSnapshot(<Notifications {...COMPONENT_PROPS} />);
  });

  test('shows the offline notification at the top and clears its offset on unmount', () => {
    const handleNotificationDismissal = jest.fn();
    const rootStyle = document.documentElement.style;
    jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ bottom: 58 });

    wrapper = mount(
      <Notifications
        {...COMPONENT_PROPS}
        kind={undefined}
        handleNotificationDismissal={handleNotificationDismissal}
      />
    );

    expect(wrapper.find(Snackbar).prop('anchorOrigin')).toEqual({
      vertical: 'top',
      horizontal: 'center'
    });
    expect(wrapper.find('#message-id').text()).toBe(COMPONENT_PROPS.message);
    expect(rootStyle.getPropertyValue(TOP_BANNER_VAR)).toBe('58px');

    wrapper.find('button[aria-label="Close"]').simulate('click');
    expect(handleNotificationDismissal).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    wrapper = undefined;
    expect(rootStyle.getPropertyValue(TOP_BANNER_VAR)).toBe('0px');
  });

  test('shows the refresh message and action at the top and tracks its offset', () => {
    jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ bottom: 72 });

    wrapper = mount(
      <IntlProvider locale="en">
        <Notifications {...COMPONENT_PROPS} kind="refresh" />
      </IntlProvider>
    );

    expect(wrapper.find(Snackbar).prop('anchorOrigin').vertical).toBe('top');
    expect(wrapper.find('#message-id').text()).toBe(COMPONENT_PROPS.message);
    expect(wrapper.find('button').text()).toBe('Refresh page');
    expect(
      document.documentElement.style.getPropertyValue(TOP_BANNER_VAR)
    ).toBe('72px');
  });
});
