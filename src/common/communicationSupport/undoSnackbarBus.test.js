import React, { useState } from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { IntlProvider } from 'react-intl';
import { Scanner } from 'react-scannable';
import {
  UNDO_SNACKBAR_DURATION_MS,
  resetUndoSnackbarBus,
  showUndoSnackbar,
  triggerUndoSnackbar
} from './undoSnackbarBus';
import UndoSnackbar from '../../components/Notifications/UndoSnackbar.component';
import { OutputContainer } from '../../components/Board/Output/Output.container';
import { BoardContainer } from '../../components/Board/Board.container';
import { CommunicatorDialogContainer } from '../../components/Communicator/CommunicatorDialog/CommunicatorDialog.container';
import boardReducer from '../../components/Board/Board.reducer';
import { deleteBoard, restoreBoard } from '../../components/Board/Board.actions';
import zhMessages from '../../translations/zh-CN.json';

jest.unmock('react-intl');
jest.mock('../../components/Board/Board.component', () => () => null);
jest.mock('../../components/Communicator/CommunicatorDialog/CommunicatorDialog.component', () => ({
  __esModule: true,
  PUBLIC_BOARDS_TAB_ENABLED: false,
  default: () => null
}));

const intl = {
  locale: 'zh-CN',
  messages: zhMessages,
  formatMessage: descriptor => descriptor?.defaultMessage || descriptor?.id || ''
};

describe('Wave A #3: 5-second undo bar for sentence clear, tile delete & board delete', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetUndoSnackbarBus();
  });

  afterEach(() => {
    resetUndoSnackbarBus();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  test('auto-dismisses after 5 seconds and cleans up previous timer on a second action', () => {
    const firstUndo = jest.fn();
    const firstExpire = jest.fn();
    const secondUndo = jest.fn();
    const secondExpire = jest.fn();

    const wrapper = mount(<UndoSnackbar />);
    expect(wrapper.find('[data-testid="undo-snackbar"]').exists()).toBe(false);

    act(() => {
      showUndoSnackbar({
        message: '已删除第一项',
        onUndo: firstUndo,
        onExpire: firstExpire
      });
    });
    wrapper.update();
    expect(wrapper.find('[data-testid="undo-snackbar"]').text()).toContain(
      '已删除第一项'
    );

    // Second action after 2s replaces first and expires first cleanly
    act(() => {
      jest.advanceTimersByTime(2000);
      showUndoSnackbar({
        message: '已删除第二项',
        onUndo: secondUndo,
        onExpire: secondExpire
      });
    });
    wrapper.update();
    expect(firstExpire).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="undo-snackbar"]').text()).toContain(
      '已删除第二项'
    );

    // 4999ms after second action -> still open
    act(() => {
      jest.advanceTimersByTime(UNDO_SNACKBAR_DURATION_MS - 1);
    });
    wrapper.update();
    expect(wrapper.find('[data-testid="undo-snackbar"]').exists()).toBe(true);

    // At 5000ms -> closes and triggers onExpire; late trigger is a no-op
    act(() => {
      jest.advanceTimersByTime(1);
    });
    wrapper.update();
    expect(wrapper.find('[data-testid="undo-snackbar"]').exists()).toBe(false);
    expect(secondExpire).toHaveBeenCalledTimes(1);
    expect(triggerUndoSnackbar()).toBe(false);
    expect(secondUndo).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  test('clearing sentence output shows 5s undo bar and restores exact output when clicked', () => {
    const seed = [
      { id: 't1', label: '我', image: '/symbols/person.svg' },
      { id: 't2', label: '喝水', image: '/symbols/water.svg', vocalization: '喝温水' }
    ];
    let latestOutput = seed;

    function OutputHarness() {
      const [output, setOutput] = useState(seed);
      latestOutput = output;
      return (
        <IntlProvider locale="zh-CN" messages={zhMessages}>
          <Scanner active={false}>
            <>
              <UndoSnackbar />
              <OutputContainer
                intl={intl}
                output={output}
                changeOutput={setOutput}
                outputScope="scope-1"
                isLiveMode={false}
                cancelSpeech={jest.fn()}
                clickOutput={jest.fn()}
                navigationSettings={{}}
              />
            </>
          </Scanner>
        </IntlProvider>
      );
    }

    const wrapper = mount(<OutputHarness />);
    wrapper.find(OutputContainer).instance().handleClearClick();
    wrapper.update();

    expect(latestOutput).toEqual([]);
    expect(wrapper.find('[data-testid="undo-snackbar"]').text()).toContain(
      '已清空沟通句条'
    );

    wrapper.find('[data-testid="undo-snackbar-action"]').simulate('click');
    wrapper.update();

    expect(latestOutput).toEqual(seed);
    expect(wrapper.find('[data-testid="undo-snackbar"]').exists()).toBe(false);

    wrapper.unmount();
  });

  test('deleting custom tiles shows 5s undo bar and restores exact board tiles on undo', async () => {
    const boardBefore = {
      id: 'custom-board-1',
      name: '我的图板',
      tiles: [
        { id: 'tile-1', label: '喝水', image: '/water.svg' },
        { id: 'tile-2', label: '吃饭', image: '/eat.svg' }
      ]
    };
    const boardAfter = {
      ...boardBefore,
      tiles: [boardBefore.tiles[1]]
    };

    const saveVerifiedBoards = jest.fn().mockResolvedValue(true);
    const props = {
      board: boardBefore,
      boards: [boardBefore],
      communicator: { id: 'comm-1', rootBoard: 'custom-board-1', boards: ['custom-board-1'] },
      userData: {},
      intl,
      lang: 'zh-CN',
      location: { pathname: '/board/custom-board-1', search: '' },
      match: { params: { id: 'custom-board-1' } },
      history: { replace: jest.fn(), push: jest.fn() },
      changeBoard: jest.fn(),
      switchBoard: jest.fn(),
      updateBoard: jest.fn(),
      saveVerifiedBoards,
      showNotification: jest.fn(),
      hideNotification: jest.fn(),
      cancelSpeech: jest.fn(),
      speak: jest.fn(),
      navigationSettings: {}
    };

    const container = new BoardContainer(props);
    container.state = { ...container.state, isLocked: false, isSelecting: true, selectedTileIds: ['tile-1'] };
    container.setState = patch => {
      const next = typeof patch === 'function' ? patch(container.state, container.props) : patch;
      if (next) container.state = { ...container.state, ...next };
    };

    const bar = mount(<UndoSnackbar />);
    await container.saveNativeChange('delete', ['tile-1']);
    // Simulate Redux store now holding boardAfter
    container.props = { ...container.props, board: boardAfter, boards: [boardAfter] };
    bar.update();

    expect(bar.find('[data-testid="undo-snackbar"]').text()).toContain('已删除图卡');

    bar.find('[data-testid="undo-snackbar-action"]').simulate('click');
    await Promise.resolve();
    bar.update();

    expect(saveVerifiedBoards).toHaveBeenCalledTimes(2);
    expect(saveVerifiedBoards).toHaveBeenLastCalledWith([
      { board: boardBefore, expectedBoard: boardAfter }
    ]);
    expect(bar.find('[data-testid="undo-snackbar"]').exists()).toBe(false);

    bar.unmount();
  });

  test('deleting a custom board shows 5s undo bar, restores board+communicators on undo, and defers API delete until expiry', async () => {
    const customBoard = {
      id: 'my-board-99',
      name: '住院日常',
      tiles: [{ id: 'x1', label: '护士' }]
    };
    const communicator = {
      id: 'comm-main',
      boards: ['root', 'my-board-99']
    };

    const deleteBoardFn = jest.fn();
    const restoreBoardFn = jest.fn();
    const deleteApiBoardFn = jest.fn(() => Promise.resolve());
    const pushCommunicatorFn = jest.fn(() => Promise.resolve());

    const bar = mount(<UndoSnackbar />);
    const dialog = mount(
      <CommunicatorDialogContainer
        open
        communicatorBoards={[customBoard]}
        availableBoards={[customBoard]}
        communicators={[communicator]}
        currentCommunicator={communicator}
        userData={{ name: '家属', email: 'care@example.test' }}
        intl={intl}
        language={{ lang: 'zh-CN' }}
        deleteBoard={deleteBoardFn}
        restoreBoard={restoreBoardFn}
        deleteApiBoard={deleteApiBoardFn}
        pushCommunicator={pushCommunicatorFn}
        showNotification={jest.fn()}
      />
    );

    await dialog.instance().deleteMyBoard(customBoard);
    bar.update();
    dialog.update();

    expect(deleteBoardFn).toHaveBeenCalledWith('my-board-99');
    expect(deleteApiBoardFn).not.toHaveBeenCalled();
    expect(dialog.state('boards')).toEqual([]);
    expect(bar.find('[data-testid="undo-snackbar"]').text()).toContain(
      '已删除图板「住院日常」'
    );

    // Undo within 5 seconds -> restores board & communicator, never calls deleteApiBoard
    bar.find('[data-testid="undo-snackbar-action"]').simulate('click');
    await Promise.resolve();
    await Promise.resolve();
    bar.update();
    dialog.update();

    expect(restoreBoardFn).toHaveBeenCalledWith(customBoard);
    expect(pushCommunicatorFn).toHaveBeenLastCalledWith(communicator);
    expect(dialog.state('boards')).toEqual([customBoard]);
    expect(deleteApiBoardFn).not.toHaveBeenCalled();

    // Delete again and let 5s expire -> deleteApiBoard fires after timeout
    await dialog.instance().deleteMyBoard(customBoard);
    jest.advanceTimersByTime(UNDO_SNACKBAR_DURATION_MS);
    await Promise.resolve();
    expect(deleteApiBoardFn).toHaveBeenCalledWith('my-board-99');

    dialog.unmount();
    bar.unmount();
  });

  test('boardReducer RESTORE_BOARD clears isDeleted flag and restores board without duplication', () => {
    const sampleBoard = { id: 'b-restore', name: '自定义板', tiles: [{ id: 't1', label: '喝水' }] };
    const startState = {
      boards: [sampleBoard],
      syncMeta: {},
      navHistory: ['root', 'b-restore'],
      activeBoardId: 'root',
      output: []
    };

    const deleted = boardReducer(startState, deleteBoard('b-restore'));
    expect(deleted.syncMeta['b-restore'].isDeleted).toBe(true);

    const restored = boardReducer(deleted, restoreBoard(sampleBoard));
    expect(restored.boards.filter(b => b.id === 'b-restore')).toHaveLength(1);
    expect(restored.syncMeta['b-restore'].isDeleted).toBeUndefined();
    expect(restored.syncMeta['b-restore'].status).toBe('pending');
  });
});
