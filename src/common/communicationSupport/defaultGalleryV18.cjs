'use strict';

const isEqual = require('lodash/isEqual');
const { supplement, duplicates } = require('./defaultGalleryV18.json');
const { compactLabel } = require('./aacPictogramPolicy');
const zh = require('../../translations/zh-CN.json');
const reviewedZh = require('../../translations/zh-CN.aac-review.json');

const galleryId = 'tuyujia-reviewed-common-v1';
const moves = supplement.filter(route => route.boardId && !route.tileId);

function cardLabel(tile) {
  return tile.label || reviewedZh[tile.labelKey] || zh[tile.labelKey] || tile.labelKey;
}

function setSlot(grid, slot, id) {
  const row = Math.floor(slot / grid.columns);
  const column = slot % grid.columns;
  return { ...grid, order: grid.order.map((cells, r) => r === row
    ? cells.map((cell, c) => c === column ? id : cell)
    : cells) };
}

// Earlier releases match their own layouts, including the original tile order.
function defaultsBeforeGalleryV18(defaults) {
  return defaults.map(board => {
    if (board.id === galleryId) {
      return { ...board, tiles: supplement.map(route => route.tile) };
    }
    const movedIds = new Set(moves.filter(route => route.boardId === board.id)
      .map(route => route.tile.id));
    const retired = duplicates.filter(route => route.boardId === board.id);
    if (!movedIds.size && !retired.length) return board;
    const tiles = board.tiles.filter(tile => !movedIds.has(tile.id));
    let grid = board.grid;
    for (const { tile, index, slot } of retired) {
      tiles.splice(index, 0, tile);
      if (slot !== undefined) grid = setSlot(grid, slot, tile.id);
    }
    return { ...board, tiles, ...(grid && { grid }) };
  });
}

function migrateDefaultGalleryV18(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const stock = new Map(defaults.map(board => [board.id, board]));
  const live = new Map(boards.filter(Boolean).map(board => [board.id, board]));
  const changes = new Map();
  const eligible = id => {
    const board = live.get(id);
    return Array.isArray(board?.tiles) &&
      !state.board.syncMeta?.[id]?.isDeleted && board.email === stock.get(id)?.email
      ? board : undefined;
  };
  const source = eligible(galleryId);
  if (source && !source.grid && !source.isFixed) {
    const sourceTiles = new Map(source.tiles.filter(Boolean).map(tile => [tile.id, tile]));
    const removed = new Set();
    for (const { tile, boardId, tileId } of supplement) {
      const original = sourceTiles.get(tile.id);
      if (!isEqual(original, tile)) continue;
      if (!boardId) {
        // If the preferred card was deleted, keep the remaining card where it is.
        if (sourceTiles.has(tileId)) removed.add(original);
        continue;
      }
      const target = eligible(boardId);
      if (!target) continue;
      if (tileId) {
        const representative = stock.get(boardId)?.tiles.find(item => item.id === tileId);
        if (representative && target.tiles.some(item => item?.id === tileId &&
            compactLabel(cardLabel(item)) === compactLabel(cardLabel(representative)))) {
          removed.add(original);
        }
        continue;
      }
      if (target.grid || target.isFixed) continue;
      const current = changes.get(boardId) || target;
      const destination = stock.get(boardId)?.tiles.find(item => item.id === tile.id);
      if (!destination) continue;
      const conflicts = current.tiles.filter(item => item && (item.id === tile.id ||
        (!item.loadBoard && compactLabel(cardLabel(item)) === compactLabel(cardLabel(tile)))));
      if (!conflicts.length) {
        changes.set(boardId, { ...current, tiles: [...current.tiles, { ...destination }] });
      }
      if (!conflicts.length || conflicts.some(item => isEqual(item, destination))) {
        removed.add(original);
      }
    }
    if (removed.size) {
      changes.set(galleryId, { ...source, tiles: source.tiles.filter(tile => !removed.has(tile)) });
    }
  }

  for (const { boardId, tile, keepId, slot } of duplicates) {
    const board = changes.get(boardId) || eligible(boardId);
    if (!board || !board.tiles.some(item => item?.id === keepId) ||
        !board.tiles.some(item => isEqual(item, tile))) continue;
    const grid = board.grid;
    if (grid ? slot === undefined || grid.order?.flat()[slot] !== tile.id : board.isFixed) continue;
    changes.set(boardId, {
      ...board,
      tiles: board.tiles.filter(item => !isEqual(item, tile)),
      ...(grid && { grid: setSlot(grid, slot, null) })
    });
  }

  if (!changes.size) return state;
  return { ...state, board: { ...state.board, boards: boards.map(board => changes.get(board?.id) || board) } };
}

module.exports = { cardLabel, defaultsBeforeGalleryV18, migrateDefaultGalleryV18 };
