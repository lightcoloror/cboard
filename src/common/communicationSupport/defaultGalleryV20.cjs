'use strict';

const { supplement } = require('./defaultGalleryV18.json');
const { compactLabel } = require('./aacPictogramPolicy');
const {
  GENERAL_PICTURE_BOARD_ID,
  areTilesDuplicate,
  isFolderTile,
  isManualMultiEntityTile,
  isSystemStockTile,
  isUserCustomPhotoTile,
  tileImageIdentity,
  tileNormalizedMeaning
} = require('./tileDeduplication.cjs');

const LEGACY_STOCK_VOCALIZATIONS = Object.freeze({
  'pi-home-pain': '我痛',
  'pi-quick-pain': '我痛',
  'pi-core-no': '不',
  'pi-repair-wait': '请等一下',
  'pi-repair-slowly': '请说慢一点',
  'pi-repair-write': '请写下来',
  'pi-repair-point': '请指给我看',
  'pi-repair-choices': '请给我选项',
  'reviewed-action-30117': '吃药',
  'reviewed-action-7298': '倒水'
});

function buildStockMetadata(defaults) {
  const stockBoardIds = new Set([GENERAL_PICTURE_BOARD_ID]);
  const stockTileIds = new Set();
  const knownVocalizationsById = new Map();
  const v18RoutesById = new Map();

  const registerVocalization = (id, text) => {
    const key = compactLabel(text);
    if (!id || !key) return;
    let set = knownVocalizationsById.get(id);
    if (!set) {
      set = new Set();
      knownVocalizationsById.set(id, set);
    }
    set.add(key);
  };

  for (const [id, voc] of Object.entries(LEGACY_STOCK_VOCALIZATIONS)) {
    registerVocalization(id, voc);
  }

  for (const entry of supplement) {
    if (!entry?.tile?.id) continue;
    stockTileIds.add(entry.tile.id);
    v18RoutesById.set(entry.tile.id, entry);
    registerVocalization(entry.tile.id, tileNormalizedMeaning(entry.tile));
    registerVocalization(entry.tile.id, entry.tile.vocalization);
  }

  for (const board of Array.isArray(defaults) ? defaults : []) {
    if (!board?.id) continue;
    stockBoardIds.add(board.id);
    for (const tile of Array.isArray(board.tiles) ? board.tiles : []) {
      if (!tile?.id) continue;
      stockTileIds.add(tile.id);
      registerVocalization(tile.id, tileNormalizedMeaning(tile));
      registerVocalization(tile.id, tile.vocalization);
    }
  }

  return { stockBoardIds, stockTileIds, knownVocalizationsById, v18RoutesById };
}

function hasCustomVocalizationEdit(tile, knownVocalizationsById) {
  const voc = compactLabel(tile?.vocalization);
  if (!voc) return false;
  const meaning = tileNormalizedMeaning(tile);
  if (voc === meaning) return false;
  const known = knownVocalizationsById.get(tile.id);
  if (known && known.has(voc)) return false;
  return true;
}

function clearRemovedIdsFromGrid(grid, removedIds) {
  if (!grid || !Array.isArray(grid.order) || !removedIds.size) return grid;
  let changed = false;
  const order = grid.order.map(row =>
    Array.isArray(row)
      ? row.map(cell => {
          if (removedIds.has(cell)) {
            changed = true;
            return null;
          }
          return cell;
        })
      : row
  );
  return changed ? { ...grid, order } : grid;
}

function deduplicateBoardTiles(board, knownVocalizationsById) {
  if (!board || !Array.isArray(board.tiles) || board.tiles.length < 2) {
    return board;
  }

  const kept = [];
  const removedIds = new Set();

  for (const tile of board.tiles) {
    if (
      !tile ||
      isFolderTile(tile) ||
      isManualMultiEntityTile(tile)
    ) {
      kept.push(tile);
      continue;
    }

    const identity = tileImageIdentity(tile);
    const meaning = tileNormalizedMeaning(tile);
    if (!meaning || (!identity.imageKey && !identity.pictogramKey && !identity.mediaKey)) {
      kept.push(tile);
      continue;
    }

    const dupIndex = kept.findIndex(existing =>
      areTilesDuplicate(tile, existing)
    );
    if (dupIndex < 0) {
      kept.push(tile);
      continue;
    }

    const existing = kept[dupIndex];
    const existingEdited = hasCustomVocalizationEdit(
      existing,
      knownVocalizationsById
    );
    const candidateEdited = hasCustomVocalizationEdit(
      tile,
      knownVocalizationsById
    );
    const existingVoc = compactLabel(existing.vocalization);
    const candidateVoc = compactLabel(tile.vocalization);

    if (existingEdited && candidateEdited && existingVoc !== candidateVoc) {
      kept.push(tile);
      continue;
    }
    if (!existingEdited && candidateEdited) {
      if (existing.id) removedIds.add(existing.id);
      kept[dupIndex] = tile;
      continue;
    }
    if (tile.id) removedIds.add(tile.id);
  }

  if (kept.length === board.tiles.length && removedIds.size === 0) {
    return board;
  }

  const nextGrid = board.grid
    ? clearRemovedIdsFromGrid(board.grid, removedIds)
    : undefined;
  return {
    ...board,
    tiles: kept,
    ...(board.grid ? { grid: nextGrid } : {})
  };
}

function resolveCanonicalRouteTarget(tileId, v18RoutesById) {
  let route = v18RoutesById.get(tileId);
  const visited = new Set();
  while (route && !route.boardId && route.tileId && !visited.has(route.tileId)) {
    visited.add(route.tileId);
    route = v18RoutesById.get(route.tileId);
  }
  return route && route.boardId ? route : null;
}

function shouldPruneGallerySystemTile(
  tile,
  otherBoards,
  otherBoardById,
  metadata
) {
  const { stockTileIds, knownVocalizationsById, v18RoutesById } = metadata;
  if (!isSystemStockTile(tile, stockTileIds)) return false;
  if (hasCustomVocalizationEdit(tile, knownVocalizationsById)) return false;

  const meaning = tileNormalizedMeaning(tile);
  if (!meaning) return false;
  const tileVoc = compactLabel(tile.vocalization);

  // Rule 1: Exact same normalized meaning + same image/system pictogram already exists
  // on any non-deleted main/semantic board.
  for (const board of otherBoards) {
    for (const other of board.tiles) {
      if (!areTilesDuplicate(tile, other)) continue;
      const otherVoc = compactLabel(other.vocalization);
      if (!tileVoc || tileVoc === meaning || tileVoc === otherVoc) {
        return true;
      }
    }
  }

  // Rule 2: Legacy pre-v18 stock residue (e.g. old synonyms/image on pi-home-want,
  // pi-core-want, pi-home-repeat, pi-quick-repeat, pi-repair-repeat) whose v18 route
  // points to an existing live canonical board that already contains the concept.
  const route = resolveCanonicalRouteTarget(tile.id, v18RoutesById);
  if (route && route.tileId) {
    const targetBoard = otherBoardById.get(route.boardId);
    if (targetBoard && Array.isArray(targetBoard.tiles)) {
      const hasCanonicalConcept = targetBoard.tiles.some(
        other =>
          other &&
          !isFolderTile(other) &&
          !isManualMultiEntityTile(other) &&
          tileNormalizedMeaning(other) === meaning &&
          (other.id === route.tileId || isSystemStockTile(other, stockTileIds))
      );
      if (hasCanonicalConcept) {
        return true;
      }
    }
  }

  return false;
}

// Losslessly deduplicates same-board same-meaning+same-image tiles across 通用补图
// and system boards, and prunes redundant unedited system cards from 通用补图 when
// already present on main/semantic boards, while 100% preserving user custom photos,
// custom edits, and manualMultiEntity cards.
function migrateDefaultGalleryV20(state, defaults = []) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;

  const syncMeta = state.board.syncMeta || {};
  const metadata = buildStockMetadata(defaults);

  // Pass 1: Same-board deduplication across 通用补图 and system boards.
  const pass1Boards = boards.map(board => {
    if (
      !board ||
      !Array.isArray(board.tiles) ||
      syncMeta[board.id]?.isDeleted ||
      !metadata.stockBoardIds.has(board.id)
    ) {
      return board;
    }
    return deduplicateBoardTiles(board, metadata.knownVocalizationsById);
  });

  // Pass 2: Cross-board cleanup for unedited system cards remaining in 通用补图.
  const otherBoards = pass1Boards.filter(
    board =>
      board &&
      board.id !== GENERAL_PICTURE_BOARD_ID &&
      !syncMeta[board.id]?.isDeleted &&
      Array.isArray(board.tiles)
  );
  const otherBoardById = new Map(otherBoards.map(board => [board.id, board]));

  const finalBoards = pass1Boards.map(board => {
    if (
      !board ||
      board.id !== GENERAL_PICTURE_BOARD_ID ||
      syncMeta[board.id]?.isDeleted ||
      !Array.isArray(board.tiles) ||
      !board.tiles.length
    ) {
      return board;
    }
    const removedIds = new Set();
    const nextTiles = board.tiles.filter(tile => {
      if (
        shouldPruneGallerySystemTile(
          tile,
          otherBoards,
          otherBoardById,
          metadata
        )
      ) {
        if (tile?.id) removedIds.add(tile.id);
        return false;
      }
      return true;
    });
    if (nextTiles.length === board.tiles.length) return board;
    const nextGrid = board.grid
      ? clearRemovedIdsFromGrid(board.grid, removedIds)
      : undefined;
    return {
      ...board,
      tiles: nextTiles,
      ...(board.grid ? { grid: nextGrid } : {})
    };
  });

  if (finalBoards.every((board, index) => board === boards[index])) {
    return state;
  }

  return {
    ...state,
    board: {
      ...state.board,
      boards: finalBoards
    }
  };
}

module.exports = {
  migrateDefaultGalleryV20
};
