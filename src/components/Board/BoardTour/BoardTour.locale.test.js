import React from 'react';
import { mount, shallow } from 'enzyme';
import BoardTour from './BoardTour';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';

jest.mock('../CommunicationSupport', () => 'CommunicationSupportFeature');
jest.mock('../Output', () => 'OutputContainer');
jest.mock('react-intl', () => ({
  ...jest.requireActual('react-intl'),
  defineMessages: messages => messages
}));

test('keeps Chinese guide off main screen until triggered, dismisses legacy tours and renders clean copy', () => {
  localStorage.clear();
  sessionStorage.clear();
  const disableTour = jest.fn();
  const intl = { messages: {}, formatMessage: item => item.id };
  const board = { id: 'root', name: '家', tiles: [{ id: 'one', label: '是', image: '/symbols/mulberry/correct.svg' }] };
  const wrapper = shallow(<Board intl={intl} board={board} isRootBoardTourEnabled
    isLocked onAddRemoveColumn={jest.fn()} onAddRemoveRow={jest.fn()} disableTour={disableTour} />);
  expect(wrapper.find(BoardTour)).toHaveLength(0);
  wrapper.find(BoardMenuDrawer).prop('onOpenGuide')();
  const guide = mount(<BoardTour {...wrapper.find(BoardTour).props()} paused />);
  try {
    expect(guide.find('[role="dialog"]')).toHaveLength(0);
    expect(guide.find('h2').text()).toContain('家属 30 秒上手');
    expect(guide.text()).toContain('示范给他看');
    expect(guide.text()).not.toMatch(/棋盘|Cboard|Universal Core|Mulberry|Fitzgerald/i);
    guide.find('button').filterWhere(node => node.text().includes('先不用了')).simulate('click');
    expect(disableTour).toHaveBeenCalledWith({ isRootBoardTourEnabled: false, isUnlockedTourEnabled: false });
    expect(wrapper.find(BoardTour)).toHaveLength(0);
    guide.setProps({ stage: 'first', paused: true });
    expect(guide.find('h2').text()).toContain('轻轻点一下图，我来帮你说');
    expect(guide.text()).not.toMatch(/棋盘|Cboard|Universal Core|Mulberry|Fitzgerald/i);
  } finally {
    guide.unmount();
    wrapper.unmount();
    localStorage.clear();
    sessionStorage.clear();
  }
});
