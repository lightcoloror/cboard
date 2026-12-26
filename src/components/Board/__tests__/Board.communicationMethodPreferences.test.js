import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import axios from 'axios';
import { Scanner } from 'react-scannable';

import Board from '../Board.component';
import { OutputContainer } from '../Output/Output.container';
import SymbolOutput from '../Output/SymbolOutput';
import Grid from '../../Grid';
import FixedGrid from '../../FixedGrid';
import Symbol from '../Symbol';
import BoardMenuDrawer from '../BoardMenuDrawer';
import CandidateSentencesDialog, {
  buildCandidateSentenceBatch
} from '../CandidateSentencesDialog';
import FullScreenSentenceDialog from '../FullScreenSentenceDialog';
import CommunicationMethodPreferencesSection from '../CommunicationSupport/CommunicationMethodPreferencesSection.component';
import CommunicationPassportDialog, {
  CommunicationPassportSettingsSection
} from '../CommunicationSupport/CommunicationPassportDialog.component';
import ReceiverDisplay from '../CommunicationSupport/ReceiverDisplay.component';
import {
  FORBIDDEN_MEDICAL_SUBTYPE_RE,
  getActiveCommunicationMethodProfileId,
  isCommunicationMethodScannerOwner,
  loadCommunicationMethodPreferences,
  resetCommunicationMethodPreferences,
  saveCommunicationMethodPreferences,
  setCommunicationMethodScannerOwner,
  switchCommunicationMethodProfile
} from '../../../common/communicationSupport/communicationMethodPreferences';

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
            (message && (message.defaultMessage || message.id)) || '',
          formatDate: () => '',
          formatTime: () => '',
          formatRelative: () => '',
          formatNumber: () => '',
          formatPlural: () => '',
          formatHTMLMessage: () => '',
          now: () => Date.now()
        }
      })
  };
});

jest.mock('../CommunicationSupport', () =>
  function MockCommunicationSupportFeature() {
    return null;
  }
);
jest.mock('../Output', () =>
  function MockOutputContainer() {
    return <div className="MockOutputContainer" />;
  }
);

const intlMock = {
  messages: {},
  formatMessage: msg => (msg && (msg.defaultMessage || msg.id)) || ''
};

const ISSUE_CODE_RE = /\b(?:P[0-4]|TYJ|U\d|Batch\s*\d+|[A-Z]-\d{3}|G0\d|S0\d|Wave\s*\d+)\b/i;

function createFamiliarBoardFixture({ isFixed = false } = {}) {
  const tiles = [
    {
      id: 'tile-yes',
      label: '是',
      image: '/symbols/yes.svg'
    },
    {
      id: 'tile-no',
      label: '不要',
      image: '/symbols/no.svg'
    },
    {
      id: 'tile-water',
      label: '喝水',
      image: '/symbols/water.svg',
      realPhotoImage: 'data:image/png;base64,familiarwaterphoto'
    },
    {
      id: 'folder-daily',
      label: '日常用品',
      image: '/symbols/folder-daily.svg',
      loadBoard: 'daily-subboard'
    },
    {
      id: 'tile-toilet',
      label: '洗手间',
      image: '/symbols/toilet.svg'
    },
    {
      id: 'tile-rest',
      label: '休息',
      image: '/symbols/rest.svg'
    }
  ];

  return {
    id: 'root',
    name: '常用沟通板',
    isFixed,
    ...(isFixed
      ? {
          grid: {
            rows: 2,
            columns: 3,
            order: [
              ['tile-yes', 'tile-no', 'tile-water'],
              ['folder-daily', 'tile-toilet', 'tile-rest']
            ]
          }
        }
      : {}),
    tiles
  };
}

describe('P0 Communication Method Preferences UI & Dual Synthetic Profile Acceptance', () => {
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
  });

  test('renders zero forced questionnaire on cold start, zero medical subtype words, >= 48px touch targets, icon-paired buttons, and 0 network calls', () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(() => Promise.reject(new Error('Offline only')));
    const axiosGetSpy = jest.spyOn(axios, 'get');
    const axiosPostSpy = jest.spyOn(axios, 'post');

    try {
      // Cold start Board: directly usable without any questionnaire or profile gate
      const board = createFamiliarBoardFixture();
      const boardWrapper = shallow(
        <Board
          intl={intlMock}
          initialCoreMode="express"
          board={board}
          isRootBoardTourEnabled={false}
          onAddRemoveColumn={() => {}}
          onAddRemoveRow={() => {}}
        />
      );
      expect(boardWrapper.state('menuDrawerOpen')).toBe(false);
      expect(boardWrapper.state('passportOpen')).toBe(false);
      expect(boardWrapper.state('managementOpen')).toBe(false);
      expect(boardWrapper.find(Grid).prop('children').map(c => c.key)).toEqual(
        board.tiles.map(t => t.id)
      );
      boardWrapper.unmount();

      // Audit BoardMenuDrawer preferences UI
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
                description: '高频词卡'
              }
            ]}
            activeGalleryId="root"
            onSelectGallery={jest.fn()}
          />
        </MemoryRouter>
      );

      const prefFieldset = document.querySelector(
        'fieldset.CommunicationMethodPrefsSection'
      );
      expect(prefFieldset).not.toBeNull();
      expect(FORBIDDEN_MEDICAL_SUBTYPE_RE.test(prefFieldset.textContent)).toBe(
        false
      );
      expect(ISSUE_CODE_RE.test(prefFieldset.textContent)).toBe(false);
      expect(prefFieldset.querySelectorAll('input[required]')).toHaveLength(0);

      const prefButtons = Array.from(prefFieldset.querySelectorAll('button'));
      expect(prefButtons.length).toBeGreaterThanOrEqual(6);
      prefButtons.forEach(btn => {
        expect(Boolean(btn.querySelector('svg, img'))).toBe(true);
        expect(parseInt(btn.style.minHeight || '0', 10)).toBeGreaterThanOrEqual(
          48
        );
        expect(parseInt(btn.style.minWidth || '0', 10)).toBeGreaterThanOrEqual(
          48
        );
        expect(
          FORBIDDEN_MEDICAL_SUBTYPE_RE.test(
            `${btn.textContent} ${btn.getAttribute('aria-label') || ''}`
          )
        ).toBe(false);
      });
      drawer.unmount();

      // Audit CommunicationPassportSettingsSection + CommunicationPassportDialog
      const settingsWrap = mount(<CommunicationPassportSettingsSection />);
      expect(
        settingsWrap.find('fieldset.CommunicationMethodPrefsSection')
      ).toHaveLength(1);
      expect(FORBIDDEN_MEDICAL_SUBTYPE_RE.test(settingsWrap.text())).toBe(false);
      expect(ISSUE_CODE_RE.test(settingsWrap.text())).toBe(false);
      settingsWrap.unmount();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(axiosGetSpy).not.toHaveBeenCalled();
      expect(axiosPostSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      axiosGetSpy.mockRestore();
      axiosPostSpy.mockRestore();
    }
  });

  test('verifies dual synthetic profiles (profile-a & profile-b): strict isolation, close/reopen persistence, scoped reset, and 100% unchanged tile slot order', () => {
    const responsiveBoard = createFamiliarBoardFixture({ isFixed: false });
    const fixedBoard = createFamiliarBoardFixture({ isFixed: true });
    const expectedSlotIds = responsiveBoard.tiles.map(t => t.id);
    const expectedFixedOrder = [
      ['tile-yes', 'tile-no', 'tile-water'],
      ['folder-daily', 'tile-toilet', 'tile-rest']
    ];

    const activateScanner = jest.fn();
    const deactivateScanner = jest.fn();

    // Mount drawer UI to configure profile-a and profile-b interactively
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
        />
      </MemoryRouter>
    );

    const clickProfile = id => {
      act(() => {
        drawer
          .find(`button[data-profile-id="${id}"]`)
          .first()
          .simulate('click');
      });
      drawer.update();
    };

    const toggleCheckbox = key => {
      act(() => {
        const input = drawer.find(`input[data-pref-key="${key}"]`).first();
        input.simulate('change', {
          target: { checked: !input.prop('checked') }
        });
      });
      drawer.update();
    };

    const selectInputMode = mode => {
      act(() => {
        drawer
          .find(`button[data-input-mode="${mode}"]`)
          .first()
          .simulate('click');
      });
      drawer.update();
    };

    // 1. Switch to synthetic profile-a and enable all 4 communication methods
    clickProfile('profile-a');
    expect(getActiveCommunicationMethodProfileId()).toBe('profile-a');
    toggleCheckbox('preferRealPhotos');
    toggleCheckbox('shortPhraseSegmentation');
    toggleCheckbox('fewerCandidates');
    selectInputMode('scan');

    expect(
      loadCommunicationMethodPreferences({ profileId: 'profile-a' })
    ).toEqual({
      schemaVersion: 1,
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });

    // 2. Switch to synthetic profile-b -> zero cross-profile bleed
    clickProfile('profile-b');
    expect(getActiveCommunicationMethodProfileId()).toBe('profile-b');
    expect(
      drawer.find('input[data-pref-key="preferRealPhotos"]').prop('checked')
    ).toBe(false);
    expect(
      drawer
        .find('input[data-pref-key="shortPhraseSegmentation"]')
        .prop('checked')
    ).toBe(false);
    expect(
      drawer.find('input[data-pref-key="fewerCandidates"]').prop('checked')
    ).toBe(false);
    expect(
      drawer.find('button[data-input-mode="direct"]').prop('aria-checked')
    ).toBe(true);

    // Enable ONLY shortPhraseSegmentation in profile-b
    toggleCheckbox('shortPhraseSegmentation');
    drawer.unmount();

    // 3. Simulate app close & reopen: mount fresh Board instances on persisted localStorage
    switchCommunicationMethodProfile('profile-a');
    const reopenedBoardA = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={responsiveBoard}
        output={[{ id: 'tile-water', label: '喝水', image: '/symbols/water.svg' }]}
        activateScanner={activateScanner}
        deactivateScanner={deactivateScanner}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );

    // Verify profile-a preferences persisted on reopen
    expect(reopenedBoardA.state('commMethodPrefs')).toMatchObject({
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });
    expect(activateScanner).toHaveBeenCalledTimes(1);
    expect(reopenedBoardA.find(Scanner).prop('active')).toBe(true);

    // Verify 100% unchanged tile list and slot order in responsive Grid under profile-a
    expect(
      reopenedBoardA
        .find(Grid)
        .prop('children')
        .map(c => c.key)
    ).toEqual(expectedSlotIds);
    // Water tile at slot index 2 renders saved real photo without moving slot
    expect(
      reopenedBoardA
        .find(Symbol)
        .at(2)
        .prop('image')
    ).toBe('data:image/png;base64,familiarwaterphoto');

    // Verify FixedGrid slot order is ALSO 100% unchanged AND renders real photo under profile-a
    reopenedBoardA.setProps({ board: fixedBoard });
    const fixedGrid = reopenedBoardA.find(FixedGrid);
    expect(fixedGrid.prop('order')).toEqual(expectedFixedOrder);
    expect(fixedGrid.prop('items').map(t => t.id)).toEqual(expectedSlotIds);
    const fixedRenderItem = fixedGrid.prop('renderItem');
    const fixedWaterEl = shallow(fixedRenderItem(fixedBoard.tiles[2]));
    expect(fixedWaterEl.find(Symbol).prop('image')).toBe(
      'data:image/png;base64,familiarwaterphoto'
    );
    reopenedBoardA.setProps({ board: responsiveBoard });

    // Open candidates under profile-a -> capped to <= 2 items & short-phrase segmentation enabled & real photo projected
    reopenedBoardA.instance().handleOpenCandidates();
    reopenedBoardA.update();
    const candDialogA = reopenedBoardA.find(CandidateSentencesDialog);
    expect(candDialogA.prop('candidates').length).toBeLessThanOrEqual(2);
    expect(candDialogA.prop('shortPhraseSegmentation')).toBe(true);
    expect(candDialogA.prop('symbols')[0].image).toBe(
      'data:image/png;base64,familiarwaterphoto'
    );

    // Switch live from profile-a (scan) to profile-b (direct) -> scanner deactivates, real photo turns off, candidates expand back to 3, tile order stays 100% identical
    reopenedBoardA.setProps({
      scannerSettings: { active: true, delay: 2000, strategy: 'automatic' }
    });
    switchCommunicationMethodProfile('profile-b');
    reopenedBoardA.update();

    expect(deactivateScanner).toHaveBeenCalledTimes(1);
    expect(reopenedBoardA.find(Scanner).prop('active')).toBe(false);
    expect(
      reopenedBoardA
        .find(Grid)
        .prop('children')
        .map(c => c.key)
    ).toEqual(expectedSlotIds);
    expect(
      reopenedBoardA
        .find(Symbol)
        .at(2)
        .prop('image')
    ).toBe('/symbols/water.svg');
    expect(
      reopenedBoardA.find(CandidateSentencesDialog).prop('candidates')
    ).toHaveLength(3);
    expect(
      reopenedBoardA
        .find(CandidateSentencesDialog)
        .prop('shortPhraseSegmentation')
    ).toBe(true);

    // 4. Reset defaults on profile-b -> ONLY profile-b resets; profile-a remains 100% preserved!
    resetCommunicationMethodPreferences({ profileId: 'profile-b' });
    reopenedBoardA.update();
    expect(
      reopenedBoardA
        .find(CandidateSentencesDialog)
        .prop('shortPhraseSegmentation')
    ).toBe(false);
    expect(
      reopenedBoardA
        .find(Grid)
        .prop('children')
        .map(c => c.key)
    ).toEqual(expectedSlotIds);

    // Switch back to profile-a -> all 4 preferences of profile-a are untouched!
    switchCommunicationMethodProfile('profile-a');
    reopenedBoardA.update();
    expect(reopenedBoardA.state('commMethodPrefs')).toMatchObject({
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });
    expect(reopenedBoardA.instance().isEffectiveScannerActive()).toBe(true);
    // Task 05 pauses background board Scanner while CandidateSentencesDialog overlay is open
    expect(reopenedBoardA.find(Scanner).prop('active')).toBe(false);
    reopenedBoardA.instance().handleCloseCandidates();
    reopenedBoardA.update();
    expect(reopenedBoardA.find(Scanner).prop('active')).toBe(true);

    // Emergency scanner stop immediately drops active profile inputMode back to 'direct' without moving any tiles
    reopenedBoardA.instance().handleDeactivateScanner(true);
    reopenedBoardA.update();
    expect(reopenedBoardA.find(Scanner).prop('active')).toBe(false);
    expect(
      loadCommunicationMethodPreferences({ profileId: 'profile-a' }).inputMode
    ).toBe('direct');
    expect(
      reopenedBoardA
        .find(Grid)
        .prop('children')
        .map(c => c.key)
    ).toEqual(expectedSlotIds);

    reopenedBoardA.unmount();
  });

  test('applies shortPhraseSegmentation gently across CandidateSentencesDialog, FullScreenSentenceDialog, ReceiverDisplay, and CommunicationPassportDialog', () => {
    const output = [{ id: 'water', label: '温水', image: '/symbols/water.svg' }];
    const candidates = buildCandidateSentenceBatch(output, 0, {
      fewerCandidates: true
    });
    expect(candidates).toHaveLength(2);

    // CandidateSentencesDialog segmented vs unsegmented
    const candDom = mount(
      <CandidateSentencesDialog
        open
        symbols={output}
        candidates={candidates}
        shortPhraseSegmentation
        onClose={jest.fn()}
        onRefreshBatch={jest.fn()}
        onToggleAutoRead={jest.fn()}
        onStartAutoCountdown={jest.fn()}
        onCancelAutoCountdown={jest.fn()}
        onAuditionCandidate={jest.fn()}
        onConfirmCandidate={jest.fn()}
        onOverturnConfirmation={jest.fn()}
        onShowCandidatePaged={jest.fn()}
        onSaveConfirmedPhrase={jest.fn()}
        onSpeakConfirmed={jest.fn()}
        onRejectAll={jest.fn()}
        onUndoReject={jest.fn()}
        onEscalateClarify={jest.fn()}
      />
    );
    expect(
      document.querySelectorAll('.ExpressImeCandText [data-short-segment="true"]')
        .length
    ).toBeGreaterThanOrEqual(2);
    candDom.unmount();

    // FullScreenSentenceDialog segmented vs unsegmented
    const showDom = mount(
      <FullScreenSentenceDialog
        open
        mode="seq"
        symbols={output}
        sentence="我现在想喝一点温水，可以帮我倒半杯吗？"
        shortPhraseSegmentation
        onClose={jest.fn()}
      />
    );
    const fullSegments = Array.from(
      document.querySelectorAll(
        '.ExpressImeShowSentence [data-short-segment="true"]'
      )
    ).map(node => node.textContent);
    expect(fullSegments).toEqual([
      '我现在想喝一点温水，',
      '可以帮我倒半杯吗？'
    ]);
    showDom.unmount();

    // ReceiverDisplay startSegmented integration for multi-clause partner speech
    const rxText = '先喝温水，再去休息';
    const rxItems = [
      { id: 'c1', label: '先喝温水', image: '/symbols/water.svg' },
      { id: 'p1', label: '，', textOnly: true },
      { id: 'c2', label: '再去休息', image: '/symbols/rest.svg' }
    ];
    const rxSeq = [
      {
        originalToken: '先喝温水',
        preparedOutputIndex: 0,
        sourceSpan: { start: 0, end: 4, offsetUnit: 'unicode-code-point' }
      },
      {
        originalToken: '，',
        preparedOutputIndex: 1,
        sourceSpan: { start: 4, end: 5, offsetUnit: 'unicode-code-point' }
      },
      {
        originalToken: '再去休息',
        preparedOutputIndex: 2,
        sourceSpan: { start: 5, end: 9, offsetUnit: 'unicode-code-point' }
      }
    ];

    const rxDefault = mount(
      <ReceiverDisplay
        open
        title="大字给 TA 看"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        speechText={rxText}
        items={rxItems}
        sequence={rxSeq}
        startSegmented={false}
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    expect(rxDefault.find(Symbol).map(s => s.prop('label'))).toEqual([
      '先喝温水',
      '再去休息'
    ]);
    rxDefault.unmount();

    const rxSegmented = mount(
      <ReceiverDisplay
        open
        title="大字给 TA 看"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        speechText={rxText}
        items={rxItems}
        sequence={rxSeq}
        startSegmented
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    // Segmented mode starts on the first short phrase only ("先喝温水") to reduce comprehension load
    expect(rxSegmented.find(Symbol).map(s => s.prop('label'))).toEqual([
      '先喝温水'
    ]);
    rxSegmented.unmount();

    // CommunicationPassportDialog displays active profile's effective methods without bleeding to another profile
    switchCommunicationMethodProfile('profile-a');
    saveCommunicationMethodPreferences(
      {
        preferRealPhotos: true,
        shortPhraseSegmentation: true,
        fewerCandidates: false,
        inputMode: 'scan'
      },
      { profileId: 'profile-a' }
    );
    saveCommunicationMethodPreferences(
      {
        preferRealPhotos: false,
        shortPhraseSegmentation: false,
        fewerCandidates: false,
        inputMode: 'direct'
      },
      { profileId: 'profile-b' }
    );

    const passportWrap = mount(
      <CommunicationPassportDialog open onClose={jest.fn()} />
    );
    const getPassportText = () =>
      document.querySelector('.CommunicationPassport')?.textContent || '';
    expect(getPassportText()).toContain('长句子请分成短句说');
    expect(getPassportText()).toContain('我用开关扫描选图');
    expect(FORBIDDEN_MEDICAL_SUBTYPE_RE.test(getPassportText())).toBe(false);

    act(() => {
      switchCommunicationMethodProfile('profile-b');
    });
    passportWrap.update();
    expect(getPassportText()).not.toContain('长句子请分成短句说');
    expect(getPassportText()).not.toContain('我用开关扫描选图');
    passportWrap.unmount();
  });

  test.each([false, true])('late scanner activation stays suppressed across remount (emergency stop %s)', emergency => {
    switchCommunicationMethodProfile('profile-a');
    saveCommunicationMethodPreferences({ inputMode: 'scan' }, { profileId: 'profile-a' });
    const activateScanner = jest.fn();
    const deactivateScanner = jest.fn();
    const mountBoard = active => shallow(<Board intl={intlMock} initialCoreMode="express"
      board={createFamiliarBoardFixture({ isFixed: false })}
      scannerSettings={{ active, delay: 2000, strategy: 'automatic' }}
      activateScanner={activateScanner} deactivateScanner={deactivateScanner}
      onAddRemoveColumn={() => {}} onAddRemoveRow={() => {}} />);
    const first = mountBoard(false);
    expect(activateScanner).toHaveBeenCalledTimes(1);
    if (emergency) first.instance().handleDeactivateScanner(false);
    switchCommunicationMethodProfile('profile-b');
    first.setProps({ scannerSettings: { active: true } });
    expect(deactivateScanner).toHaveBeenCalledTimes(emergency ? 2 : 1);
    expect(first.find(Scanner).prop('active')).toBe(false);
    first.unmount();
    const second = mountBoard(true);
    expect(second.find(Scanner).prop('active')).toBe(false);
    second.setProps({ scannerSettings: { active: false } });
    expect(isCommunicationMethodScannerOwner()).toBe(false);
    second.unmount();
  });

  test('P0-1 regression: switching from scan profile to unsaved profile or resetting scan profile stops scanner without cross-profile bleed, while preserving system scanning', () => {
    const board = createFamiliarBoardFixture({ isFixed: false });
    const activateScanner = jest.fn();
    const deactivateScanner = jest.fn();

    // Scene 0: System /settings/scanning active with no pref owner must stay active
    const systemScanBoard = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={board}
        scannerSettings={{ active: true, delay: 2000, strategy: 'automatic' }}
        activateScanner={activateScanner}
        deactivateScanner={deactivateScanner}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );
    expect(isCommunicationMethodScannerOwner()).toBe(false);
    expect(systemScanBoard.find(Scanner).prop('active')).toBe(true);
    expect(deactivateScanner).not.toHaveBeenCalled();
    systemScanBoard.unmount();

    // Scene A: profile-a enables scan -> switch to UNSAVED profile-b (hasStoredRecord: false)
    switchCommunicationMethodProfile('profile-a');
    saveCommunicationMethodPreferences(
      {
        preferRealPhotos: false,
        shortPhraseSegmentation: false,
        fewerCandidates: false,
        inputMode: 'scan'
      },
      { profileId: 'profile-a' }
    );

    const boardWrap = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={board}
        scannerSettings={{ active: true, delay: 2000, strategy: 'automatic' }}
        activateScanner={activateScanner}
        deactivateScanner={deactivateScanner}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );
    expect(isCommunicationMethodScannerOwner()).toBe(true);
    expect(boardWrap.find(Scanner).prop('active')).toBe(true);

    // Switch to completely unsaved profile-b
    switchCommunicationMethodProfile('profile-b');
    boardWrap.update();
    expect(boardWrap.state('commMethodHasStored')).toBe(false);
    expect(deactivateScanner).toHaveBeenCalledTimes(1);
    expect(boardWrap.find(Scanner).prop('active')).toBe(false);
    boardWrap.unmount();

    // Simulate reopen on unsaved profile-b with stale persisted Redux scanner.active=true
    const reopenDeactivate = jest.fn();
    const reopenedUnsaved = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={board}
        scannerSettings={{ active: true, delay: 2000, strategy: 'automatic' }}
        activateScanner={activateScanner}
        deactivateScanner={reopenDeactivate}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );
    expect(reopenDeactivate).toHaveBeenCalledTimes(1);
    expect(reopenedUnsaved.find(Scanner).prop('active')).toBe(false);
    // Once Redux confirms scanner inactive, owner flag clears cleanly
    reopenedUnsaved.setProps({
      scannerSettings: { active: false, delay: 2000, strategy: 'automatic' }
    });
    expect(isCommunicationMethodScannerOwner()).toBe(false);
    reopenedUnsaved.unmount();

    // Scene B: profile-a active in scan -> resetCommunicationMethodPreferences stops scanner
    switchCommunicationMethodProfile('profile-a');
    const resetDeactivate = jest.fn();
    const resetBoard = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={board}
        scannerSettings={{ active: true, delay: 2000, strategy: 'automatic' }}
        activateScanner={activateScanner}
        deactivateScanner={resetDeactivate}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );
    expect(resetBoard.find(Scanner).prop('active')).toBe(true);
    resetCommunicationMethodPreferences({ profileId: 'profile-a' });
    resetBoard.update();
    expect(resetBoard.state('commMethodHasStored')).toBe(false);
    expect(resetDeactivate).toHaveBeenCalledTimes(1);
    expect(resetBoard.find(Scanner).prop('active')).toBe(false);
    resetBoard.unmount();
  });

  test('P1-2 & P1-3 & P2-2 regressions: OutputContainer projects real photos, emergency scanner stop broadcasts to mounted passport/settings, and fewerCandidates keeps even-batch 3rd sentence reachable', () => {
    const outputItems = [
      {
        id: 'tile-water',
        label: '喝水',
        image: '/symbols/water.svg',
        realPhotoImage: 'data:image/png;base64,familiarwaterphoto'
      }
    ];

    // P1-2: OutputContainer projects preferRealPhotos both via prop and live event
    saveCommunicationMethodPreferences(
      {
        preferRealPhotos: false,
        shortPhraseSegmentation: false,
        fewerCandidates: false,
        inputMode: 'direct'
      },
      { profileId: 'default' }
    );
    const outWrap = shallow(
      <OutputContainer
        output={outputItems}
        outputScope="synthetic:prefs"
        intl={intlMock}
        clickOutput={jest.fn()}
        changeOutput={jest.fn()}
        cancelSpeech={jest.fn()}
        speak={jest.fn()}
      />
    );
    expect(outWrap.find(SymbolOutput).prop('symbols')[0].image).toBe(
      '/symbols/water.svg'
    );
    act(() => {
      saveCommunicationMethodPreferences(
        {
          preferRealPhotos: true,
          shortPhraseSegmentation: false,
          fewerCandidates: false,
          inputMode: 'direct'
        },
        { profileId: 'default' }
      );
    });
    outWrap.update();
    expect(outWrap.find(SymbolOutput).prop('symbols')[0].image).toBe(
      'data:image/png;base64,familiarwaterphoto'
    );
    outWrap.setProps({ preferRealPhotos: false });
    expect(outWrap.find(SymbolOutput).prop('symbols')[0].image).toBe(
      '/symbols/water.svg'
    );
    outWrap.unmount();

    // P1-3: emergency scanner stop broadcasts to mounted passport & settings section
    switchCommunicationMethodProfile('profile-a');
    saveCommunicationMethodPreferences(
      {
        preferRealPhotos: false,
        shortPhraseSegmentation: false,
        fewerCandidates: false,
        inputMode: 'scan'
      },
      { profileId: 'profile-a' }
    );
    const passportWrap = mount(
      <CommunicationPassportDialog open onClose={jest.fn()} />
    );
    const sectionWrap = mount(<CommunicationMethodPreferencesSection />);
    const boardDeactivate = jest.fn();
    const boardWrap = shallow(
      <Board
        intl={intlMock}
        initialCoreMode="express"
        board={createFamiliarBoardFixture()}
        scannerSettings={{ active: true, delay: 2000, strategy: 'automatic' }}
        deactivateScanner={boardDeactivate}
        onAddRemoveColumn={() => {}}
        onAddRemoveRow={() => {}}
      />
    );

    expect(
      document.querySelector('.CommunicationPassport')?.textContent || ''
    ).toContain('我用开关扫描选图');
    expect(
      sectionWrap.find('button[data-input-mode="scan"]').prop('aria-checked')
    ).toBe(true);

    act(() => {
      boardWrap.instance().handleDeactivateScanner(true);
    });
    boardWrap.update();
    passportWrap.update();
    sectionWrap.update();

    expect(boardDeactivate).toHaveBeenCalledTimes(1);
    expect(boardWrap.find(Scanner).prop('active')).toBe(false);
    expect(
      document.querySelector('.CommunicationPassport')?.textContent || ''
    ).not.toContain('我用开关扫描选图');
    expect(
      sectionWrap.find('button[data-input-mode="direct"]').prop('aria-checked')
    ).toBe(true);

    boardWrap.unmount();
    sectionWrap.unmount();
    passportWrap.unmount();

    // P2-2: fewerCandidates paginates across even+odd batches so even-batch 3rd sentence is reachable
    const negOutput = [
      { id: 'n1', label: '不', image: '/symbols/no.svg' },
      { id: 'n2', label: '痛', image: '/symbols/pain.svg' }
    ];
    const fullEven = buildCandidateSentenceBatch(negOutput, 0, {
      fewerCandidates: false
    });
    expect(fullEven).toHaveLength(3);
    const page0 = buildCandidateSentenceBatch(negOutput, 0, {
      fewerCandidates: true
    });
    const page1 = buildCandidateSentenceBatch(negOutput, 1, {
      fewerCandidates: true
    });
    expect(page0.length).toBeLessThanOrEqual(2);
    expect(page1.length).toBeLessThanOrEqual(2);
    expect(page0[0].text).toBe(fullEven[0].text);
    const reachableTexts = new Set(
      [...page0, ...page1].map(item => item.text)
    );
    expect(reachableTexts.has(fullEven[2].text)).toBe(true);
  });
});
