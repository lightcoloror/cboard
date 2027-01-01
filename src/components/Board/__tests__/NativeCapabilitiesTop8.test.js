import React from 'react';
import fs from 'fs';
import path from 'path';
import { mount, shallow } from 'enzyme';
import { MemoryRouter } from 'react-router-dom';

import { PremiumFeature } from '../../PremiumFeature/PremiumFeature';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import SymbolOutput from '../Output/SymbolOutput/SymbolOutput';
import CommunicatorDialog, {
  PUBLIC_BOARDS_TAB_ENABLED
} from '../../Communicator/CommunicatorDialog/CommunicatorDialog.component';
import { CommunicatorDialogContainer } from '../../Communicator/CommunicatorDialog/CommunicatorDialog.container';
import { TAB_INDEXES } from '../../Communicator/CommunicatorDialog/CommunicatorDialog.constants';
import { PrintBoardButtonContainer } from '../../UI/PrintBoardButton/PrintBoardButton.container';
import { ThemeProvider } from '../../../providers/ThemeProvider/ThemeProvider.container';
import { Settings } from '../../Settings/Settings.component';
import { App } from '../../App/App.component';
import appReducer from '../../App/App.reducer';

jest.mock('ogv', () => ({ OGVLoader: { base: '' }, OGVPlayer: jest.fn() }));

jest.mock('react-intl', () => {
  const ReactLib = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    FormattedMessage: ({ defaultMessage, id }) =>
      ReactLib.createElement('span', null, defaultMessage || id || ''),
    injectIntl: Component => props =>
      ReactLib.createElement(Component, {
        ...props,
        intl: {
          messages: {},
          formatMessage: msg => (msg && (msg.defaultMessage || msg.id)) || ''
        }
      })
  };
});

jest.mock(
  '../CommunicationSupport',
  () =>
    function MockCommunicationSupportFeature() {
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

jest.mock(
  '../../Communicator/CommunicatorDialog',
  () =>
    function MockCommunicatorDialog({ open, onClose }) {
      return open ? (
        <div data-testid="mock-communicator-dialog" onClick={onClose}>
          CommunicatorDialog
        </div>
      ) : null;
    }
);

jest.mock(
  '../../UI/PrintBoardButton',
  () =>
    function MockPrintBoardButton({ open, hideTrigger, onClose }) {
      return open || !hideTrigger ? (
        <div data-testid="mock-print-board-button" onClick={onClose}>
          PrintBoardButton
        </div>
      ) : null;
    }
);

const intlMock = {
  messages: {},
  formatMessage: msg => (msg && (msg.defaultMessage || msg.id)) || ''
};

describe('Top 8 restored Cboard native capabilities', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.documentElement.classList.remove('is-dark');
  });

  test('1. PremiumFeature passes clicks through without interception when !legacyServicesEnabled', () => {
    const onChildClick = jest.fn();
    const showPremiumRequired = jest.fn();
    const showLoginRequired = jest.fn();

    const wrapper = mount(
      <PremiumFeature
        isInFreeCountry={false}
        isSubscribed={false}
        isOnTrialPeriod={false}
        isLogged={false}
        showPremiumRequired={showPremiumRequired}
        showLoginRequired={showLoginRequired}
      >
        <button type="button" id="voice-recorder-btn" onClick={onChildClick}>
          录音
        </button>
      </PremiumFeature>
    );

    wrapper.find('#voice-recorder-btn').simulate('click');
    expect(onChildClick).toHaveBeenCalledTimes(1);
    expect(showPremiumRequired).not.toHaveBeenCalled();
    expect(showLoginRequired).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  test('2. BoardMenuDrawer removes 8-board truncation and mounts CommunicatorDialog', () => {
    const extraBoards = Array.from({ length: 12 }, (_, idx) => ({
      id: `custom-board-${idx + 1}`,
      name: `自定义图板 ${idx + 1}`,
      tiles: [{ id: `t-${idx}`, label: `词${idx}` }],
      author: 'Caregiver'
    }));
    const allBoards = [
      { id: 'root', name: '首页', tiles: [] },
      ...extraBoards
    ];
    const communicator = {
      id: 'comm-1',
      rootBoard: 'root',
      boards: allBoards.map(b => b.id)
    };

    const wrapper = shallow(
      <Board
        intl={intlMock}
        board={allBoards[0]}
        boards={allBoards}
        communicator={communicator}
        communicators={[communicator]}
      />
    );

    const galleries = wrapper.instance().getAvailableGalleries();
    expect(galleries.length).toBe(13);

    const drawerProps = wrapper.find(BoardMenuDrawer).props();
    expect(drawerProps.galleries.length).toBe(13);
    expect(typeof drawerProps.onOpenCommunicatorDialog).toBe('function');

    drawerProps.onOpenCommunicatorDialog();
    wrapper.update();
    expect(wrapper.state('communicatorDialogOpen')).toBe(true);
    expect(wrapper.find('MockCommunicatorDialog').exists()).toBe(true);
    wrapper.unmount();
  });

  test('3. App routes /native-board/:id to BoardContainer when logged in Care mode, and drawer offers return link', () => {
    const prevFlag = process.env.REACT_APP_CARE_COLLABORATION;
    process.env.REACT_APP_CARE_COLLABORATION = 'true';
    try {
      const appWrapper = shallow(
        <App dir="ltr" lang="zh-CN" isLogged dark={false} />
      );
      const nativeRoute = appWrapper
        .find('Route')
        .filterWhere(
          r =>
            Array.isArray(r.prop('path')) &&
            r.prop('path').includes('/native-board/:id')
        );
      expect(nativeRoute).toHaveLength(1);
      const rendered = nativeRoute.prop('render')({
        match: { path: '/native-board/:id', params: { id: 'root' } },
        history: { push: jest.fn(), replace: jest.fn() }
      });
      expect(rendered.props.careReturnPath).toBe('/');
    } finally {
      process.env.REACT_APP_CARE_COLLABORATION = prevFlag;
    }

    const drawerWrapper = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          careReturnPath="/"
        />
      </MemoryRouter>
    );
    const returnLink = drawerWrapper.find('[data-testid="drawer-return-care-link"]').first();
    expect(returnLink.exists()).toBe(true);
    expect(returnLink.prop('to')).toBe('/');
    drawerWrapper.unmount();
  });

  test('4. PrintBoardButton is reachable from Advanced Settings and the unlocked editing bar', async () => {
    const settingsWrapper = shallow(
      <Settings
        isLogged={false}
        logout={jest.fn()}
        user={{}}
        intl={intlMock}
        isDownloadingLang={false}
        isSettingsTourEnabled={false}
        isInFreeCountry={true}
        disableTour={jest.fn()}
        history={{ replace: jest.fn() }}
        location={{ pathname: '/settings/advanced' }}
      />
    );
    const boardsSection = settingsWrapper
      .find('SettingsSection')
      .findWhere(
        s => s.prop('sectionId') === 'settings-section-advanced'
      )
      .first();
    const exportItem = boardsSection
      .prop('settings')
      .find(item => item.url === '/settings/export');
    expect(exportItem.rightContent).toBeTruthy();

    const boardWrapper = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: '首页', tiles: [] }}
        boards={[{ id: 'root', name: '首页', tiles: [] }]}
        isLocked={false}
      />
    );
    boardWrapper.find('[data-testid="editbar-print-board-btn"]').simulate('click');
    expect(boardWrapper.state('printBoardDialogOpen')).toBe(true);
    expect(boardWrapper.find('MockPrintBoardButton').exists()).toBe(true);

    const onClose = jest.fn();
    const showNotification = jest.fn();
    const pdfExportAdapter = jest.fn().mockResolvedValue(undefined);
    const printWrapper = shallow(
      <PrintBoardButtonContainer
        intl={intlMock}
        hideTrigger
        open
        board={{ id: 'root', name: '首页', tiles: [] }}
        boardData={{ activeBoardId: 'root', boards: [] }}
        showNotification={showNotification}
        onClose={onClose}
      />
    );
    printWrapper.instance().exportHelpers = Promise.resolve({ pdfExportAdapter });
    await printWrapper.instance().onPrintCurrentBoard();
    expect(pdfExportAdapter).toHaveBeenCalledTimes(1);
    expect(showNotification).toHaveBeenCalledTimes(1);
    printWrapper.instance().closePrintBoardDialog();
    expect(onClose).toHaveBeenCalledTimes(1);
    boardWrapper.unmount();
  });

  test('5. SymbolOutput imeLayout keeps LiveMode off by default and enables toggle + increaseOutputButtons from /settings', () => {
    const onSwitchLiveMode = jest.fn();
    const defaultWrapper = mount(
      <SymbolOutput
        imeLayout
        intl={intlMock}
        symbols={[]}
        navigationSettings={{ liveMode: false }}
        isLiveMode={false}
        increaseOutputButtons={false}
        onSwitchLiveMode={onSwitchLiveMode}
        onBackspaceClick={jest.fn()}
        onClearClick={jest.fn()}
        onRemoveClick={() => jest.fn()}
        onWriteSymbol={() => jest.fn()}
      />
    );
    expect(defaultWrapper.find('[data-testid="ime-live-mode-toggle"]')).toHaveLength(0);
    defaultWrapper.find('button[aria-label="更多句子操作"]').simulate('click');
    defaultWrapper.update();
    expect(defaultWrapper.find('[data-testid="ime-sheet-live-mode-toggle"]')).toHaveLength(0);
    defaultWrapper.unmount();

    const wrapper = mount(
      <SymbolOutput
        imeLayout
        intl={intlMock}
        symbols={[]}
        navigationSettings={{ liveMode: true }}
        isLiveMode={false}
        increaseOutputButtons={true}
        onSwitchLiveMode={onSwitchLiveMode}
        onBackspaceClick={jest.fn()}
        onClearClick={jest.fn()}
        onRemoveClick={() => jest.fn()}
        onWriteSymbol={() => jest.fn()}
      />
    );

    expect(wrapper.find('.SymbolOutput--ime').hasClass('SymbolOutput--largeButtons')).toBe(true);
    expect(wrapper.find('.SymbolOutput__b2Actions').hasClass('SymbolOutput__b2Actions--large')).toBe(true);
    expect(wrapper.find('.SymbolOutput__b1Empty').exists()).toBe(true);

    const liveToggle = wrapper.find('[data-testid="ime-live-mode-toggle"]');
    expect(liveToggle).toHaveLength(1);
    expect(liveToggle.prop('aria-pressed')).toBe(false);
    liveToggle.simulate('click');
    expect(onSwitchLiveMode).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('6. Dark theme syncs document .is-dark, applies drawer dark classes, and defines board/output dark CSS', () => {
    const themeWrapper = shallow(
      <ThemeProvider dir="ltr" darkThemeActive={true} fontFamilyName="Montserrat">
        <div>content</div>
      </ThemeProvider>
    );
    expect(document.documentElement.classList.contains('is-dark')).toBe(true);
    themeWrapper.setProps({ darkThemeActive: false });
    expect(document.documentElement.classList.contains('is-dark')).toBe(false);
    themeWrapper.unmount();

    const drawerWrapper = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          isDark
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
        />
      </MemoryRouter>
    );
    expect(drawerWrapper.find('.ExpressImeDrawer.is-dark').exists()).toBe(true);
    drawerWrapper.unmount();

    const boardCss = fs.readFileSync(
      path.resolve(__dirname, '../Board.css'),
      'utf8'
    );
    const outputCss = fs.readFileSync(
      path.resolve(__dirname, '../Output/SymbolOutput/SymbolOutput.css'),
      'utf8'
    );
    expect(boardCss).toContain('.is-dark .Board__zoneABar');
    expect(boardCss).toContain('.is-dark .ExpressImeDrawer');
    expect(outputCss).toContain('.is-dark .SymbolOutput--ime');
  });

  test('7. Scanner panel in Settings /settings/advanced supports start, stop, delay speed, and strategy selection', () => {
    const activateScanner = jest.fn();
    const deactivateScanner = jest.fn();
    const updateScannerSettings = jest.fn();

    const wrapper = shallow(
      <Settings
        isLogged={false}
        logout={jest.fn()}
        user={{}}
        intl={intlMock}
        isDownloadingLang={false}
        isSettingsTourEnabled={false}
        isInFreeCountry={true}
        disableTour={jest.fn()}
        history={{ replace: jest.fn() }}
        location={{ pathname: '/settings/advanced', search: '' }}
        scannerSettings={{ active: false, delay: 2000, strategy: 'automatic' }}
        activateScanner={activateScanner}
        deactivateScanner={deactivateScanner}
        updateScannerSettings={updateScannerSettings}
      />
    );

    const delayButtons = wrapper.find('[data-testid="settings-scanner-delay"] button');
    expect(delayButtons).toHaveLength(5);
    delayButtons.at(0).simulate('click');
    expect(updateScannerSettings).toHaveBeenCalledWith({ delay: 750 });

    const strategyButtons = wrapper.find('[data-testid="settings-scanner-strategy"] button');
    expect(strategyButtons).toHaveLength(2);
    strategyButtons.at(1).simulate('click');
    expect(updateScannerSettings).toHaveBeenCalledWith({ strategy: 'manual' });

    wrapper.find('[data-testid="settings-scanner-toggle"]').simulate('click');
    expect(activateScanner).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('8. 2027-01-01 decisions: hides public boards tab, removes DefaultBoardSelector/BoardShare entries, and keeps advanced defaults off', async () => {
    // #5, #6, #8: defaults off in App.reducer
    const defaultAppState = appReducer(undefined, { type: '@@INIT' });
    expect(defaultAppState.navigationSettings.liveMode).toBe(false);
    expect(defaultAppState.displaySettings.darkThemeActive).toBe(false);
    expect(defaultAppState.displaySettings.hideOutputActive).toBe(false);

    // #8: hideOutputActive defaults to visible output bar and hides when enabled
    const defaultBoard = shallow(
      <Board
        intl={intlMock}
        board={{ id: 'root', name: '首页', tiles: [] }}
        boards={[{ id: 'root', name: '首页', tiles: [] }]}
        isLocked={false}
      />
    );
    expect(defaultBoard.find('.Board__output.Board__zoneB').hasClass('hidden')).toBe(false);
    // #2 & #3: Board edit bar & drawer props do not expose DefaultBoardSelector or BoardShare
    expect(defaultBoard.find('[data-testid="editbar-share-board-btn"]')).toHaveLength(0);
    expect(defaultBoard.find(BoardMenuDrawer).prop('onOpenDefaultBoardSelector')).toBeUndefined();
    expect(defaultBoard.find(BoardMenuDrawer).prop('onOpenBoardShare')).toBeUndefined();
    defaultBoard.setProps({
      displaySettings: { uiSize: 'Standard', labelPosition: 'Below', hideOutputActive: true }
    });
    expect(defaultBoard.find('.Board__output.Board__zoneB').hasClass('hidden')).toBe(true);
    defaultBoard.unmount();

    // #1, #2, #3: Drawer stays lean (no low-frequency clutter), while /settings exposes my boards manager without public library / template selector / board share
    const drawerWrapper = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          onOpenCommunicatorDialog={jest.fn()}
        />
      </MemoryRouter>
    );
    expect(drawerWrapper.find('[data-testid="drawer-manage-boards-btn"]')).toHaveLength(0);
    expect(drawerWrapper.find('[data-testid="drawer-print-board-btn"]')).toHaveLength(0);
    expect(drawerWrapper.find('[data-testid="drawer-scanner-entry"]')).toHaveLength(0);
    expect(drawerWrapper.find('[data-testid="drawer-default-board-selector-btn"]')).toHaveLength(0);
    expect(drawerWrapper.find('[data-testid="drawer-share-board-btn"]')).toHaveLength(0);
    expect(drawerWrapper.find('a[data-testid="drawer-more-settings-link"]').prop('href')).toBe('/settings');
    expect(drawerWrapper.find('a[data-testid="drawer-advanced-settings-link"]').prop('href')).toBe('/settings/advanced');
    drawerWrapper.unmount();

    const settingsForBoards = shallow(
      <Settings
        isLogged={false}
        logout={jest.fn()}
        user={{}}
        intl={intlMock}
        isDownloadingLang={false}
        isSettingsTourEnabled={false}
        isInFreeCountry={true}
        disableTour={jest.fn()}
        history={{ replace: jest.fn() }}
        location={{ pathname: '/settings', search: '' }}
      />
    );
    const boardsSec = settingsForBoards
      .find('SettingsSection')
      .findWhere(s => s.prop('sectionId') === 'settings-section-boards')
      .first();
    const manageBoardsItem = boardsSec
      .prop('settings')
      .find(item => item.testId === 'settings-manage-boards-btn');
    expect(manageBoardsItem.text.defaultMessage).toContain('管理我的多图板集');
    expect(manageBoardsItem.text.defaultMessage).not.toContain('公开图板库');
    manageBoardsItem.onClick();
    settingsForBoards.update();
    expect(settingsForBoards.state('communicatorDialogOpen')).toBe(true);
    expect(settingsForBoards.find('MockCommunicatorDialog').exists()).toBe(true);
    settingsForBoards.unmount();

    // #1: CommunicatorDialog hides public boards tab by default while preserving container architecture
    expect(PUBLIC_BOARDS_TAB_ENABLED).toBe(false);
    const dialogWrapper = shallow(
      <CommunicatorDialog
        open
        intl={intlMock}
        userData={{ authToken: 'token' }}
        communicator={{ id: 'c1', rootBoard: 'root', boards: ['root'] }}
        communicatorTour={{}}
        addOrRemoveBoard={jest.fn()}
        deleteMyBoard={jest.fn()}
        updateMyBoard={jest.fn()}
        copyBoard={jest.fn()}
        setRootBoard={jest.fn()}
        publishBoard={jest.fn()}
        boardReport={jest.fn()}
        showNotification={jest.fn()}
        disableTour={jest.fn()}
      />
    );
    expect(dialogWrapper.find('#CommunicatorDialog__PublicBoardsBtn')).toHaveLength(0);
    expect(dialogWrapper.find('#CommunicatorDialog__BoardBtn')).toHaveLength(1);
    expect(dialogWrapper.find('#CommunicatorDialog__AllMyBoardsBtn')).toHaveLength(1);

    const container = new CommunicatorDialogContainer({
      communicatorBoards: [{ id: 'root', name: '首页', tiles: [] }],
      availableBoards: [{ id: 'root', name: '首页', tiles: [] }],
      currentCommunicator: { id: 'c1', boards: ['root'] },
      userData: {},
      intl: intlMock,
      showNotification: jest.fn()
    });
    container.setState = jest.fn();
    await container.onTabChange({}, TAB_INDEXES.PUBLIC_BOARDS);
    expect(container.setState).toHaveBeenLastCalledWith(
      expect.objectContaining({ selectedTab: TAB_INDEXES.COMMUNICATOR_BOARDS })
    );
  });
});
