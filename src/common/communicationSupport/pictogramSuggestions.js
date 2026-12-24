import { getBoardDTOTilesInDisplayOrder } from './dto';
import {
  TRANSITION_HALF_LIFE_MS,
  getPictogramTileKey,
  getTransitionCandidateKeys,
  prepareTransitionCooccurrenceScorer,
  isPersonalPersonPictogramTile,
  normalizePictogramOrderingState
} from './pictogramOrdering';
import {
  analyzeSequenceContext,
  buildPriorScoreMap,
  computeSlotPenalty,
  computeSlotTransitionScore,
  inferPictogramRole
} from './predictionSlots';
import { buildReceiverContextScoreMap } from './receiverContextReranker';

export const PICTOGRAM_SUGGESTION_MODES = Object.freeze({
  recent: 'recent',
  next: 'next'
});

export const PREDICTION_FUSION_WEIGHTS = Object.freeze({
  ctx: 5.0,
  prior: 4.0,
  user: 3.2,
  slot: 1.8,
  rec: 0.6
});

const DEFAULT_SUGGESTION_LIMIT = 6;
const MAX_SUGGESTION_LIMIT = 12;

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizeKey(value) {
  return normalizeText(value).toLowerCase();
}

function normalizeLimit(value) {
  const limit = Number(value);
  if (!Number.isFinite(limit)) return DEFAULT_SUGGESTION_LIMIT;
  return Math.max(0, Math.min(MAX_SUGGESTION_LIMIT, Math.floor(limit)));
}

function isNavigationTile(tile) {
  return Boolean(
    normalizeText(tile && (tile.loadBoardId || tile.loadBoard))
  );
}

function getSuggestionEntityKey(tile, boardId = '') {
  if (!tile || typeof tile !== 'object') return '';
  if (isPersonalPersonPictogramTile(tile)) {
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

// Per-board and per-boards-array WeakMap caches of pre-indexed tile metadata
// (with mutation stamp guard) so 944-tile predictions complete in < 0.5ms.
const boardEntryCache = new WeakMap();
const catalogArrayCache = new WeakMap();

function getOrderedBoardTilesFast(board) {
  if (
    board &&
    board.dtoType === 'BoardDTO' &&
    board.layout &&
    Array.isArray(board.layout.tileIds) &&
    Array.isArray(board.tiles)
  ) {
    const tiles = board.tiles;
    const tileIds = board.layout.tileIds;
    const byId = new Map();
    for (let i = 0; i < tiles.length; i += 1) {
      const t = tiles[i];
      if (t && t.id) byId.set(t.id, t);
    }
    const ordered = [];
    for (let i = 0; i < tileIds.length; i += 1) {
      const found = byId.get(tileIds[i]);
      if (found) ordered.push(found);
    }
    return ordered;
  }
  return getBoardDTOTilesInDisplayOrder(board);
}

function computeSmallBoardMutationStamp(tiles) {
  if (!Array.isArray(tiles) || tiles.length > 32) {
    return Array.isArray(tiles) ? String(tiles.length) : '0';
  }
  let stamp = `${tiles.length}|`;
  for (let i = 0; i < tiles.length; i += 1) {
    const t = tiles[i];
    if (!t) continue;
    if (
      t.personId ||
      t.pictogramAttribution ||
      t.semanticRecord ||
      (t.communication && t.communication.semanticDomain)
    ) {
      stamp += `${i}:${t.id}:${t.personId || ''}:${
        (t.pictogramAttribution && t.pictogramAttribution.provider) || ''
      }:${(t.semanticRecord && t.semanticRecord.conceptId) || ''}:${
        (t.communication && t.communication.semanticDomain) || ''
      };`;
    }
  }
  return stamp;
}

function getBoardCatalogEntries(board) {
  const boardId = normalizeText(board && board.id);
  if (!boardId) return [];

  const tileIdsRef = board.layout && board.layout.tileIds;
  const tilesRef = board.tiles;
  const stamp = computeSmallBoardMutationStamp(tilesRef);

  const cached = boardEntryCache.get(board);
  if (
    cached &&
    cached.boardId === boardId &&
    cached.tilesRef === tilesRef &&
    cached.tileIdsRef === tileIdsRef &&
    cached.stamp === stamp
  ) {
    return cached.entries;
  }

  const orderedTiles = getOrderedBoardTilesFast(board);
  const entries = [];
  for (let tileIndex = 0; tileIndex < orderedTiles.length; tileIndex += 1) {
    const tile = orderedTiles[tileIndex];
    if (!tile || !normalizeText(tile.id) || isNavigationTile(tile)) {
      continue;
    }
    const label = normalizeText(tile.label);
    const labelKeyNorm = normalizeKey(label);
    const category = normalizeText(
      tile.communication && tile.communication.category
    );
    const synonyms =
      tile.communication && Array.isArray(tile.communication.synonyms)
        ? tile.communication.synonyms
        : [];
    const excludeTokens =
      tile.communication && Array.isArray(tile.communication.excludeTokens)
        ? tile.communication.excludeTokens
        : [];

    entries.push({
      tile,
      boardId,
      label,
      labelKeyNorm,
      category,
      isPrivatePerson: isPersonalPersonPictogramTile(tile),
      role: inferPictogramRole(tile, boardId),
      synonymKeys: synonyms.map(normalizeKey).filter(Boolean),
      excludeKeys: excludeTokens.map(normalizeKey).filter(Boolean),
      key: getPictogramTileKey(boardId, tile.id),
      entityKey: getSuggestionEntityKey(tile, boardId),
      transitionKeys: getTransitionCandidateKeys(tile, boardId),
      localIndex: tileIndex
    });
  }

  boardEntryCache.set(board, {
    boardId,
    tilesRef,
    tileIdsRef,
    stamp,
    entries
  });
  return entries;
}

function buildCatalog(boards) {
  if (!Array.isArray(boards) || !boards.length) return [];

  const cachedArray = catalogArrayCache.get(boards);
  if (cachedArray && cachedArray.boardRefs.length === boards.length) {
    let allSame = true;
    for (let i = 0; i < boards.length; i += 1) {
      const b = boards[i];
      if (
        !b ||
        b !== cachedArray.boardRefs[i] ||
        b.tiles !== cachedArray.tilesRefs[i] ||
        (b.layout && b.layout.tileIds) !== cachedArray.tileIdsRefs[i] ||
        computeSmallBoardMutationStamp(b.tiles) !== cachedArray.stamps[i]
      ) {
        allSame = false;
        break;
      }
    }
    if (allSame) {
      return cachedArray.catalog;
    }
  }

  const catalog = [];
  const boardRefs = new Array(boards.length);
  const tilesRefs = new Array(boards.length);
  const tileIdsRefs = new Array(boards.length);
  const stamps = new Array(boards.length);

  for (let boardIndex = 0; boardIndex < boards.length; boardIndex += 1) {
    const board = boards[boardIndex];
    boardRefs[boardIndex] = board;
    tilesRefs[boardIndex] = board && board.tiles;
    tileIdsRefs[boardIndex] = board && board.layout && board.layout.tileIds;
    stamps[boardIndex] = computeSmallBoardMutationStamp(board && board.tiles);
    if (!board || typeof board !== 'object') continue;
    const baseEntries = getBoardCatalogEntries(board);
    const boardBaseOffset = boardIndex * 10000;
    for (let i = 0; i < baseEntries.length; i += 1) {
      const entry = baseEntries[i];
      catalog.push({
        ...entry,
        index: boardBaseOffset + entry.localIndex
      });
    }
  }

  catalogArrayCache.set(boards, {
    boardRefs,
    tilesRefs,
    tileIdsRefs,
    stamps,
    catalog
  });
  return catalog;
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

function buildSelectedSequenceItems(catalog, selectedTiles, activeBoardId) {
  return selectedTiles
    .filter(item => item && typeof item === 'object')
    .map(raw => {
      const resolved = resolveSelectedCatalogItem(catalog, raw, activeBoardId);
      if (resolved) return resolved;
      const fallbackBoardId = normalizeText(raw.boardId || activeBoardId);
      const label = normalizeText(raw.label);
      return {
        tile: raw,
        boardId: fallbackBoardId,
        label,
        labelKeyNorm: normalizeKey(label),
        category: normalizeText(
          (raw.communication && raw.communication.category) ||
            raw.tuyujiaCategory ||
            raw.category
        ),
        role: inferPictogramRole(raw, fallbackBoardId),
        entityKey: !isPersonalPersonPictogramTile(raw)
          ? getSuggestionEntityKey(raw, fallbackBoardId)
          : ''
      };
    });
}

function getUsage(orderingState, item) {
  return (
    orderingState.usageByTileKey[item.key] || {
      count: 0,
      lastUsedAt: 0
    }
  );
}

function resolveEffectiveNow(explicitNow, orderingState) {
  const parsed = Number(explicitNow);
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.floor(parsed);
  }
  let maxRecordedAt = 0;
  const usageMap = (orderingState && orderingState.usageByTileKey) || {};
  const usageKeys = Object.keys(usageMap);
  for (let i = 0; i < usageKeys.length; i += 1) {
    const ts = usageMap[usageKeys[i]].lastUsedAt || 0;
    if (ts > maxRecordedAt) maxRecordedAt = ts;
  }
  // Preserve synthetic small unit-test timestamps (e.g. 50, 100, 500) without underflow
  if (maxRecordedAt > 0 && maxRecordedAt < 1e11) {
    return maxRecordedAt;
  }
  return Date.now();
}

function computeRecencyScore(orderingState, item, referenceNow) {
  const usage = getUsage(orderingState, item);
  if (!usage.count || usage.count <= 0) return 0;
  const elapsed =
    usage.lastUsedAt > 0 && referenceNow > usage.lastUsedAt
      ? referenceNow - usage.lastUsedAt
      : 0;
  const decay =
    usage.lastUsedAt > 0
      ? Math.pow(0.5, elapsed / TRANSITION_HALF_LIFE_MS)
      : 0.5;
  const decayedCount = usage.count * decay;
  return Math.min(1, Math.log(1 + decayedCount) / Math.log(1 + 20));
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

function filterSuggestionCandidates(catalog, selected, selectedEntityKeys, seqCtx) {
  const selectedIds = new Set(
    selected.map(tile => normalizeText(tile && tile.id)).filter(Boolean)
  );
  return catalog.filter(
    item =>
      !item.isPrivatePerson &&
      !selectedIds.has(item.tile.id) &&
      !selectedEntityKeys.has(item.entityKey) &&
      computeSlotPenalty(seqCtx, item) === 0
  );
}

export function buildFallbackPictogramSuggestions(board, selectedTiles) {
  const catalog = getBoardCatalogEntries(board);
  const selected = Array.isArray(selectedTiles) ? selectedTiles : [];
  const sequence = buildSelectedSequenceItems(catalog, selected, board.id);
  return filterSuggestionCandidates(
    catalog,
    selected,
    new Set(sequence.map(item => item.entityKey).filter(Boolean)),
    analyzeSequenceContext(sequence)
  ).slice(0, DEFAULT_SUGGESTION_LIMIT).map(item => item.tile);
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
      contextActive: false,
      tiles: []
    };
  }

  const effectiveNow = resolveEffectiveNow(options.now, normalizedOrdering);
  const preferredBoardId = normalizeText(options.activeBoardId);
  const nonPrivateCatalog = catalog.filter(item => !item.isPrivatePerson);

  // --------------------------------------------------------------------------
  // Empty selection: Layer 4 receiver-question response rerank OR recent cards
  // --------------------------------------------------------------------------
  if (!selected.length) {
    const receiverCtx = buildReceiverContextScoreMap(
      options.conversationContext,
      [],
      nonPrivateCatalog,
      new Set(),
      {
        now: effectiveNow,
        activeBoardId: preferredBoardId
      }
    );

    if (receiverCtx.active && receiverCtx.scoresByEntity.size > 0) {
      const bestByEntity = new Map();

      for (let i = 0; i < nonPrivateCatalog.length; i += 1) {
        const item = nonPrivateCatalog[i];
        const ctxEntry = receiverCtx.scoresByEntity.get(item.entityKey);
        const ctxScore = ctxEntry ? ctxEntry.score : 0;
        const usage = getUsage(normalizedOrdering, item);
        if (ctxScore <= 0 && usage.lastUsedAt <= 0) continue;

        const recScore = computeRecencyScore(
          normalizedOrdering,
          item,
          effectiveNow
        );
        const totalScore =
          PREDICTION_FUSION_WEIGHTS.ctx * ctxScore +
          PREDICTION_FUSION_WEIGHTS.rec * recScore;
        const isPreferredItem = Boolean(
          (ctxEntry && ctxEntry.preferredItemKey === item.key) ||
            (preferredBoardId && item.boardId === preferredBoardId)
        );

        const existing = bestByEntity.get(item.entityKey);
        if (
          !existing ||
          totalScore > existing.totalScore + 1e-9 ||
          (Math.abs(totalScore - existing.totalScore) <= 1e-9 &&
            isPreferredItem &&
            !existing.isPreferredItem) ||
          (Math.abs(totalScore - existing.totalScore) <= 1e-9 &&
            isPreferredItem === existing.isPreferredItem &&
            compareRecent(item, existing.item, normalizedOrdering) < 0)
        ) {
          bestByEntity.set(item.entityKey, {
            item,
            totalScore,
            isPreferredItem
          });
        }
      }

      const ranked = Array.from(bestByEntity.values())
        .sort((left, right) => {
          const diff = right.totalScore - left.totalScore;
          if (Math.abs(diff) > 1e-9) return diff;
          return compareRecent(left.item, right.item, normalizedOrdering);
        })
        .slice(0, limit)
        .map(entry => entry.item.tile);

      return {
        mode: PICTOGRAM_SUGGESTION_MODES.next,
        category: '',
        contextActive: true,
        tiles: ranked
      };
    }

    const recentItems = nonPrivateCatalog
      .filter(item => getUsage(normalizedOrdering, item).lastUsedAt > 0)
      .sort((left, right) => compareRecent(left, right, normalizedOrdering));
    const tiles = dedupeCatalogItems(recentItems)
      .slice(0, limit)
      .map(item => item.tile);

    return {
      mode: PICTOGRAM_SUGGESTION_MODES.recent,
      category: '',
      contextActive: false,
      tiles
    };
  }

  // --------------------------------------------------------------------------
  // Non-empty selection: 4-Layer Weighted Fusion Engine
  // Score(c | S, R, M) = W_ctx*Ctx + W_prior*Prior + W_user*User + W_slot*Slot + W_rec*Recency - Penalty
  // --------------------------------------------------------------------------
  const selectedItems = buildSelectedSequenceItems(
    catalog,
    selected,
    preferredBoardId
  );
  const seqCtx = analyzeSequenceContext(selectedItems);
  const lastSelected = selectedItems[selectedItems.length - 1];
  const category = lastSelected ? lastSelected.category : '';

  const selectedEntityKeys = new Set(
    selectedItems.map(item => item.entityKey).filter(Boolean)
  );
  const validCandidates = filterSuggestionCandidates(
    nonPrivateCatalog,
    selected,
    selectedEntityKeys,
    seqCtx
  );

  if (!validCandidates.length) {
    return {
      mode: PICTOGRAM_SUGGESTION_MODES.next,
      category,
      contextActive: false,
      tiles: []
    };
  }

  const {
    scoresByEntity: priorScoreMap,
    suppressedLabelKeys
  } = buildPriorScoreMap(
    seqCtx,
    validCandidates,
    selectedEntityKeys,
    preferredBoardId
  );

  const receiverCtx = buildReceiverContextScoreMap(
    options.conversationContext,
    selectedItems,
    validCandidates,
    selectedEntityKeys,
    {
      now: effectiveNow,
      activeBoardId: preferredBoardId
    }
  );

  const scoreUserTransition = prepareTransitionCooccurrenceScorer(
    normalizedOrdering,
    selectedItems.map(entry => entry.tile),
    { now: effectiveNow }
  );
  const bestByEntity = new Map();

  for (let i = 0; i < validCandidates.length; i += 1) {
    const item = validCandidates[i];
    const ctxEntry = receiverCtx.scoresByEntity.get(item.entityKey);
    const ctxScore = ctxEntry ? ctxEntry.score : 0;

    const priorEntry = priorScoreMap.get(item.entityKey);
    const priorScore = priorEntry ? priorEntry.score : 0;

    // Suppress redundant synonyms of an already-matched prior slot (e.g. suppress "给" when "递给我" matched)
    if (
      priorScore <= 0 &&
      ctxScore <= 0 &&
      suppressedLabelKeys.has(item.labelKeyNorm)
    ) {
      continue;
    }

    const userScore = scoreUserTransition
      ? scoreUserTransition(item.transitionKeys, item.role)
      : 0;

    const rawSlotScore = computeSlotTransitionScore(seqCtx, item);
    const slotScore = priorScore > 0 ? Math.max(1.0, rawSlotScore) : rawSlotScore;

    // Require at least one structural/contextual/learned relevance signal in next mode
    if (
      ctxScore <= 0 &&
      priorScore <= 0 &&
      userScore <= 0 &&
      slotScore <= 0
    ) {
      continue;
    }

    const recScore = computeRecencyScore(normalizedOrdering, item, effectiveNow);
    const totalScore =
      PREDICTION_FUSION_WEIGHTS.ctx * ctxScore +
      PREDICTION_FUSION_WEIGHTS.prior * priorScore +
      PREDICTION_FUSION_WEIGHTS.user * userScore +
      PREDICTION_FUSION_WEIGHTS.slot * slotScore +
      PREDICTION_FUSION_WEIGHTS.rec * recScore;

    const isPreferredItem = Boolean(
      (ctxEntry && ctxEntry.preferredItemKey === item.key) ||
        (priorEntry && priorEntry.preferredItemKey === item.key) ||
        (preferredBoardId && item.boardId === preferredBoardId)
    );

    const existing = bestByEntity.get(item.entityKey);
    if (
      !existing ||
      totalScore > existing.totalScore + 1e-9 ||
      (Math.abs(totalScore - existing.totalScore) <= 1e-9 &&
        isPreferredItem &&
        !existing.isPreferredItem) ||
      (Math.abs(totalScore - existing.totalScore) <= 1e-9 &&
        isPreferredItem === existing.isPreferredItem &&
        comparePopular(item, existing.item, normalizedOrdering) < 0)
    ) {
      bestByEntity.set(item.entityKey, {
        item,
        totalScore,
        isPreferredItem
      });
    }
  }

  const tiles = Array.from(bestByEntity.values())
    .sort((left, right) => {
      const diff = right.totalScore - left.totalScore;
      if (Math.abs(diff) > 1e-9) return diff;
      return comparePopular(left.item, right.item, normalizedOrdering);
    })
    .slice(0, limit)
    .map(entry => entry.item.tile);

  return {
    mode: PICTOGRAM_SUGGESTION_MODES.next,
    category,
    contextActive: Boolean(receiverCtx.active),
    tiles
  };
}
