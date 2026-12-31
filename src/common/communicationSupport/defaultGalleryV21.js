import { ensureTilePastelBackgroundColor } from './pastelColorGate';

// Losslessly backfills standard Fitzgerald pastel background colors onto any
// persisted tile whose backgroundColor is missing, empty, transparent, or pure
// white (#fff/#ffffff/rgb(255,255,255)). Never overwrites valid non-white user
// colors, never deletes custom photos, and is strictly idempotent.
export function migrateDefaultGalleryV21(state) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;

  const syncMeta = state.board.syncMeta || {};
  let anyChanged = false;

  const nextBoards = boards.map(board => {
    if (
      !board ||
      !Array.isArray(board.tiles) ||
      syncMeta[board.id]?.isDeleted
    ) {
      return board;
    }

    let tilesChanged = false;
    const nextTiles = board.tiles.map(tile => {
      if (!tile || typeof tile !== 'object') return tile;
      const ensured = ensureTilePastelBackgroundColor(tile, {
        boardId: board.id
      });
      if (ensured !== tile) {
        tilesChanged = true;
      }
      return ensured;
    });

    if (!tilesChanged) return board;
    anyChanged = true;
    return { ...board, tiles: nextTiles };
  });

  if (!anyChanged) return state;
  return {
    ...state,
    board: {
      ...state.board,
      boards: nextBoards
    }
  };
}
