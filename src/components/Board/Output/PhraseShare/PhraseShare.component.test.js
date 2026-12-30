import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import { Scanner } from 'react-scannable';
import PhraseShare from './PhraseShare.component';

const mockStore = configureMockStore([]);

describe('PhraseShare guest unauthenticated sharing without subscription gate', () => {
  let wrapper = null;
  let originalShare;
  let originalClipboard;
  let originalFetch;

  beforeEach(() => {
    originalShare = navigator.share;
    originalClipboard = navigator.clipboard;
    originalFetch = global.fetch;
  });

  afterEach(() => {
    if (wrapper) {
      wrapper.unmount();
      wrapper = null;
    }
    Object.defineProperty(navigator, 'share', {
      value: originalShare,
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      configurable: true,
      writable: true
    });
    global.fetch = originalFetch;
  });

  test('shares directly for unsubscribed guest without triggering premium or login modal', async () => {
    const shareSpy = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });

    const store = mockStore({
      app: {
        userData: {},
        isConnected: false
      },
      subscription: {
        isSubscribed: false,
        isOnTrialPeriod: false,
        isInFreeCountry: false,
        showPremiumRequiredModal: false
      }
    });

    wrapper = mount(
      <Provider store={store}>
        <Scanner active={false}>
          <PhraseShare label="分享短句" phrase="我想喝温水" />
        </Scanner>
      </Provider>
    );

    const btn = wrapper.find('button[aria-label="分享短句"]');
    expect(btn).toHaveLength(1);

    await act(async () => {
      await btn.prop('onClick')();
    });
    wrapper.update();

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith({ text: '我想喝温水' });
    expect(store.getActions()).toEqual([]);
    expect(wrapper.find('.SharePhraseDialog__container')).toHaveLength(0);
    expect(wrapper.find('[role="status"]').text()).toBe('已打开系统分享。');
  });

  test('contains zero overseas social links, zero external brand URLs, and zero cloud requests', async () => {
    const shareSpy = jest.fn().mockResolvedValue(undefined);
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy;
    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });

    const store = mockStore({
      app: { userData: {} },
      subscription: {
        isSubscribed: false,
        isOnTrialPeriod: false,
        isInFreeCountry: false
      }
    });

    wrapper = mount(
      <Provider store={store}>
        <Scanner active={false}>
          <PhraseShare label="分享短句" phrase="我想翻身" />
        </Scanner>
      </Provider>
    );

    await act(async () => {
      await wrapper.find('button[aria-label="分享短句"]').prop('onClick')();
    });
    wrapper.update();

    const html = wrapper.html().toLowerCase();
    const serializedArgs = JSON.stringify(shareSpy.mock.calls).toLowerCase();
    const forbiddenTokens = [
      ['face', 'book'].join(''),
      ['twit', 'ter'].join(''),
      ['whats', 'app'].join(''),
      ['red', 'dit'].join(''),
      ['cboard', '.io'].join(''),
      ['#', 'cboard'].join(''),
      'https://',
      'http://'
    ];

    forbiddenTokens.forEach(token => {
      expect(html).not.toContain(token);
      expect(serializedArgs).not.toContain(token);
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
