export const REMOTE_PREPARED_BOARD_SCHEMA_VERSION = 1;
export const REMOTE_PREPARED_BOARD_PERMISSION_STATES = Object.freeze({
  ungranted: 'ungranted',
  granted: 'granted',
  revoked: 'revoked'
});

const MAX_PREPARED_BOARDS = 20;
const MAX_PREPARED_TILES = 40;

function normalizeText(value, maxLength = 80) {
  return String(value === undefined || value === null ? '' : value)
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, maxLength);
}

function normalizeTimestamp(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
}

function normalizeScopeVersion(value) {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric >= 0 ? numeric : 0;
}

function createLockedCapabilities(prepareBoards = false) {
  return {
    prepareBoards: Boolean(prepareBoards),
    readConversationHistory: false,
    viewUsageStats: false,
    overwriteExistingBoards: false,
    overwriteUserPreferences: false,
    outboundPrivatePhotos: false
  };
}

function normalizePreparedTile(tile, boardId, index) {
  if (!tile || typeof tile !== 'object') return null;
  const label = normalizeText(tile.label || tile.vocalization, 48);
  if (!label) return null;
  const id =
    normalizeText(tile.id, 120) || `${boardId}_tile_${index + 1}`;
  const vocalization = normalizeText(tile.vocalization, 48) || label;
  const image = normalizeText(tile.image, 2048);

  return {
    id,
    label,
    vocalization,
    image,
    boardId,
    remotePrepared: true
  };
}

function normalizePreparedBoard(board, index) {
  if (!board || typeof board !== 'object') return null;
  const id =
    normalizeText(board.id, 120) || `remote_prepared_${index + 1}`;
  const name = normalizeText(board.name, 48) || '远程备图板';
  const status = ['available', 'skipped', 'rejected'].includes(board.status)
    ? board.status
    : 'available';
  const seenTileIds = new Set();
  const tiles = (Array.isArray(board.tiles) ? board.tiles : [])
    .slice(0, MAX_PREPARED_TILES)
    .map((tile, tileIndex) => normalizePreparedTile(tile, id, tileIndex))
    .filter(tile => {
      if (!tile || seenTileIds.has(tile.id)) return false;
      seenTileIds.add(tile.id);
      return true;
    });

  if (!tiles.length) return null;

  return {
    id,
    name,
    grantId: normalizeText(board.grantId, 120),
    scopeVersion: normalizeScopeVersion(board.scopeVersion),
    preparedAt: normalizeTimestamp(board.preparedAt),
    caregiverLabel: normalizeText(board.caregiverLabel, 48),
    status,
    tiles
  };
}

export function normalizeRemotePreparedBoardsState(value) {
  const input = value && typeof value === 'object' ? value : {};
  const rawPermission =
    input.permission && typeof input.permission === 'object'
      ? input.permission
      : {};
  const status = Object.values(REMOTE_PREPARED_BOARD_PERMISSION_STATES).includes(
    rawPermission.status
  )
    ? rawPermission.status
    : REMOTE_PREPARED_BOARD_PERMISSION_STATES.ungranted;
  const scopeVersion = normalizeScopeVersion(rawPermission.scopeVersion);
  const grantId =
    status === REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted
      ? normalizeText(rawPermission.grantId, 120)
      : '';
  const isGranted =
    status === REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted && Boolean(grantId);
  const effectiveStatus =
    status === REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted && !grantId
      ? REMOTE_PREPARED_BOARD_PERMISSION_STATES.ungranted
      : status;

  const seenBoardIds = new Set();
  const boards = isGranted
    ? (Array.isArray(input.boards) ? input.boards : [])
        .slice(0, MAX_PREPARED_BOARDS)
        .map(normalizePreparedBoard)
        .filter(board => {
          if (!board || seenBoardIds.has(board.id)) return false;
          if (
            board.grantId !== grantId ||
            board.scopeVersion !== scopeVersion
          ) {
            return false;
          }
          seenBoardIds.add(board.id);
          return true;
        })
    : [];

  return {
    schemaVersion: REMOTE_PREPARED_BOARD_SCHEMA_VERSION,
    permission: {
      status: effectiveStatus,
      scopeVersion,
      grantId,
      caregiverLabel: normalizeText(rawPermission.caregiverLabel, 48),
      capabilities: createLockedCapabilities(isGranted),
      grantedAt: normalizeTimestamp(rawPermission.grantedAt),
      revokedAt: normalizeTimestamp(rawPermission.revokedAt)
    },
    boards
  };
}

export function grantRemotePreparedBoardPermission(
  state,
  {
    caregiverLabel = '家属（本地模拟）',
    grantId,
    now = Date.now
  } = {}
) {
  const current = normalizeRemotePreparedBoardsState(state);
  const timestamp =
    typeof now === 'function' ? normalizeTimestamp(now()) : normalizeTimestamp(now);
  const nextScopeVersion = current.permission.scopeVersion + 1;
  const resolvedGrantId =
    normalizeText(grantId, 120) ||
    `sim_grant_${nextScopeVersion}_${(timestamp || 1).toString(36)}`;

  return {
    schemaVersion: REMOTE_PREPARED_BOARD_SCHEMA_VERSION,
    permission: {
      status: REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted,
      scopeVersion: nextScopeVersion,
      grantId: resolvedGrantId,
      caregiverLabel: normalizeText(caregiverLabel, 48) || '家属（本地模拟）',
      capabilities: createLockedCapabilities(true),
      grantedAt: timestamp || Date.now(),
      revokedAt: 0
    },
    boards: []
  };
}

export function revokeRemotePreparedBoardPermission(
  state,
  { now = Date.now } = {}
) {
  const current = normalizeRemotePreparedBoardsState(state);
  const timestamp =
    typeof now === 'function' ? normalizeTimestamp(now()) : normalizeTimestamp(now);

  return {
    schemaVersion: REMOTE_PREPARED_BOARD_SCHEMA_VERSION,
    permission: {
      status: REMOTE_PREPARED_BOARD_PERMISSION_STATES.revoked,
      scopeVersion: current.permission.scopeVersion + 1,
      grantId: '',
      caregiverLabel: current.permission.caregiverLabel,
      capabilities: createLockedCapabilities(false),
      grantedAt: current.permission.grantedAt,
      revokedAt: timestamp || Date.now()
    },
    boards: []
  };
}

export function stageRemotePreparedBoard(
  state,
  draftBoard,
  {
    existingBoardIds = [],
    expectedGrantId,
    expectedScopeVersion,
    now = Date.now
  } = {}
) {
  const current = normalizeRemotePreparedBoardsState(state);

  if (
    current.permission.status !==
      REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted ||
    !current.permission.capabilities.prepareBoards
  ) {
    return {
      ok: false,
      reason: 'PERMISSION_NOT_GRANTED',
      state: current,
      board: null
    };
  }

  if (
    expectedScopeVersion !== undefined &&
    expectedScopeVersion !== current.permission.scopeVersion
  ) {
    return {
      ok: false,
      reason: 'STALE_SCOPE_VERSION',
      state: current,
      board: null
    };
  }

  if (
    expectedGrantId !== undefined &&
    normalizeText(expectedGrantId, 120) !== current.permission.grantId
  ) {
    return {
      ok: false,
      reason: 'STALE_GRANT_ID',
      state: current,
      board: null
    };
  }

  const boardId = normalizeText(draftBoard && draftBoard.id, 120);
  const existingSet = new Set(
    (Array.isArray(existingBoardIds) ? existingBoardIds : [])
      .map(id => normalizeText(id, 120))
      .filter(Boolean)
  );
  if (boardId && existingSet.has(boardId)) {
    return {
      ok: false,
      reason: 'CANNOT_OVERWRITE_EXISTING_BOARD',
      state: current,
      board: null
    };
  }

  const timestamp =
    typeof now === 'function' ? normalizeTimestamp(now()) : normalizeTimestamp(now);
  const normalizedBoard = normalizePreparedBoard(
    {
      ...draftBoard,
      grantId: current.permission.grantId,
      scopeVersion: current.permission.scopeVersion,
      preparedAt:
        normalizeTimestamp(draftBoard && draftBoard.preparedAt) ||
        timestamp ||
        Date.now(),
      caregiverLabel:
        normalizeText(draftBoard && draftBoard.caregiverLabel, 48) ||
        current.permission.caregiverLabel,
      status: 'available'
    },
    current.boards.length
  );

  if (!normalizedBoard) {
    return {
      ok: false,
      reason: 'INVALID_PREPARED_BOARD',
      state: current,
      board: null
    };
  }

  const nextBoards = [
    normalizedBoard,
    ...current.boards.filter(board => board.id !== normalizedBoard.id)
  ].slice(0, MAX_PREPARED_BOARDS);

  return {
    ok: true,
    reason: 'STAGED',
    board: normalizedBoard,
    state: {
      ...current,
      boards: nextBoards
    }
  };
}

export function getVisibleRemotePreparedBoards(
  state,
  { existingBoardIds = [] } = {}
) {
  const current = normalizeRemotePreparedBoardsState(state);
  if (
    current.permission.status !==
      REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted ||
    !current.permission.capabilities.prepareBoards
  ) {
    return [];
  }

  const existingSet = new Set(
    (Array.isArray(existingBoardIds) ? existingBoardIds : [])
      .map(id => normalizeText(id, 120))
      .filter(Boolean)
  );

  return current.boards.filter(
    board =>
      board.status === 'available' &&
      board.grantId === current.permission.grantId &&
      board.scopeVersion === current.permission.scopeVersion &&
      !existingSet.has(board.id)
  );
}

function updatePreparedBoardStatus(state, boardId, nextStatus) {
  const current = normalizeRemotePreparedBoardsState(state);
  const normalizedId = normalizeText(boardId, 120);
  if (
    !normalizedId ||
    current.permission.status !==
      REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted
  ) {
    return current;
  }

  return {
    ...current,
    boards: current.boards.map(board =>
      board.id === normalizedId ? { ...board, status: nextStatus } : board
    )
  };
}

export function skipRemotePreparedBoard(state, boardId) {
  return updatePreparedBoardStatus(state, boardId, 'skipped');
}

export function rejectRemotePreparedBoard(state, boardId) {
  return updatePreparedBoardStatus(state, boardId, 'rejected');
}

export function restoreSkippedRemotePreparedBoards(state) {
  const current = normalizeRemotePreparedBoardsState(state);
  if (
    current.permission.status !==
    REMOTE_PREPARED_BOARD_PERMISSION_STATES.granted
  ) {
    return current;
  }
  return {
    ...current,
    boards: current.boards.map(board =>
      board.status === 'skipped' ? { ...board, status: 'available' } : board
    )
  };
}

export function buildRemotePreparedTileOutputItem(board, tile) {
  if (!board || !tile) return null;
  return {
    id: tile.id,
    label: tile.label,
    vocalization: tile.vocalization || tile.label,
    image: tile.image || '',
    boardId: board.id,
    remotePrepared: true
  };
}

export function createSimulatedHospitalPreparedBoard() {
  return {
    id: 'remote_prepared_hospital_visit',
    name: '就医备图板（远程模拟）',
    tiles: [
      {
        id: 'remote_hospital_register',
        label: '挂号',
        vocalization: '我要挂号',
        image: '/symbols/tuyujia/help-me.png'
      },
      {
        id: 'remote_hospital_blood_test',
        label: '抽血检查',
        vocalization: '要做抽血检查',
        image: '/symbols/mulberry/hospital.svg'
      },
      {
        id: 'remote_hospital_pharmacy',
        label: '取药',
        vocalization: '去取药',
        image: '/symbols/mulberry/medicine.svg'
      }
    ]
  };
}
