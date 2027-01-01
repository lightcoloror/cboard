'use strict';

const isEqual = require('lodash/isEqual');

const RETIRED_CALL_FAMILY_IMAGE = '/symbols/arasaac/picinterpreter-care/39610.png';
const V19_CALL_FAMILY_IMAGE = '/symbols/arasaac/family.png';
const CALL_FAMILY_TILE_IDS = Object.freeze([
  'pi-home-call-family',
  'pi-quick-call-family'
]);

const STOCK_LEGACY_BUTTON_BACKGROUNDS = new Set([
  'rgb(255, 241, 118)',
  '#fff176',
  'rgb(255, 205, 210)',
  '#ffcdd2',
  '#ffffff',
  ''
]);
const STOCK_PASTEL_BUTTON_BACKGROUNDS = new Set([
  '#fce4f0',
  '#fadad8',
  '#dcf2e1',
  '#e2eefb',
  '#f4f5f2',
  '#fde8d0',
  '#faf3c0',
  '#ede4fa'
]);

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

function isStockButtonBackground(bg) {
  const key = bg === undefined || bg === null ? '' : String(bg).trim().toLowerCase();
  return (
    STOCK_LEGACY_BUTTON_BACKGROUNDS.has(key) ||
    STOCK_PASTEL_BUTTON_BACKGROUNDS.has(key)
  );
}

function priorCallFamilyTile(tile, image = RETIRED_CALL_FAMILY_IMAGE) {
  if (!tile || !CALL_FAMILY_TILE_IDS.includes(tile.id)) return tile;
  const prior = {
    ...tile,
    image,
    pictogramProvider: 'arasaac',
    pictogramOriginalId: image === RETIRED_CALL_FAMILY_IMAGE ? '39610' : 'family.png'
  };
  return prior;
}

function defaultsBeforeGalleryV19(defaults, image = RETIRED_CALL_FAMILY_IMAGE) {
  if (!Array.isArray(defaults)) return defaults;
  return defaults.map(board => {
    if (!board || !Array.isArray(board.tiles)) return board;
    if (!board.tiles.some(tile => tile && CALL_FAMILY_TILE_IDS.includes(tile.id))) {
      return board;
    }
    return {
      ...board,
      tiles: board.tiles.map(tile => priorCallFamilyTile(tile, image))
    };
  });
}

function matchesStockCallFamilyTile(tile, expectedPrior) {
  if (!tile || !expectedPrior || tile.id !== expectedPrior.id) return false;
  if (tile.loadBoard || expectedPrior.loadBoard) return false;
  if (tile.image !== expectedPrior.image) return false;
  if (tile.source === 'user' || tile.manualMultiEntity === true) return false;
  if (tile.pictogramAttribution?.provider === 'device-private') return false;
  if (isEqual(tile, expectedPrior)) return true;
  if (
    !isStockButtonBackground(tile.backgroundColor) ||
    !isStockButtonBackground(expectedPrior.backgroundColor)
  ) {
    return false;
  }
  const { backgroundColor: _a, ...tileRest } = tile;
  const { backgroundColor: _b, ...priorRest } = expectedPrior;
  return isEqual(tileRest, priorRest);
}

// Losslessly replaces unmodified stock 39610.png call-family cards with the
// current default image while strictly preserving custom user photos/edits.
function migrateDefaultGalleryV19(state, defaults, priorImage = RETIRED_CALL_FAMILY_IMAGE) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards) || !Array.isArray(defaults)) return state;

  const defaultsById = new Map(defaults.filter(Boolean).map(board => [board.id, board]));
  const updated = boards.map(board => {
    if (
      !board ||
      !Array.isArray(board.tiles) ||
      state.board.syncMeta?.[board.id]?.isDeleted
    ) {
      return board;
    }
    const template = defaultsById.get(board.id);
    if (!template || !Array.isArray(template.tiles)) return board;

    let changed = false;
    const tiles = board.tiles.map(tile => {
      if (!tile || !CALL_FAMILY_TILE_IDS.includes(tile.id)) return tile;
      const target = template.tiles.find(item => item && item.id === tile.id);
      if (!target) return tile;
      const expectedPrior = priorCallFamilyTile(target, priorImage);
      if (!matchesStockCallFamilyTile(tile, expectedPrior)) return tile;
      changed = true;
      const replacement = copy(target);
      if (
        STOCK_PASTEL_BUTTON_BACKGROUNDS.has(
          String(tile.backgroundColor || '').trim().toLowerCase()
        ) &&
        tile.backgroundColor !== replacement.backgroundColor
      ) {
        replacement.backgroundColor = tile.backgroundColor;
      }
      return replacement;
    });

    return changed ? { ...board, tiles } : board;
  });

  if (updated.every((board, index) => board === boards[index])) return state;
  return {
    ...state,
    board: {
      ...state.board,
      boards: updated
    }
  };
}

module.exports = {
  RETIRED_CALL_FAMILY_IMAGE,
  V19_CALL_FAMILY_IMAGE,
  CALL_FAMILY_TILE_IDS,
  defaultsBeforeGalleryV19,
  migrateDefaultGalleryV19
};
