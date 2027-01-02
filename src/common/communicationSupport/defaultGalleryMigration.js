import isEqual from 'lodash/isEqual';
import pictureUpdates from './reviewedPictureUpdates.json';

export { defaultsBeforeGalleryV18, migrateDefaultGalleryV18 } from './defaultGalleryV18.cjs';
export { defaultsBeforeGalleryV19, migrateDefaultGalleryV19, V19_CALL_FAMILY_IMAGE } from './defaultGalleryV19.cjs';
export { migrateDefaultGalleryV20 } from './defaultGalleryV20.cjs';
export { migrateDefaultGalleryV21 } from './defaultGalleryV21';

const previousNeedPicture = {
  version: 17,
  previous: '/symbols/mulberry/want_,_to.svg'
};
const wave27gPictureUpdates = {
  B1AEEA5pm5tb: previousNeedPicture,
  HJTSECqTXqYZ: previousNeedPicture,
  'SJcnE0cTmqF-': previousNeedPicture,
  'pi-home-dont-want': {
    version: 17,
    previous: '/symbols/tuyujia/dont-want.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'dont-want' }
  },
  'tyj-clinic-dont-understand': {
    version: 17,
    previous: '/symbols/tuyujia/clinic/clinic-dont-understand.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'clinic-dont-understand' }
  }
};
export const defaultsBeforeWave27g = defaults =>
  defaults.map(board => templateBeforeReview(board, 17, wave27gPictureUpdates));
export const migrateWave27gPictures = (state, defaults) =>
  migrateReviewedPictures(state, defaults, 17, wave27gPictureUpdates);

const reviewedStaticPictureUpdates = {
  Sk7zER5Tmqtb: {
    version: 23,
    previous: '/symbols/tuyujia/fill-up.png',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'fill-up' }
  },
  BJwSGCc675tb: {
    version: 23,
    previous: '/symbols/mulberry/non_speaking.svg'
  },
  'pi-repair-cannot-speak': {
    version: 23,
    previous: '/symbols/mulberry/non_speaking.svg'
  }
};
export const defaultsBeforeReviewedStaticPictures = defaults =>
  defaults.map(board => templateBeforeReview(board, 23, reviewedStaticPictureUpdates));
export const migrateReviewedStaticPictures = (state, defaults) =>
  migrateReviewedPictures(state, defaults, 23, reviewedStaticPictureUpdates);

const batch18PictureUpdates = {
  'pi-home-help': {
    version: 24,
    previous: '/symbols/tuyujia/help-me.png',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'help-me' }
  },
  'pi-home-repeat': {
    version: 24,
    previous: '/symbols/tuyujia/say-it-again.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'say-it-again' }
  },
  'pi-home-uncomfortable': {
    version: 24,
    previous: '/symbols/arasaac/picinterpreter-care/38481.png',
    priorFields: { pictogramProvider: 'arasaac', pictogramOriginalId: '38481' }
  },
  'pi-quick-help': {
    version: 24,
    previous: '/symbols/tuyujia/help-me.png',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'help-me' }
  },
  'pi-quick-repeat': {
    version: 24,
    previous: '/symbols/tuyujia/say-it-again.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'say-it-again' }
  },
  'pi-quick-uncomfortable': {
    version: 24,
    previous: '/symbols/arasaac/picinterpreter-care/38481.png',
    priorFields: { pictogramProvider: 'arasaac', pictogramOriginalId: '38481' }
  },
  'BymCzRcam5F-': {
    version: 24,
    previous: '/symbols/tuyujia/afraid.png',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'afraid' }
  },
  'SyS0fA96XqtW': {
    version: 24,
    previous: '/symbols/mulberry/hot_person.svg'
  },
  'tyj-feel-cold': {
    version: 24,
    previous: '/symbols/tuyujia/feel-cold.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'feel-cold' }
  },
  'tuyujia-builtin-roll-over': {
    version: 24,
    previous: '/symbols/mulberry/roll_over_,_to.svg'
  },
  'ryiWNC5aXcYb': {
    version: 24,
    previous: '/symbols/mulberry/quiet.svg'
  },
  'pi-repair-repeat': {
    version: 24,
    previous: '/symbols/tuyujia/say-it-again.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'say-it-again' }
  },
  'pi-repair-slowly': {
    version: 24,
    previous: '/symbols/arasaac/picinterpreter-care/4676.png',
    priorFields: { pictogramProvider: 'arasaac', pictogramOriginalId: '4676' }
  },
  'tyj-clinic-dont-understand': {
    version: 24,
    previous: '/symbols/arasaac/picinterpreter-care/27363.png',
    priorFields: { pictogramProvider: 'arasaac', pictogramOriginalId: '27363' }
  },
  'tyj-clinic-turn-over': {
    version: 24,
    previous: '/symbols/tuyujia/clinic/clinic-turn-over.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'clinic-turn-over' }
  }
};
export const defaultsBeforeBatch18Pictures = defaults =>
  defaults.map(board => templateBeforeReview(board, 24, batch18PictureUpdates));
export const migrateBatch18Pictures = (state, defaults) =>
  migrateReviewedPictures(state, defaults, 24, batch18PictureUpdates);

const batch2NinePictureUpdates = {
  'pi-home-dont-want': {
    version: 25,
    previous: '/symbols/tuyujia/decline.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'decline' }
  },
  S1QA7CcTQ9YW: {
    version: 25,
    previous: '/symbols/tuyujia/find.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'find' }
  },
  Sk7zER5Tmqtb: {
    version: 25,
    previous: '/symbols/tuyujia/fill-up-static.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'fill-up' }
  }
};
export const defaultsBeforeBatch2NinePictures = defaults =>
  defaults.map(board => templateBeforeReview(board, 25, batch2NinePictureUpdates));
export const migrateBatch2NinePictures = (state, defaults) =>
  migrateReviewedPictures(state, defaults, 25, batch2NinePictureUpdates);

const batch3FivePictureUpdates = {
  'tuyujia-builtin-drop': {
    version: 26,
    previous: '/symbols/tuyujia/drop-item.svg',
    priorFields: { pictogramProvider: 'tuyujia', pictogramOriginalId: 'drop-item' }
  }
};
export const defaultsBeforeBatch3FivePictures = defaults =>
  defaults.map(board => templateBeforeReview(board, 26, batch3FivePictureUpdates));
export const migrateBatch3FivePictures = (state, defaults) =>
  migrateReviewedPictures(state, defaults, 26, batch3FivePictureUpdates);

// Add a reviewed supplement through redux-persist's existing migration. Never
// merge a default tile over a user's same-ID tile or rewrite a saved record.
export const REVIEWED_GALLERY_BOARD_ID = 'tuyujia-reviewed-common-v1';
export const CLINIC_PACK_BOARD_ID = 'tyj-clinic-pack-v1';
export const CLINIC_PACK_ROOT_LINK_ID = 'tyj-clinic-pack-entry';
export const CLINIC_PACK_MEDICAL_LINK_ID = 'tyj-medical-clinic-entry-v1';
const LINK_ID = 'tuyujia-reviewed-common-link';
const copy = value => JSON.parse(JSON.stringify(value));
const MEDICAL_LINK_ID = 'tuyujia-home-medical';

const PREVIOUS_VOCALIZATIONS = {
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
};
const NEW_CARE_TILE_IDS = new Set(['tyj-feel-cold', 'tyj-here-hurts']);
export const PAIN_SCALE_TILE_IDS = Object.freeze([
  'tyj-pain-level-1',
  'tyj-pain-level-2',
  'tyj-pain-level-3',
  'tyj-pain-level-4',
  'tyj-pain-level-5',
  'tyj-pain-level-unsure'
]);
const PAIN_SCALE_TILE_ID_SET = new Set(PAIN_SCALE_TILE_IDS);
const ALLOWED_NURSE_STOCK_BACKGROUNDS = new Set([
  'rgb(255, 241, 118)',
  '#fff176',
  '#FFF176',
  '#FAF3C0',
  '#faf3c0'
]);
const LEGACY_STOCK_FOLDER_BACKGROUNDS = new Set([
  'rgb(187, 222, 251)',
  '#bbdefb',
  '#BBDEFB',
  '#ffffff',
  '#FFFFFF',
  ''
]);
const LEGACY_STOCK_BUTTON_BACKGROUNDS = new Set([
  'rgb(255, 241, 118)',
  '#fff176',
  '#FFF176',
  'rgb(255, 205, 210)',
  '#ffcdd2',
  '#FFCDD2',
  '#ffffff',
  '#FFFFFF',
  ''
]);

function priorSpokenTile(tile) {
  const { standaloneVocalization, vocalization, ...previous } = tile;
  if (!standaloneVocalization) return tile;
  if (PREVIOUS_VOCALIZATIONS[tile.id]) previous.vocalization = PREVIOUS_VOCALIZATIONS[tile.id];
  return previous;
}

// Older migrations match their original stock tile layouts.
export function defaultsBeforeClinicPack(defaults) {
  if (!Array.isArray(defaults)) return defaults;
  return defaultsBeforeWave27g(defaults.filter(Boolean))
    .filter(board => board.id !== CLINIC_PACK_BOARD_ID)
    .map(board => {
      const preV16 = templateBeforeReview(board, 16);
      if (preV16.id !== 'root' && preV16.id !== 'SkmWY6DhwpW') return preV16;
      return {
        ...preV16,
        tiles: Array.isArray(preV16.tiles)
          ? preV16.tiles.filter(
              tile =>
                tile?.id !== CLINIC_PACK_ROOT_LINK_ID &&
                tile?.id !== CLINIC_PACK_MEDICAL_LINK_ID
            )
          : preV16.tiles
      };
    });
}

export function defaultsBeforeSpokenVocabulary(defaults) {
  return defaults.map(board => ({
    ...board,
    tiles: board.tiles
      .filter(
        tile =>
          !NEW_CARE_TILE_IDS.has(tile.id) && !PAIN_SCALE_TILE_ID_SET.has(tile.id)
      )
      .map(priorSpokenTile)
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
      if (PAIN_SCALE_TILE_ID_SET.has(tile.id)) {
        continue;
      }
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
      if (
        !revision ||
        (!isEqual(tile, revision.previous) &&
          !isStockTileModuloColor(tile, revision.previous))
      ) {
        return tile;
      }
      tilesChanged = true;
      return {
        ...tile,
        vocalization: revision.vocalization,
        standaloneVocalization: true
      };
    });
    const baseTemplateTiles = template.tiles.filter(
      tile =>
        !NEW_CARE_TILE_IDS.has(tile.id) && !PAIN_SCALE_TILE_ID_SET.has(tile.id)
    );
    // Append new cards only on unmodified, non-fixed stock boards.
    if (
      newTiles.length &&
      !board.grid &&
      !board.isFixed &&
      tiles.length === baseTemplateTiles.length &&
      (isEqual(tiles, baseTemplateTiles) ||
        tiles.every((tile, idx) =>
          isStockTileModuloColor(tile, baseTemplateTiles[idx])
        ))
    ) {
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
    !ALLOWED_NURSE_STOCK_BACKGROUNDS.has(original.backgroundColor)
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
export function migrateDownstairsAndColdDrink(
  state,
  defaults,
  currentDefaults = defaults
) {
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
    const currentStock = Array.isArray(currentDefaults)
      ? currentDefaults.find(item => item.id === board.id)
      : null;
    const matchesLegacyV4 =
      template &&
      areStockTilesModuloColor(
        board.tiles,
        template.tiles.filter(item => item.id !== id)
      );
    const matchesCurrentStock =
      !matchesLegacyV4 &&
      currentStock &&
      areStockTilesModuloColor(
        board.tiles,
        currentStock.tiles.filter(item => item.id !== id)
      );
    const tile = matchesCurrentStock
      ? currentStock.tiles.find(item => item.id === id)
      : template?.tiles.find(item => item.id === id);
    if (!tile || (!matchesLegacyV4 && !matchesCurrentStock)) return board;
    return { ...board, tiles: [...board.tiles, copy(tile)] };
  });
  if (updated.every((board, i) => board === boards[i])) return state;
  return { ...state, board: { ...state.board, boards: updated } };
}

// Reconstruct the pre-review data without guessing from labels or translating
// user content. A missing prior image identifies an addition, never a deletion.
function templateBeforeReview(board, version = 6, updates = pictureUpdates) {
  if (!board) return board;
  const tiles = board.tiles.flatMap(tile => {
    if (version <= 11 && tile.id === MEDICAL_LINK_ID) return [];
    const update = updates[tile.id];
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

export function migrateReviewedPictures(state, defaults, version = 6, updates = pictureUpdates) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const updated = boards.map(board => {
    if (
      !Array.isArray(board?.tiles) ||
      state.board.syncMeta?.[board.id]?.isDeleted
    )
      return board;
    const current = defaults.find(item => item.id === board.id);
    const template = templateBeforeReview(current, Math.max(9, version + 1), updates);
    const applies = id =>
      updates[id] && (updates[id].version || 6) === version;
    if (!template || !template.tiles.some(tile => applies(tile.id)))
      return board;
    const previous = templateBeforeReview(template, version, updates);
    if (
      version === 6 &&
      !board.grid &&
      !board.isFixed &&
      areStockTilesModuloColor(board.tiles, previous.tiles)
    ) {
      return { ...board, tiles: copy(template.tiles) };
    }
    // Even on rearranged boards only replace a byte-for-byte stock tile
    // (or v14 stock pastel variant when upgrading to v15).
    // Never append to a custom layout, restore a deletion or touch the draft.
    const tiles = board.tiles.map(tile => {
      if (!applies(tile?.id) || !updates[tile.id].previous) return tile;
      const original = previous.tiles.find(item => item.id === tile.id);
      if (
        !isStockTileModuloColor(tile, original) &&
        !matchesStockTileForPictureReview(original, tile, version)
      ) {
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
  if (
    !areStockTilesModuloColor(board.tiles, tiles) ||
    !isEqual(board.grid, priorGrid)
  )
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
    return (
      areStockTilesModuloColor(home.tiles, tiles) ||
      areStockTilesModuloColor(home.tiles, previousTiles)
    );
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
      !areStockTilesModuloColor(medical.tiles, previousTiles)) {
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

function areStockTilesModuloColor(tiles, stockTiles) {
  return (
    Array.isArray(tiles) &&
    Array.isArray(stockTiles) &&
    tiles.length === stockTiles.length &&
    tiles.every((tile, index) =>
      isStockTileModuloColor(tile, stockTiles[index])
    )
  );
}

function isStockTileModuloColor(tile, stockTile) {
  if (!tile || !stockTile || tile.id !== stockTile.id) return false;
  const isFolder = Boolean(stockTile.loadBoard);
  if (Boolean(tile.loadBoard) !== isFolder) return false;

  const bg = tile.backgroundColor === undefined || tile.backgroundColor === null
    ? ''
    : String(tile.backgroundColor).trim();
  const allowedBg = isFolder
    ? LEGACY_STOCK_FOLDER_BACKGROUNDS.has(bg) || bg === stockTile.backgroundColor
    : LEGACY_STOCK_BUTTON_BACKGROUNDS.has(bg) || bg === stockTile.backgroundColor;
  if (!allowedBg) return false;

  const normalizedTile = { ...tile };
  const normalizedStock = { ...stockTile };
  delete normalizedTile.backgroundColor;
  delete normalizedStock.backgroundColor;

  if (
    tile.id === LINK_ID &&
    normalizedTile.image === '/symbols/arasaac/reviewed-common/38057.png'
  ) {
    normalizedTile.image = normalizedStock.image;
  }

  return isEqual(normalizedTile, normalizedStock);
}

export function migrateDefaultBodyPainScale(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards)) return state;
  const bodyBoardId = 'rJ3FTw2D6b';
  if (state.board.syncMeta?.[bodyBoardId]?.isDeleted) return state;

  const stock = (Array.isArray(defaults) ? defaults : []).find(
    item => item && item.id === bodyBoardId
  );
  const board = boards.find(item => item && item.id === bodyBoardId);
  if (
    !stock ||
    !board ||
    board.grid ||
    board.isFixed ||
    board.email !== stock.email ||
    !Array.isArray(board.tiles) ||
    board.tiles.some(tile => PAIN_SCALE_TILE_ID_SET.has(tile?.id))
  ) {
    return state;
  }

  const painTiles = stock.tiles.filter(tile => PAIN_SCALE_TILE_ID_SET.has(tile.id));
  if (!painTiles.length) return state;

  const stockBaseTiles = stock.tiles.filter(
    tile => !PAIN_SCALE_TILE_ID_SET.has(tile.id)
  );
  if (board.tiles.length !== stockBaseTiles.length) return state;

  const stockById = new Map(stockBaseTiles.map(tile => [tile.id, tile]));
  const seenIds = new Set();
  for (const tile of board.tiles) {
    const stockTile = stockById.get(tile?.id);
    if (!stockTile || seenIds.has(tile.id) || !isStockTileModuloColor(tile, stockTile)) {
      return state;
    }
    seenIds.add(tile.id);
  }

  const anchorIndex = board.tiles.findIndex(tile => tile.id === 'H15lXC96m9Yb');
  if (anchorIndex < 0) return state;

  const nextTiles = [
    ...board.tiles.slice(0, anchorIndex + 1),
    ...painTiles.map(copy),
    ...board.tiles.slice(anchorIndex + 1)
  ];

  return {
    ...state,
    board: {
      ...state.board,
      boards: boards.map(item =>
        item === board ? { ...board, tiles: nextTiles } : item
      )
    }
  };
}

export function migrateDefaultPastelColorScheme(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards) || !Array.isArray(defaults)) return state;

  const stockBoardsById = new Map(defaults.map(item => [item.id, item]));
  let anyBoardChanged = false;

  const nextBoards = boards.map(board => {
    if (
      !board ||
      !Array.isArray(board.tiles) ||
      state.board.syncMeta?.[board.id]?.isDeleted
    ) {
      return board;
    }
    const stock = stockBoardsById.get(board.id);
    if (!stock || board.email !== stock.email) return board;

    const stockTilesById = new Map(stock.tiles.map(tile => [tile.id, tile]));
    let tilesChanged = false;

    const nextTiles = board.tiles.map(tile => {
      const stockTile = stockTilesById.get(tile?.id);
      if (!stockTile || !isStockTileModuloColor(tile, stockTile)) {
        return tile;
      }
      const nextImage =
        tile.id === LINK_ID &&
        tile.image === '/symbols/arasaac/reviewed-common/38057.png'
          ? stockTile.image
          : tile.image;
      if (
        tile.backgroundColor === stockTile.backgroundColor &&
        nextImage === tile.image
      ) {
        return tile;
      }
      tilesChanged = true;
      return {
        ...tile,
        image: nextImage,
        backgroundColor: stockTile.backgroundColor
      };
    });

    if (!tilesChanged) return board;
    anyBoardChanged = true;
    return { ...board, tiles: nextTiles };
  });

  if (!anyBoardChanged) return state;
  return {
    ...state,
    board: {
      ...state.board,
      boards: nextBoards
    }
  };
}

export function migrateIceWaterCard(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards) || !Array.isArray(defaults)) return state;
  const drinksBoardId = 'HJmKTw2vT-';
  if (state.board.syncMeta?.[drinksBoardId]?.isDeleted) return state;

  const stock = defaults.find(item => item && item.id === drinksBoardId);
  const board = boards.find(item => item && item.id === drinksBoardId);
  if (
    !stock ||
    !board ||
    board.grid ||
    board.isFixed ||
    board.email !== stock.email ||
    !Array.isArray(board.tiles) ||
    board.tiles.some(tile => tile && tile.id === 'tuyujia-builtin-ice-water')
  ) {
    return state;
  }

  const iceTile = stock.tiles.find(
    tile => tile && tile.id === 'tuyujia-builtin-ice-water'
  );
  const stockBaseTiles = stock.tiles.filter(
    tile => tile && tile.id !== 'tuyujia-builtin-ice-water'
  );
  if (!iceTile || !areStockTilesModuloColor(board.tiles, stockBaseTiles)) {
    return state;
  }

  const coldIdx = board.tiles.findIndex(
    tile => tile && tile.id === 'tuyujia-builtin-cold-water'
  );
  if (coldIdx < 0) return state;

  const nextTiles = [
    ...board.tiles.slice(0, coldIdx + 1),
    copy(iceTile),
    ...board.tiles.slice(coldIdx + 1)
  ];
  return {
    ...state,
    board: {
      ...state.board,
      boards: boards.map(item =>
        item === board ? { ...board, tiles: nextTiles } : item
      )
    }
  };
}

// After steps 11–15, the live v10 boards still lack six later tiles and
// use the old repeat picture. The latter prevents v16 recognizing the
// stock home page. Match the entire old layout, including order and color,
// so that later deletions or personal edits are never treated as omissions.
const V10_LATER_TILES = new Map([
  ['root', []],
  ['BJgYav2vp-', ['quick-call-action', 'quick-family']],
  ['pi-core-words-v1', ['pi-core-degree', 'pi-core-change-state', 'pi-core-also']],
  ['pi-repair-v1', []],
  [REVIEWED_GALLERY_BOARD_ID, ['tuyujia-hand-to-me']]
]);
const V10_REPEAT_IDS = new Set([
  'pi-home-repeat',
  'pi-quick-repeat',
  'pi-repair-repeat'
]);

function previousRepeatPicture(tile) {
  if (!V10_REPEAT_IDS.has(tile.id)) return tile;
  return {
    ...tile,
    image: '/symbols/arasaac/picinterpreter-care/27363.png',
    pictogramProvider: 'arasaac',
    pictogramOriginalId: '27363',
    backgroundColor: 'rgb(255, 241, 118)'
  };
}

export function migrateV10StockBoards(state, defaultsBeforeClinic) {
  const boards = state?.board?.boards;
  if (
    state?._persist?.version !== 10 ||
    !Array.isArray(boards) ||
    !Array.isArray(defaultsBeforeClinic)
  ) return state;

  const updated = boards.map(board => {
    const additions = V10_LATER_TILES.get(board?.id);
    if (
      !additions ||
      board.grid ||
      board.isFixed ||
      state.board.syncMeta?.[board.id]?.isDeleted
    ) return board;

    const stock = defaultsBeforeClinic.find(item => item?.id === board.id);
    if (
      !Array.isArray(stock?.tiles) ||
      board.email !== stock.email ||
      board.name !== stock.name
    ) return board;

    const previous = stock.tiles
      .filter(tile => !additions.includes(tile.id))
      .map(previousRepeatPicture);
    if (!isEqual(board.tiles, previous)) return board;
    return { ...board, tiles: copy(stock.tiles) };
  });
  if (updated.every((board, index) => board === boards[index])) return state;
  return { ...state, board: { ...state.board, boards: updated } };
}

export function migrateDefaultClinicPack(state, defaults) {
  const boards = state?.board?.boards;
  if (!Array.isArray(boards) || !Array.isArray(defaults)) return state;
  const isDeleted = id => Boolean(state.board.syncMeta?.[id]?.isDeleted);
  if (isDeleted(CLINIC_PACK_BOARD_ID)) return state;

  const clinicTemplate = defaults.find(
    board => board && board.id === CLINIC_PACK_BOARD_ID
  );
  if (!clinicTemplate) return state;

  const stockRoot = defaults.find(board => board && board.id === 'root');
  const rootLink = stockRoot?.tiles?.find(
    tile => tile && tile.id === CLINIC_PACK_ROOT_LINK_ID
  );
  const rootBaseTiles = stockRoot?.tiles?.filter(
    tile => tile && tile.id !== CLINIC_PACK_ROOT_LINK_ID
  );

  const stockMedical = defaults.find(
    board => board && board.id === 'SkmWY6DhwpW'
  );
  const medicalLink = stockMedical?.tiles?.find(
    tile => tile && tile.id === CLINIC_PACK_MEDICAL_LINK_ID
  );
  const medicalBaseTiles = stockMedical?.tiles?.filter(
    tile => tile && tile.id !== CLINIC_PACK_MEDICAL_LINK_ID
  );

  let changed = false;
  let linkedCount = 0;
  const nextBoards = boards.map(board => {
    if (!board || !Array.isArray(board.tiles)) return board;
    if (board.isFixed || board.grid || isDeleted(board.id)) return board;

    if (
      board.id === 'root' &&
      stockRoot &&
      rootLink &&
      board.email === stockRoot.email &&
      !board.tiles.some(tile => tile && tile.id === CLINIC_PACK_ROOT_LINK_ID) &&
      areStockTilesModuloColor(board.tiles, rootBaseTiles)
    ) {
      changed = true;
      linkedCount += 1;
      return { ...board, tiles: [...board.tiles, copy(rootLink)] };
    }

    if (
      board.id === 'SkmWY6DhwpW' &&
      stockMedical &&
      medicalLink &&
      board.email === stockMedical.email &&
      !board.tiles.some(
        tile => tile && tile.id === CLINIC_PACK_MEDICAL_LINK_ID
      ) &&
      areStockTilesModuloColor(board.tiles, medicalBaseTiles)
    ) {
      changed = true;
      linkedCount += 1;
      const bodyIdx = board.tiles.findIndex(
        tile => tile && tile.id === 'tyj-medical-body-entry-v1'
      );
      const insertAt = bodyIdx >= 0 ? bodyIdx + 1 : 0;
      const nextTiles = [
        ...board.tiles.slice(0, insertAt),
        copy(medicalLink),
        ...board.tiles.slice(insertAt)
      ];
      return { ...board, tiles: nextTiles };
    }

    return board;
  });

  if (
    linkedCount > 0 &&
    !boards.some(board => board && board.id === CLINIC_PACK_BOARD_ID)
  ) {
    changed = true;
    nextBoards.push(copy(clinicTemplate));
  }

  if (!changed) return state;
  return {
    ...state,
    board: {
      ...state.board,
      boards: nextBoards
    }
  };
}
