import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import boardsFixture from '../../../api/boards.json';
import zhMessages from '../../../translations/zh-CN.communication';
import { createExpressionPlaybackFrames } from '../../../common/communicationSupport/expressionPlayback';
import Board from '../Board.component';
import AsymmetricModeSwitch from '../AsymmetricModeSwitch';
import CandidateSentencesDialog, {
  buildCandidateSentenceBatch,
  synthesizeNaturalBaseSentence
} from '../CandidateSentencesDialog';
import FullScreenSentenceDialog from '../FullScreenSentenceDialog';
import DraftRecoveryModal from '../DraftRecoveryModal';
import BoardMenuDrawer from '../BoardMenuDrawer';
import BoardTour from '../BoardTour/BoardTour';
import ExpressImeIcon from '../ExpressImeIcons';
import * as serviceWorker from '../../../registerServiceWorker';
import { createLocalExpressionDraft } from '../../../common/communicationSupport/localData';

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

jest.mock('../CommunicationSupport', () =>
  function CommunicationSupportFeature() {
    return null;
  }
);
jest.mock('../Output', () => function MockOutputContainer() {
  return <div className="MockOutputContainer" />;
});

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

  test('the Zone C floor holder speaks once and preserves the selected cards', () => {
    const output = Object.freeze([
      Object.freeze({ id: 'i', label: '我' }),
      Object.freeze({ id: 'pain', label: '疼' })
    ]);
    const speak = jest.fn();
    const changeOutput = jest.fn();
    const wrapper = shallow(
      <Board intl={intlMock} board={{ id: 'root', tiles: [] }}
        output={output} speak={speak} changeOutput={changeOutput} />
    );
    wrapper.setState({ coreMode: 'express' });

    const button = wrapper.find('.Board__zoneC').find('button.Board__floorHolder');
    expect(button.find(ExpressImeIcon).prop('kind')).toBe('floorHolder');
    expect(button.find('span')).toHaveLength(0);
    button.simulate('click');
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith('等一下，我在找图，请别急', expect.any(Function), {
      preferStatic: true
    });
    expect(changeOutput).not.toHaveBeenCalled();
    expect(wrapper.instance().props.output.map(tile => tile.id)).toEqual(['i', 'pain']);
    wrapper.unmount();
  });

  test.each([
    [['SkBQMRqpX5t-', 'tyj-feel-cold'], ['不', '冷'], '我 不 冷', '我，不，冷'],
    [['pi-home-pain'], ['我痛'], '我 疼', '我，疼']
  ])('preserves composition when Zone C adds %j', (tileIds, labels, sentence, autoText) => {
    jest.useFakeTimers();
    const stockTiles = boardsFixture.advanced.flatMap(board => board.tiles);
    const board = {
      id: 'root',
      name: '常用词',
      tiles: tileIds.map(id => stockTiles.find(tile => tile.id === id))
    };
    const changeOutput = jest.fn();
    const speak = jest.fn();
    const intl = { messages: zhMessages, formatMessage: ({ id }) => zhMessages[id] || id };
    const wrapper = shallow(
      <Board intl={intl} board={board} output={[{ id: 'i', label: '我' }]}
        speak={speak} changeOutput={changeOutput} />
    );
    wrapper.setState({ coreMode: 'express' });

    for (const label of labels) {
      const button = wrapper.find('button.Board__zoneCItem').filterWhere(
        item => item.find('span').text() === label
      );
      expect(button).toHaveLength(1);
      button.simulate('click');
      wrapper.setProps({ output: changeOutput.mock.calls.slice(-1)[0][0] });
    }

    const output = wrapper.instance().props.output;
    expect(output.slice(1).map(tile => tile.standaloneVocalization)).toEqual(
      labels.map(() => true)
    );
    expect(createExpressionPlaybackFrames(output)).toEqual([{ type: 'speech', text: sentence }]);
    wrapper.instance().startAutoCountdown();
    jest.advanceTimersByTime(5000);
    expect(speak).toHaveBeenCalledWith(autoText, expect.any(Function));
    wrapper.unmount();
  });

  test('defaults to receive mode on first visit, hides patient zones B/C/D, and persists mode changes', () => {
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
    expect(inactiveSeg.text().replace(/→/g, '').trim()).toBe('');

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

  test('desktop scrolling keeps smooth endpoints and the default gallery has no second topbar control', () => {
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
    wrapper.setState({ compactViewport: false });
    const scroller = { scrollTop: 0, scrollHeight: 600, clientHeight: 300, focus: jest.fn() };
    wrapper.instance().boardContainerRef.current = scroller;

    const tiles = () => wrapper.find('#BoardTilesContainer');

    // Downward scroll collapses Zone A and renders top expand cue + inert
    scroller.scrollTop = 48;
    tiles().simulate('scroll', { currentTarget: scroller });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);
    expect(wrapper.find('.Board__auxiliaryContent').prop('inert')).toBe('');
    expect(wrapper.find('.Board__expandTopCue').exists()).toBe(true);

    // Mid-scroll upward return NEVER re-expands Zone A
    scroller.scrollTop = 18;
    tiles().simulate('scroll', { currentTarget: scroller });
    tiles().simulate('wheel', { deltaY: -30 });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);

    // Returning to top (scrollTop <= 1) alone does NOT pop open Zone A until user pulls/wheels up or taps cue
    scroller.scrollTop = 0;
    tiles().simulate('scroll', { currentTarget: scroller });
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(true);

    // The only expansion control sits above Zone A, with a grip and chevron.
    scroller.scrollTop = 48;
    const topCue = () => wrapper.find('.Board').children('.Board__expandTopCue');
    expect(topCue()).toHaveLength(1);
    const grip = topCue().find(ExpressImeIcon).dive();
    expect(grip.find('path').prop('d')).toBe('M6 8h12m-10 5 4 4 4-4');
    const galleryBar = wrapper.find('.Board__zoneDSwitchWrap');
    expect(galleryBar.children()).toHaveLength(1);
    expect(galleryBar.childAt(0).type()).toBe(AsymmetricModeSwitch);
    topCue().simulate('click');
    expect(wrapper.state('boardAuxiliaryCollapsed')).toBe(false);
    expect(scroller.scrollTop).toBe(48);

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
    expect(wrapper.find('#boardDZoneSwitch').prop('leftOption').label).toBe('默认图库');
    wrapper.setProps({ board: boards[1] });
    expect(
      wrapper.find('#boardDZoneSwitch').prop('leftOption').label
    ).toBe('爸爸常用图库');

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

  test('the candidate confirmation list presents the original selection order for negation', () => {
    const symbols = [{ id: 'yes', label: '是' }, { id: 'no', label: '不' }];
    const candidates = buildCandidateSentenceBatch(symbols);
    expect(candidates[0].tokens[0].label).toBe('不');
    const wrapper = mount(
      <CandidateSentencesDialog open symbols={symbols} candidates={candidates}
        confirmedId={candidates[0].id} />
    );
    const labels = strip => strip.find('.ExpressImeOrigChip > span').map(chip => chip.text());
    expect(labels(wrapper.find('.ExpressImeCandOrigStrip'))).toEqual(['是', '不']);
    expect(wrapper.find('.ExpressImeCandCard').map(labels)).toEqual(
      candidates.map(() => ['是', '不'])
    );
    wrapper.unmount();
  });

  test('routing back after starting a new phrase does not present a cold-start draft prompt', () => {
    const props = { intl: intlMock, board: { id: 'root', tiles: [] }, output: [] };
    const original = shallow(<Board {...props} />);
    original.setProps({ output: [{ id: 'water', label: '水' }] });
    original.unmount();
    const returned = shallow(<Board {...props} />);
    expect(returned.state('draftModalOpen')).toBe(false);
    expect(returned.state('pendingDraftRecord').snapshot.pipeline.outputSnapshot[0].label).toBe('水');
    returned.unmount();
  });

  test.each([false, true])('shows draft pictures and auto-continues at 5 seconds (rehydrated: %s)', rehydrated => {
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
    const liveOutput = rehydrated ? cards.map(card => ({ ...card, sound: '/local.mp3' })) : [];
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

    const continueButton = () => wrapper.find('button#express-ime-draft-continue');
    expect(continueButton().text()).toContain('继续这句（5s）');
    expect(wrapper.find('.ExpressImeDraftSeq img').map(img => img.prop('src')))
      .toEqual(['/want.svg', '/water.svg']);
    expect(wrapper.find('button#express-ime-draft-discard').find(ExpressImeIcon).prop('kind'))
      .toBe('trash');
    expect(wrapper.find('.ExpressImeModalBtns button')).toHaveLength(2);
    assertAllPatientControlsIconPairedAndClean(document.body);

    act(() => jest.advanceTimersByTime(4999));
    wrapper.update();
    expect(continueButton().text()).toContain('继续这句（1s）');
    expect(changeOutput).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    wrapper.update();

    expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(false);
    if (rehydrated) {
      expect(changeOutput).not.toHaveBeenCalled();
      expect(wrapper.find(Board).prop('output')).toBe(liveOutput);
    } else {
      expect(changeOutput).toHaveBeenCalledTimes(1);
      expect(changeOutput).toHaveBeenCalledWith(cards);
    }
    expect(draftService.load().snapshot.pipeline.outputSnapshot).toEqual(cards);
    wrapper.unmount();
    jest.useRealTimers();
  });

  test('a waiting worker only marks the menu and activation requires a successful draft save', async () => {
    const output = [{ id: 'w2', label: '喝水', image: '/water.svg' }];
    const wrapper = shallow(
      <Board intl={intlMock} output={output} initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }} />
    );
    const apply = jest.spyOn(serviceWorker, 'applyWaitingServiceWorker')
      .mockImplementation(async ({ beforeActivate, reload }) => {
        expect(reload).toBe(true);
        try {
          await beforeActivate();
        } catch (_) {
          return { applied: false, reason: 'before-activate-failed' };
        }
        expect(createLocalExpressionDraft().load().snapshot.pipeline.outputSnapshot)
          .toEqual([expect.objectContaining(output[0])]);
        return { applied: true };
      });
    try {
      window.dispatchEvent(new CustomEvent(serviceWorker.SW_WAITING_UPDATE_EVENT, {
        detail: { hasWaitingUpdate: true }
      }));

      expect(wrapper.find('#btnBoardMenu .Board__menuUpdateDot')).toHaveLength(1);
      expect(wrapper.instance().props.output).toBe(output);
      expect(wrapper.find(BoardMenuDrawer).prop('open')).toBe(false);
      expect(wrapper.find(DraftRecoveryModal).prop('open')).toBe(false);
      expect(wrapper.state('toastMessage')).toBeFalsy();
      expect(apply).not.toHaveBeenCalled();

      wrapper.find('#btnBoardMenu').simulate('click');
      const drawer = () => wrapper.find(BoardMenuDrawer);
      const safeUpdate = () => drawer().prop('onSafeUpdate')();
      expect(drawer().dive().find('.ExpressImeDrawer__safeUpdate').text())
        .toContain('发现新版本，点此安全更新');

      wrapper.setState({ fullShowOpen: true, emergencyOpen: true, clarificationRequest: {} });
      expect(drawer().prop('hasWaitingUpdate')).toBe(false);
      await safeUpdate();
      expect(apply).not.toHaveBeenCalled();
      wrapper.setState({ fullShowOpen: false, emergencyOpen: false, clarificationRequest: null });

      jest.spyOn(wrapper.instance().draftService, 'save').mockImplementationOnce(() => {
        throw new Error('Storage unavailable');
      });
      await safeUpdate();
      expect(drawer().prop('updateFailed')).toBe(true);
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(1);
      expect(wrapper.instance().props.output).toBe(output);

      await safeUpdate();
      expect(apply).toHaveBeenCalledTimes(2);
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(0);

      wrapper.setState({ hasWaitingUpdate: true });
      apply.mockResolvedValueOnce({ applied: false, reason: 'no-waiting-worker' });
      await safeUpdate();
      expect(wrapper.find('.Board__menuUpdateDot')).toHaveLength(0);
      expect(drawer().dive().find('[role="status"]').text()).toContain('当前没有待安装的更新');
    } finally {
      apply.mockRestore();
      wrapper.unmount();
    }
  });

  test('audits BoardTour 3-path welcome, BoardMenuDrawer, and FullScreenSentenceDialog for Redline #1 icons & zero issue codes', () => {
    const selectPath = jest.fn();
    const tour = mount(
      <BoardTour isRootBoardTourEnabled disableTour={jest.fn()} onSelectPath={selectPath} />
    );
    expect(tour.find('.TuyujiaWelcome__pathBtn')).toHaveLength(3);
    assertAllPatientControlsIconPairedAndClean(document.body);
    tour
      .find('.TuyujiaWelcome__pathBtn')
      .at(2)
      .simulate('click');
    expect(selectPath).toHaveBeenCalledWith('help');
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
