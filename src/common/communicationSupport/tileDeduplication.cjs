'use strict';

const { cardLabel } = require('./defaultGalleryV18.cjs');
const { compactLabel } = require('./aacPictogramPolicy');

const GENERAL_PICTURE_BOARD_ID = 'tuyujia-reviewed-common-v1';
const SEMANTIC_CORE_BOARD_IDS = Object.freeze([
  'root',
  'pi-core-words-v1',
  'BJgYav2vp-',
  'pi-repair-v1'
]);

const PRIVATE_IMAGE_PREFIX_RE = /^(?:data:image\/|device-private:\/\/|blob:|file:\/\/|wxfile:\/\/)/i;
const SYSTEM_SYMBOL_PREFIX_RE = /^\/?symbols\//i;
const PERSONAL_BOARD_PREFIX = 'device_private_board_';

function isFolderTile(tile) {
  return Boolean(
    tile && (tile.loadBoard || tile.loadBoardId || tile.type === 'board')
  );
}

function isManualMultiEntityTile(tile) {
  return Boolean(tile && tile.manualMultiEntity === true);
}

function normalizeImageKey(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '';
  if (/^symbols\//i.test(trimmed)) return '/' + trimmed;
  return trimmed;
}

function tileNormalizedMeaning(tile) {
  if (!tile || typeof tile !== 'object') return '';
  const raw = cardLabel(tile) || tile.vocalization || '';
  return compactLabel(raw);
}

function tilePictogramKey(tile) {
  if (!tile || typeof tile !== 'object') return '';
  const provider = String(
    tile.pictogramProvider ||
      tile.pictogramAttribution?.provider ||
      tile.source?.provider ||
      ''
  )
    .trim()
    .toLowerCase();
  const originalId = String(
    tile.pictogramOriginalId ||
      tile.pictogramAttribution?.originalId ||
      tile.source?.originalId ||
      ''
  )
    .trim()
    .toLowerCase();
  if (!provider || !originalId || provider === 'device-private') return '';
  return `${provider}:${originalId}`;
}

function isUserCustomPhotoTile(tile) {
  if (!tile || typeof tile !== 'object') return false;
  if (
    tile.scope === 'device-private' ||
    tile.source === 'user' ||
    tile.source === 'device-private' ||
    tile.pictogramProvider === 'device-private' ||
    tile.pictogramAttribution?.provider === 'device-private' ||
    Boolean(tile.personId) ||
    (typeof tile.id === 'string' && tile.id.startsWith('device_private_'))
  ) {
    return true;
  }
  const image = String(tile.image || '').trim();
  return Boolean(image && PRIVATE_IMAGE_PREFIX_RE.test(image));
}

function isSystemStockTile(tile, stockTileIds = null) {
  if (
    !tile ||
    typeof tile !== 'object' ||
    isFolderTile(tile) ||
    isManualMultiEntityTile(tile) ||
    isUserCustomPhotoTile(tile)
  ) {
    return false;
  }
  const imageKey = normalizeImageKey(tile.image || tile.builtinImage);
  if (imageKey && SYSTEM_SYMBOL_PREFIX_RE.test(imageKey)) return true;
  if (tilePictogramKey(tile)) return true;
  if (stockTileIds && stockTileIds.has(tile.id)) return true;
  return false;
}

function tileImageIdentity(tile, media = null) {
  const imageKey = normalizeImageKey(tile?.image || tile?.builtinImage);
  const pictogramKey = tilePictogramKey(tile);
  const sha256 = String(media?.sha256 || '').trim().toLowerCase();
  const mediaId = String(tile?.mediaId || media?.mediaId || '').trim();
  const mediaKey = sha256
    ? `sha256:${sha256}`
    : mediaId
    ? `media:${mediaId}`
    : '';
  return { imageKey, pictogramKey, mediaKey };
}

function hasSameVisualIdentity(a, b, options = {}) {
  const idA = tileImageIdentity(a, options.aMedia);
  const idB = tileImageIdentity(b, options.bMedia);
  if (idA.imageKey && idB.imageKey && idA.imageKey === idB.imageKey) {
    return true;
  }
  if (idA.mediaKey && idB.mediaKey && idA.mediaKey === idB.mediaKey) {
    return true;
  }
  if (
    idA.pictogramKey &&
    idB.pictogramKey &&
    idA.pictogramKey === idB.pictogramKey
  ) {
    return true;
  }
  return false;
}

function areTilesDuplicate(candidate, existing, options = {}) {
  if (!candidate || !existing) return false;
  if (isFolderTile(candidate) || isFolderTile(existing)) return false;
  if (isManualMultiEntityTile(candidate) || isManualMultiEntityTile(existing)) {
    return false;
  }
  const meaningA = tileNormalizedMeaning(candidate);
  const meaningB = tileNormalizedMeaning(existing);
  if (!meaningA || meaningA !== meaningB) return false;
  return hasSameVisualIdentity(candidate, existing, options);
}

function findDuplicateTileInBoards(
  candidateTile,
  targetBoard,
  allBoards = [],
  options = {}
) {
  if (
    !candidateTile ||
    isFolderTile(candidateTile) ||
    isManualMultiEntityTile(candidateTile)
  ) {
    return null;
  }
  const syncMeta = options.syncMeta || {};
  const isDeleted = boardId => Boolean(syncMeta[boardId]?.isDeleted);

  if (targetBoard && Array.isArray(targetBoard.tiles)) {
    const matchOnTarget = targetBoard.tiles.find(existing =>
      areTilesDuplicate(candidateTile, existing)
    );
    if (matchOnTarget) {
      return {
        boardId: targetBoard.id,
        tile: matchOnTarget,
        reason: 'target-board-duplicate'
      };
    }
  }

  const targetId = targetBoard?.id || '';
  const isPersonalTarget =
    typeof targetId === 'string' && targetId.startsWith(PERSONAL_BOARD_PREFIX);
  if (options.checkSemanticBoards === false || isPersonalTarget) {
    return null;
  }
  if (!Array.isArray(allBoards) || !allBoards.length) {
    return null;
  }

  const preferredIds = new Set([
    ...SEMANTIC_CORE_BOARD_IDS,
    ...(Array.isArray(options.semanticBoardIds) ? options.semanticBoardIds : [])
  ]);
  const checkAllLiveBoards =
    targetId === GENERAL_PICTURE_BOARD_ID &&
    !isUserCustomPhotoTile(candidateTile);

  const orderedBoards = [];
  const seenBoardIds = new Set([targetId]);
  for (const id of preferredIds) {
    if (!id || seenBoardIds.has(id) || isDeleted(id)) continue;
    const found = allBoards.find(b => b && b.id === id && Array.isArray(b.tiles));
    if (found) {
      orderedBoards.push(found);
      seenBoardIds.add(id);
    }
  }
  if (checkAllLiveBoards) {
    for (const board of allBoards) {
      if (
        !board ||
        !board.id ||
        seenBoardIds.has(board.id) ||
        isDeleted(board.id) ||
        !Array.isArray(board.tiles)
      ) {
        continue;
      }
      orderedBoards.push(board);
      seenBoardIds.add(board.id);
    }
  }

  for (const board of orderedBoards) {
    const match = board.tiles.find(existing =>
      areTilesDuplicate(candidateTile, existing)
    );
    if (match) {
      return {
        boardId: board.id,
        tile: match,
        reason: 'semantic-board-duplicate'
      };
    }
  }

  return null;
}

function recordToCandidateTile(record) {
  if (!record || typeof record !== 'object') return null;
  const pictogram = record.resolvedPictogram || {};
  return {
    id: pictogram.id || record.resolvedPictogramId || record.id || '',
    label: record.normalizedToken || pictogram.label || '',
    vocalization: record.normalizedToken || pictogram.vocalization || '',
    image: pictogram.image || '',
    manualMultiEntity: Boolean(
      record.manualMultiEntity || pictogram.manualMultiEntity
    ),
    source: record.source || pictogram.source?.provider || '',
    pictogramProvider:
      pictogram.pictogramProvider || pictogram.source?.provider || '',
    pictogramOriginalId:
      pictogram.pictogramOriginalId || pictogram.source?.originalId || '',
    pictogramAttribution: pictogram.pictogramAttribution || null
  };
}

function deduplicateLocalPictures(
  records,
  boards = [],
  activeBoardId = '',
  options = {}
) {
  if (!Array.isArray(records) || !records.length) return [];
  const targetBoard =
    (Array.isArray(boards)
      ? boards.find(board => board && board.id === activeBoardId)
      : null) || (activeBoardId ? { id: activeBoardId, tiles: [] } : null);
  const kept = [];
  const keptCandidates = [];

  for (const record of records) {
    const candidate = recordToCandidateTile(record);
    if (!candidate) continue;
    if (
      findDuplicateTileInBoards(candidate, targetBoard, boards, {
        syncMeta: options.syncMeta,
        semanticBoardIds: options.semanticBoardIds,
        checkSemanticBoards: true
      })
    ) {
      continue;
    }
    if (keptCandidates.some(existing => areTilesDuplicate(candidate, existing))) {
      continue;
    }
    kept.push(record);
    keptCandidates.push(candidate);
  }
  return kept;
}

module.exports = {
  GENERAL_PICTURE_BOARD_ID,
  SEMANTIC_CORE_BOARD_IDS,
  isFolderTile,
  isManualMultiEntityTile,
  isUserCustomPhotoTile,
  isSystemStockTile,
  normalizeImageKey,
  tileNormalizedMeaning,
  tilePictogramKey,
  tileImageIdentity,
  hasSameVisualIdentity,
  areTilesDuplicate,
  findDuplicateTileInBoards,
  deduplicateLocalPictures
};
