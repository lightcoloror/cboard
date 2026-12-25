import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { IntlProvider } from 'react-intl';
import { Scanner } from 'react-scannable';
import { OutputContainer } from './Output.container';
import SymbolOutput from './SymbolOutput';
import zhMessages from '../../../translations/zh-CN.json';

jest.unmock('react-intl');

const intl = {
  locale: 'zh-CN',
  messages: zhMessages,
  formatMessage: ({ id, defaultMessage }) =>
    zhMessages[id] || defaultMessage || id
};

describe('OutputContainer phrase normalization and empty guard on share', () => {
  let wrapper = null;
  let originalShare;
  let originalClipboard;
  let originalExecCommand;

  beforeEach(() => {
    originalShare = navigator.share;
    originalClipboard = navigator.clipboard;
    originalExecCommand = document.execCommand;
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
    document.execCommand = originalExecCommand;
  });

  test('returns empty mode without invoking navigator.share when output bar is empty', async () => {
    const shareSpy = jest.fn();
    const showNotification = jest.fn();
    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });

    wrapper = mount(
      <IntlProvider locale="zh-CN" messages={zhMessages}>
        <Scanner active={false}>
          <OutputContainer
            intl={intl}
            output={[]}
            changeOutput={jest.fn()}
            outputScope="guest:empty"
            isLiveMode={false}
            cancelSpeech={jest.fn()}
            clickOutput={jest.fn()}
            showNotification={showNotification}
            navigationSettings={{ shareShowActive: true }}
          />
        </Scanner>
      </IntlProvider>
    );

    const onSharePhrase = wrapper.find(SymbolOutput).prop('onSharePhrase');
    let result;
    await act(async () => {
      result = await onSharePhrase();
    });

    expect(result).toEqual({
      ok: false,
      mode: 'empty',
      text: '',
      message: '请先点选词语组成一句话，再点分享。'
    });
    expect(shareSpy).not.toHaveBeenCalled();
    expect(showNotification).toHaveBeenCalledWith(
      '请先点选词语组成一句话，再点分享。'
    );
  });

  test('normalizes multi-word sequence and supports direct toolbar share and execCommand copy fallback', async () => {
    const shareSpy = jest.fn().mockResolvedValue(undefined);
    const showNotification = jest.fn();
    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });

    const multiWordOutput = [
      { id: 'w1', label: '  我 ' },
      { id: 'w2', label: '想' },
      { id: 'w3', label: '  喝水 ' }
    ];

    wrapper = mount(
      <IntlProvider locale="zh-CN" messages={zhMessages}>
        <Scanner active={false}>
          <OutputContainer
            intl={intl}
            output={multiWordOutput}
            changeOutput={jest.fn()}
            outputScope="guest:words"
            isLiveMode={false}
            cancelSpeech={jest.fn()}
            clickOutput={jest.fn()}
            showNotification={showNotification}
            navigationSettings={{ shareShowActive: true }}
          />
        </Scanner>
      </IntlProvider>
    );

    expect(wrapper.find(SymbolOutput).prop('phrase')).toBe('我 想 喝水');

    const shareButton = wrapper.find('button[aria-label="分享"]');
    expect(shareButton).toHaveLength(1);

    await act(async () => {
      await shareButton.prop('onClick')();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith({ text: '我 想 喝水' });
    expect(showNotification).toHaveBeenCalledWith('已打开系统分享。');

    // Verify handleCopyClick uses execCommand('copy') fallback when navigator.clipboard is absent
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
      writable: true
    });
    document.execCommand = jest.fn(() => true);

    const onCopyClick = wrapper.find(SymbolOutput).prop('onCopyClick');
    let copied;
    await act(async () => {
      copied = await onCopyClick();
    });
    expect(copied).toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });
});
