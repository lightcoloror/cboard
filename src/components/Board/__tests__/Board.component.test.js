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

it('keeps one grid scroller mounted and locks it while the communication overlay is open', () => {
  const wrapper = shallow(<Board intl={intlMock} board={{ id: 'root', tiles: [] }} />);
  const setOverlay = wrapper.find('CommunicationSupportFeature').prop('onOverlayChange');
  const tiles = () => wrapper.find('#BoardTilesContainer');
  const originalRef = tiles().getElement().ref;
  expect(tiles()).toHaveLength(1);
  setOverlay(true);
  expect(wrapper.find('.Board--overlayOpen')).toHaveLength(1);
  expect(tiles().getElement().ref).toBe(originalRef);
  setOverlay(false);
  expect(wrapper.find('.Board--overlayOpen')).toHaveLength(0);
  expect(tiles().getElement().ref).toBe(originalRef);
  wrapper.unmount();
});

describe.each([false, true])('auxiliary bars on a compact board (fixed: %s)', isFixed => {
  let wrapper, scroller, tiles, root;
  const touch = (clientY, clientX = 100, identifier = 0) => ({
    touches: [{ identifier, clientX, clientY }]
  });
  const move = (clientY, clientX = 100) => {
    const event = { ...touch(clientY, clientX), cancelable: true, preventDefault: jest.fn() };
    wrapper.instance().moveBoardSwipe(event);
    return event.preventDefault;
  };
  const progress = () => root.style.getPropertyValue('--topbar-progress');
  const collapsed = () => wrapper.find('.Board').hasClass('Board--auxiliaryCollapsed');
  const scrollTo = scrollTop => {
    scroller.scrollTop = scrollTop;
    wrapper.instance().handleDZoneScroll({ currentTarget: scroller });
  };

  beforeEach(() => {
    wrapper = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', isFixed, tiles: [] }}
      />
    );
    wrapper.setState({ compactViewport: true });
    scroller = { scrollTop: 0, scrollHeight: 560, clientHeight: 330 };
    const instance = wrapper.instance();
    root = document.createElement('div');
    instance.boardRootRef.current = root;
    (isFixed ? instance.fixedBoardContainerRef : instance.boardContainerRef).current = scroller;
    tiles = () => wrapper.find('#BoardTilesContainer');
  });

  afterEach(() => wrapper.unmount());

  it('filters native scroll jitter and rubber-banding, shrinks on scroll, and restores at the top', () => {
    scrollTo(-14);
    scrollTo(250); // beyond the 230px scroll range
    expect(collapsed()).toBe(false);
    scrollTo(24);
    scrollTo(23);
    scrollTo(33);
    expect(collapsed()).toBe(false);
    for (let top = 34; top <= 39; top++) scrollTo(top);
    expect(collapsed()).toBe(true);
    expect(wrapper.find('.Board__expandTopCue')).toHaveLength(0);
    expect(wrapper.find('header.Board__zoneABar #boardCoreModeSwitch')).toHaveLength(1);
    scrollTo(18);
    expect(collapsed()).toBe(true);
    scrollTo(0);
    expect(collapsed()).toBe(false);
  });

  it('resets the header and scroll history on board and receiver changes', () => {
    scrollTo(50);
    expect(collapsed()).toBe(true);
    wrapper.setProps({ board: { id: 'next', isFixed, tiles: [] } });
    expect(scroller.scrollTop).toBe(0);
    expect(collapsed()).toBe(false);
    scrollTo(48);
    expect(collapsed()).toBe(true);
    wrapper.instance().setCoreMode('receive', false);
    expect(collapsed()).toBe(false);
    scrollTo(90);
    expect(collapsed()).toBe(false);
    wrapper.instance().setCoreMode('express', false);
    expect(collapsed()).toBe(false);
    scrollTo(40);
    expect(collapsed()).toBe(true);
  });

  it('stays shrunk mid-scroll and expands again when scrolling back to the top', () => {
    scrollTo(60);
    expect(collapsed()).toBe(true);
    scrollTo(40);
    expect(collapsed()).toBe(true);
    scrollTo(0);
    expect(collapsed()).toBe(false);
    scrollTo(40);
    expect(collapsed()).toBe(true);
  });

  it('does not count motion behind an overlay or during a viewport clamp', () => {
    const overlay = wrapper.find('CommunicationSupportFeature').prop('onOverlayChange');
    overlay(true);
    scrollTo(65);
    expect(collapsed()).toBe(false);
    overlay(false);
    scrollTo(70);
    expect(collapsed()).toBe(false);
    scroller.clientHeight = 500;
    scrollTo(60);
    expect(collapsed()).toBe(false);
    scroller.clientHeight = 330;
    scrollTo(76);
    expect(collapsed()).toBe(true);
  });

  it('tracks upward touch pixel for pixel and commits only on release, keeping the single top bar clickable', () => {
    const gridRef = tiles().getElement().ref;
    tiles().simulate('touchStart', touch(150));
    expect(move(147)).not.toHaveBeenCalled();
    expect(progress()).toBe('');
    expect(move(136)).toHaveBeenCalledTimes(1);
    expect(progress()).toBe('0.25');
    expect(root.getAttribute('data-topbar-motion')).toBe('drag');
    scrollTo(14);
    expect(progress()).toBe('0.25');
    expect(move(122)).toHaveBeenCalledTimes(1);
    expect(progress()).toBe('0.5');
    expect(scroller.scrollTop).toBe(18);
    move(88);
    expect(progress()).toBe('1');
    expect(scroller.scrollTop).toBe(52);
    expect(collapsed()).toBe(false);
    tiles().simulate('touchEnd');
    expect(collapsed()).toBe(true);
    expect(root.getAttribute('data-topbar-motion')).toBe('snap');
    expect(progress()).toBe('');
    expect(wrapper.find('.Board__expandTopCue')).toHaveLength(0);
    expect(wrapper.find('header.Board__zoneABar [inert]')).toHaveLength(0);
    expect(wrapper.find('header.Board__zoneABar [aria-hidden="true"]')).toHaveLength(0);
    expect(wrapper.find('header.Board__zoneABar #btnBoardMenu')).toHaveLength(1);
    expect(wrapper.find('header.Board__zoneABar #boardCoreModeSwitch')).toHaveLength(1);
    expect(wrapper.find('header.Board__zoneABar .Board__alarmBtn')).toHaveLength(1);
    expect(wrapper.find('.Board__output')).toHaveLength(1);
    expect(wrapper.find('.CommunicationSupportPanel__suggestionDock')).toHaveLength(1);
    expect(tiles().getElement().ref).toBe(gridRef);
  });

  it('reverses the progress and rebounds below 45%, including during touch momentum', () => {
    tiles().simulate('touchStart', touch(150));
    move(110);
    expect(Number(progress())).toBeCloseTo(40 / 56);
    move(125);
    expect(Number(progress())).toBeCloseTo(25 / 56);
    tiles().simulate('touchEnd');
    scrollTo(48);
    expect(collapsed()).toBe(false);
    expect(progress()).toBe('');
    expect(root.getAttribute('data-topbar-motion')).toBe('snap');
  });

  it('stays collapsed mid-scroll and uses the remainder of the same pull after reaching the top', () => {
    wrapper.setState({ boardAuxiliaryCollapsed: true });
    scroller.scrollTop = 90;
    tiles().simulate('touchStart', touch(150));
    expect(move(220)).not.toHaveBeenCalled();
    scrollTo(20);
    expect(progress()).toBe('');
    expect(collapsed()).toBe(true);
    move(240);
    scrollTo(0);
    expect(progress()).toBe('');
    move(268);
    expect(progress()).toBe('0.5');
    expect(collapsed()).toBe(true);
    tiles().simulate('touchEnd');
    expect(collapsed()).toBe(false);
    expect(scroller.scrollTop).toBe(0);
  });

  it('leaves non-cancelable native scrolling alone', () => {
    tiles().simulate('touchStart', touch(150));
    const preventDefault = jest.fn();
    wrapper.instance().moveBoardSwipe({ ...touch(132), cancelable: false, preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    expect(progress()).toBe('');
  });

  it('ignores horizontal and cancelled gestures, and opens on a new top pull', () => {
    wrapper.setState({ boardAuxiliaryCollapsed: true });
    tiles().simulate('touchStart', touch(150));
    move(153, 118);
    move(185, 119);
    expect(progress()).toBe('');
    tiles().simulate('touchStart', touch(150));
    move(185);
    expect(Number(progress())).toBeCloseTo(1 - 35 / 56);
    tiles().simulate('touchCancel');
    move(185);
    expect(collapsed()).toBe(true);
    expect(progress()).toBe('');
    tiles().simulate('touchStart', touch(150));
    move(173);
    tiles().simulate('touchEnd');
    expect(collapsed()).toBe(false);
  });
});

it('keeps a two-column large-card grid and places the suggestion dock below the output', () => {
  const wrapper = shallow(<Board intl={intlMock}
    board={{ id: 'root', tiles: [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }] }}
    displaySettings={{ uiSize: 'ExtraLarge' }} />);
  expect(wrapper.find(Grid).prop('cols').xxs).toBe(1);
  wrapper.setState({ compactViewport: true });
  expect(wrapper.find(Grid).prop('cols').xxs).toBe(2);
  const children = wrapper.find('.Board').children().map(node => node);
  const dockIndex = children.findIndex(node => node.hasClass('CommunicationSupportPanel__suggestionDock'));
  const outputIndex = children.findIndex(node => node.children().someWhere(child => child.hasClass('Board__output')));
  expect(outputIndex).toBeGreaterThanOrEqual(0);
  expect(dockIndex).toBe(outputIndex + 1);
  expect(wrapper.find('CommunicationSupportFeature').prop('suggestionDock')).toBeUndefined();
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

it('ranks fluid tiles by usage but preserves fixed coordinates including gaps', () => {
  const board = {
    id: 'root',
    name: 'home',
    isFixed: true,
    grid: {
      rows: 1,
      columns: 4,
      order: [['folder', 'water', null, 'rice']]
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
  ).toEqual(['folder', 'water', 'rice']);
  expect(wrapper.find(FixedGrid).prop('order')).toEqual([
    ['folder', 'water', null, 'rice']
  ]);
  const fluid = { ...board, isFixed: false, grid: undefined };
  expect(wrapper.instance().getDisplayBoardTiles(fluid, 'popularity').map(tile => tile.id))
    .toEqual(['folder', 'rice', 'water']);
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
  expect(
    wrapper.find('.Board__subboardBack').find('ExpressImeIcon').prop('kind')
  ).toBe('back');
  const navigationRow = wrapper.find('.Board__subboardNavigation');
  const zoneD = navigationRow.closest('.Board__zoneD');
  expect(zoneD.exists()).toBe(true);
  expect(zoneD.parent().hasClass('Board')).toBe(true);
  const zoneDRows = zoneD.children().map(node => node);
  const navigationIndex = zoneDRows.findIndex(node =>
    node.hasClass('Board__subboardNavigation')
  );
  expect(
    zoneDRows[navigationIndex + 1].find('#BoardTilesContainer')
  ).toHaveLength(1);
  expect(
    wrapper.find('#BoardTilesContainer').find('.Board__subboardBack')
  ).toHaveLength(0);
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
