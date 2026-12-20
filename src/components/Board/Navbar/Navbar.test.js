import React from 'react';
import { shallow } from 'enzyme';
import { render, unmountComponentAtNode } from 'react-dom';
import { act } from 'react-dom/test-utils';
import BackButton from '../../UI/BackButton';
import LockToggle from '../../UI/LockToggle';
import SharedIconButton from '../../UI/IconButton';

import Navbar, { Navbar as NavbarComponent } from './Navbar';
import BoardShare from '../BoardShare';
import FullScreenButton from '../../UI/FullScreenButton';
import PrintBoardButton from '../../UI/PrintBoardButton';
import UserIcon from '../../UI/UserIcon';
import HelpButton from '../../UI/HelpButton';
import SettingsButton from '../../UI/SettingsButton';

jest.mock('../Board.messages', () => ({
  __esModule: true,
  default: { share: { id: 'share', defaultMessage: 'Share' } }
}));

const mockBoard = {
  name: 'tewt',
  id: '12345678901234567',
  tiles: [{ id: '1234', loadBoard: '456456456456456456456' }],
  isPublic: false,
  email: 'asd@qwe.com',
  markToUpdate: true
};

describe('NavBar tests', () => {
  const COMPONENT_PROPS = {
    intl: {},
    board: mockBoard,
    userData: { email: 'qa@qa.com' },
    onLockNotify: jest.fn(),
    className: 'string',
    title: 'string',
    disabled: false,
    isLocked: false,
    onBackClick: jest.fn(),
    onLockClick: jest.fn(),
    isScannerActive: false,
    onDeactivateScannerClick: jest.fn()
  };

  it('renders without crashing', () => {
    const wrapper = shallow(<Navbar {...COMPONENT_PROPS} />);
    expect(wrapper).toMatchSnapshot();
  });
  it('renders without crashing locked', () => {
    const props = {
      ...COMPONENT_PROPS,
      isLocked: true
    };
    const wrapper = shallow(<Navbar {...props} />);
    expect(wrapper).toMatchSnapshot();
  });

  it('hides account, settings, help, and cloud sharing in demo mode', () => {
    const wrapper = shallow(
      <NavbarComponent
        {...COMPONENT_PROPS}
        demoMode
        intl={{ formatMessage: () => 'share' }}
        history={{ push: jest.fn() }}
      />
    );

    expect(wrapper.find(SettingsButton).exists()).toBe(false);
    expect(wrapper.find(HelpButton).exists()).toBe(false);
    expect(wrapper.find(BoardShare).exists()).toBe(false);
    expect(wrapper.find(UserIcon).exists()).toBe(false);
    expect(wrapper.find(PrintBoardButton).exists()).toBe(true);
    expect(wrapper.find(FullScreenButton).exists()).toBe(true);
  });
});

test('compact navigation sends each visible label to its own actionable control', () => {
  const onLockClick = jest.fn();
  const onBackClick = jest.fn();
  const history = { push: jest.fn() };
  const wrapper = shallow(
    <NavbarComponent compact intl={{ formatMessage: message => message.defaultMessage }}
      userData={{}} board={mockBoard} history={history}
      onBackClick={onBackClick} onLockClick={onLockClick} />
  );
  expect(wrapper.find(BackButton).props()).toMatchObject({
    visibleLabel: '返回上级图板', onClick: onBackClick
  });
  expect(wrapper.find(SettingsButton).props()).toMatchObject({ visibleLabel: '设置', to: '/settings' });
  expect(wrapper.find(LockToggle).props()).toMatchObject({ visibleLabel: '锁定', onClick: onLockClick });
  expect(wrapper.find(UserIcon).prop('visibleLabel')).toBe('账户');
  wrapper.find(UserIcon).prop('onClick')();
  expect(history.push).toHaveBeenCalledWith('/login-signup');
  wrapper.setProps({ isLocked: true, disabled: true });
  expect(wrapper.find(BackButton).prop('disabled')).toBe(true);
  expect(wrapper.find(LockToggle).prop('visibleLabel')).toBe('解锁');
});

test('label click and icon click each bubble once to the shared button', () => {
  const onClick = jest.fn();
  const host = document.body.appendChild(document.createElement('div'));
  try {
    act(() => {
      render(<SharedIconButton onClick={onClick} label="Back" visibleLabel="返回上级图板"><svg /></SharedIconButton>, host);
    });
    const button = host.querySelector('button');
    expect(button.textContent).toBe('返回上级图板');
    for (const target of [button.querySelector('svg'), Array.from(button.querySelectorAll('span'))
      .find(node => node.textContent === '返回上级图板' && !node.childElementCount)]) {
      act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    }
    expect(onClick).toHaveBeenCalledTimes(2);
  } finally {
    act(() => { unmountComponentAtNode(host); });
    host.remove();
  }
});
