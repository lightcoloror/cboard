import React from 'react';
import fs from 'fs';
import path from 'path';
import { mount, shallow } from 'enzyme';
import { MemoryRouter } from 'react-router-dom';

import { PremiumFeature } from '../../PremiumFeature/PremiumFeature';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import SymbolOutput from '../Output/SymbolOutput/SymbolOutput';
import { BoardShare } from '../BoardShare/BoardShare.component';
import { DefaultBoardSelector } from '../../Communicator/CommunicatorToolbar/DefaultBoardSelector/DefaultBoardSelector';
import { PrintBoardButtonContainer } from '../../UI/PrintBoardButton/PrintBoardButton.container';
import { ThemeProvider } from '../../../providers/ThemeProvider/ThemeProvider.container';
import { Settings } from '../../Settings/Settings.component';
import { App } from '../../App/App.component';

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

  test('4. PrintBoardButton is reachable from Settings, BoardMenuDrawer, and unlocked editing bar', async () => {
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
        location={{ pathname: '/settings' }}
      />
    );
    const advancedSection = settingsWrapper
      .find('SettingsSection')
      .findWhere(
        s => s.prop('subheader')?.defaultMessage === '系统进阶'
      )
      .first();
    const exportItem = advancedSection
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

  test('5. SymbolOutput imeLayout restores LiveMode toggle and increaseOutputButtons without duplicate clear', () => {
    const onSwitchLiveMode = jest.fn();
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

  test('7. Scanner panel in BoardMenuDrawer supports start, stop, delay speed, and strategy selection', () => {
    const onActivateScanner = jest.fn();
    const onDeactivateScanner = jest.fn();
    const onUpdateScannerSettings = jest.fn();
    const onClose = jest.fn();

    const wrapper = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          open
          onClose={onClose}
          onSelectGallery={jest.fn()}
          isScannerActive={false}
          scannerSettings={{ active: false, delay: 2000, strategy: 'automatic' }}
          onActivateScanner={onActivateScanner}
          onDeactivateScanner={onDeactivateScanner}
          onUpdateScannerSettings={onUpdateScannerSettings}
        />
      </MemoryRouter>
    );

    wrapper.find('[data-testid="drawer-scanner-entry"]').simulate('click');
    wrapper.update();

    const delayButtons = wrapper.find('[data-testid="drawer-scanner-delay"] button');
    expect(delayButtons).toHaveLength(5);
    delayButtons.at(0).simulate('click');
    expect(onUpdateScannerSettings).toHaveBeenCalledWith({ delay: 750 });

    const strategyButtons = wrapper.find('[data-testid="drawer-scanner-strategy"] button');
    expect(strategyButtons).toHaveLength(2);
    strategyButtons.at(1).simulate('click');
    expect(onUpdateScannerSettings).toHaveBeenCalledWith({ strategy: 'manual' });

    wrapper.find('[data-testid="drawer-scanner-toggle"]').simulate('click');
    expect(onActivateScanner).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('8. BoardShare removes overseas social icons while keeping copy link/native share, and DefaultBoardSelector works', async () => {
    const onCopyLink = jest.fn();
    const nativeShareMock = jest.fn().mockResolvedValue(undefined);
    const prevShare = navigator.share;
    Object.defineProperty(navigator, 'share', {
      value: nativeShareMock,
      configurable: true
    });

    try {
      const shareWrapper = mount(
        <BoardShare
          open
          hideTrigger
          label="分享图板"
          url="https://example.com/board/root"
          intl={intlMock}
          isLogged={true}
          isPublic={true}
          isOwnBoard={true}
          onShareClick={jest.fn()}
          onShareClose={jest.fn()}
          publishBoard={jest.fn()}
          onCopyLink={onCopyLink}
        />
      );
      const html = shareWrapper.html();
      expect(html).not.toMatch(/Facebook|Twitter|Whatsapp|Reddit/i);
      shareWrapper.find('[data-testid="board-share-copy-link"]').first().simulate('click');
      expect(onCopyLink).toHaveBeenCalledTimes(1);
      await shareWrapper.find('[data-testid="board-share-native"]').first().prop('onClick')();
      expect(nativeShareMock).toHaveBeenCalledWith(
        expect.objectContaining({ url: 'https://example.com/board/root' })
      );
      shareWrapper.unmount();
    } finally {
      Object.defineProperty(navigator, 'share', {
        value: prevShare,
        configurable: true
      });
    }

    const changeDefaultBoard = jest.fn();
    const onClose = jest.fn();
    const selectorWrapper = shallow(
      <DefaultBoardSelector
        intl={intlMock}
        hideTrigger
        open
        isDark={false}
        changeDefaultBoard={changeDefaultBoard}
        onClose={onClose}
      />
    );
    expect(selectorWrapper.find('.default__boards__selector')).toHaveLength(0);
    selectorWrapper.find('DefaultBoardsGallery').prop('onOptionClick')('picSeePal');
    selectorWrapper.update();
    const confirmBtn = selectorWrapper.findWhere(n => n.prop('autoFocus') === true);
    confirmBtn.simulate('click');
    expect(changeDefaultBoard).toHaveBeenCalledWith('picSeePal');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
