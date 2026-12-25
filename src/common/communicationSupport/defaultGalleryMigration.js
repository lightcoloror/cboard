import isEqual from 'lodash/isEqual';
import pictureUpdates from './reviewedPictureUpdates.json';

// Add a reviewed supplement through redux-persist's existing migration. Never
// merge a default tile over a user's same-ID tile or rewrite a saved record.
export const REVIEWED_GALLERY_BOARD_ID = 'tuyujia-reviewed-common-v1';
const LINK_ID = 'tuyujia-reviewed-common-link';
const copy = value => JSON.parse(JSON.stringify(value));
const MEDICAL_LINK_ID = 'tuyujia-home-medical';

const PREVIOUS_VOCALIZATIONS = {
  'pi-home-pain': '我痛',
  'pi-quick-pain': '我痛',
  'pi-core-no': '不',
  'pi-repair-wait': '请等一下'
};
const NEW_CARE_TILE_IDS = new Set(['tyj-feel-cold', 'tyj-here-hurts']);

function priorSpokenTile(tile) {
  const { standaloneVocalization, vocalization, ...previous } = tile;
  if (!standaloneVocalization) return tile;
  if (PREVIOUS_VOCALIZATIONS[tile.id]) previous.vocalization = PREVIOUS_VOCALIZATIONS[tile.id];
  return previous;
}

// Older migrations match their original stock tile layouts.
export function defaultsBeforeSpokenVocabulary(defaults) {
  return defaults.map(board => ({
    ...board,
    tiles: board.tiles.filter(tile => !NEW_CARE_TILE_IDS.has(tile.id)).map(priorSpokenTile)
  }));
}

export function migrateDefaultSpokenVocabulary(state, defaults) {
  if (!Array.isArray(state?.board?.boards)) return state;
  let changed = false;
  const boards = state.board.boards.map(board => {
    if (state.board.syncMeta?.[board.id]?.isDeleted) return board;
    const template = defaults.find(item => item.id === board.id);
    if (!template || board.email !== template.email || !Array.isArray(board.tiles)) return board;

    const revisedTiles = new Map();
    const newTiles = [];
    for (const tile of template.tiles) {
      if (NEW_CARE_TILE_IDS.has(tile.id)) {
        newTiles.push(tile);
      } else if (tile.standaloneVocalization) {
        revisedTiles.set(tile.id, {
          previous: priorSpokenTile(tile),
          vocalization: tile.vocalization
        });
      }
    }

    let tilesChanged = false;
    const tiles = board.tiles.map(tile => {
      const revision = revisedTiles.get(tile.id);
      if (!revision || !isEqual(tile, revision.previous)) return tile;
      tilesChanged = true;
      return { ...tile, vocalization: revision.vocalization, standaloneVocalization: true };
    });
    // Append new cards only on unmodified, non-fixed stock boards.
    if (newTiles.length && !board.grid && !board.isFixed &&
        isEqual(tiles, template.tiles.filter(tile => !NEW_CARE_TILE_IDS.has(tile.id)))) {
      tiles.push(...newTiles.map(copy));
      tilesChanged = true;
    }
    if (!tilesChanged) return board;
    changed = true;
    return { ...board, tiles };
  });
  return changed ? { ...state, board: { ...state.board, boards } } : state;
}

export function migrateReviewedDefaultGallery(state, defaultBoards) {
  if (!state?.board || !Array.isArray(state.board.boards)) return state;
  const template = defaultBoards.find(
    board => board.id === REVIEWED_GALLERY_BOARD_ID
  );
  if (!template || state.board.syncMeta?.[REVIEWED_GALLERY_BOARD_ID]?.isDeleted)
    return state;
  // A collision could be a prior or user-edited board. Respect it unchanged;
  // replaying this migration never resurrects deleted cards or duplicates data.
  if (state.board.boards.some(board => board.id === REVIEWED_GALLERY_BOARD_ID))
    return state;
  const supplement = copy(template);
  const rootTemplate = defaultBoards.find(board => board.id === 'root');
  const link = rootTemplate?.tiles?.find(tile => tile.id === LINK_ID);
  const boards = state.board.boards.map(board => {
    // Keep fixed/custom roots' geometry unchanged. The supplement is still in
    // the catalogue and available from the existing picture search/board list.
    if (
      board.id !== 'root' ||
      board.isFixed ||
      board.grid ||
      !Array.isArray(board.tiles) ||
      !link ||
      state.board.syncMeta?.root?.isDeleted ||
      board.tiles.some(tile => tile.id === LINK_ID)
    )
      return board;
    return { ...board, tiles: [...board.tiles, copy(link)] };
  });
  return {
    ...state,
    board: { ...state.board, boards: [...boards, supplement] }
  };
}

// Only the unchanged, shipped professions tile is eligible. Never update history,
// personal copies, customized tiles or deleted boards.
export function migrateDefaultNurse(state, defaults) {
  const boardId = 'SkUlYTw3wT-';
  const tileId = 'S1SiXR9TXcFZ';
  const boards = state?.board?.boards;
  if (!Array.isArray(boards) || state.board.syncMeta?.[boardId]?.isDeleted)
    return state;
  const board = boards.find(item => item?.id === boardId);
  if (!Array.isArray(board?.tiles)) return state;
  const original = board.tiles.find(tile => tile?.id === tileId);
  if (
    !original ||
    original.labelKey !== 'symbol.peopleProfession.nurse' ||
    original.backgroundColor !== 'rgb(255, 241, 118)'
  )
    return state;
  const fields = Object.keys(original).length;
  const blueUniform =
    fields === 4 && original.image === '/symbols/mulberry/nurse_2a.svg';
  const syringe =
    fields === 6 &&
    original.image === '/symbols/arasaac/picinterpreter-care/35271.png' &&
    original.pictogramProvider === 'arasaac' &&
    original.pictogramOriginalId === '35271';
  if (!blueUniform && !syringe) return state;
  const replacement = defaults
    .find(item => item.id === boardId)
    ?.tiles.find(tile => tile.id === tileId);
  if (!replacement) return state;
  const tiles = board.tiles.map(tile =>
    tile === original ? copy(replacement) : tile
  );
  return {
    ...state,
    board: {
      ...state.board,
      boards: boards.map(item => (item === board ? { ...board, tiles } : item))
    }
  };
}

// Only extend untouched stock boards. Preserve custom layouts and deletions.
export function migrateDownstairsAndColdDrink(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const additions = new Map([
    ['SywlK6Phv6Z', 'tuyujia-builtin-downstairs'],
    ['HJmKTw2vT-', 'tuyujia-builtin-cold-drink']
  ]);
  const updated = boards.map(board => {
    const id = additions.get(board?.id);
    if (
      !id ||
      board.grid ||
      board.isFixed ||
      state.board.syncMeta?.[board.id]?.isDeleted
    )
      return board;
    // A v4 installation still contains the images from before the v6 review.
    const template = templateBeforeReview(
      defaults.find(item => item.id === board.id)
    );
    const tile = template?.tiles.find(item => item.id === id);
    if (
      !tile ||
      !isEqual(board.tiles, template.tiles.filter(item => item.id !== id))
    )
      return board;
    return { ...board, tiles: [...board.tiles, copy(tile)] };
  });
  if (updated.every((board, i) => board === boards[i])) return state;
  return { ...state, board: { ...state.board, boards: updated } };
}

// Reconstruct the pre-review data without guessing from labels or translating
// user content. A missing prior image identifies an addition, never a deletion.
function templateBeforeReview(board, version = 6) {
  if (!board) return board;
  const tiles = board.tiles.flatMap(tile => {
    if (version <= 11 && tile.id === MEDICAL_LINK_ID) return [];
    const update = pictureUpdates[tile.id];
    if (!update || (update.version || 6) < version) return [tile];
    if (!update.previous) return [];
    const original = { ...tile, image: update.previous };
    delete original.pictogramProvider;
    delete original.pictogramOriginalId;
    return [{ ...original, ...update.priorFields }];
  });
  return { ...board, tiles };
}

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

function normalizeButtonBackgroundKey(bg) {
  return bg === undefined || bg === null ? '' : String(bg).trim().toLowerCase();
}

function isStockButtonBackground(bg) {
  const key = normalizeButtonBackgroundKey(bg);
  return (
    STOCK_LEGACY_BUTTON_BACKGROUNDS.has(key) ||
    STOCK_PASTEL_BUTTON_BACKGROUNDS.has(key)
  );
}

function matchesStockTileForPictureReview(original, tile, version) {
  if (isEqual(original, tile)) return true;
  if (
    version < 15 ||
    !original ||
    !tile ||
    Boolean(original.loadBoard) ||
    Boolean(tile.loadBoard)
  ) {
    return false;
  }
  if (
    !isStockButtonBackground(original.backgroundColor) ||
    !isStockButtonBackground(tile.backgroundColor)
  ) {
    return false;
  }
  const { backgroundColor: _origBg, ...origRest } = original;
  const { backgroundColor: _tileBg, ...tileRest } = tile;
  return isEqual(origRest, tileRest);
}

export function defaultsBeforeWave10Pictures(defaults) {
  return defaults.map(board => templateBeforeReview(board, 15));
}

export function migrateReviewedPictures(state, defaults, version = 6) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const updated = boards.map(board => {
    if (
      !Array.isArray(board?.tiles) ||
      state.board.syncMeta?.[board.id]?.isDeleted
    )
      return board;
    const current = defaults.find(item => item.id === board.id);
    const template = templateBeforeReview(current, Math.max(9, version + 1));
    const applies = id =>
      pictureUpdates[id] && (pictureUpdates[id].version || 6) === version;
    if (!template || !template.tiles.some(tile => applies(tile.id)))
      return board;
    const previous = templateBeforeReview(template, version);
    if (
      version === 6 &&
      !board.grid &&
      !board.isFixed &&
      isEqual(board.tiles, previous.tiles)
    ) {
      return { ...board, tiles: copy(template.tiles) };
    }
    // Even on rearranged boards only replace a byte-for-byte stock tile
    // (or v14 stock pastel variant when upgrading to v15).
    // Never append to a custom layout, restore a deletion or touch the draft.
    const tiles = board.tiles.map(tile => {
      if (!applies(tile?.id) || !pictureUpdates[tile.id].previous) return tile;
      const original = previous.tiles.find(item => item.id === tile.id);
      if (!matchesStockTileForPictureReview(original, tile, version)) {
        return tile;
      }
      const replacement = copy(template.tiles.find(item => item.id === tile.id));
      if (
        version >= 15 &&
        STOCK_PASTEL_BUTTON_BACKGROUNDS.has(
          normalizeButtonBackgroundKey(tile.backgroundColor)
        ) &&
        !STOCK_PASTEL_BUTTON_BACKGROUNDS.has(
          normalizeButtonBackgroundKey(replacement.backgroundColor)
        )
      ) {
        replacement.backgroundColor = tile.backgroundColor;
      }
      return replacement;
    });
    return tiles.every((tile, i) => tile === board.tiles[i])
      ? board
      : { ...board, tiles };
  });
  if (updated.every((board, i) => board === boards[i])) return state;
  return { ...state, board: { ...state.board, boards: updated } };
}

export function migrateConfirmedPictureChoices(state, defaults) {
  const migrated = migrateReviewedPictures(state, defaults, 9);
  const boardId = 'zxah1D5mr4';
  const tileId = 'tuyujia-action-phone-someone';
  const boards = migrated?.board?.boards;
  if (!Array.isArray(boards) || migrated.board.syncMeta?.[boardId]?.isDeleted)
    return migrated;
  const stock = defaults.find(board => board.id === boardId);
  const board = boards.find(board => board.id === boardId);
  if (!stock || !board) return migrated;

  const tiles = stock.tiles.filter(tile => tile.id !== tileId);
  const order = stock.grid.order.map(row =>
    row.map(id => (id === tileId ? null : id))
  );
  const priorGrid = { ...stock.grid, order };
  if (!isEqual(board.tiles, tiles) || !isEqual(board.grid, priorGrid))
    return migrated;
  return {
    ...migrated,
    board: {
      ...migrated.board,
      boards: boards.map(item =>
        item === board
          ? { ...board, tiles: copy(stock.tiles), grid: copy(stock.grid) }
          : item
      )
    }
  };
}

export function migrateDefaultMedicalLink(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const stock = defaults.find(board => board.id === 'root');
  const link = stock?.tiles.find(tile => tile.id === MEDICAL_LINK_ID);
  const isDeleted = id => state.board.syncMeta?.[id]?.isDeleted;
  if (
    !link ||
    isDeleted(stock.id) ||
    isDeleted(link.loadBoard) ||
    !boards.some(board => board.id === link.loadBoard)
  )
    return state;
  const home = boards.find(board => board.id === stock.id);
  if (!home || home.grid || home.isFixed) return state;
  const matchesStockBeforeLink = [
    templateBeforeReview(stock, 11).tiles,
    stock.tiles.filter(tile => tile.id !== MEDICAL_LINK_ID)
  ].some(tiles => {
    const previousTiles = tiles.map(tile =>
      tile.id === 'pi-home-want'
        ? { ...tile, communicationSynonyms: '想要,需要' }
        : tile
    );
    return isEqual(home.tiles, tiles) || isEqual(home.tiles, previousTiles);
  });
  if (!matchesStockBeforeLink) return state;
  return {
    ...state,
    board: {
      ...state.board,
      boards: boards.map(board =>
        board === home ? { ...board, tiles: copy(stock.tiles) } : board
      )
    }
  };
}

export function migrateDefaultBodyLink(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;

  const stock = defaults.find(board => board.id === 'SkmWY6DhwpW');
  const link = stock?.tiles.find(tile => tile.id === 'tyj-medical-body-entry-v1');
  if (!link || state.board.syncMeta?.[stock.id]?.isDeleted ||
      state.board.syncMeta?.[link.loadBoard]?.isDeleted ||
      !boards.some(board => board.id === link.loadBoard)) {
    return state;
  }

  const medical = boards.find(board => board.id === stock.id);
  const previousTiles = stock.tiles.filter(tile => tile.id !== link.id);
  if (!medical || medical.email !== stock.email || medical.grid || medical.isFixed ||
      !isEqual(medical.tiles, previousTiles)) {
    return state;
  }

  return {
    ...state,
    board: {
      ...state.board,
      boards: boards.map(board =>
        board === medical ? { ...board, tiles: [copy(link), ...medical.tiles] } : board
      )
    }
  };
}
