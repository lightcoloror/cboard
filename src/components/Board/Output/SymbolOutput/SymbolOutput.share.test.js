import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import SymbolOutput from './SymbolOutput';

jest.mock('react-intl', () => {
  const ReactActual = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    injectIntl: Component => props =>
      ReactActual.createElement(Component, {
        ...props,
        intl: { formatMessage: message => message.defaultMessage }
      })
  };
});

describe('SymbolOutput IME drawer share and anti-reentry behavior', () => {
  const sampleSymbols = [
    { id: 's1', label: '我想', image: '/want.svg' },
    { id: 's2', label: '喝温水', image: '/water.svg' }
  ];

  let wrapper = null;
  let originalShare;
  let originalClipboard;

  beforeEach(() => {
    originalShare = navigator.share;
    originalClipboard = navigator.clipboard;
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
  });

  function openMoreAndGetShareItem(mounted) {
    const actionButtons = mounted.find('.SymbolOutput__b2Btn');
    expect(actionButtons.map(b => b.text())).toEqual([
      '求助',
      '播报',
      '给TA看',
      '删一个',
      '清空',
      '更多'
    ]);
    act(() => {
      actionButtons.at(5).simulate('click');
    });
    mounted.update();
    return mounted
      .find('button.ExpressImeSheetItem')
      .filterWhere(btn => btn.text().includes('复制 / 分享此句'))
      .first();
  }

  test('calls navigator.share directly on guest IME drawer without pre-copying and guards against double clicks', async () => {
    let resolveShare;
    const sharePromise = new Promise(resolve => {
      resolveShare = resolve;
    });
    const shareSpy = jest.fn(() => sharePromise);
    const writeTextSpy = jest.fn().mockResolvedValue(undefined);
    const onCopyClick = jest.fn();
    const onNotify = jest.fn();

    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
      writable: true
    });

    wrapper = mount(
      <SymbolOutput
        imeLayout
        symbols={sampleSymbols}
        phrase="我想 喝温水"
        onCopyClick={onCopyClick}
        onNotify={onNotify}
        onRemoveClick={() => jest.fn()}
        onWriteSymbol={() => jest.fn()}
      />
    );

    const shareItem = openMoreAndGetShareItem(wrapper);
    expect(shareItem.exists()).toBe(true);

    let firstTask;
    let secondTask;
    act(() => {
      const clickHandler = shareItem.prop('onClick');
      firstTask = clickHandler();
      secondTask = clickHandler();
    });

    expect(shareSpy).toHaveBeenCalledTimes(1);
    expect(shareSpy).toHaveBeenCalledWith({ text: '我想 喝温水' });
    expect(onCopyClick).not.toHaveBeenCalled();

    await act(async () => {
      resolveShare();
      await Promise.all([firstTask, secondTask]);
    });

    expect(writeTextSpy).not.toHaveBeenCalled();
    expect(onNotify).toHaveBeenCalledWith('已打开系统分享。', 'check');
  });

  test('falls back to clipboard automatically when system share is cancelled or unsupported', async () => {
    const cancelErr = new Error('canceled');
    cancelErr.name = ['Abort', 'Error'].join('');
    const shareSpy = jest.fn().mockRejectedValueOnce(cancelErr);
    const writeTextSpy = jest.fn().mockResolvedValue(undefined);
    const onNotify = jest.fn();

    Object.defineProperty(navigator, 'share', {
      value: shareSpy,
      configurable: true,
      writable: true
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true,
      writable: true
    });

    wrapper = mount(
      <SymbolOutput
        imeLayout
        symbols={sampleSymbols}
        phrase="我想 喝温水"
        onNotify={onNotify}
        onRemoveClick={() => jest.fn()}
        onWriteSymbol={() => jest.fn()}
      />
    );

    const shareItemCancel = openMoreAndGetShareItem(wrapper);
    await act(async () => {
      await shareItemCancel.prop('onClick')();
    });

    expect(writeTextSpy).toHaveBeenCalledWith('我想 喝温水');
    expect(onNotify).toHaveBeenLastCalledWith(
      '已取消系统分享，这句话也帮你复制到剪贴板了，可直接粘贴发送。',
      'check'
    );

    // Unsupported navigator.share branch
    Object.defineProperty(navigator, 'share', {
      value: undefined,
      configurable: true,
      writable: true
    });

    const shareItemUnsupported = openMoreAndGetShareItem(wrapper);
    await act(async () => {
      await shareItemUnsupported.prop('onClick')();
    });

    expect(writeTextSpy).toHaveBeenCalledTimes(2);
    expect(onNotify).toHaveBeenLastCalledWith(
      '当前浏览器不支持直接分享，已把这句话复制到剪贴板，去微信或短信里粘贴即可。',
      'check'
    );
  });
});
