import { getBoardDTOTilesInDisplayOrder } from './dto';
import { DEVICE_PRIVATE_PICTOGRAM_PROVIDER } from './pictogramAttribution';
import {
  getPictogramTileKey,
  normalizePictogramOrderingState
} from './pictogramOrdering';

export const PICTOGRAM_SUGGESTION_MODES = Object.freeze({
  recent: 'recent',
  next: 'next'
});

const DEFAULT_SUGGESTION_LIMIT = 6;
const MAX_SUGGESTION_LIMIT = 12;

// Local reviewed cross-category collocations (E05 / H26).
// Each slot is an ordered group of candidate labels; at most one real tile from
// the current catalog is selected per slot, never inventing missing cards or
// substituting personal people tiles.
const CURATED_NEXT_COLLOCATIONS = Object.freeze({
  喝: Object.freeze([
    ['水'],
    ['茶'],
    ['牛奶', '奶'],
    ['热水'],
    ['冷水'],
    ['果汁'],
    ['不要']
  ]),
  水: Object.freeze([
    ['喝'],
    ['递给我', '给我', '给'],
    ['不要'],
    ['热水'],
    ['冷水']
  ]),
  热水: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  冷水: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  温水: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  茶: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  牛奶: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  果汁: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要']]),
  吃: Object.freeze([['米饭'], ['面条'], ['吃饭'], ['不要']]),
  吃饭: Object.freeze([['米饭'], ['面条'], ['喝'], ['水'], ['不要']]),
  要: Object.freeze([['喝'], ['水'], ['吃'], ['吃饭'], ['帮忙'], ['不要']]),
  我想: Object.freeze([['喝'], ['水'], ['吃'], ['吃饭'], ['帮忙']]),
  不要: Object.freeze([['水'], ['茶'], ['喝'], ['吃'], ['药']]),
  我: Object.freeze([['要'], ['不要'], ['喝'], ['吃'], ['帮忙']]),
  给: Object.freeze([['水'], ['茶'], ['手机'], ['药']]),
  递给我: Object.freeze([['水'], ['茶'], ['手机'], ['药']]),
  疼: Object.freeze([['药'], ['吃药'], ['帮忙']]),
  痛: Object.freeze([['药'], ['吃药'], ['帮忙']])
});

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizeKey(value) {
  return normalizeText(value).toLocaleLowerCase();
}

function normalizeLimit(value) {
  const limit = Number(value);
  if (!Number.isFinite(limit)) return DEFAULT_SUGGESTION_LIMIT;
  return Math.max(0, Math.min(MAX_SUGGESTION_LIMIT, Math.floor(limit)));
}

function isNavigationTile(tile) {
  return Boolean(normalizeText(tile && tile.loadBoardId));
}

function isPersonalPersonTile(tile) {
  if (!tile || typeof tile !== 'object') return false;
  if (normalizeText(tile.personId)) return true;
  if (
    tile.pictogramAttribution &&
    normalizeKey(tile.pictogramAttribution.provider) ===
      DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    return true;
  }
  if (
    tile.communication &&
    normalizeKey(tile.communication.semanticDomain) === 'people'
  ) {
    return true;
  }
  if (
    tile.semanticRecord &&
    normalizeKey(tile.semanticRecord.semanticDomain) === 'people'
  ) {
    return true;
  }
  return false;
}

function getSuggestionEntityKey(tile, boardId = '') {
  if (!tile || typeof tile !== 'object') return '';
  if (isPersonalPersonTile(tile)) {
    const personId = normalizeText(tile.personId);
    return personId
      ? `person:${personId}`
      : `person-tile:${normalizeText(boardId || tile.boardId)}:${normalizeText(
          tile.id
        )}`;
  }

  const conceptId = normalizeText(
    tile.semanticRecord && tile.semanticRecord.conceptId
  );
  if (conceptId) return `concept:${normalizeKey(conceptId)}`;

  const keyPath = normalizeKey(tile.keyPath || tile.labelKey);
  if (keyPath) return `key:${keyPath}`;

  const label = normalizeKey(tile.label);
  const image = normalizeKey(tile.image);
  if (label && image) return `label-image:${label}|${image}`;
  if (label) return `label:${label}`;
  return `tile:${normalizeText(boardId || tile.boardId)}:${normalizeText(
    tile.id
  )}`;
}

function buildCatalog(boards) {
  return (Array.isArray(boards) ? boards : []).flatMap((board, boardIndex) => {
    const boardId = normalizeText(board && board.id);
    if (!boardId) return [];

    return getBoardDTOTilesInDisplayOrder(board).flatMap((tile, tileIndex) =>
      tile && normalizeText(tile.id) && !isNavigationTile(tile)
        ? [
            {
              tile,
              boardId,
              key: getPictogramTileKey(boardId, tile.id),
              entityKey: getSuggestionEntityKey(tile, boardId),
              index: boardIndex * 10000 + tileIndex
            }
          ]
        : []
    );
  });
}

function resolveSelectedCatalogItem(catalog, selected, activeBoardId) {
  const tileId = normalizeText(selected && selected.id);
  if (!tileId) return null;
  const boardId = normalizeText(selected && selected.boardId);
  const preferredBoardId = boardId || normalizeText(activeBoardId);

  return (
    catalog.find(
      item => item.tile.id === tileId && item.boardId === preferredBoardId
    ) ||
    catalog.find(item => item.tile.id === tileId) ||
    null
  );
}

function getUsage(orderingState, item) {
  return (
    orderingState.usageByTileKey[item.key] || {
      count: 0,
      lastUsedAt: 0
    }
  );
}

function compareRecent(left, right, orderingState) {
  const leftUsage = getUsage(orderingState, left);
  const rightUsage = getUsage(orderingState, right);
  return (
    rightUsage.lastUsedAt - leftUsage.lastUsedAt ||
    rightUsage.count - leftUsage.count ||
    left.index - right.index
  );
}

function comparePopular(left, right, orderingState) {
  const leftUsage = getUsage(orderingState, left);
  const rightUsage = getUsage(orderingState, right);
  return (
    rightUsage.count - leftUsage.count ||
    rightUsage.lastUsedAt - leftUsage.lastUsedAt ||
    left.index - right.index
  );
}

function dedupeCatalogItems(items) {
  const seenEntities = new Set();
  return items.filter(item => {
    const entityKey = item.entityKey;
    if (entityKey && seenEntities.has(entityKey)) return false;
    if (entityKey) seenEntities.add(entityKey);
    return true;
  });
}

function resolveCuratedCollocationItems(
  label,
  catalog,
  selectedIds,
  selectedEntityKeys,
  activeBoardId
) {
  const slots = CURATED_NEXT_COLLOCATIONS[normalizeText(label)];
  if (!slots || !slots.length) return [];

  const preferredBoardId = normalizeText(activeBoardId);
  const picked = [];
  const seenEntities = new Set(selectedEntityKeys);

  slots.forEach(group => {
    let matched = null;
    for (let i = 0; i < group.length; i += 1) {
      const targetLabel = normalizeKey(group[i]);
      const candidates = catalog.filter(
        item =>
          !isPersonalPersonTile(item.tile) &&
          !selectedIds.has(item.tile.id) &&
          !seenEntities.has(item.entityKey) &&
          normalizeKey(item.tile.label) === targetLabel
      );
      if (candidates.length) {
        matched =
          candidates.find(item => item.boardId === preferredBoardId) ||
          candidates[0];
        break;
      }
    }
    if (matched) {
      seenEntities.add(matched.entityKey);
      picked.push(matched);
    }
  });

  return picked;
}

export function buildExpressionPictogramSuggestions(
  boards,
  selectedTiles,
  orderingState,
  options = {}
) {
  const limit = normalizeLimit(options.limit);
  const catalog = buildCatalog(boards);
  const selected = Array.isArray(selectedTiles) ? selectedTiles : [];
  const normalizedOrdering = normalizePictogramOrderingState(orderingState);

  if (!limit || !catalog.length) {
    return {
      mode: selected.length
        ? PICTOGRAM_SUGGESTION_MODES.next
        : PICTOGRAM_SUGGESTION_MODES.recent,
      category: '',
      tiles: []
    };
  }

  if (!selected.length) {
    const recentItems = catalog
      .filter(
        item =>
          !isPersonalPersonTile(item.tile) &&
          getUsage(normalizedOrdering, item).lastUsedAt > 0
      )
      .sort((left, right) => compareRecent(left, right, normalizedOrdering));
    const tiles = dedupeCatalogItems(recentItems)
      .slice(0, limit)
      .map(item => item.tile);

    return {
      mode: PICTOGRAM_SUGGESTION_MODES.recent,
      category: '',
      tiles
    };
  }

  const lastInput = selected[selected.length - 1];
  const lastSelected = resolveSelectedCatalogItem(
    catalog,
    lastInput,
    options.activeBoardId
  );
  const lastLabel = normalizeText(
    (lastSelected && lastSelected.tile.label) || (lastInput && lastInput.label)
  );
  const category = normalizeText(
    lastSelected &&
      lastSelected.tile.communication &&
      lastSelected.tile.communication.category
  );
  const selectedIds = new Set(
    selected.map(item => normalizeText(item && item.id)).filter(Boolean)
  );
  const selectedEntityKeys = new Set(
    selected
      .map(item => {
        const resolved = resolveSelectedCatalogItem(
          catalog,
          item,
          options.activeBoardId
        );
        if (resolved) return resolved.entityKey;
        return item && !isPersonalPersonTile(item)
          ? getSuggestionEntityKey(item, options.activeBoardId)
          : '';
      })
      .filter(Boolean)
  );

  const curatedItems = resolveCuratedCollocationItems(
    lastLabel,
    catalog,
    selectedIds,
    selectedEntityKeys,
    options.activeBoardId
  );
  const usedEntities = new Set(selectedEntityKeys);
  curatedItems.forEach(item => usedEntities.add(item.entityKey));

  const sameCategoryItems = category
    ? dedupeCatalogItems(
        catalog
          .filter(
            item =>
              !isPersonalPersonTile(item.tile) &&
              normalizeText(
                item.tile.communication && item.tile.communication.category
              ) === category &&
              !selectedIds.has(item.tile.id) &&
              !usedEntities.has(item.entityKey)
          )
          .sort((left, right) => comparePopular(left, right, normalizedOrdering))
      )
    : [];

  const tiles = [...curatedItems, ...sameCategoryItems]
    .slice(0, limit)
    .map(item => item.tile);

  return {
    mode: PICTOGRAM_SUGGESTION_MODES.next,
    category,
    tiles
  };
}
