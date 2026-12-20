import {
  grantRemotePreparedBoardPermission,
  normalizeRemotePreparedBoardsState,
  rejectRemotePreparedBoard,
  restoreSkippedRemotePreparedBoards,
  revokeRemotePreparedBoardPermission,
  skipRemotePreparedBoard,
  stageRemotePreparedBoard
} from './remotePreparedBoards';

export const REMOTE_PREPARED_BOARDS_STORAGE_KEY =
  'cboard_communication_remote_prepared_boards_v1';

function assertStorage(storage) {
  if (
    !storage ||
    typeof storage.getItem !== 'function' ||
    typeof storage.setItem !== 'function'
  ) {
    throw new TypeError(
      'Remote prepared boards requires a synchronous key-value store'
    );
  }
}

export function createRemotePreparedBoardsStore(storage) {
  assertStorage(storage);

  function load() {
    const raw = storage.getItem(REMOTE_PREPARED_BOARDS_STORAGE_KEY);
    if (!raw) return normalizeRemotePreparedBoardsState(null);
    try {
      return normalizeRemotePreparedBoardsState(JSON.parse(raw));
    } catch (error) {
      return normalizeRemotePreparedBoardsState(null);
    }
  }

  function save(value) {
    const normalized = normalizeRemotePreparedBoardsState(value);
    storage.setItem(
      REMOTE_PREPARED_BOARDS_STORAGE_KEY,
      JSON.stringify(normalized)
    );
    return normalized;
  }

  return {
    load,
    save,
    grant(options) {
      return save(grantRemotePreparedBoardPermission(load(), options));
    },
    revoke(options) {
      return save(revokeRemotePreparedBoardPermission(load(), options));
    },
    stageBoard(draftBoard, options) {
      const result = stageRemotePreparedBoard(load(), draftBoard, options);
      if (result.ok) {
        return { ...result, state: save(result.state) };
      }
      return result;
    },
    skipBoard(boardId) {
      return save(skipRemotePreparedBoard(load(), boardId));
    },
    rejectBoard(boardId) {
      return save(rejectRemotePreparedBoard(load(), boardId));
    },
    restoreSkipped() {
      return save(restoreSkippedRemotePreparedBoards(load()));
    }
  };
}
