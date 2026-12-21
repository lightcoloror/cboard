import React from 'react';
import { shallow, mount } from 'enzyme';

import SymbolOutput from './SymbolOutput';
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
});
