import { applyMiddleware, combineReducers, createStore } from 'redux';
import thunk from 'redux-thunk';
import boardReducer from '../Board.reducer';
import { applyRemoteChangesToState, updateBoard, updateApiBoard, createApiBoard,
  deleteBoard, pushLocalChangesToApi, syncBoards } from '../Board.actions';
import { SYNC_STATUS } from '../Board.constants';
import API from '../../../api/api';
import { seeds } from '../../../testProperty';

jest.mock('../../../api/api', () => ({
  __esModule: true,
  default: { uploadBoardLocalMedia: jest.fn(), updateBoard: jest.fn(),
    createBoard: jest.fn(), getBoardsByIds: jest.fn() }
}));

const serverId = '1234567890abcdef12345678';
const local = { id: serverId, name: 'offline', tiles: [], email: 'u@example.test',
  lastEdited: '2024-01-01' };
const remote = { ...local, name: 'remote', lastEdited: '2025-01-01' };
const pending = { status: SYNC_STATUS.PENDING };
function setup(item = local, meta = pending) {
  return createStore(combineReducers({
    board: boardReducer,
    app: (state = { userData: { id: 'u', email: local.email } }, action) =>
      action.type === 'ACCOUNT_CHANGED' ? { userData: { id: 'v' } } : state
  }), {
    board: { boards: [item], syncMeta: { [item.id]: meta }, navHistory: [item.id] }
  }, applyMiddleware(thunk));
}

describe('W21 sync under intermittent connectivity', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    API.uploadBoardLocalMedia.mockImplementation(async board => ({ board, hadFailure: false }));
  });
  afterEach(() => jest.restoreAllMocks());

  const edits = pick => Array.from({ length: 1 + pick(6) }, () => 'edit-' + pick(65536));
  const expectLastEdit = (store, names, id = serverId) => {
    const { boards, syncMeta } = store.getState().board;
    expect(boards).toHaveLength(1);
    expect(boards[0].name).toBe(names[names.length - 1]);
    expect(boards[0].id).toBe(id);
    expect(syncMeta[id].status).toBe(SYNC_STATUS.PENDING);
  };

  it('retains a second edit during a PENDING server-ID pull', () =>
    seeds(211200, 256, edits, async names => {
      if (!names.length) return;
      const store = setup();
      API.getBoardsByIds.mockImplementationOnce(async () => {
        names.forEach(name => store.dispatch(updateBoard({ ...local, name })));
        return { data: [remote] };
      });
      await store.dispatch(applyRemoteChangesToState({ boardsToUpdate: [remote], boardsToAdd: [] }));
      expectLastEdit(store, names);
    }));

  it('never marks newer edits synced or overwrites them with a late media/PUT response', () =>
    seeds(211500, 256, pick => [[pick(3), ...edits(pick)]], async trace => {
      for (const [stage, ...names] of trace) {
        const store = setup();
        const edit = () => names.forEach(name => store.dispatch(updateBoard({ ...local, name })));
        API.updateBoard.mockClear();
        API.uploadBoardLocalMedia.mockImplementationOnce(async board => {
          if (stage === 0) edit();
          return { board: stage === 0 ? { ...board, caption: 'old' } : board, hadFailure: false };
        });
        API.updateBoard.mockImplementation(async () => {
          edit();
          return { ...remote, isLocalUpdateNeeded: stage === 1 };
        });
        await store.dispatch(pushLocalChangesToApi([]));
        expectLastEdit(store, names);
        expect(API.updateBoard).toHaveBeenCalledTimes(stage === 0 ? 0 : 1);
      }
    }));

  it('keeps the new server ID and any pending edit or tombstone after a late POST', () =>
    seeds(211800, 128, pick => [[Boolean(pick(2)), ...edits(pick)]], async trace => {
      for (const [deleted, ...names] of trace) {
        const draft = { ...local, id: 'short' };
        const store = setup(draft);
        API.createBoard.mockImplementationOnce(async () => {
          names.forEach(name => store.dispatch(updateBoard({ ...draft, name })));
          if (deleted) store.dispatch(deleteBoard(draft.id));
          return remote;
        });
        await store.dispatch(createApiBoard(draft, draft.id));
        expectLastEdit(store, names);
        expect(Boolean(store.getState().board.syncMeta[serverId].isDeleted)).toBe(deleted);
      }
    }));

  it('ignores a stale 404 confirmation after an edit, account change or disconnect', () =>
    seeds(211950, 128, pick => [[pick(3), ...edits(pick)]], async trace => {
      for (const [change, ...names] of trace) {
        const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
        try {
          const store = setup();
          API.updateBoard.mockRejectedValueOnce(Object.assign(new Error('gone'), { response: { status: 404 } }));
          API.getBoardsByIds.mockImplementationOnce(async () => {
            if (change === 0) names.forEach(name => store.dispatch(updateBoard({ ...local, name })));
            if (change === 1) store.dispatch({ type: 'ACCOUNT_CHANGED' });
            if (change === 2) online.mockReturnValue(false);
            return { data: [] };
          });
          await store.dispatch(pushLocalChangesToApi([]));
          expectLastEdit(store, change === 0 ? names : [local.name]);
        } finally { online.mockRestore(); }
      }
    }));

  it('skips offline sync including a misleading empty manifest and all pending writes', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const store = setup();
    API.getBoardsByIds.mockResolvedValue({ data: [] });
    await store.dispatch(syncBoards([]));
    expectLastEdit(store, [local.name]);
    expect(API.getBoardsByIds).not.toHaveBeenCalled();
    expect(API.updateBoard).not.toHaveBeenCalled();
    expect(store.getState().board.isSyncing).toBeFalsy();
  });

  it('cancels follow-up media transfers when the initiating login is gone', async () => {
    const store = setup();
    const snapshots = [];
    API.uploadBoardLocalMedia.mockImplementationOnce(async (board, options) => {
      snapshots.push(options?.guard?.());
      store.dispatch({ type: 'ACCOUNT_CHANGED' });
      snapshots.push(options?.guard?.());
      return { board, hadFailure: false };
    });
    await expect(store.dispatch(updateApiBoard(local)))
      .rejects.toMatchObject({ code: 'BOARD_SAVE_CANCELLED' });
    expect(snapshots).toEqual([true, false]);
    expect(API.updateBoard).not.toHaveBeenCalled();
    expectLastEdit(store, [local.name]);
  });

  it.each([false, true])('protects an offline edit after a connected PUT, reconnected=%s', async reconnect => {
    const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    const store = setup();
    API.updateBoard.mockImplementationOnce(async () => {
      online.mockReturnValue(false);
      window.dispatchEvent(new Event('offline'));
      store.dispatch(updateBoard({ ...local, name: 'offline edit' }));
      if (reconnect) {
        online.mockReturnValue(true);
        window.dispatchEvent(new Event('online'));
      }
      return { ...remote, isLocalUpdateNeeded: true };
    });
    await expect(store.dispatch(updateApiBoard(local)))
      .rejects.toMatchObject({ code: 'BOARD_SAVE_CANCELLED' });
    expectLastEdit(store, ['offline edit']);
  });

  it.each([
    { data: [], total: 1 },
    { data: [null] },
    { data: [{ id: 'unrequested' }] },
    { data: [{}] }
  ])('never treats an inconsistent confirmation as an authoritative delete %j', async response => {
    const store = setup();
    API.updateBoard.mockRejectedValueOnce({ response: { status: 404 } });
    API.getBoardsByIds.mockResolvedValueOnce(response);
    await store.dispatch(pushLocalChangesToApi([]));
    expect(API.getBoardsByIds).toHaveBeenCalledWith([serverId]);
    expectLastEdit(store, [local.name]);
  });
});
