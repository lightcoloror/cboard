import BoardAccessibilitySettings, { DeviceSettings } from '../BoardAccessibilitySettings';
import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import boardsFixture from '../../../api/boards.json';
import zhMessages from '../../../translations/zh-CN.communication';
import { createExpressionPlaybackFrames } from '../../../common/communicationSupport/expressionPlayback';
import Board from '../Board.component';
import boardReducer from '../Board.reducer';
import { toRootBoard } from '../Board.actions';
import defaultBoards from '../../../api/boards.json';
import Grid from '../../Grid';
import FixedGrid from '../../FixedGrid';
import AsymmetricModeSwitch from '../AsymmetricModeSwitch';
import CandidateSentencesDialog, {
  buildCandidateSentenceBatch,
  synthesizeNaturalBaseSentence
} from '../CandidateSentencesDialog';
import FullScreenSentenceDialog from '../FullScreenSentenceDialog';
import SymbolOutput from '../Output/SymbolOutput/SymbolOutput';
import DraftRecoveryModal from '../DraftRecoveryModal';
import BoardMenuDrawer from '../BoardMenuDrawer';
import BoardTour from '../BoardTour/BoardTour';
import ExpressImeIcon from '../ExpressImeIcons';
import QuickSuggestionTrack from '../CommunicationSupport/QuickSuggestionTrack';
import * as serviceWorker from '../../../registerServiceWorker';
import { createLocalExpressionDraft } from '../../../common/communicationSupport/localData';

jest.mock('../../Communicator/CommunicatorDialog', () => 'mock-communicator-dialog');
jest.mock('../../UI/PrintBoardButton', () => 'mock-print-board');

jest.mock('react-intl', () => {
  const React = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    FormattedMessage: ({ defaultMessage, id }) =>
      React.createElement('span', null, defaultMessage || id || ''),
    injectIntl: Component => props =>
      React.createElement(Component, {
        ...props,
        intl: {
          messages: {},
          formatMessage: message =>
            (message && (message.defaultMessage || message.id)) || ''
        }
      })
  };
});

jest.mock(
  '../CommunicationSupport',
  () =>
    function CommunicationSupportFeature() {
      return null;
    }
);
jest.mock(
  '../Output',
  () =>
    function MockOutputContainer() {
      return <div className="MockOutputContainer" />;
    }
);

const intlMock = {
  messages: {},
  formatMessage: msg => msg.defaultMessage || msg.id || ''
};

const ISSUE_CODE_RE = /\b(?:S0[1-9]|N3[0-9]|R-0[0-2][0-9]|H[0-2][0-9]|X[0-2][0-9]|G0[1-4]|I0[1-7])\b/;

function assertAllPatientControlsIconPairedAndClean(rootNode) {
  const buttons = Array.from(rootNode.querySelectorAll('button'));
  buttons.forEach(btn => {
    if (btn.classList.contains('ExpressImeDrawerBackdrop')) return;
    const hasGraphic = Boolean(btn.querySelector('svg, img'));
    expect(hasGraphic).toBe(true);
    expect(ISSUE_CODE_RE.test(btn.textContent || '')).toBe(false);
    expect(ISSUE_CODE_RE.test(btn.getAttribute('aria-label') || '')).toBe(
      false
    );
  });

  const statuses = Array.from(rootNode.querySelectorAll('[role="status"]'));
  statuses.forEach(st => {
    const hasGraphic = Boolean(st.querySelector('svg, img'));
    expect(hasGraphic).toBe(true);
    expect(ISSUE_CODE_RE.test(st.textContent || '')).toBe(false);
  });
}

describe('Batch 13A Patient Expression IME 4-Zone 5-Key Architecture', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.matchMedia =
      window.matchMedia ||
      function matchMediaStub() {
        return {
          matches: false,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {}
        };
      };
    jest.useRealTimers();
  });

  test.each([
    ['pantry', '/symbols/snacks.png'],
    ['favorites', '/symbols/favorite-snacks.png'],
    ['legacy', '/symbols/old-snacks.png'],
    ['no-image', null]
  ])('uses the current folder card from %s in the breadcrumb', (parentId, image) => {
    const board = { id: 'snacks', name: '零食', tiles: [] };
    const boards = [
      { id: 'pantry', tiles: [{ loadBoard: board.id, image: '/symbols/snacks.png' }] },
      { id: 'favorites', tiles: [{ loadBoard: board.id, image: '/symbols/favorite-snacks.png' }] },
      { id: 'legacy', tiles: [{ loadBoard: 'old-snacks', label: '零食', image: '/symbols/old-snacks.png' }] },
      { id: 'no-image', tiles: [{ loadBoard: board.id }] },
      board
    ];
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={board}
        boards={boards}
        navHistory={[parentId, board.id]}
        disableBackButton={false}
      />
    );
    wrapper.setState({ coreMode: 'express', dTab: 'keyboard' });

    const title = wrapper.find('.Board__subboardTitle');
    expect(title.find('strong').text()).toBe('零食');
    if (image) {
      expect(title.find('img').props()).toMatchObject({ src: image, alt: '' });
      expect(title.find(ExpressImeIcon)).toHaveLength(0);
    } else {
      expect(title.find('img')).toHaveLength(0);
      expect(title.find(ExpressImeIcon).prop('kind')).toBe('folder');
    }
    wrapper.unmount();
  });

  test('returns directly to the communicator root through native navigation', () => {
    const communicator = { rootBoard: 'custom-home' };
    const output = [{ id: 'water', label: '水' }];
    const navHistory = ['alternate-gallery', 'pantry', 'snacks'];
    const initial = { activeBoardId: 'snacks', navHistory, output };
    let state = initial;
    const onRequestToRootBoard = jest.fn(id =>
      toRootBoard(id)(action => { state = boardReducer(state, action); }, () => ({ board: state }))
    );
    const onRequestPreviousBoard = jest.fn();
    const wrapper = shallow(
      <Board intl={intlMock} board={{ id: 'snacks', tiles: [] }}
        communicator={communicator} navHistory={navHistory} output={output}
        disableBackButton={false} onRequestPreviousBoard={onRequestPreviousBoard}
        onRequestToRootBoard={onRequestToRootBoard} />
    );
    wrapper.setState({ coreMode: 'express', dTab: 'keyboard' });
    wrapper.find('button.Board__subboardBack').first().simulate('click');
    expect(onRequestPreviousBoard).toHaveBeenCalledTimes(1);
    const home = wrapper.find('button.Board__subboardHome');
    expect(home.find(ExpressImeIcon).prop('kind')).toBe('home');
    home.simulate('click');
    expect(onRequestToRootBoard).toHaveBeenCalledWith(communicator.rootBoard);
    expect(state).toMatchObject({ activeBoardId: 'custom-home', navHistory: ['custom-home'] });
    expect(state.output).toBe(output);
    wrapper.setProps({ board: { id: 'custom-home', tiles: [] }, disableBackButton: true });
    expect(wrapper.find('button.Board__subboardHome')).toHaveLength(0);
    wrapper.unmount();
  });

  test('keeps menu, mode switch, and SOS in a single sticky header that stays reachable when shrunk', () => {
    const onOpenEmergency = jest.fn();
    const wrapper = shallow(
      <Board intl={intlMock} board={{ id: 'root', tiles: [] }} isLocked
        initialCoreMode="express" onOpenEmergency={onOpenEmergency} />
    );
    const header = () => wrapper.find('header.Board__zoneABar');
    expect(wrapper.find('.Board__zoneA')).toHaveLength(0);
    expect(wrapper.find('.Board__expandTopCue')).toHaveLength(0);
    expect(header().find('button').map(button => button.prop('className'))).toEqual([
      'Board__menuBtn', 'Board__alarmBtn'
    ]);
    expect(header().find(AsymmetricModeSwitch).prop('id')).toBe('boardCoreModeSwitch');
    expect(header().find('#btnBoardMenu').find(ExpressImeIcon).prop('kind')).toBe('menu');
    header().find('#btnBoardMenu').simulate('click');
    expect(wrapper.find(BoardMenuDrawer).prop('open')).toBe(true);
    wrapper.find(BoardMenuDrawer).prop('onClose')();

    const switchTrack = () => header().find(AsymmetricModeSwitch).filter('#boardCoreModeSwitch').dive();
    expect(switchTrack().find('.is-active').prop('data-switch-key')).toBe('express');
    const clickInactive = () => switchTrack().simulate('click', {
      target: { closest: () => ({
        getAttribute: () => switchTrack().find('.is-inactive').prop('data-switch-key')
      }) }
    });
    clickInactive();
    expect(switchTrack().find('.is-active').prop('data-switch-key')).toBe('receive');
    clickInactive();

    const scroller = { scrollTop: 0, scrollHeight: 600, clientHeight: 300 };
    wrapper.instance().boardContainerRef.current = scroller;
    wrapper.find('#BoardTilesContainer').simulate('wheel', { deltaY: 70 });
    expect(wrapper.find('.Board').hasClass('Board--auxiliaryCollapsed')).toBe(true);
    expect(header().prop('aria-hidden')).toBeUndefined();
    expect(header().find('#boardCoreModeSwitch')).toHaveLength(1);
    expect(header().find('#btnBoardMenu')).toHaveLength(1);
    header().find('.Board__alarmBtn').simulate('click');
    expect(onOpenEmergency).toHaveBeenCalledTimes(1);
    wrapper.find('#BoardTilesContainer').simulate('wheel', { deltaY: -30 });
    expect(wrapper.find('.Board').hasClass('Board--auxiliaryCollapsed')).toBe(false);
    wrapper.unmount();
  });

  test('the Zone C floor holder speaks once and preserves the selected cards', () => {
    const output = Object.freeze([
      Object.freeze({ id: 'i', label: '我' }),
      Object.freeze({ id: 'pain', label: '疼' })
    ]);
    const speak = jest.fn();
    const changeOutput = jest.fn();
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', tiles: [] }}
        output={output}
        speak={speak}
        changeOutput={changeOutput}
      />
    );
    wrapper.setState({ coreMode: 'express' });

    expect(wrapper.find('.Board__zoneC button.Board__floorHolder')).toHaveLength(0);
    wrapper.find('CommunicationPassportDialog').prop('onAskToWait')();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith(
      '等一下，我在找图，请别急',
      expect.any(Function),
      {
        preferStatic: true
      }
    );
    expect(changeOutput).not.toHaveBeenCalled();
    expect(wrapper.instance().props.output.map(tile => tile.id)).toEqual([
      'i',
      'pain'
    ]);
    wrapper.unmount();
  });

  test.each([
    [['SkBQMRqpX5t-', 'tyj-feel-cold'], ['不', '冷'], '我 不 冷', '我，不，冷'],
    [['pi-home-pain'], ['我痛'], '我 疼', '我，疼']
  ])(
    'preserves composition when Zone C adds %j',
    (tileIds, labels, sentence, autoText) => {
      jest.useFakeTimers();
      const stockTiles = boardsFixture.advanced.flatMap(board => board.tiles);
      const board = {
        id: 'root',
        name: '常用词',
        tiles: tileIds.map(id => stockTiles.find(tile => tile.id === id))
      };
      const changeOutput = jest.fn();
      const speak = jest.fn();
      const intl = {
        messages: zhMessages,
        formatMessage: ({ id }) => zhMessages[id] || id
      };
      const wrapper = shallow(
        <Board
          intl={intl}
          board={board}
          output={[{ id: 'i', label: '我' }]}
          speak={speak}
          changeOutput={changeOutput}
        />
      );
      wrapper.setState({ coreMode: 'express' });

      for (const label of labels) {
        const button = wrapper
          .find(QuickSuggestionTrack).dive()
          .find('button.Board__zoneCItem')
          .filterWhere(item => item.find('span').text() === label);
        expect(button).toHaveLength(1);
        button.simulate('click');
        wrapper.setProps({ output: changeOutput.mock.calls.slice(-1)[0][0] });
      }

      const output = wrapper.instance().props.output;
      expect(output.slice(1).map(tile => tile.standaloneVocalization)).toEqual(
        labels.map(() => true)
      );
      expect(createExpressionPlaybackFrames(output)).toEqual([
        { type: 'speech', text: sentence }
      ]);
      wrapper.instance().startAutoCountdown();
      jest.advanceTimersByTime(5000);
      expect(speak).toHaveBeenCalledWith(autoText, expect.any(Function));
      wrapper.unmount();
    }
  );

  test('defaults to expression on first visit and still isolates and remembers the receiver', () => {
    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={{
          id: 'root',
          name: '默认图库',
          tiles: [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }]
        }}
      />
    );

    expect(wrapper.state('coreMode')).toBe('express');
    expect(wrapper.find('.Board__receiveStage').prop('hidden')).toBe(true);
    wrapper.find('#boardCoreModeSwitch').prop('onChange')('receive');
    expect(window.localStorage.getItem('tuyujia-last-tab')).toBe('receive');
    expect(wrapper.state('coreMode')).toBe('receive');
    expect(wrapper.find('.Board__receiveStage').prop('hidden')).toBeUndefined();
    expect(wrapper.find('.Board__zoneB').prop('hidden')).toBe(true);
    expect(wrapper.find('.Board__zoneC').prop('hidden')).toBe(true);
    expect(wrapper.find('.Board__zoneD').prop('hidden')).toBe(true);

    // Zone A never collapses while in receive mode
    wrapper.setState({ compactViewport: true });
    wrapper.instance().setZoneACollapsed(true);
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(false);

    // Switch to express mode and verify persistence + role isolation flip
    wrapper.find('#boardCoreModeSwitch').prop('onChange')('express');
    expect(wrapper.state('coreMode')).toBe('express');
    expect(window.localStorage.getItem('tuyujia-last-tab')).toBe('express');
    expect(wrapper.find('.Board__receiveStage').prop('hidden')).toBe(true);
    expect(wrapper.find('.Board__zoneB').prop('hidden')).toBeUndefined();
    expect(wrapper.find('.Board__zoneC').prop('hidden')).toBeUndefined();
    expect(wrapper.find('.Board__zoneD').prop('hidden')).toBeUndefined();

    // No 56px bottom safety bar exists anywhere
    expect(wrapper.find('footer.zone-e').exists()).toBe(false);
    wrapper.unmount();
  });

  test('AsymmetricModeSwitch enforces 84%/16% zero-text inactive side and 3-way switching', () => {
    const onChange = jest.fn();
    const wrapper = mount(
      <AsymmetricModeSwitch
        id="testSwitch"
        ariaLabel="双核心模式切换"
        value="express"
        leftOption={{
          key: 'express',
          label: '他点图，帮他说',
          activeIcon: 'expressFlow',
          inactiveIcon: 'expressCompact'
        }}
        rightOption={{
          key: 'receive',
          label: '我说，出图给他看',
          activeIcon: 'receiveFlow',
          inactiveIcon: 'receiveCompact'
        }}
        onChange={onChange}
      />
    );

    const activeSeg = wrapper.find('.ExpressImeSwitch__seg.is-active');
    const inactiveSeg = wrapper.find('.ExpressImeSwitch__seg.is-inactive');
    expect(activeSeg.text()).toContain('他点图，帮他说');
    // Redline #1 exception: collapsed 16% inactive segment has icon ONLY and ZERO text!
    expect(inactiveSeg.find('svg').exists()).toBe(true);
    expect(
      inactiveSeg
        .text()
        .replace(/→/g, '')
        .trim()
    ).toBe('');

    // 1. Click whole track toggles
    wrapper.find('div#testSwitch').simulate('click');
    expect(onChange).toHaveBeenLastCalledWith('receive');

    // 2. Click 16% segment switches directly
    onChange.mockClear();
    inactiveSeg.simulate('click');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('receive');

    // 3. Horizontal swipe >= 24px switches without double-toggling on synthetic click
    onChange.mockClear();
    const track = wrapper.find('div#testSwitch');
    track.simulate('pointerDown', { clientX: 40, clientY: 20, pointerId: 1 });
    track.simulate('pointerMove', { clientX: 72, clientY: 22, pointerId: 1 });
    track.simulate('pointerUp', { pointerId: 1 });
    track.simulate('click');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('receive');

    wrapper.unmount();
  });

  test('expanded tools keep the unified single-row top bar shrunk on scroll and expanded at top with no cue', () => {
    const wrapper = shallow(
      <Board
        intl={intlMock}
        isLocked
        initialCoreMode="express"
        board={{
          id: 'root',
          name: '默认图库',
          tiles: [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }]
        }}
      />
    );
    expect(wrapper.instance().canCollapseZoneA()).toBe(true);
    wrapper.find(BoardMenuDrawer).prop('onToggleTools')();
    wrapper.setState({ compactViewport: false });
    const scroller = {
      scrollTop: 0,
      scrollHeight: 600,
      clientHeight: 300,
      focus: jest.fn()
    };
    wrapper.instance().boardContainerRef.current = scroller;

    const tiles = () => wrapper.find('#BoardTilesContainer');

    // Downward scroll shrinks the single sticky top bar without hiding it or rendering a pull cue
    scroller.scrollTop = 48;
    tiles().simulate('scroll', { currentTarget: scroller });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);
    expect(wrapper.find('.Board__zoneA')).toHaveLength(0);
    expect(wrapper.find('.Board__expandTopCue')).toHaveLength(0);
    expect(wrapper.find('header.Board__zoneABar #boardCoreModeSwitch')).toHaveLength(1);
    expect(wrapper.find('header.Board__zoneABar [inert]')).toHaveLength(0);

    // Mid-scroll upward return keeps the bar compact until reaching the top
    scroller.scrollTop = 18;
    tiles().simulate('scroll', { currentTarget: scroller });
    tiles().simulate('wheel', { deltaY: -30 });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);

    // Returning to top restores full comfortable height automatically
    scroller.scrollTop = 0;
    tiles().simulate('scroll', { currentTarget: scroller });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(false);

    const galleryBar = wrapper.find('.Board__zoneDSwitchWrap');
    expect(galleryBar.children()).toHaveLength(1);
    expect(galleryBar.find(AsymmetricModeSwitch)).toHaveLength(1);

    tiles().simulate('wheel', { deltaY: 70 });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);
    scroller.scrollTop = 0;
    tiles().simulate('wheel', { deltaY: -30 });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(false);
    scroller.scrollHeight = 300;
    tiles().simulate('wheel', { deltaY: 70 });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(false);
    wrapper.unmount();
  });

  test('Zone C lights up 48px "整理成句" button only when >= 1 card is selected, and syncs gallery name in Zone D', () => {
    const switchBoard = jest.fn();
    const changeOutput = jest.fn();
    const boards = [
      {
        id: 'root',
        name: '默认图库',
        tiles: [{ id: 'water', label: '我要喝水', image: '/water.svg' }]
      },
      {
        id: 'dad-board',
        name: '爸爸常用图库',
        author: 'Family',
        hidden: false,
        tiles: [{ id: 'warm', label: '喝温水', image: '/warm.svg' }]
      }
    ];

    const wrapper = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={boards[0]}
        boards={boards}
        communicator={{ rootBoard: 'root', boards: ['root', 'dad-board'] }}
        switchBoard={switchBoard}
        changeOutput={changeOutput}
        output={[]}
      />
    );

    // Empty output: shows [⭐ 高频], hides [✨ 整理成句]
    expect(wrapper.find('#btnOrganizeSentence').exists()).toBe(false);
    expect(wrapper.find('.Board__zoneCTag').text()).toContain('高频');

    // Select >= 1 card: leftmost lights up [✨ 整理成句]
    wrapper.setProps({
      output: [{ id: 'water', label: '我要喝水', image: '/water.svg' }]
    });
    expect(wrapper.find('#btnOrganizeSentence').exists()).toBe(true);
    expect(wrapper.find('#btnOrganizeSentence').text()).toContain('整理成句');

    // Switch gallery via menu handler -> updates Zone D 84% switch bar label & switches board
    wrapper.instance().handleSelectGallery({
      id: 'dad-board',
      boardId: 'dad-board',
      name: '爸爸常用图库'
    });
    expect(switchBoard).toHaveBeenCalledWith('dad-board');
    expect(wrapper.find('#boardDZoneSwitch').prop('leftOption').label).toBe(
      '默认图库'
    );
    wrapper.setProps({ board: boards[1] });
    expect(wrapper.find('#boardDZoneSwitch').prop('leftOption').label).toBe(
      '爸爸常用图库'
    );

    // Switch Zone D to Saved Phrases tab and tap "上屏"
    wrapper.find('#boardDZoneSwitch').prop('onChange')('phrases');
    expect(wrapper.find('.Board__phrasesScroll').exists()).toBe(true);
    wrapper
      .find('.Board__phraseActBtn')
      .first()
      .simulate('click');
    expect(changeOutput).toHaveBeenCalled();

    wrapper.unmount();
  });

  test('CandidateSentencesDialog enforces patient-only confirmation, prefix deduplication, negation preservation, and S05 auto-read guard', () => {
    jest.useFakeTimers();

    // R-006 prefix deduplication: "我 + 要 + 我想上厕所" -> "我想上厕所。"
    expect(
      synthesizeNaturalBaseSentence([
        { label: '我' },
        { label: '要' },
        { label: '我想上厕所' }
      ])
    ).toBe('我想上厕所。');

    // G02 negation preservation: "要 + 我要喝水 + 不" keeps negation and deduplicates core
    const negBatch = buildCandidateSentenceBatch(
      [{ label: '要' }, { label: '我要喝水' }, { label: '不' }],
      0
    );
    expect(negBatch[0].text).toContain('不要');
    expect(negBatch[0].text).not.toContain('不要要');

    const speak = jest.fn();
    const cancelSpeech = jest.fn();
    const selectedCards = [
      { id: 'want', label: '要', image: '/want.svg' },
      { id: 'water', label: '我要喝水', image: '/water.svg' }
    ];

    const wrapper = mount(
      <MemoryRouter>
        <Board
          intl={intlMock}
          initialCoreMode="express"
          board={{ id: 'root', name: '默认图库', tiles: selectedCards }}
          output={selectedCards}
          speak={speak}
          cancelSpeech={cancelSpeech}
        />
      </MemoryRouter>
    );

    const boardInstance = wrapper.find('Board').instance();
    act(() => {
      boardInstance.handleOpenCandidates();
    });
    wrapper.update();

    expect(wrapper.find(CandidateSentencesDialog).prop('open')).toBe(true);
    // Default auto-read is OFF -> advancing timers must NOT speak anything
    act(() => {
      jest.advanceTimersByTime(6000);
    });
    expect(speak).not.toHaveBeenCalled();

    // Start 5s auto-read countdown and cancel in 1 tap -> 0 speech
    act(() => {
      boardInstance.startAutoCountdown();
    });
    wrapper.update();
    expect(boardInstance.state.autoReadCountdownSec).toBe(5);
    act(() => {
      boardInstance.cancelAutoCountdown(true);
      jest.advanceTimersByTime(6000);
    });
    expect(speak).not.toHaveBeenCalled();

    // Let 5s auto-read finish -> speaks ONLY patient's own selected cards, NEVER unconfirmed candidate!
    act(() => {
      boardInstance.startAutoCountdown();
      jest.advanceTimersByTime(5000);
    });
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe('要，我要喝水');

    // Auditioning a candidate NEVER locks confirmation
    speak.mockClear();
    const firstCand = boardInstance.state.candidateItems[0];
    act(() => {
      boardInstance.handleAuditionCandidate(firstCand);
    });
    expect(speak).toHaveBeenCalledWith(firstCand.text, expect.any(Function));
    expect(boardInstance.state.confirmedCandidateId).toBeNull();

    // Only explicit patient confirmation locks, and overturn unlocks
    act(() => {
      boardInstance.handleConfirmCandidateByPatient(firstCand.id);
    });
    expect(boardInstance.state.confirmedCandidateId).toBe(firstCand.id);

    // Suspend to paged fullscreen and clarify, then return restoring exact batch, confirmation & scrollTop
    act(() => {
      const renderState = boardInstance.state;
      boardInstance.saveCandidateScrollTop(84);
      expect(boardInstance.state).toBe(renderState);
      boardInstance.handleShowCandidatePaged(0);
    });
    expect(boardInstance.state.candidatesOpen).toBe(false);
    expect(boardInstance.state.fullShowOpen).toBe(true);
    act(() => {
      boardInstance.handleCloseFullShow();
    });
    expect(boardInstance.state.candidatesOpen).toBe(true);
    expect(boardInstance.state.confirmedCandidateId).toBe(firstCand.id);
    expect(boardInstance.getCandidateSavedScrollTop()).toBe(84);
    expect(createLocalExpressionDraft().load().status).toBe('cleared');

    act(() => {
      boardInstance.handleOverturnCandidate();
    });
    expect(boardInstance.state.confirmedCandidateId).toBeNull();

    // Whole-group rejection preserves original selected cards
    act(() => {
      boardInstance.handleRejectAllCandidates();
    });
    expect(boardInstance.state.candidatesRejected).toBe(true);
    expect(wrapper.find('Board').prop('output')).toEqual(selectedCards);

    assertAllPatientControlsIconPairedAndClean(document.body);
    wrapper.unmount();
  });

  test('keeps the original order above candidate-specific negation pictures', () => {
    const symbols = [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }];
    const candidates = buildCandidateSentenceBatch(symbols);
    expect(candidates[0].tokens[0].label).toBe('不');
    const wrapper = mount(
      <CandidateSentencesDialog
        open
        symbols={symbols}
        candidates={candidates}
        confirmedId={candidates[0].id}
      />
    );
    const labels = strip =>
      strip.find('.ExpressImeOrigChip > span').map(chip => chip.text());
    expect(labels(wrapper.find('.ExpressImeCandOrigStrip'))).toEqual([
      '是',
      '不'
    ]);
    expect(wrapper.find('.ExpressImeCandCard').everyWhere(card =>
      card.find('img[data-patient-icon="negative"]').exists() ||
      card.find('img[src="/symbols/tuyujia/dont-want.svg"]').exists()
    )).toBe(true);
    wrapper.unmount();
  });

  test('routing back after starting a new phrase does not present a cold-start draft prompt', () => {
    const props = {
      intl: intlMock,
      board: { id: 'root', tiles: [] },
      output: []
    };
    const original = shallow(<Board {...props} />);
    original.setProps({ output: [{ id: 'water', label: '水' }] });
    original.unmount();
    const returned = shallow(<Board {...props} />);
    expect(returned.state('draftModalOpen')).toBe(false);
    expect(
      returned.state('pendingDraftRecord').snapshot.pipeline.outputSnapshot[0]
        .label
    ).toBe('水');
    returned.unmount();
  });

  test.each([false, true])(
    'defers draft until explicit continuation (rehydrated: %s)',
    rehydrated => {
      jest.useFakeTimers('modern');
      const draftService = createLocalExpressionDraft();
      const cards = [
        { id: 'w1', label: '我要', image: '/want.svg' },
        { id: 'w2', label: '喝水', image: '/water.svg' }
      ];
      draftService.load();
      draftService.save({
        pipeline: {
          contractVersion: 1,
          outputSnapshot: cards,
          candidateSentences: ['我要喝水。'],
          selectedIndex: null
        },
        rejected: false,
        candidateFeedbackEntries: []
      });

      const changeOutput = jest.fn();
      const liveOutput = rehydrated
        ? cards.map(card => ({ ...card, sound: '/local.mp3' }))
        : [];
      const wrapper = mount(
        <MemoryRouter>
          <Board
            intl={intlMock}
            board={{ id: 'root', name: '默认图库', tiles: [] }}
            output={liveOutput}
            changeOutput={changeOutput}
          />
        </MemoryRouter>
      );

      const continueButton = () =>
        wrapper.find('button#express-ime-draft-continue');
      expect(continueButton().text()).toContain('继续这句');
      expect(
        wrapper.find('.ExpressImeDraftSeq img').map(img => img.prop('src'))
      ).toEqual(['/want.svg', '/water.svg']);
      expect(
        wrapper
          .find('button#express-ime-draft-discard')
          .find(ExpressImeIcon)
          .prop('kind')
      ).toBe('trash');
      expect(wrapper.find('.DraftNotice .ExpressImeModalBtns button')).toHaveLength(3);
      assertAllPatientControlsIconPairedAndClean(document.body);

      act(() => jest.advanceTimersByTime(7999));
      wrapper.update();
      expect(wrapper.find('.DraftNotice').text()).toContain('1 秒后收起');
      expect(changeOutput).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      wrapper.update();

      expect(wrapper.find('.DraftNotice').prop('data-leaving')).toBe(true);
      act(() => jest.advanceTimersByTime(280));
      wrapper.update();
      expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(false);
      expect(changeOutput).not.toHaveBeenCalled();
      expect(wrapper.find(BoardMenuDrawer).prop('hasDeferredDraft')).toBe(true);
      act(() => wrapper.find(BoardMenuDrawer).prop('onOpenDeferredDraft')());
      wrapper.update();
      continueButton().simulate('click');
      if (rehydrated) {
        expect(changeOutput).not.toHaveBeenCalled();
        expect(wrapper.find(Board).prop('output')).toBe(liveOutput);
      } else {
        expect(changeOutput).toHaveBeenCalledTimes(1);
        expect(changeOutput).toHaveBeenCalledWith(cards);
      }
      expect(draftService.load().snapshot.pipeline.outputSnapshot).toEqual(
        cards
      );
      wrapper.unmount();
      jest.useRealTimers();
    }
  );

  function mountPendingDraft(output = []) {
    const cards = [{ id: 'no', label: '不' }, { id: 'water', label: '水' }];
    const service = createLocalExpressionDraft();
    service.save({ pipeline: { contractVersion: 1, outputSnapshot: cards, candidateSentences: [] } });
    const changeOutput = jest.fn();
    const view = shallow(<Board intl={intlMock} board={{ id: 'root', tiles: [] }}
      output={output} changeOutput={changeOutput} />);
    return { view, cards, service, changeOutput };
  }

  test('failed discard keeps both sentences and reports failure until verified', () => {
    const current = [{ id: 'pain', label: '疼' }];
    const { view, cards, service, changeOutput } = mountPendingDraft(current);
    const board = view.instance();
    const write = jest.spyOn(board.draftService, 'save').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    board.handleDraftDiscard();
    expect(changeOutput).not.toHaveBeenCalled();
    expect(view.state('pendingDraftRecord').snapshot.pipeline.outputSnapshot)
      .toEqual(expect.arrayContaining(cards.map(card => expect.objectContaining(card))));
    expect(view.state('draftSaveError')).toBeTruthy();
    expect(view.state('toastMessage')).not.toMatch(/已丢弃/);
    board.handleDraftDiscard();
    expect(view.state('draftSaveError')).toBeFalsy();
    expect(changeOutput).not.toHaveBeenCalled();
    expect(service.load().snapshot.pipeline.outputSnapshot[0].label).toBe('疼');
    board.handleDraftUndo();
    expect(changeOutput).toHaveBeenCalledWith(
      expect.arrayContaining(cards.map(card => expect.objectContaining(card)))
    );
    write.mockRestore();
    view.unmount();
  });

  test('later keeps the old negation and new sentence across local reload', () => {
    const { view, service } = mountPendingDraft();
    view.instance().deferDraft();
    view.setProps({ output: [{ id: 'pain', label: '疼' }] });
    const saved = service.load();
    expect(saved.snapshot.pipeline.outputSnapshot.map(card => card.label)).toEqual(['疼']);
    expect(saved.recovery.deferred.snapshot.pipeline.outputSnapshot.map(card => card.label))
      .toEqual(['不', '水']);
    expect(view.state('pendingDraftRecord').snapshot.pipeline.outputSnapshot[0].label).toBe('不');
    view.unmount();
  });

  test('draft write errors persist through toast expiry and clear on a successful retry', () => {
    jest.useFakeTimers();
    const { view } = mountPendingDraft();
    const board = view.instance();
    board.deferDraft();
    const write = jest.spyOn(board.draftService, 'save').mockImplementationOnce(() => {
      throw new Error('quota');
    });
    view.setProps({ output: [{ id: 'pain', label: '疼' }] });
    board.showToast('测试提醒');
    jest.advanceTimersByTime(10000);
    expect(view.state('draftSaveError')).toBeTruthy();
    board.persistActiveExpressionDraft(board.props.output);
    expect(view.state('draftSaveError')).toBeFalsy();
    write.mockRestore();
    view.unmount();
    jest.useRealTimers();
  });

  test('cancel keeps the draft, reduced motion removes progress and defers once', () => {
    jest.useFakeTimers('modern');
    const media = window.matchMedia;
    const hidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    window.matchMedia = () => ({ matches: true });
    const onDiscard = jest.fn();
    const onDefer = jest.fn();
    const view = mount(<DraftRecoveryModal open draftCards={[{ id: 'no', label: '不' }]}
      onDiscard={onDiscard} onContinue={jest.fn()} onDefer={onDefer} />);
    try {
      view.find('#express-ime-draft-discard').simulate('click');
      expect(view.text()).toContain('不');
      view.find('button').filterWhere(button => button.text() === '保留草稿').simulate('click');
      view.find('aside').simulate('blur', { relatedTarget: document.body });
      expect(onDiscard).not.toHaveBeenCalled();
      expect(view.find('#express-ime-draft-discard')).toHaveLength(1);
      const css = require('fs').readFileSync(require('path').join(__dirname, '../Board.css'), 'utf8');
      expect(css).toMatch(/prefers-reduced-motion: reduce[^}]+\.ExpressImeDraftContinue__progress\s*\{[^}]+animation: none/);
      expect(css).toMatch(/prefers-reduced-motion: reduce[^}]+\.DraftNotice\[data-leaving="true"\]\s*\{[^}]+transform: none/);
      act(() => jest.advanceTimersByTime(8000));
      expect(onDefer).toHaveBeenCalledTimes(1);
      act(() => jest.advanceTimersByTime(500));
      expect(onDefer).toHaveBeenCalledTimes(1);
    } finally {
      view.unmount();
      if (hidden) Object.defineProperty(document, 'hidden', hidden);
      else delete document.hidden;
      window.matchMedia = media;
      jest.useRealTimers();
    }
  });

  test('a waiting worker only marks the menu and activation requires a successful draft save', async () => {
    const output = [{ id: 'w2', label: '喝水', image: '/water.svg' }];
    const wrapper = shallow(
      <Board
        intl={intlMock}
        output={output}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
      />
    );
    const apply = jest
      .spyOn(serviceWorker, 'checkForServiceWorkerUpdate')
      .mockImplementation(async ({ beforeActivate }) => {
        try {
          await beforeActivate();
        } catch (_) {
          return { status: 'error', reason: 'before-activate-failed' };
        }
        expect(
          createLocalExpressionDraft().load().snapshot.pipeline.outputSnapshot
        ).toEqual([expect.objectContaining(output[0])]);
        return { status: 'switching' };
      });
    try {
      window.dispatchEvent(
        new CustomEvent(serviceWorker.SW_WAITING_UPDATE_EVENT, {
          detail: { hasWaitingUpdate: true }
        })
      );

      expect(wrapper.find('#btnBoardMenu .Board__menuUpdateDot')).toHaveLength(
        1
      );
      expect(wrapper.instance().props.output).toBe(output);
      expect(wrapper.find(BoardMenuDrawer).prop('open')).toBe(false);
      expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(false);
      expect(wrapper.state('toastMessage')).toBe('发现新版本');
      expect(wrapper.state('toastIsUpdate')).toBe(true);
      expect(apply).not.toHaveBeenCalled();

      wrapper.find('#btnBoardMenu').simulate('click');
      const drawer = () => wrapper.find(BoardMenuDrawer);
      const safeUpdate = () => drawer().prop('onSafeUpdate')();
      expect(drawer().prop('hasWaitingUpdate')).toBe(true);

      wrapper.setState({
        fullShowOpen: true,
        emergencyOpen: true,
        clarificationRequest: {}
      });
      expect(drawer().prop('hasWaitingUpdate')).toBe(false);
      await safeUpdate();
      expect(apply).not.toHaveBeenCalled();
      wrapper.setState({
        fullShowOpen: false,
        emergencyOpen: false,
        clarificationRequest: null
      });

      jest
        .spyOn(wrapper.instance().draftService, 'save')
        .mockImplementationOnce(() => {
          throw new Error('Storage unavailable');
        });
      await safeUpdate();
      expect(drawer().prop('updateStatus')).toBe('error');
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(1);
      expect(wrapper.instance().props.output).toBe(output);

      await safeUpdate();
      expect(apply).toHaveBeenCalledTimes(2);
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(0);

      wrapper.setState({ hasWaitingUpdate: true, updateInProgress: false });
      apply.mockResolvedValueOnce({
        status: 'error',
        reason: 'no-waiting-worker'
      });
      await safeUpdate();
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(0);
      expect(wrapper.state('updateStatus')).toBe('error');
    } finally {
      apply.mockRestore();
      wrapper.unmount();
    }
  });

  test('empty notices never reserve a slot and a stale exit cannot clear a replacement', () => {
    const wrapper = shallow(<Board intl={intlMock} initialCoreMode="express" board={{ id:'root', tiles:[] }} />);
    try {
      const board = wrapper.instance();
      board.showToast('  ', 'info', 2);
      board.showToast('提示');
      const first = wrapper.find(require('@material-ui/core/Snackbar').default).first();
      expect(first.prop('open')).toBe(true);
      first.prop('onClose')(null, 'timeout');
      board.showToast('提示');
      first.prop('onExited')();
      expect(wrapper.state('toastMessage')).toBe('提示');
      expect(wrapper.state('toastOpen')).toBe(true);
    } finally {
      wrapper.unmount();
    }
  });

  test('update notice wins over mode and stays mounted for the 280ms exit', () => {
    jest.useFakeTimers();
    const wrapper = shallow(<Board intl={intlMock} initialCoreMode="express"
      board={{ id:'root', tiles:[] }} />);
    try {
      wrapper.instance().markUpdate();
      wrapper.instance().showToast('操作');
      expect(wrapper.state('toastMessage')).toBe('发现新版本');
      const toast = wrapper.find(require('@material-ui/core/Snackbar').default).first();
      expect(toast.prop('autoHideDuration')).toBe(6000);
      expect(toast.prop('transitionDuration').exit).toBe(280);
      toast.prop('onClose')(null, 'timeout');
      expect(wrapper.state('toastOpen')).toBe(false);
      expect(wrapper.state('toastMessage')).toBeTruthy();
      toast.prop('onExited')();
      expect(wrapper.state('toastMessage')).toBe('');
      expect(wrapper.state('toastIsUpdate')).toBe(false);
      expect(wrapper.state('hasWaitingUpdate')).toBe(true);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  });

  test('update toast lets users trigger SW update directly with draft save or dismiss without reloading', async () => {
    const Snackbar = require('@material-ui/core/Snackbar').default;
    const output = [{ id: 't1', label: '要水', image: '/water.svg' }];
    const origLocation = window.location;
    let passedReloadPage;
    let finishUpdate;
    const updateDone = new Promise(resolve => {
      finishUpdate = resolve;
    });
    const apply = jest
      .spyOn(serviceWorker, 'checkForServiceWorkerUpdate')
      .mockImplementation(async ({ beforeActivate, onSwitching, reloadPage }) => {
        passedReloadPage = reloadPage;
        await beforeActivate();
        onSwitching();
        finishUpdate();
        return { status: 'switching' };
      });
    const wrapper = shallow(
      <Board
        intl={intlMock}
        output={output}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
      />
    );
    const saveDraftSpy = jest.spyOn(wrapper.instance(), 'persistActiveExpressionDraft');
    try {
      wrapper.instance().markUpdate();
      expect(wrapper.find(BoardMenuDrawer).prop('open')).toBe(false);
      const getActions = () =>
        shallow(<div>{wrapper.find(Snackbar).first().prop('action')}</div>);

      // Dismiss ("稍后") closes toast without calling SW update or clearing hasWaitingUpdate
      const dismissBtn = getActions().find('.Board__toastDismissBtn');
      expect(dismissBtn.text()).toBe('稍后');
      dismissBtn.simulate('click');
      expect(wrapper.state('toastOpen')).toBe(false);
      expect(wrapper.state('hasWaitingUpdate')).toBe(true);
      expect(apply).not.toHaveBeenCalled();

      // Re-open toast and click "立即更新"
      wrapper.instance().showUpdateToast();
      expect(wrapper.state('toastOpen')).toBe(true);
      expect(wrapper.state('toastMessage')).toBe('发现新版本');
      const updateBtn = getActions().find('.Board__toastUpdateBtn');
      expect(updateBtn.text()).toBe('立即更新');

      updateBtn.simulate('click');
      await updateDone;
      await Promise.resolve();
      await Promise.resolve();
      expect(apply).toHaveBeenCalledTimes(1);
      expect(saveDraftSpy).toHaveBeenCalledWith(output, true);
      expect(typeof passedReloadPage).toBe('function');
      expect(wrapper.state('updateStatus')).toBe('switching');
      expect(wrapper.state('hasWaitingUpdate')).toBe(false);
      expect(wrapper.find(Snackbar).first().prop('autoHideDuration')).toBeNull();

      // Verify CSS allows clicking actions and prevents overflow/clipping
      const css = require('fs').readFileSync(
        require('path').join(__dirname, '../Board.css'),
        'utf8'
      );
      expect(css).toMatch(/\.Board__toast\s+\.MuiSnackbarContent-action\s*\{[^}]*pointer-events:\s*auto/);
      expect(css).toMatch(/\.Board__toast\.MuiSnackbarContent-root\s*\{[^}]*flex-wrap:\s*wrap/);
      expect(css).toMatch(/\.Board__toastUpdateBtn\.MuiButton-root\s*\{[^}]*white-space:\s*nowrap/);
    } finally {
      void origLocation;
      saveDraftSpy.mockRestore();
      apply.mockRestore();
      wrapper.unmount();
    }
  });

  test('unified single prompt merges draft recovery and waiting update without deferVersionNotice or draft loss', async () => {
    const Snackbar = require('@material-ui/core/Snackbar').default;
    const draftCards = [{ id: 'water', label: '喝水', image: '/symbols/water.svg' }];
    const draftSnapshot = {
      pipeline: {
        contractVersion: 1,
        outputSnapshot: draftCards,
        candidateSentences: ['我要喝水'],
        selectedIndex: null
      },
      rejected: false,
      candidateFeedbackEntries: []
    };
    const pendingDraftRecord = {
      id: 'draft-unified-1',
      status: 'active',
      snapshot: draftSnapshot
    };
    const apply = jest
      .spyOn(serviceWorker, 'checkForServiceWorkerUpdate')
      .mockImplementation(async ({ beforeActivate, onSwitching }) => {
        await beforeActivate();
        expect(
          createLocalExpressionDraft().load().snapshot.pipeline.outputSnapshot
        ).toEqual([expect.objectContaining({ id: 'water', label: '喝水' })]);
        onSwitching();
        return { status: 'switching' };
      });
    const wrapper = shallow(
      <Board
        intl={intlMock}
        output={[]}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
      />
    );
    try {
      wrapper.setState({ draftModalOpen: true, pendingDraftRecord });
      wrapper.instance().markUpdate('next-commit-sha');
      wrapper.update();

      // Only one single DraftRecoveryModal renders both sections; Snackbar stays closed.
      expect(wrapper.instance().deferVersionNotice).toBeUndefined();
      expect(wrapper.find(DraftRecoveryModal)).toHaveLength(1);
      expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(true);
      expect(wrapper.find(DraftRecoveryModal).prop('hasPendingUpdate')).toBe(true);
      expect(wrapper.find(Snackbar).first().prop('open')).toBe(false);

      // Mount DraftRecoveryModal directly to verify dual-state vs single-state DOM
      const dualView = mount(
        <DraftRecoveryModal
          open
          draftCards={draftCards}
          draftSentence="我要喝水"
          hasPendingUpdate
          onContinue={jest.fn()}
          onDiscard={jest.fn()}
          onDefer={jest.fn()}
          onUpdateNow={jest.fn()}
          onDismissUpdate={jest.fn()}
        />
      );
      expect(dualView.find('aside.DraftNotice')).toHaveLength(1);
      expect(dualView.find('.DraftNotice__updateSection')).toHaveLength(1);
      expect(dualView.find('#express-ime-draft-continue')).toHaveLength(1);
      expect(dualView.find('#express-ime-draft-discard')).toHaveLength(1);
      expect(dualView.find('#express-ime-draft-update-now')).toHaveLength(1);
      expect(dualView.find('#express-ime-draft-update-dismiss')).toHaveLength(1);
      expect(dualView.find('button').filterWhere(btn => btn.text() === '暂不恢复')).toHaveLength(1);
      expect(dualView.find('#express-ime-draft-update-dismiss').text()).toBe('稍后更新');
      expect(dualView.find('button').filterWhere(btn => btn.text() === '稍后')).toHaveLength(0);
      dualView.unmount();

      const singleDraftView = mount(
        <DraftRecoveryModal
          open
          draftCards={draftCards}
          draftSentence="我要喝水"
          hasPendingUpdate={false}
          onContinue={jest.fn()}
          onDiscard={jest.fn()}
          onDefer={jest.fn()}
        />
      );
      expect(singleDraftView.find('aside.DraftNotice')).toHaveLength(1);
      expect(singleDraftView.find('.DraftNotice__updateSection')).toHaveLength(0);
      singleDraftView.unmount();

      // Dismissing update section hides only update section, keeping draft modal open
      wrapper.find(DraftRecoveryModal).prop('onDismissUpdate')();
      wrapper.update();
      expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(true);
      expect(wrapper.find(DraftRecoveryModal).prop('hasPendingUpdate')).toBe(false);
      expect(wrapper.state('hasWaitingUpdate')).toBe(true);
      expect(apply).not.toHaveBeenCalled();

      // Triggering update from unified modal preserves pending draft before activation
      wrapper.setState({ updateNoticeDismissedInDraft: false });
      await wrapper.find(DraftRecoveryModal).prop('onUpdateNow')();
      expect(apply).toHaveBeenCalledTimes(1);
      expect(wrapper.state('updateStatus')).toBe('switching');
      expect(wrapper.state('hasWaitingUpdate')).toBe(false);

      // Closing draft modal never spawns a deferred second-wave update toast
      wrapper.setState({ hasWaitingUpdate: true, toastOpen: false, toastIsUpdate: false });
      wrapper.find(DraftRecoveryModal).prop('onDefer')();
      wrapper.update();
      expect(wrapper.find(Snackbar).first().prop('open')).toBe(false);
    } finally {
      apply.mockRestore();
      wrapper.unmount();
    }
  });

  test('audits inline BoardTour, BoardMenuDrawer and FullScreenSentenceDialog icons and zero issue codes', () => {
    const onStage = jest.fn();
    const onClose = jest.fn();
    const tour = mount(
      <BoardTour stage="family" example="是" onStage={onStage} onClose={onClose} paused />
    );
    expect(tour.find('[role="dialog"]')).toHaveLength(0);
    expect(tour.find('.TuyujiaWelcome__pathBtn')).toHaveLength(0);
    expect(tour.find('button')).toHaveLength(4);
    expect(tour.find('svg text')).toHaveLength(0);
    expect(tour.text()).not.toContain('下一步');
    tour.find('.BoardTour__demo').simulate('click');
    expect(onStage).toHaveBeenCalledWith('demo');
    assertAllPatientControlsIconPairedAndClean(tour.getDOMNode());
    tour.find('.BoardTour__controls button').last().simulate('click');
    expect(onClose).toHaveBeenCalledTimes(1);
    tour.unmount();

    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          galleries={[
            {
              id: 'root',
              boardId: 'root',
              name: '默认图库',
              description: '标准高频图卡'
            }
          ]}
          activeGalleryId="root"
          onSelectGallery={jest.fn()}
        />
      </MemoryRouter>
    );
    assertAllPatientControlsIconPairedAndClean(document.body);
    drawer.unmount();

    const show = mount(
      <FullScreenSentenceDialog
        open
        mode="seq"
        symbols={[
          { id: '1', label: '要', image: '' },
          { id: '2', label: '温水', image: '' }
        ]}
        sentence="我要温水。"
        onClose={jest.fn()}
      />
    );
    assertAllPatientControlsIconPairedAndClean(document.body);
    show.unmount();
  });
});

describe('Board accessibility settings', () => {
  const tiles = [
    { id: 'water', label: '水' },
    { id: 'sports', label: '运动' },
    { id: 'help', label: '帮助' }
  ];
  const board = { id: 'root', tiles };
  const render = props =>
    shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={board}
        {...props}
      />
    );
  const setAccessibility = (wrapper, key, value) =>
    wrapper.find(BoardMenuDrawer).prop('onAccessibilityChange')(key, value);
  const gridChildren = wrapper => wrapper.find(Grid).prop('children');
  const keys = children => children.map(child => child.key);

  beforeEach(() => localStorage.clear());

  test('starts with the original grid, touch handlers and layout', () => {
    const wrapper = render();
    expect(wrapper.find(BoardMenuDrawer).prop('accessibility')).toEqual({
      tapDedupMs: 350,
      touchRelease: false,
      leftHanded: false,
      beginnerMask: false,
      keepScreenAwake: true,
      animatedTilesStill: false
    });
    expect(wrapper.find('.Board--leftHanded')).toHaveLength(0);
    expect(keys(gridChildren(wrapper))).toEqual(tiles.map(tile => tile.id));
    expect(
      gridChildren(wrapper).every(
        cell => !cell.props.children.props.touchRelease
      )
    ).toBe(true);
    expect(wrapper.find('#BoardTilesContainer').prop('onTouchEnd')).toBe(
      wrapper.instance().endBoardSwipe
    );
    wrapper.unmount();
  });

  test('normal drawer renders three-layer settings directly with unified persistence and collapsed more/advanced entries', () => {
    const onPreferencesChange = jest.fn();
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          onPreferencesChange={onPreferencesChange}
        />
      </MemoryRouter>
    );
    expect(drawer.find('.ExpressImeDrawer__navbarBox')).toHaveLength(0);
    expect(drawer.find('a[href="/settings/display"]').exists()).toBe(false);
    expect(drawer.find('a[href^="/settings"]')).toHaveLength(1);
    expect(drawer.find('a[data-testid="drawer-more-settings-link"]').prop('href')).toBe('/settings');
    expect(drawer.find('a[data-testid="drawer-more-settings-link"]').text()).toContain('更多设置');
    expect(drawer.find('a[data-testid="drawer-advanced-settings-link"]').exists()).toBe(false);
    expect(drawer.find('[data-testid="drawer-print-board-btn"]')).toHaveLength(0);
    expect(drawer.find('[data-testid="drawer-manage-boards-btn"]')).toHaveLength(0);
    expect(drawer.find('[data-testid="drawer-scanner-entry"]')).toHaveLength(0);
    expect(drawer.find('[data-testid="drawer-picture-finder-btn"]').exists()).toBe(true);
    ['fieldset','select','input'].forEach(tag => expect(drawer.find(tag).exists()).toBe(false));
    drawer.unmount();

    const page = mount(<DeviceSettings />);
    page.find('select').at(0).simulate('change', { target: { value: '450' } });
    page.find('select').at(1).simulate('change', { target: { value: 'still' } });
    page.find('input').at(1).simulate('change', { target: { checked: true } });
    page.find('input').last().simulate('change', { target: { checked: false } });
    page.unmount();
    const board = render();
    expect(board.find(BoardMenuDrawer).prop('accessibility')).toMatchObject({
      tapDedupMs: 450, leftHanded: true, keepScreenAwake: false, animatedTilesStill: true
    });
    board.unmount();
  });

  test('the inline operation section exposes device settings with keyboard-operable controls', () => {
    const onAccessibilityChange = jest.fn();
    const drawer = mount(<BoardAccessibilitySettings
      accessibility={{tapDedupMs:350,touchRelease:false,leftHanded:false,beginnerMask:false,keepScreenAwake:true}}
      onAccessibilityChange={onAccessibilityChange} />);
    const settings = drawer.find('fieldset.BoardAccessibilitySettings');
    const levels = settings.find('select').at(0);
    expect(levels.prop('value')).toBe(350);
    expect(levels.find('option').map(option => option.prop('value'))).toEqual([
      0,
      250,
      350,
      450
    ]);
    levels.simulate('change', { target: { value: '250' } });
    const switches = settings.find('input[type="checkbox"]');
    expect(switches.map(input => input.prop('checked'))).toEqual([
      false,
      false,
      false,
      true
    ]);
    switches.forEach((input, idx) =>
      input.simulate('change', { target: { checked: idx < 3 } })
    );
    expect(onAccessibilityChange.mock.calls).toEqual([
      ['tapDedupMs', 250],
      ['touchRelease', true],
      ['leftHanded', true],
      ['beginnerMask', true],
      ['keepScreenAwake', false]
    ]);
    drawer.unmount();
  });

  test('default filters a four-tap burst but accepts a different card', () => {
    const onTileClick = jest.fn();
    const wrapper = render({ onTileClick });
    const clock = jest.spyOn(Date, 'now');
    try {
      for (const ms of [0, 30, 60, 94]) {
        clock.mockReturnValue(1000 + ms);
        wrapper.instance().handleTileClick(tiles[0]);
      }
      wrapper.instance().handleTileClick(tiles[2]);
      expect(onTileClick.mock.calls.map(([tile]) => tile.id)).toEqual(['water', 'help']);
    } finally {
      clock.mockRestore();
      wrapper.unmount();
    }
  });

  test.each([250, 350, 450])('drops repeat hits on the same tile for %i ms', ms => {
    const onTileClick = jest.fn();
    const wrapper = render({ onTileClick });
    setAccessibility(wrapper, 'tapDedupMs', 0);
    const activate = wrapper.instance().handleTileClick;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      activate(tiles[0]);
      activate(tiles[0]);
      expect(onTileClick).toHaveBeenCalledTimes(2);
      onTileClick.mockClear();
      setAccessibility(wrapper, 'tapDedupMs', ms);
      activate(tiles[0]);
      clock.mockReturnValue(1000 + ms - 1);
      activate(tiles[0]);
      activate(tiles[2]);
      expect(onTileClick.mock.calls.map(([tile]) => tile.id)).toEqual([
        'water',
        'help'
      ]);
      clock.mockReturnValue(1000 + ms);
      activate(tiles[0]);
      expect(onTileClick).toHaveBeenCalledTimes(3);
    } finally {
      clock.mockRestore();
      wrapper.unmount();
    }
  });

  test.each([250, 450])(
    'shares the %i ms window between Zone C suggestions and grid cards',
    ms => {
      const changeOutput = jest.fn();
      const onTileClick = jest.fn();
      const wrapper = render({
        changeOutput,
        onTileClick,
        boards: [board],
        output: []
      });
      const water = () =>
        wrapper
          .find(QuickSuggestionTrack).dive()
          .find('.Board__zoneCItem')
          .filterWhere(button => button.find('span').text() === '水')
          .simulate('click');
      const gridClick = index =>
        gridChildren(wrapper)[index].props.children.props.onClick({
          stopPropagation: jest.fn()
        });
      const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
      try {
        setAccessibility(wrapper, 'tapDedupMs', 0);
        water();
        water();
        expect(changeOutput).toHaveBeenCalledTimes(2);
        changeOutput.mockClear();

        setAccessibility(wrapper, 'tapDedupMs', ms);
        water();
        clock.mockReturnValue(1000 + ms - 1);
        water();
        gridClick(0);
        gridClick(2);
        expect(changeOutput.mock.calls.map(([[tile]]) => tile.id)).toEqual([
          'water'
        ]);
        expect(onTileClick.mock.calls.map(([tile]) => tile.id)).toEqual([
          'help'
        ]);

        clock.mockReturnValue(1000 + ms);
        gridClick(0);
        water();
        expect(onTileClick.mock.calls.map(([tile]) => tile.id)).toEqual([
          'help',
          'water'
        ]);
        expect(changeOutput).toHaveBeenCalledTimes(1);
      } finally {
        clock.mockRestore();
        wrapper.unmount();
      }
    }
  );

  test('persists the drawer settings and restores the left-handed layout on remount', () => {
    const wrapper = render();
    setAccessibility(wrapper, 'tapDedupMs', 450);
    setAccessibility(wrapper, 'touchRelease', true);
    setAccessibility(wrapper, 'leftHanded', true);
    setAccessibility(wrapper, 'beginnerMask', true);
    wrapper.unmount();

    const restored = render();
    expect(restored.find('.Board--leftHanded')).toHaveLength(1);
    expect(restored.find('MockOutputContainer').prop('leftHanded')).toBe(true);
    expect(restored.find(BoardMenuDrawer).prop('accessibility')).toEqual({
      tapDedupMs: 450,
      touchRelease: true,
      leftHanded: true,
      beginnerMask: true,
      keepScreenAwake: true,
      animatedTilesStill: false
    });
    setAccessibility(restored, 'leftHanded', false);
    expect(restored.find('.Board--leftHanded')).toHaveLength(0);
    restored.unmount();
  });

  test('the shipped root keeps 16 slots visible, including the needed word-group entries', () => {
    const builtin = defaultBoards.advanced.find(item => item.id === 'root');
    const wrapper = render({ board: builtin });
    const original = gridChildren(wrapper);
    setAccessibility(wrapper, 'beginnerMask', true);
    const masked = gridChildren(wrapper);
    expect(keys(masked)).toEqual(keys(original));
    const visible = masked.filter(cell => !cell.props['aria-hidden']);
    expect(visible).toHaveLength(16);
    const linkedBoards = builtin.tiles
      .filter(tile => visible.some(cell => cell.key === tile.id))
      .map(tile => tile.loadBoard);
    expect(linkedBoards).toEqual(
      expect.arrayContaining([
        'pi-core-words-v1',
        'pi-repair-v1',
        'HJmKTw2vT-',
        'SywlK6Phv6Z'
      ])
    );
    wrapper.unmount();
  });

  test('masks only root cards, preserving every responsive and fixed grid slot', () => {
    const wrapper = render();
    const originalKeys = keys(gridChildren(wrapper));
    setAccessibility(wrapper, 'beginnerMask', true);
    const cells = gridChildren(wrapper);
    expect(keys(cells)).toEqual(originalKeys);
    expect(cells[0].props.children.props.children[0].props.label).toBe('水');
    expect(cells[1].props).toMatchObject({
      className: 'Board__vocabularyPlaceholder',
      'aria-hidden': 'true'
    });
    expect(cells[1].props.children).toBeUndefined();
    expect(cells[2].props.children.props.children[0].props.label).toBe('帮助');

    const fixedBoard = {
      ...board,
      isFixed: true,
      grid: { rows: 2, columns: 2, order: [['water', null], ['sports', 'help']] }
    };
    wrapper.setState({ pictogramSortMode: 'popularity' });
    wrapper.setProps({ board: fixedBoard });
    const fixed = wrapper.find(FixedGrid);
    expect(fixed.prop('order')).toEqual(fixedBoard.grid.order);
    expect(fixed.prop('items')).toEqual(tiles);
    expect(fixed.prop('renderItem')(tiles[1]).props.className).toBe(
      'Board__vocabularyPlaceholder'
    );
    expect(fixed.prop('renderItem')(tiles[2]).props.id).toBe('help');

    wrapper.setProps({ board: { ...board, id: 'child' } });
    expect(gridChildren(wrapper)[1].props.children).toBeDefined();
    wrapper.setProps({ board });
    setAccessibility(wrapper, 'beginnerMask', false);
    expect(keys(gridChildren(wrapper))).toEqual(originalKeys);
    expect(gridChildren(wrapper)[1].props.children).toBeDefined();
    wrapper.unmount();
  });

  test('release mode activates only the held slide target and rejects fast drags', () => {
    const wrapper = render();
    setAccessibility(wrapper, 'touchRelease', true);
    const instance = wrapper.instance();
    const area = document.createElement('div');
    const origin = document.createElement('button');
    const target = document.createElement('button');
    origin.dataset.boardTouchRelease = '';
    target.dataset.boardTouchRelease = '';
    area.append(origin, target);
    instance.boardContainerRef.current = area;
    const activateOrigin = jest.fn();
    const activateTarget = jest.fn();
    origin.addEventListener('click', activateOrigin);
    target.addEventListener('click', activateTarget);
    const originalHitTest = document.elementFromPoint;
    document.elementFromPoint = () => target;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const point = { identifier: 1, clientX: 5, clientY: 10 };
    const end = { ...point, clientX: 100 };
    const event = (touches, changedTouches = []) => ({
      target: origin,
      touches,
      changedTouches,
      cancelable: true,
      preventDefault: jest.fn()
    });
    const grid = wrapper.find('#BoardTilesContainer');

    try {
      grid.prop('onTouchStart')(event([point]));
      clock.mockReturnValue(1220);
      const heldMove = event([end]);
      instance.moveBoardSwipe(heldMove);
      expect(heldMove.preventDefault).toHaveBeenCalledTimes(1);
      expect(target.classList.contains('Board__releaseTarget')).toBe(true);
      expect(activateTarget).not.toHaveBeenCalled();
      const release = event([], [end]);
      grid.prop('onTouchEnd')(release);
      expect(release.preventDefault).toHaveBeenCalledTimes(1);
      expect(activateOrigin).not.toHaveBeenCalled();
      expect(activateTarget).toHaveBeenCalledTimes(1);
      expect(target.classList.contains('Board__releaseTarget')).toBe(false);

      grid.prop('onTouchStart')(event([point]));
      const drag = event([end]);
      instance.moveBoardSwipe(drag);
      expect(drag.preventDefault).not.toHaveBeenCalled();
      grid.prop('onTouchEnd')(event([], [end]));
      expect(activateTarget).toHaveBeenCalledTimes(1);

      grid.prop('onTouchStart')(event([point]));
      grid.prop('onTouchCancel')();
      grid.prop('onTouchEnd')(event([], [point]));
      expect(activateTarget).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
      document.elementFromPoint = originalHitTest;
      wrapper.unmount();
    }
  });

  test('release mode ignores upward tap jitter and still hands larger drags to the top bar', () => {
    const wrapper = render({ isLocked: true });
    expect(wrapper.instance().canCollapseZoneA()).toBe(true);
    wrapper.find(BoardMenuDrawer).prop('onToggleTools')();
    setAccessibility(wrapper, 'touchRelease', true);
    const instance = wrapper.instance();
    const scroller = { scrollTop: 0, scrollHeight: 400, clientHeight: 200 };
    jest.spyOn(instance, 'getActiveDScroller').mockReturnValue(scroller);
    const dragTopbar = jest.spyOn(instance, 'updateTopbarDrag');
    const origin = document.createElement('button');
    origin.dataset.boardTouchRelease = '';
    const eventAt = clientY => ({
      target: origin,
      touches: [{ identifier: 1, clientX: 5, clientY }],
      cancelable: true,
      preventDefault: jest.fn()
    });
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
    const grid = wrapper.find('#BoardTilesContainer');
    try {
      grid.prop('onTouchStart')(eventAt(30));
      const jitter = eventAt(21);
      instance.moveBoardSwipe(jitter);
      expect(jitter.preventDefault).not.toHaveBeenCalled();
      expect(dragTopbar).not.toHaveBeenCalled();

      const swipe = eventAt(10);
      instance.moveBoardSwipe(swipe);
      expect(swipe.preventDefault).toHaveBeenCalledTimes(1);
      expect(dragTopbar).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
      wrapper.unmount();
    }
  });

  test('Wave 10B lightly highlights 一起澄清 across Zone C, B2 More sheet, and CandidateSentencesDialog while keeping B2 actions in fixed order', () => {
    const verblessCards = [
      {
        id: 'me',
        label: '我',
        image: '/symbols/arasaac/picinterpreter-care/6632.png'
      },
      { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
    ];
    const wrapper = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
        boards={[{ id: 'root', name: '默认图库', tiles: [] }]}
        output={verblessCards}
      />
    );

    // 1. Zone C shows #btnZoneCClarifyHint for verbless pair and passes highlightClarification
    const zoneCHint = wrapper.find('#btnZoneCClarifyHint');
    expect(zoneCHint.exists()).toBe(true);
    expect(zoneCHint.prop('data-clarify-highlighted')).toBe('true');
    expect(zoneCHint.text()).toContain('去一起澄清');

    // Polarity conflict shows '核对否定'
    wrapper.setProps({
      output: [
        { id: 'me', label: '我', image: '/me.svg' },
        { id: 'no', label: '不', image: '/symbols/mulberry/no.svg' },
        { id: 'med', label: '药', image: '/med.svg' }
      ]
    });
    expect(wrapper.find('#btnZoneCClarifyHint').text()).toContain('核对否定');

    // Clear expression ([我, 痛]) keeps #btnZoneCClarifyHint silent
    wrapper.setProps({
      output: [
        { id: 'me', label: '我', image: '/me.svg' },
        { id: 'pain', label: '痛', image: '/symbols/tuyujia/pain-general.svg' }
      ]
    });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);

    // Clicking #btnZoneCClarifyHint routes directly to clarification and extinguishes the hint
    wrapper.setProps({ output: verblessCards });
    wrapper.find('#btnZoneCClarifyHint').simulate('click');
    expect(wrapper.state('clarificationRequest')).toEqual(
      expect.objectContaining({ source: 'zone-c-hint' })
    );
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);

    // Reset clarificationRequest and confirm a candidate -> extinguishes highlight; clearing output also extinguishes
    wrapper.setState({
      clarificationRequest: null,
      confirmedCandidateId: 'cand-1'
    });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    wrapper.setState({ confirmedCandidateId: null });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);
    wrapper.setProps({ output: [] });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    wrapper.unmount();

    // 2. SymbolOutput B2 preserves exact 5 keys and order, adds non-shifting dot on More and highlights Sheet item
    const onOpenClarification = jest.fn();
    const outWrapper = mount(
      <SymbolOutput
        imeLayout
        highlightClarification
        clarificationHint="只有人物和物品，建议点「一起澄清」确认动作"
        symbols={verblessCards}
        navigationSettings={{}}
        onOpenClarification={onOpenClarification}
      />
    );
    const b2Buttons = outWrapper.find(
      '.SymbolOutput__b2Actions button.SymbolOutput__b2Btn'
    );
    expect(b2Buttons).toHaveLength(5);
    expect(b2Buttons.map(btn => btn.text())).toEqual([
      '播报',
      '给TA看',
      '删一个',
      '清空',
      '更多'
    ]);
    const moreBtn = outWrapper.find('button.SymbolOutput__b2Btn--more');
    expect(moreBtn.prop('data-clarify-hint')).toBe('true');
    expect(moreBtn.find('.SymbolOutput__moreClarifyDot').exists()).toBe(true);

    moreBtn.simulate('click');
    outWrapper.update();
    const sheetClarifyBtn = outWrapper
      .find('button.ExpressImeSheetItem[data-clarify-highlighted="true"]')
      .first();
    expect(sheetClarifyBtn.exists()).toBe(true);
    expect(sheetClarifyBtn.text()).toContain('建议先核对');
    sheetClarifyBtn.simulate('click');
    expect(onOpenClarification).toHaveBeenCalledWith('more');
    outWrapper.unmount();

    // 3. CandidateSentencesDialog renders non-blocking status notice and extinguishes when confirmedId is locked
    const candidates = buildCandidateSentenceBatch(verblessCards);
    const noop = () => {};
    const dialogWrapper = mount(
      <CandidateSentencesDialog
        open
        symbols={verblessCards}
        candidates={candidates}
        highlightClarification
        clarificationHint="只有人物和物品，建议点「一起澄清」确认动作"
        onClose={noop}
        onRefreshBatch={noop}
        onToggleAutoRead={noop}
        onStartAutoCountdown={noop}
        onCancelAutoCountdown={noop}
        onAuditionCandidate={noop}
        onConfirmCandidate={noop}
        onOverturnConfirmation={noop}
        onShowCandidatePaged={noop}
        onSaveConfirmedPhrase={noop}
        onSpeakConfirmed={noop}
        onRejectAll={noop}
        onUndoReject={noop}
        onEscalateClarify={onOpenClarification}
      />
    );
    expect(
      dialogWrapper
        .find('.ExpressImeClarifyNotice[data-clarify-highlighted="true"]')
        .exists()
    ).toBe(true);
    expect(
      dialogWrapper
        .find(
          'button.ExpressImeModalBtn--clarifyPrimary.is-recommended[data-clarify-highlighted="true"]'
        )
        .exists()
    ).toBe(true);
    assertAllPatientControlsIconPairedAndClean(document.body);

    dialogWrapper.setProps({ confirmedId: candidates[0].id });
    dialogWrapper.update();
    expect(dialogWrapper.find('.ExpressImeClarifyNotice').exists()).toBe(false);
    expect(
      dialogWrapper
        .find('button.ExpressImeModalBtn--clarifyPrimary.is-recommended')
        .exists()
    ).toBe(false);
    dialogWrapper.unmount();
  });

  test('P1-4: resets candidateItems and confirmedCandidateId on modal close and output changes without cross-utterance highlight bleed', () => {
    const painCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'pain', label: '痛', image: '/symbols/tuyujia/pain-general.svg' }
    ];
    const cleanRefusalCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      {
        id: 'dont-want',
        label: '不要',
        image: '/symbols/tuyujia/dont-want.svg'
      },
      { id: 'take-med', label: '吃药', image: '/med.svg' }
    ];
    const verblessRiceCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'rice', label: '米饭', image: '/rice.svg' }
    ];
    const bareNegMedCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'no', label: '不', image: '/symbols/mulberry/no.svg' },
      { id: 'med', label: '药', image: '/med-item.svg' }
    ];

    const wrapper = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
        boards={[{ id: 'root', name: '默认图库', tiles: [] }]}
        output={painCards}
      />
    );

    // 1. False-positive prevention: open & close candidates on [我, 痛], then clear/switch to [我, 不要, 吃药]
    wrapper.instance().handleOpenCandidates();
    expect(wrapper.state('candidatesOpen')).toBe(true);
    expect(wrapper.state('candidateItems').length).toBeGreaterThan(0);

    wrapper.instance().handleCloseCandidates();
    expect(wrapper.state('candidatesOpen')).toBe(false);
    expect(wrapper.state('candidateItems')).toEqual([]);
    expect(wrapper.state('confirmedCandidateId')).toBeNull();

    wrapper.setProps({ output: [] });
    wrapper.setProps({ output: cleanRefusalCards });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    expect(
      wrapper.find('MockOutputContainer').prop('highlightClarification')
    ).toBe(false);

    // Also test direct output replacement while dialog is open without closing first
    wrapper.setProps({ output: painCards });
    wrapper.instance().handleOpenCandidates();
    expect(wrapper.state('candidateItems')).toEqual(
      buildCandidateSentenceBatch(painCards, 0)
    );
    wrapper.setProps({ output: cleanRefusalCards });
    expect(wrapper.state('confirmedCandidateId')).toBeNull();
    expect(wrapper.state('candidateItems')).toEqual(
      buildCandidateSentenceBatch(cleanRefusalCards, 0)
    );
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    wrapper.instance().handleCloseCandidates();

    // 2. False-negative prevention: confirm candidate on [我, 米饭], close modal, clear/switch to next ambiguous utterance
    wrapper.setProps({ output: verblessRiceCards });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);

    wrapper.instance().handleOpenCandidates();
    const firstCandidateId = wrapper.state('candidateItems')[0].id;
    wrapper.instance().handleConfirmCandidateByPatient(firstCandidateId);
    expect(wrapper.state('confirmedCandidateId')).toBe(firstCandidateId);
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);

    // Closing modal while keeping confirmed [我, 米饭] clears dialog state while preserving current-utterance confirmation
    wrapper.instance().handleCloseCandidates();
    expect(wrapper.state('candidateItems')).toEqual([]);
    expect(wrapper.state('confirmedCandidateId')).toBeNull();
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);

    // Clearing and entering a new verbless pair [我, 水] or polarity-conflict [我, 不, 药] must immediately highlight again
    wrapper.setProps({ output: [] });
    wrapper.setProps({
      output: [
        { id: 'me', label: '我', image: '/me.svg' },
        { id: 'water', label: '水', image: '/water.svg' }
      ]
    });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);
    expect(wrapper.find('#btnZoneCClarifyHint').text()).toContain('去一起澄清');
    expect(
      wrapper.find('MockOutputContainer').prop('highlightClarification')
    ).toBe(true);

    // Direct switch from confirmed utterance (without clearing to [] first) also resets confirmation and highlights next utterance
    wrapper.instance().handleOpenCandidates();
    wrapper
      .instance()
      .handleConfirmCandidateByPatient(wrapper.state('candidateItems')[0].id);
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);

    wrapper.setProps({ output: bareNegMedCards });
    expect(wrapper.state('confirmedCandidateId')).toBeNull();
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);
    expect(wrapper.find('#btnZoneCClarifyHint').text()).toContain('核对否定');
    expect(
      wrapper.find('MockOutputContainer').prop('highlightClarification')
    ).toBe(true);

    wrapper.unmount();
  });

  test('Wave 12-Fix: E20 potential-complement negation, non-negation homograph regex, spill vs drink, pending-clarify tags, and clarify return confirmation lock', () => {
    // 1. E20 [我, 找, 不, 眼镜] and [我, 找不到, 眼镜] -> "我找不到眼镜。" without "不要找、眼镜" or polarity-conflict
    const e20SplitCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'find', label: '找', image: '/symbols/tuyujia/find.svg' },
      { id: 'no', label: '不', image: '/symbols/mulberry/no.svg' },
      { id: 'glasses', label: '眼镜', image: '/glasses.svg' }
    ];
    const e20MergedCards = [
      { id: 'me', label: '我', image: '/me.svg' },
      {
        id: 'cannot-find',
        label: '找不到',
        image: '/symbols/tuyujia/find.svg'
      },
      { id: 'glasses', label: '眼镜', image: '/glasses.svg' }
    ];

    expect(synthesizeNaturalBaseSentence(e20SplitCards)).toBe('我找不到眼镜。');
    expect(synthesizeNaturalBaseSentence(e20MergedCards)).toBe(
      '我找不到眼镜。'
    );

    for (const e20Cards of [e20SplitCards, e20MergedCards]) {
      const b0 = buildCandidateSentenceBatch(e20Cards, 0);
      const b1 = buildCandidateSentenceBatch(e20Cards, 1);
      expect(b0[0].text).toBe('我找不到眼镜。');
      [...b0, ...b1].forEach(item => {
        expect(item.text).not.toContain('不要找');
        expect(item.text).not.toContain('不用找');
      });
    }

    // 2. Non-negation homograph phrases [我, 没问题, 喝水] & [谢谢, 不客气] never invert polarity to "不要..."
    const okDrinkCards = [
      { id: 'me', label: '我' },
      { id: 'ok', label: '没问题' },
      { id: 'drink', label: '喝水' }
    ];
    const politeCards = [
      { id: 'thx', label: '谢谢' },
      { id: 'yw', label: '不客气' }
    ];
    const okDrinkBatch = buildCandidateSentenceBatch(okDrinkCards, 0);
    expect(okDrinkBatch[0].text).toBe('我没问题喝水。');
    okDrinkBatch.forEach(item => {
      expect(item.text).not.toContain('不要喝水');
      expect(item.text).not.toContain('不用喝水');
    });
    const politeBatch = buildCandidateSentenceBatch(politeCards, 0);
    expect(politeBatch[0].text).toBe('谢谢不客气。');
    politeBatch.forEach(item => {
      expect(item.text).not.toContain('不要谢谢');
    });

    // 3. [水, 洒了] never hallucinates drinking warm water; [我, 米饭] & [我, 水] carry "可能意思 · 待澄清" tag
    const spillCards = [
      { id: 'water', label: '水', image: '/water.svg' },
      { id: 'spill', label: '洒了', image: '/spill.svg' }
    ];
    expect(synthesizeNaturalBaseSentence(spillCards)).toBe('水洒了。');
    const spillBatch = buildCandidateSentenceBatch(spillCards, 0);
    expect(spillBatch[0].text).toBe('水洒了。');
    spillBatch.forEach(item => {
      expect(item.text).not.toContain('温水');
      expect(item.text).not.toContain('喝');
    });

    const verblessRice = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'rice', label: '米饭', image: '/rice.svg' }
    ];
    const verblessWater = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'water', label: '水', image: '/water.svg' }
    ];
    const riceBatch = buildCandidateSentenceBatch(verblessRice, 0);
    const waterBatch = buildCandidateSentenceBatch(verblessWater, 0);
    expect(riceBatch.map(c => c.tag)).toEqual([
      '可能意思 · 待澄清',
      '可能意思 · 待澄清',
      '可能意思 · 待澄清'
    ]);
    expect(waterBatch.map(c => c.tag)).toEqual([
      '可能意思 · 待澄清',
      '可能意思 · 待澄清',
      '可能意思 · 待澄清'
    ]);
    waterBatch.forEach(item => {
      expect(item.text).not.toContain('温水');
    });

    const noop = () => {};
    const mountedDialog = mount(
      <CandidateSentencesDialog
        open
        symbols={verblessRice}
        candidates={riceBatch}
        highlightClarification
        clarificationReason="verbless-pair"
        clarificationHint="只有人物和物品，建议点「一起澄清」确认动作"
        onClose={noop}
        onRefreshBatch={noop}
        onToggleAutoRead={noop}
        onStartAutoCountdown={noop}
        onCancelAutoCountdown={noop}
        onAuditionCandidate={noop}
        onConfirmCandidate={noop}
        onOverturnConfirmation={noop}
        onShowCandidatePaged={noop}
        onSaveConfirmedPhrase={noop}
        onSpeakConfirmed={noop}
        onRejectAll={noop}
        onUndoReject={noop}
        onEscalateClarify={noop}
      />
    );
    expect(
      mountedDialog
        .find('.ExpressImeCandTag.is-pending-clarify')
        .map(n => n.text())
    ).toEqual(['可能意思 · 待澄清', '可能意思 · 待澄清', '可能意思 · 待澄清']);
    assertAllPatientControlsIconPairedAndClean(document.body);
    mountedDialog.unmount();

    // 4. Board synergy: E20 stays unhighlighted; escalating from CandidateSentencesDialog -> confirmed return
    // closes candidatesOpen (no duplicate modal pop) and locks confirmedDraftOutput (no re-highlight)
    const wrapper = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
        boards={[{ id: 'root', name: '默认图库', tiles: [] }]}
        output={e20SplitCards}
      />
    );
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    wrapper.instance().handleOpenCandidates();
    expect(
      wrapper.find(CandidateSentencesDialog).prop('highlightClarification')
    ).toBe(false);
    wrapper.instance().handleCloseCandidates();

    // Split "请叫医生" ([大声喊叫, 医生]) does not trigger verbless-pair highlight
    const splitCallDoctor = [
      {
        id: 'Bkk6XAc6m9KZ',
        label: '大声喊叫',
        image: '/symbols/tuyujia/shout.png'
      },
      {
        id: 'SJNomR5pXqtb',
        label: '医生',
        image: '/symbols/mulberry/doctor_1a.svg'
      }
    ];
    wrapper.setProps({ output: splitCallDoctor });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    expect(
      wrapper.find('MockOutputContainer').prop('highlightClarification')
    ).toBe(false);

    // Start on ambiguous [我, 米饭], open CandidateSentencesDialog, escalate to clarification
    wrapper.setProps({ output: verblessRice });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);
    wrapper.instance().handleOpenCandidates();
    expect(wrapper.state('candidatesOpen')).toBe(true);
    wrapper.instance().handleOpenClarification('candidates');
    expect(wrapper.find(CandidateSentencesDialog).prop('suspended')).toBe(true);

    // Unconfirmed cancel/back (result = null) resumes CandidateSentencesDialog
    wrapper.state('clarificationRequest').onReturn(null);
    expect(wrapper.state('clarificationRequest')).toBeNull();
    expect(wrapper.state('candidatesOpen')).toBe(true);

    // Escalate again and return WITH confirmed output (e.g. [我还, 没, 吃药] which would otherwise trigger polarity-conflict)
    wrapper.instance().handleOpenClarification('candidates');
    const confirmedClarifiedOutput = [
      { id: 'still', label: '我还', image: '/me.svg' },
      { id: 'not-yet', label: '没', image: '/no.svg' },
      { id: 'take-med', label: '吃药', image: '/med.svg' }
    ];
    const returnCb = wrapper.state('clarificationRequest').onReturn;
    // Simulate CommunicationSupportPanel.closeDualClarification: onApplyOutput -> onReturn(result)
    wrapper.setProps({ output: confirmedClarifiedOutput });
    returnCb({
      direction: 'express',
      sentence: '我还没吃药',
      output: confirmedClarifiedOutput
    });

    expect(wrapper.state('candidatesOpen')).toBe(false);
    expect(wrapper.state('candidateItems')).toEqual([]);
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(false);
    expect(
      wrapper.find('MockOutputContainer').prop('highlightClarification')
    ).toBe(false);

    // Editing/switching to a new ambiguous utterance clears the confirmation lock
    wrapper.setProps({ output: verblessWater });
    expect(wrapper.find('#btnZoneCClarifyHint').exists()).toBe(true);

    wrapper.unmount();
  });

  test('Wave 13F: Board.css wraps ExpressImeFullscreen__title under 360px and CandidateSentencesDialog exposes 1-tap stop in confirmed playback state', () => {
    const fs = require('fs');
    const path = require('path');
    const postcss = require('postcss');
    const css = postcss.parse(
      fs.readFileSync(path.join(__dirname, '..', 'Board.css'), 'utf8')
    );

    const baseRules = new Map();
    const compactRules = new Map();
    css.walkRules(rule => {
      const targetMap =
        rule.parent.type === 'root'
          ? baseRules
          : rule.parent.params === '(max-width: 420px)'
          ? compactRules
          : null;
      if (!targetMap) return;
      rule.selectors.forEach(selector => {
        const decls = targetMap.get(selector) || {};
        rule.walkDecls(({ prop, value }) => {
          decls[prop] = value;
        });
        targetMap.set(selector, decls);
      });
    });

    expect(baseRules.get('.ExpressImeFullscreen__head')).toMatchObject({
      'min-height': '56px', flex: '0 0 auto'
    });
    expect(baseRules.get('.ExpressImeFullscreen__title')).toMatchObject({
      'min-width': '0', 'white-space': 'normal'
    });
    expect(baseRules.get('.ExpressImeFullscreen__title > span')).toMatchObject({
      'min-width': '0', 'overflow-wrap': 'anywhere'
    });
    expect(compactRules.get('.ExpressImeFullscreen__title')).toMatchObject({
      flex: '1 1 auto', 'min-width': '0'
    });
    expect(compactRules.get('.ExpressImeFullscreen__title')).not.toHaveProperty('text-overflow');
    expect(
      compactRules.get('.ExpressImeFullscreen__head .ExpressImeTopBtn')
    ).toMatchObject({
      flex: '0 0 auto',
      'min-width': '48px',
      padding: '0 6px'
    });

    const onStopSpeech = jest.fn();
    const onSpeakConfirmed = jest.fn();
    const noop = jest.fn();
    const symbols = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'water', label: '水', image: '/water.svg' }
    ];
    const candidates = [
      { id: 'c1', text: '我想喝水。', tag: '自然口语', tokens: symbols }
    ];
    const dialog = mount(
      <CandidateSentencesDialog
        open
        symbols={symbols}
        candidates={candidates}
        confirmedId="c1"
        auditionId={null}
        isSpeaking
        onClose={noop}
        onRefreshBatch={noop}
        onToggleAutoRead={noop}
        onStartAutoCountdown={noop}
        onCancelAutoCountdown={noop}
        onAuditionCandidate={noop}
        onConfirmCandidate={noop}
        onOverturnConfirmation={noop}
        onShowCandidatePaged={noop}
        onSaveConfirmedPhrase={noop}
        onSpeakConfirmed={onSpeakConfirmed}
        onStopSpeech={onStopSpeech}
        onRejectAll={noop}
        onUndoReject={noop}
        onEscalateClarify={noop}
      />
    );
    try {
      const stopBarBtn = dialog.find('.ExpressImeSpeechStopBtn');
      expect(stopBarBtn).toHaveLength(1);
      expect(stopBarBtn.text()).toContain('停止播报');

      const confirmedSpeakBtn = dialog.find(
        '.ExpressImeConfirmedGrid .ExpressImeModalBtn--speaking'
      );
      expect(confirmedSpeakBtn).toHaveLength(1);
      expect(confirmedSpeakBtn.text()).toContain('停止播报');

      stopBarBtn.simulate('click');
      confirmedSpeakBtn.simulate('click');
      expect(onStopSpeech).toHaveBeenCalledTimes(2);
      expect(onSpeakConfirmed).not.toHaveBeenCalled();
      assertAllPatientControlsIconPairedAndClean(document.body);
    } finally {
      dialog.unmount();
    }

    const board = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
        boards={[{ id: 'root', name: '默认图库', tiles: [] }]}
        output={symbols}
      />
    );
    const stopSpy = jest.spyOn(board.instance(), 'stopAllSpeech');
    board.find(CandidateSentencesDialog).prop('onStopSpeech')();
    expect(stopSpy).toHaveBeenCalledWith(false);
    board.unmount();
  });

  test('Wave 13M: confirming or speaking confirmed candidate clears candidateAuditionId so 1-tap stop stays active', () => {
    const symbols = [
      { id: 'me', label: '我', image: '/me.svg' },
      { id: 'water', label: '水', image: '/water.svg' }
    ];
    const speak = jest.fn();
    const cancelSpeech = jest.fn();
    const board = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
        boards={[{ id: 'root', name: '默认图库', tiles: [] }]}
        output={symbols}
        speak={speak}
        cancelSpeech={cancelSpeech}
      />
    );
    const instance = board.instance();
    try {
      instance.handleOpenCandidates();
      const firstCand = board.state('candidateItems')[0];
      expect(firstCand).toBeTruthy();

      // 1) Start audition -> auditionId tracks active audition
      instance.handleAuditionCandidate(firstCand);
      expect(board.state('localSpeaking')).toBe(true);
      expect(board.state('candidateAuditionId')).toBe(firstCand.id);

      // 2) Confirm while audition is still playing -> clears candidateAuditionId immediately
      instance.handleConfirmCandidateByPatient(firstCand.id);
      expect(board.state('confirmedCandidateId')).toBe(firstCand.id);
      expect(board.state('candidateAuditionId')).toBeNull();
      expect(board.state('localSpeaking')).toBe(true);

      let dialogProps = board.find(CandidateSentencesDialog).props();
      expect(dialogProps.auditionId).toBeNull();
      expect(dialogProps.isSpeaking).toBe(true);

      const dialog = mount(
        <CandidateSentencesDialog
          open
          symbols={symbols}
          candidates={dialogProps.candidates}
          confirmedId={dialogProps.confirmedId}
          auditionId={dialogProps.auditionId}
          isSpeaking={dialogProps.isSpeaking}
          onClose={dialogProps.onClose}
          onRefreshBatch={dialogProps.onRefreshBatch}
          onToggleAutoRead={dialogProps.onToggleAutoRead}
          onStartAutoCountdown={dialogProps.onStartAutoCountdown}
          onCancelAutoCountdown={dialogProps.onCancelAutoCountdown}
          onAuditionCandidate={dialogProps.onAuditionCandidate}
          onConfirmCandidate={dialogProps.onConfirmCandidate}
          onOverturnConfirmation={dialogProps.onOverturnConfirmation}
          onShowCandidatePaged={dialogProps.onShowCandidatePaged}
          onSaveConfirmedPhrase={dialogProps.onSaveConfirmedPhrase}
          onSpeakConfirmed={dialogProps.onSpeakConfirmed}
          onStopSpeech={dialogProps.onStopSpeech}
          onRejectAll={dialogProps.onRejectAll}
          onUndoReject={dialogProps.onUndoReject}
          onEscalateClarify={dialogProps.onEscalateClarify}
        />
      );
      try {
        const stopBarBtn = dialog.find('.ExpressImeSpeechStopBtn');
        expect(stopBarBtn).toHaveLength(1);
        expect(
          dialog.find('.ExpressImeConfirmedGrid .ExpressImeModalBtn--speaking')
        ).toHaveLength(1);

        stopBarBtn.simulate('click');
        expect(cancelSpeech).toHaveBeenCalledTimes(1);
        expect(board.state('localSpeaking')).toBe(false);
        expect(board.state('candidateAuditionId')).toBeNull();
      } finally {
        dialog.unmount();
      }

      // 3) Defensive check: stale candidateAuditionId is also cleared when onSpeakConfirmed runs
      speak.mockClear();
      cancelSpeech.mockClear();
      board.setState({ candidateAuditionId: firstCand.id, localSpeaking: true });
      dialogProps = board.find(CandidateSentencesDialog).props();
      dialogProps.onSpeakConfirmed(firstCand);

      expect(speak).toHaveBeenCalledWith(firstCand.text, expect.any(Function));
      expect(board.state('candidateAuditionId')).toBeNull();
      expect(board.state('localSpeaking')).toBe(true);
      expect(board.find(CandidateSentencesDialog).prop('auditionId')).toBeNull();
    } finally {
      clearTimeout(instance.localSpeakTimer);
      board.unmount();
    }
  });

  test('U2-T06 opens Communication Passport from empty-sentence drawer, More sheet, and receive sticky header without altering the fixed action order or adding quick example phrases', () => {
    const SymbolOutputReal = require('../Output/SymbolOutput/SymbolOutput').default;
    const onOpenPassport = jest.fn();
    const symbolBar = mount(
      <SymbolOutputReal
        imeLayout
        symbols={[]}
        onOpenEmergency={jest.fn()}
        onOpenPassport={onOpenPassport}
      />
    );
    const b2Btns = symbolBar.find('.SymbolOutput__b2Btn');
    expect(b2Btns.map(btn => btn.text())).toEqual([
      '求助',
      '播报',
      '给TA看',
      '删一个',
      '清空',
      '更多'
    ]);
    b2Btns.at(5).simulate('click');
    symbolBar.update();
    const passportSheetAction = symbolBar
      .find('button.ExpressImeSheetItem')
      .filterWhere(node => node.text().includes('亮出沟通护照'));
    expect(passportSheetAction).toHaveLength(1);
    expect(passportSheetAction.prop('disabled')).toBe(false);
    passportSheetAction.simulate('click');
    expect(onOpenPassport).toHaveBeenCalledTimes(1);
    symbolBar.unmount();

    // Open from /settings family care section via boardAction('passport') when output is empty
    const expressWrapper = render({ output: [] });
    expressWrapper.setProps({
      pendingBoardAction: 'passport',
      onConsumePendingBoardAction: jest.fn()
    });
    expressWrapper.update();
    const CommunicationPassportDialog = require('../CommunicationSupport/CommunicationPassportDialog.component').default;
    expect(expressWrapper.state('passportOpen')).toBe(true);
    expect(
      expressWrapper.find(CommunicationPassportDialog).prop('open')
    ).toBe(true);
    expressWrapper.find(CommunicationPassportDialog).prop('onClose')();
    expressWrapper.update();
    expect(expressWrapper.state('passportOpen')).toBe(false);
    expressWrapper.unmount();

    const passportDom = mount(
      <CommunicationPassportDialog
        open
        onClose={jest.fn()}
        onEmergency={jest.fn()}
        onSpeak={jest.fn()}
        onStop={jest.fn()}
      />
    );
    assertAllPatientControlsIconPairedAndClean(
      document.body.querySelector('.CommunicationPassport')
    );
    passportDom.unmount();

    // Open from receive mode sticky header without adding any preset example phrases
    const receiveWrapper = render({ initialCoreMode: 'receive', output: [] });
    const receivePassportBtn = receiveWrapper.find('.Board__receivePassportBtn');
    const receiveSosBtn = receiveWrapper.find('header.Board__zoneABar .Board__alarmBtn');
    expect(receivePassportBtn).toHaveLength(1);
    expect(receiveSosBtn).toHaveLength(1);
    expect(receivePassportBtn.text()).toContain('沟通名片');
    for (const forbiddenExample of [
      '现在先吃午饭',
      '下午两点去康复室',
      '今天感觉怎么样'
    ]) {
      expect(receiveWrapper.text()).not.toContain(forbiddenExample);
    }
    receivePassportBtn.simulate('click');
    receiveWrapper.update();
    expect(receiveWrapper.state('passportOpen')).toBe(true);
    receiveWrapper.unmount();
  });
});
