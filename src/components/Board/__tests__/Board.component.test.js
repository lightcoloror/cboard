import React from 'react';
import { shallow } from 'enzyme';

import Board from '../Board.component';
import Symbol from '../Symbol';
import Tile from '../Tile';
import FixedGrid from '../../FixedGrid';
import Grid from '../../Grid';
import Navbar from '../Navbar';
import EditToolbar from '../EditToolbar';
import { COMMUNICATION_PREFERENCES_CHANGED_EVENT } from '../../../common/communicationSupport/localData';
import { PICTOGRAM_ORDERING_STORAGE_KEY } from '../../../common/communicationSupport/pictogramOrderingStore';
jest.mock('../CommunicationSupport', () => 'CommunicationSupportFeature');
jest.mock('../Board.messages', () => ({
  editTitle: {
    id: 'cboard.components.Board.editTitle',
    defaultMessage: 'Edit Board Title'
  },
  boardTitle: {
    id: 'cboard.components.Board.boardTitle',
    defaultMessage: 'Board Title'
  },
  boardEditTitleCancel: {
    id: 'cboard.components.Board.boardEditTitleCancel',
    defaultMessage: 'Cancel'
  },
  boardEditTitleAccept: {
    id: 'cboard.components.Board.boardEditTitleAccept',
    defaultMessage: 'Accept'
  }
}));

const intlMock = {
  formatMessage: ({ id }) => id
};

it('resets the mobile patient header on a Tab change and disables it in receiver mode', () => {
  const wrapper = shallow(<Board intl={intlMock} board={{ id: 'root', tiles: [] }} />);
  wrapper.setState({ compactViewport: true });
  const selectMode = wrapper.find('CommunicationSupportFeature').prop('onModeChange');
  selectMode('express');
  expect(wrapper.find('.Board--patientBrowsing').exists()).toBe(true);
  wrapper.setState({ patientHeaderCollapsed: true });
  expect(wrapper.find('.Board--patientHeaderCollapsed').exists()).toBe(true);

  selectMode('receive');
  expect(wrapper.find('.Board--patientBrowsing').exists()).toBe(false);
  expect(wrapper.find('.Board--patientHeaderCollapsed').exists()).toBe(false);
  selectMode('express');
  expect(wrapper.find('.Board--patientBrowsing').exists()).toBe(true);
  expect(wrapper.find('.Board--patientHeaderCollapsed').exists()).toBe(false);
  wrapper.unmount();
});

it('keeps a two-column large-card grid and its dock in compact express mode', () => {
  const wrapper = shallow(<Board intl={intlMock}
    board={{ id: 'root', tiles: [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }] }}
    displaySettings={{ uiSize: 'ExtraLarge' }} />);
  const feature = () => wrapper.find('CommunicationSupportFeature');
  expect(wrapper.find(Grid).prop('cols').xxs).toBe(1);
  wrapper.setState({ compactViewport: true, communicationMode: 'express', patientHeaderCollapsed: true });
  expect(wrapper.find(Grid).prop('cols').xxs).toBe(2);
  expect(feature().prop('dockSuggestions')).toBe(true);
  wrapper.unmount();
});

it('renders without crashing', () => {
  const props = {
    intl: intlMock,
    onAddRemoveColumn: () => {},
    onAddRemoveRow: () => {},
    disableTour: () => {},
    board: {
      id: 'root',
      name: 'home',
      author: 'Cboard',
      email: 'support@cboard.io',
      isPublic: true,
      hidden: false,
      tiles: [
        {
          labelKey: 'cboard.symbol.yes',
          image: '/symbols/mulberry/correct.svg',
          id: 'HJVQMR9pX5F-',
          backgroundColor: 'rgb(255, 241, 118)',
          label: 'yes'
        },
        {
          labelKey: 'symbol.descriptiveState.no',
          image: '/symbols/mulberry/no.svg',
          id: 'SkBQMRqpX5t-',
          backgroundColor: 'rgb(255, 241, 118)',
          label: 'no'
        }
      ]
    }
  };
  const wrapper = shallow(<Board {...props} />);
  expect(wrapper.find('CommunicationSupportFeature').exists()).toBe(true);
  expect(wrapper.find('.Board__communicationSupport').exists()).toBe(true);
});

it('forwards isolated demo mode to the communication flow and navbar', () => {
  const wrapper = shallow(
    <Board
      intl={intlMock}
      demoMode
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
      board={{ id: 'root', name: 'home', tiles: [] }}
    />
  );

  expect(wrapper.find('CommunicationSupportFeature').prop('demoMode')).toBe(
    true
  );
  const navbar = wrapper
    .find('CommunicationSupportFeature')
    .prop('navigationMenu');
  expect(navbar.type).toBe(Navbar);
  expect(navbar.props.demoMode).toBe(true);
});

it('forwards the native delete scope to its confirmation toolbar', () => {
  const wrapper = shallow(
    <Board
      intl={intlMock}
      board={{ id: 'root', name: 'home', tiles: [] }}
      deleteContextKey="native-scope"
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
    />
  );
  expect(wrapper.find(EditToolbar).prop('deleteContextKey')).toBe(
    'native-scope'
  );
});

it('renders a private image overlay but clicks the unchanged CBoard tile', () => {
  const onTileClick = jest.fn();
  const tile = {
    labelKey: 'cboard.symbol.water',
    image: '/symbols/default-water.svg',
    id: 'water',
    backgroundColor: '#ffffff',
    label: 'water'
  };
  const wrapper = shallow(
    <Board
      intl={intlMock}
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
      onTileClick={onTileClick}
      personalImageIdentity={{
        patientId: 'patient-a',
        workspaceId: 'workspace-a'
      }}
      personalImagePreferences={[
        {
          tileId: 'water',
          boardId: '',
          image: 'data:image/png;base64,private',
          patientId: 'patient-a',
          workspaceId: 'workspace-a'
        }
      ]}
      board={{
        id: 'root',
        name: 'home',
        tiles: [tile]
      }}
    />
  );

  expect(
    wrapper
      .find(Symbol)
      .first()
      .prop('image')
  ).toBe('data:image/png;base64,private');
  wrapper
    .find(Tile)
    .first()
    .prop('onClick')({ stopPropagation: jest.fn() });
  expect(onTileClick).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'water',
      image: '/symbols/default-water.svg'
    })
  );
});

it('orders expression tiles by actual usage without moving folder positions', () => {
  const board = {
    id: 'root',
    name: 'home',
    isFixed: true,
    grid: {
      rows: 1,
      columns: 3,
      order: [['folder', 'water', 'rice']]
    },
    tiles: [
      { id: 'folder', label: '饮食', loadBoard: 'food' },
      { id: 'water', label: '水' },
      { id: 'rice', label: '米饭' }
    ]
  };
  const wrapper = shallow(
    <Board
      intl={intlMock}
      board={board}
      onTileClick={jest.fn()}
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
    />
  );

  wrapper.setState({
    pictogramSortMode: 'popularity',
    pictogramOrdering: {
      usageByTileKey: {
        'root:water': { count: 1, lastUsedAt: 1 },
        'root:rice': { count: 2, lastUsedAt: 2 }
      }
    }
  });

  expect(
    wrapper
      .find(FixedGrid)
      .prop('items')
      .map(tile => tile.id)
  ).toEqual(['folder', 'rice', 'water']);
  expect(wrapper.find(FixedGrid).prop('order')).toEqual([
    ['folder', 'rice', 'water']
  ]);
});

it('counts only actual expression tile clicks and reacts to ordering changes', () => {
  window.localStorage.removeItem(PICTOGRAM_ORDERING_STORAGE_KEY);
  const onTileClick = jest.fn();
  const board = {
    id: 'root',
    name: 'home',
    tiles: [
      { id: 'folder', label: '饮食', loadBoard: 'food' },
      { id: 'water', label: '水' }
    ]
  };
  const wrapper = shallow(
    <Board
      intl={intlMock}
      board={board}
      onTileClick={onTileClick}
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
    />
  );
  const instance = wrapper.instance();
  instance.boardContainerRef.current = { scrollTop: 1 };

  instance.handleTileClick(board.tiles[0]);
  instance.handleTileClick(board.tiles[1]);
  expect(wrapper.state('pictogramOrdering').usageByTileKey).toEqual(
    expect.objectContaining({
      'root:water': expect.objectContaining({ count: 1 })
    })
  );
  expect(
    wrapper.state('pictogramOrdering').usageByTileKey['root:folder']
  ).toBeUndefined();

  instance.handleCommunicationPreferencesChanged(
    new window.CustomEvent(COMMUNICATION_PREFERENCES_CHANGED_EVENT, {
      detail: { pictogramSortMode: 'popularity' }
    })
  );
  expect(wrapper.state('pictogramSortMode')).toBe('popularity');
  expect(onTileClick).toHaveBeenCalledTimes(2);
});

it('shows direct back navigation only on a subboard and invokes the previous board action', () => {
  const onRequestPreviousBoard = jest.fn();
  const wrapper = shallow(
    <Board
      intl={intlMock}
      board={{ id: 'root', name: 'home', tiles: [] }}
      disableBackButton
      onRequestPreviousBoard={onRequestPreviousBoard}
      onAddRemoveColumn={() => {}}
      onAddRemoveRow={() => {}}
      disableTour={() => {}}
    />
  );
  expect(wrapper.find('.Board__subboardBack').exists()).toBe(false);
  wrapper.setProps({
    disableBackButton: false,
    board: { id: 'child', name: '分类', tiles: [] }
  });
  expect(wrapper.find('.Board__subboardBack').text()).toContain('返回');
  wrapper.find('.Board__subboardBack').simulate('click');
  expect(onRequestPreviousBoard).toHaveBeenCalledTimes(1);
  wrapper.setProps({ disableBackButton: true });
  expect(wrapper.find('.Board__subboardBack').exists()).toBe(false);
});

it('clears the failed speech banner when a new playback succeeds', () => {
  const wrapper = shallow(
    <Board intl={intlMock} board={{ id: 'root', name: 'home', tiles: [] }} />
  );
  window.dispatchEvent(new Event('tuyujia-speech-failed'));
  expect(wrapper.find('.Board__speechNotice').exists()).toBe(true);
  window.dispatchEvent(new Event('tuyujia-speech-succeeded'));
  expect(wrapper.find('.Board__speechNotice').exists()).toBe(false);
  wrapper.unmount();
});
