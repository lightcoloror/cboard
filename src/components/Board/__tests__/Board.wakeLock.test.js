import React from 'react';
import { mount, shallow } from 'enzyme';
import { MemoryRouter } from 'react-router-dom';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';

jest.mock('../CommunicationSupport', () =>
  function MockCommunicationSupport() {
    return null;
  }
);
jest.mock('../Output', () =>
  function MockOutputContainer() {
    return <div className="MockOutputContainer" />;
  }
);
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
  messages: {},
  formatMessage: msg => msg.defaultMessage || msg.id || ''
};

const INTERNAL_CODE_RE = /\b(?:U[1-9]|Batch\s*\d+|G0\d|R-0\d+|N3\d|S0\d|NotAllowedError)\b/i;

describe('U1-T07 Board Wake Lock integration & menu persistence', () => {
  let originalWakeLock;

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    originalWakeLock = window.navigator.wakeLock;
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: originalWakeLock,
      configurable: true
    });
  });

  test('acquires wake lock on Board mount, toggles & persists keepScreenAwake via drawer, and releases on unmount', async () => {
    const sentinel = {
      released: false,
      release: jest.fn(function release() {
        this.released = true;
        return Promise.resolve();
      }),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    };
    const request = jest.fn(() => Promise.resolve(sentinel));
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const wrapper = shallow(
      <Board
        intl={intlMock}
        isLocked
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
      />
    );
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('screen');

    // Toggle off via BoardMenuDrawer handler -> persists false and releases sentinel
    wrapper
      .find(BoardMenuDrawer)
      .prop('onAccessibilityChange')('keepScreenAwake', false);
    await Promise.resolve();
    expect(sentinel.release).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse(window.localStorage.getItem('tuyujia-board-accessibility'))
    ).toMatchObject({ keepScreenAwake: false });

    // Toggle back on -> re-requests wake lock and persists true
    const secondSentinel = {
      ...sentinel,
      released: false,
      release: jest.fn(() => Promise.resolve())
    };
    request.mockResolvedValueOnce(secondSentinel);
    wrapper
      .find(BoardMenuDrawer)
      .prop('onAccessibilityChange')('keepScreenAwake', true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(window.localStorage.getItem('tuyujia-board-accessibility'))
    ).toMatchObject({ keepScreenAwake: true });

    // Unmount (e.g. route change to /settings) must release sentinel
    wrapper.unmount();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(secondSentinel.release).toHaveBeenCalledTimes(1);
  });

  test('renders clean Chinese wake lock copy in demo BoardMenuDrawer with icon and zero internal codes', () => {
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: undefined,
      configurable: true
    });
    const onAccessibilityChange = jest.fn();
    const drawer = mount(
      <MemoryRouter>
        <BoardMenuDrawer
          demoMode
          open
          onClose={jest.fn()}
          onSelectGallery={jest.fn()}
          onAccessibilityChange={onAccessibilityChange}
        />
      </MemoryRouter>
    );

    const text = drawer.text();
    expect(text).toContain('沟通时屏幕常亮');
    expect(text).toContain('当前浏览器暂不支持自动常亮，点图与播报正常可用');
    expect(INTERNAL_CODE_RE.test(text)).toBe(false);

    const awakeRow = drawer
      .find('label.BoardAccessibilitySettings__row')
      .filterWhere(node => node.text().includes('沟通时屏幕常亮'));
    expect(awakeRow).toHaveLength(1);
    expect(awakeRow.find('svg').exists()).toBe(true);
    awakeRow
      .find('input[type="checkbox"]')
      .simulate('change', { target: { checked: false } });
    expect(onAccessibilityChange).toHaveBeenCalledWith(
      'keepScreenAwake',
      false
    );
    drawer.unmount();
  });

  test('P2-1 & P2-2: does not repeatedly call wakeLock.request on unrelated Board re-renders when denied, and routes passport edit directly to passport management tab', async () => {
    const deniedError = new Error('Wake Lock permission denied');
    deniedError.name = 'NotAllowedError';
    const request = jest.fn(() => Promise.reject(deniedError));
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const wrapper = shallow(
      <Board
        intl={intlMock}
        isLocked
        initialCoreMode="express"
        board={{ id: 'root', name: '默认图库', tiles: [] }}
      />
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);

    // Unrelated Board re-renders (e.g., output changes, toast updates) while still in communication scope must NOT spam wakeLock.request
    wrapper.setProps({ output: [{ id: 't1', label: '喝水' }] });
    wrapper.setProps({ output: [] });
    wrapper.instance().showToast('状态提示', 'check');
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);

    // Opening passport -> clicking caregiver management routes directly to initialTab='passport' (and exits wake-lock scope)
    wrapper.instance().handleOpenPassport();
    wrapper.update();
    expect(request).toHaveBeenCalledTimes(1);

    const passportDialog = wrapper.find('CommunicationPassportDialog');
    expect(passportDialog.prop('open')).toBe(true);
    passportDialog.prop('onOpenManagement')();
    wrapper.update();

    const commFeature = wrapper.find('MockCommunicationSupport');
    expect(commFeature.prop('managementRequested')).toBe(true);
    expect(commFeature.prop('managementInitialTab')).toBe('passport');

    // Closing management returns to communication scope (1 fresh wake lock sync) and resets tab to phrases
    commFeature.prop('onCloseManagement')();
    wrapper.update();
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(2);

    wrapper.find(BoardMenuDrawer).prop('onOpenManagement')();
    wrapper.update();
    expect(
      wrapper.find('MockCommunicationSupport').prop('managementInitialTab')
    ).toBe('phrases');

    wrapper.unmount();
  });
});
