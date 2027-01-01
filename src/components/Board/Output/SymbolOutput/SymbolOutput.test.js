import React from 'react';
import { shallow, mount } from 'enzyme';

import { Scanner } from 'react-scannable';
import Output from './SymbolOutput';
import ClearButton from './ClearButton';
import BackspaceButton from './BackspaceButton';
import Scroll from './Scroll';
import Symbol from '../../Symbol';

// Exercise the translated control labels; the global auto-mock drops
// defineMessages entirely, so it cannot represent this render path.
jest.mock('react-intl', () => {
  const React = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    injectIntl: Component => props => React.createElement(Component, {
      ...props, intl: { formatMessage: message => message.defaultMessage }
    })
  };
});

const SymbolOutput = props => <Scanner active={false}><Output {...props} /></Scanner>;

const symbol = { image: 'http://test.com/image.jpg', label: 'dummy label' };
const props = {
  symbols: [symbol],
  navigationSettings: {
    caBackButtonActive: false,
    quickUnlockActive: false,
    removeOutputActive: false
  },
  onRemoveClick: jest.fn(),
  onWriteSymbol: jest.fn()
};

describe('SymbolOutput tests', () => {
  it('renders without crashing', () => {
    shallow(<SymbolOutput {...props} />);
  });

  it('renders with <Scroll />', () => {
    const wrapper = mount(<SymbolOutput {...props} />);
    expect(wrapper.find(Scroll)).toHaveLength(1);
  });

  it('can speak the current expression without activating the scrolling strip', () => {
    const onPlay = jest.fn();
    const wrapper = mount(<SymbolOutput {...props} onPlay={onPlay} />);
    wrapper.find('button[aria-label="Speak"]').simulate('click');
    expect(onPlay).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('marks only the newest entry immediately, including two deliberate taps on the same card', () => {
    const wrapper = mount(<SymbolOutput {...props} symbols={[]} />);
    const latest = () => wrapper.find('div[data-just-added=true]');
    wrapper.setProps({ symbols: [symbol] });
    expect(latest()).toHaveLength(1);
    expect(latest().key()).toBe('0');
    wrapper.setProps({ symbols: [symbol, symbol] });
    expect(latest()).toHaveLength(1);
    expect(latest().key()).toBe('1');
    wrapper.setProps({ symbols: [symbol] });
    expect(latest()).toHaveLength(0);
    wrapper.unmount();
  });

  it('only highlights the first card while reordering even if the last card was just added', () => {
    const wrapper = mount(<SymbolOutput {...props} imeLayout simpleBar symbols={[symbol]} />);
    wrapper.setProps({ symbols: [symbol, { ...symbol, label: 'last card' }] });
    const tokens = () => wrapper.find('button.SymbolOutput__imeToken');
    expect(tokens().at(1).prop('data-just-added')).toBe(true);
    tokens().at(0).simulate('click');
    expect(tokens().at(0).hasClass('is-selected')).toBe(true);
    expect(tokens().at(1).hasClass('is-selected')).toBe(false);
    expect(tokens().at(1).prop('aria-pressed')).toBe(false);
    expect(tokens().at(1).prop('data-just-added')).toBeUndefined();
    const css = require('fs').readFileSync(
      require('path').join(__dirname, 'SymbolOutput.css'), 'utf8'
    );
    expect(css).not.toMatch(/\.SymbolOutput__imeToken:last-child/);
    wrapper.unmount();
  });

  it('keeps the confirmation outline when reduced motion hides the fade', () => {
    const css = require('fs').readFileSync(
      require('path').join(__dirname, 'SymbolOutput.css'), 'utf8'
    );
    expect(css).toMatch(/\[data-just-added\]\s*\{\s*outline:/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.SymbolOutput__value\[data-just-added\]::after \{ display: none; \}/);
  });

  it('renders with <ClearButton />', () => {
    const wrapper = mount(<SymbolOutput {...props} />);
    expect(wrapper.find(ClearButton)).toHaveLength(1);
  });

  it('renders with <BackspaceButton />', () => {
    const wrapper = mount(<SymbolOutput {...props} />);
    expect(wrapper.find(BackspaceButton)).toHaveLength(1);
  });

  it('renders with one <Symbol />', () => {
    const wrapper = mount(<SymbolOutput {...props} />);
    expect(wrapper.find(Symbol)).toHaveLength(1);
  });

  it('renders permanent B1 + B2 IME bar in empty and speaking states with non-occluding inline reorder', () => {
    const onOpenEmergency = jest.fn();
    const onPlay = jest.fn();
    const onStop = jest.fn();
    const onOpenFullShow = jest.fn();
    const onBackspaceClick = jest.fn();
    const onMoveSymbol = jest.fn();
    const onRemoveClick = jest.fn(() => jest.fn());
    const onClearClick = jest.fn();

    const emptyWrapper = mount(
      <SymbolOutput
        {...props}
        imeLayout
        symbols={[]}
        onOpenEmergency={onOpenEmergency}
        onPlay={onPlay}
        onStop={onStop}
        onOpenFullShow={onOpenFullShow}
        onBackspaceClick={onBackspaceClick}
      />
    );
    expect(emptyWrapper.find('.SymbolOutput__b1Empty').exists()).toBe(true);
    const emptyB2Btns = emptyWrapper.find('.SymbolOutput__b2Btn');
    expect(emptyB2Btns).toHaveLength(6);
    expect(emptyB2Btns.at(0).text()).toBe('求助');
    expect(emptyB2Btns.at(0).prop('disabled')).toBeFalsy();
    expect(emptyB2Btns.at(1).text()).toBe('播报');
    expect(emptyB2Btns.at(1).prop('disabled')).toBe(true);
    expect(emptyB2Btns.at(2).text()).toBe('给TA看');
    expect(emptyB2Btns.at(2).prop('disabled')).toBe(true);
    expect(emptyB2Btns.at(3).text()).toBe('删一个');
    expect(emptyB2Btns.at(3).prop('disabled')).toBe(true);
    expect(emptyB2Btns.at(4).text()).toBe('清空');
    expect(emptyB2Btns.at(4).prop('disabled')).toBe(true);
    expect(emptyB2Btns.at(5).text()).toBe('更多');
    expect(emptyB2Btns.at(5).prop('disabled')).toBeFalsy();
    emptyB2Btns.at(0).simulate('click');
    expect(onOpenEmergency).toHaveBeenCalledTimes(1);
    emptyWrapper.unmount();

    const twoCards = [
      { id: 'c1', label: '要', image: '/want.svg' },
      { id: 'c2', label: '我要喝水', image: '/water.svg' }
    ];
    const activeWrapper = mount(
      <SymbolOutput
        {...props}
        imeLayout
        symbols={twoCards}
        isSpeaking={false}
        onOpenEmergency={onOpenEmergency}
        onPlay={onPlay}
        onStop={onStop}
        onOpenFullShow={onOpenFullShow}
        onBackspaceClick={onBackspaceClick}
        onMoveSymbol={onMoveSymbol}
        onRemoveClick={onRemoveClick}
        onClearClick={onClearClick}
      />
    );
    activeWrapper
      .find('.SymbolOutput__b2Btn')
      .at(1)
      .simulate('click');
    expect(onPlay).toHaveBeenCalledTimes(1);

    // Flip in-place to red Stop button while speaking
    activeWrapper.setProps({ isSpeaking: true });
    activeWrapper.update();
    const stopBtn = activeWrapper.find('.SymbolOutput__b2Btn').at(1);
    expect(stopBtn.text()).toBe('停止');
    expect(stopBtn.hasClass('SymbolOutput__b2Btn--speaking')).toBe(true);
    stopBtn.simulate('click');
    expect(onStop).toHaveBeenCalledTimes(1);

    // Tap first card to open non-occluding inline reorder bar below B2
    activeWrapper
      .find('button.SymbolOutput__imeToken')
      .at(0)
      .simulate('click');
    expect(activeWrapper.find('.SymbolOutput__tokenPopover').exists()).toBe(
      true
    );
    expect(
      activeWrapper.find('button[aria-label="左移此卡"]').prop('disabled')
    ).toBe(true);
    activeWrapper.find('button[aria-label="右移此卡"]').simulate('click');
    expect(onMoveSymbol).toHaveBeenCalledWith(0, 1);

    // Drag-and-drop reorder
    const tokens = activeWrapper.find('button.SymbolOutput__imeToken');
    tokens.at(1).simulate('dragStart', { dataTransfer: {} });
    tokens.at(0).simulate('dragOver', { preventDefault: jest.fn() });
    tokens.at(0).simulate('drop', { preventDefault: jest.fn() });
    expect(onMoveSymbol).toHaveBeenCalledWith(1, 0);

    activeWrapper.unmount();
  });
});

test('left-handed B2 keeps playback and emergency on the left and mirrors secondary actions', () => {
  const wrapper = mount(<SymbolOutput imeLayout symbols={[]} onOpenEmergency={jest.fn()} />);
  const labels = () => wrapper.find('.SymbolOutput__b2Btn').map(button => button.text());
  expect(labels()).toEqual(['求助', '播报', '给TA看', '删一个', '清空', '更多']);
  expect(wrapper.find('.SymbolOutput__b2Actions--leftHanded')).toHaveLength(0);
  wrapper.setProps({ leftHanded: true });
  expect(wrapper.find('.SymbolOutput__b2Actions--leftHanded')).toHaveLength(1);
  expect(labels()).toEqual(['播报', '求助', '更多', '清空', '删一个', '给TA看']);
  wrapper.unmount();
});

test.each([
  ['legacy', {}, ['Speak', '全屏给对方看', 'Backspace', 'Clear']],
  ['IME', { imeLayout: true }, ['播报当前句', '全屏给对方看', '删一个', '清空图卡']],
  ['simple bar', { imeLayout: true, simpleBar: true }, ['播报当前句', '全屏给对方看', '删一个', '清空图卡']]
])('%s keeps the output and its controls visible and inert until the first card', (_, layout, labels) => {
  const onPlay = jest.fn();
  const onOpenFullShow = jest.fn();
  const onBackspaceClick = jest.fn();
  const onClearClick = jest.fn();
  const wrapper = mount(<SymbolOutput {...props} {...layout} symbols={[]}
    onPlay={onPlay} onOpenFullShow={onOpenFullShow}
    onBackspaceClick={onBackspaceClick} onClearClick={onClearClick} />);
  const controls = () => labels.map(label => wrapper.find(`button[aria-label="${label}"]`).getDOMNode());
  const output = wrapper.find('.SymbolOutput').getDOMNode();
  const emptyControls = controls();
  expect(layout.imeLayout ? output.querySelector('.SymbolOutput__b1Empty') : output.querySelector('.Scroll__container')).not.toBeNull();
  emptyControls.forEach(button => {
    expect(button.closest('[hidden]')).toBeNull();
    expect(getComputedStyle(button).visibility).toBe('visible');
    expect(button.disabled).toBe(true);
    button.click();
  });
  [onPlay, onOpenFullShow, onBackspaceClick, onClearClick].forEach(callback =>
    expect(callback).not.toHaveBeenCalled()
  );
  expect(wrapper.find('div[role="dialog"]')).toHaveLength(0);

  wrapper.setProps({ symbols: [symbol] });
  expect(wrapper.find('.SymbolOutput').getDOMNode()).toBe(output);
  controls().forEach((button, index) => {
    expect(button).toBe(emptyControls[index]);
    expect(button.disabled).toBe(false);
    wrapper.find(`button[aria-label="${labels[index]}"]`).simulate('click');
  });
  [onPlay, onOpenFullShow, onBackspaceClick].forEach(callback =>
    expect(callback).toHaveBeenCalledTimes(1)
  );
  expect(wrapper.find('div[role="dialog"]')).toHaveLength(1);
  const confirmLabel = layout.imeLayout ? '确认清空' : 'Clear sentence';
  wrapper.find('button').filterWhere(button => button.text() === confirmLabel).simulate('click');
  expect(onClearClick).toHaveBeenCalledTimes(1);
  wrapper.unmount();
});

test.each(['pointerdown', 'touchstart', 'click'])('dismisses smoothly on outside %s even if bubbling stops', type => {
  jest.useFakeTimers();
  const host = document.createElement('div');
  const outside = document.createElement('button');
  document.body.append(host, outside);
  const wrapper = mount(<SymbolOutput {...props} imeLayout />, { attachTo: host });
  try {
    const token = wrapper.find('button.SymbolOutput__imeToken').first();
    token.simulate('click');
    const popover = wrapper.find('.SymbolOutput__tokenPopover').getDOMNode();
    popover.dispatchEvent(new Event(type, { bubbles: true }));
    expect(wrapper.update().find('.SymbolOutput__tokenPopover')).toHaveLength(1);
    expect(wrapper.find('.SymbolOutput__tokenPopover').prop('data-state')).toBe('open');
    outside.addEventListener(type, event => event.stopPropagation());
    outside.dispatchEvent(new Event(type, { bubbles: true }));
    wrapper.update();
    expect(wrapper.find('button.SymbolOutput__imeToken').first().prop('aria-pressed')).toBe(false);
    expect(wrapper.find('.SymbolOutput__tokenPopover')).toHaveLength(1);
    expect(wrapper.find('.SymbolOutput__tokenPopover').hasClass('is-closing')).toBe(true);
    expect(wrapper.find('.SymbolOutput__tokenPopover').prop('data-state')).toBe('closing');
    jest.advanceTimersByTime(200);
    expect(wrapper.update().find('.SymbolOutput__tokenPopover')).toHaveLength(0);
  } finally {
    wrapper.unmount();
    host.remove();
    outside.remove();
    jest.useRealTimers();
  }
});

test('skips token popover exit delay under prefers-reduced-motion and removes duplicate clear from more sheet', () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = jest.fn(query => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    addListener: () => {},
    removeListener: () => {}
  }));
  const wrapper = mount(<SymbolOutput {...props} imeLayout symbols={[symbol]} />);
  try {
    const token = wrapper.find('button.SymbolOutput__imeToken').first();
    token.simulate('click');
    expect(wrapper.find('.SymbolOutput__tokenPopover')).toHaveLength(1);
    token.simulate('click');
    expect(wrapper.update().find('.SymbolOutput__tokenPopover')).toHaveLength(0);

    // Outer B2 bar has 清空, while 更多 sheet does NOT duplicate 清空
    expect(wrapper.find('button[aria-label="清空图卡"]')).toHaveLength(1);
    wrapper.find('button[aria-label="更多句子操作"]').simulate('click');
    wrapper.update();
    const sheet = wrapper.find('.ExpressImeSheet');
    expect(sheet.exists()).toBe(true);
    expect(sheet.text()).not.toContain('清空整句话');
    const css = require('fs').readFileSync(
      require('path').join(__dirname, 'SymbolOutput.css'), 'utf8'
    );
    expect(css).toMatch(/\.SymbolOutput__tokenPopover\.is-closing/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.SymbolOutput__tokenPopover/);
  } finally {
    wrapper.unmount();
    window.matchMedia = originalMatchMedia;
  }
});

test('selected output handles arrows, Escape and Delete', () => {
  const onMoveSymbol = jest.fn();
  const remove = jest.fn();
  const wrapper = mount(<SymbolOutput {...props} imeLayout symbols={[symbol, symbol]}
    onMoveSymbol={onMoveSymbol} onRemoveClick={() => remove} />);
  const key = value => document.dispatchEvent(new KeyboardEvent('keydown', { key: value, cancelable: true }));
  try {
    wrapper.find('button.SymbolOutput__imeToken').first().simulate('click');
    key('ArrowRight');
    expect(onMoveSymbol).toHaveBeenCalledWith(0, 1);
    key('Escape');
    key('Delete');
    expect(remove).not.toHaveBeenCalled();
    wrapper.find('button.SymbolOutput__imeToken').first().simulate('click');
    key('Delete');
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    wrapper.unmount();
  }
});

test.each(['outside', 'wrong finger', 'remaining finger', 'cancel', 'second finger', 'valid'])(
  'long press reorders only on a valid final release (%s)', release => {
    jest.useFakeTimers();
    const onMoveSymbol = jest.fn();
    const view = mount(<SymbolOutput {...props} imeLayout
      symbols={[symbol, { ...symbol, id: 'water', label: '水' }]} onMoveSymbol={onMoveSymbol} />);
    const originalHitTest = document.elementFromPoint;
    try {
      const tokens = view.find('button.SymbolOutput__imeToken');
      const instance = view.find('SymbolOutput').last().instance();
      const point = (identifier, clientX) => ({ identifier, clientX, clientY: 5 });
      document.elementFromPoint = x => x === 20 ? tokens.at(1).getDOMNode() : null;
      instance.startTokenTouch({ touches: [point(1, 5)] }, 0);
      jest.advanceTimersByTime(281);
      instance.moveTokenTouch({ touches: [point(1, 20)], cancelable: true, preventDefault: jest.fn() });
      if (release === 'cancel') instance.cancelTokenTouch();
      if (release === 'second finger') {
        const event = new Event('touchstart', { bubbles: true });
        Object.defineProperty(event, 'touches', { value: [point(1, 20), point(2, 25)] });
        document.dispatchEvent(event);
      }
      instance.endTokenTouch({
        cancelable: true, preventDefault: jest.fn(),
        touches: release === 'remaining finger' ? [point(2, 20)] : [],
        changedTouches: [point(release === 'wrong finger' ? 2 : 1, release === 'outside' ? 100 : 20)]
      });
      expect(onMoveSymbol).toHaveBeenCalledTimes(release === 'valid' ? 1 : 0);
      if (release === 'valid') {
        expect(onMoveSymbol).toHaveBeenCalledWith(0, 1);
        instance.handleTokenSelect(0, { detail: 1, sourceCapabilities: { firesTouchEvents: true },
          stopPropagation: jest.fn() });
        expect(instance.state.selectedIndex).toBe(1);
      }
    } finally {
      document.elementFromPoint = originalHitTest;
      view.unmount();
      jest.useRealTimers();
    }
  }
);
