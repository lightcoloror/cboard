import { DEVICE_PRIVATE_PICTOGRAM_PROVIDER } from './pictogramAttribution';
import {
  PREDICTION_ROLES,
  inferPictogramRole,
  isAffirmativeConflictTile,
  isNegationTile
} from './predictionSlots';

export const PICTOGRAM_ORDERING_SCHEMA_VERSION = 2;
export const DEFAULT_PICTOGRAM_SORT_MODE = 'manual';
export const PICTOGRAM_SORT_MODES = Object.freeze([
  DEFAULT_PICTOGRAM_SORT_MODE,
  'popularity'
]);

export const MAX_TRANSITION_BIGRAMS = 400;
export const MAX_TRANSITION_TRIGRAMS = 200;
export const TRANSITION_HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000;

const MAX_BOARD_COUNT = 200;
const MAX_TILE_COUNT = 5000;
const MAX_TRANSITION_KEY_LENGTH = 240;
const TRANSITION_KEY_PATTERN = /^(pos|neg):([^\s]+)->([^\s]+)$/;

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizeKey(value) {
  return normalizeText(value).toLowerCase();
}

function normalizeTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp > 0
    ? Math.floor(timestamp)
    : 0;
}

function normalizeUsageCount(value) {
  const count = Number(value);
  return Number.isFinite(count) && count > 0
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.floor(count))
    : 0;
}

function normalizeIdList(value, limit = MAX_TILE_COUNT) {
  const seen = new Set();
  return (Array.isArray(value) ? value : [])
    .map(normalizeText)
    .filter(id => {
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, limit);
}

function isNavigationTile(tile) {
  return Boolean(normalizeText(tile && (tile.loadBoardId || tile.loadBoard)));
}

export function isPersonalPersonPictogramTile(tile) {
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

export function getTransitionEntityKey(tile, boardId = '') {
  if (!tile || typeof tile !== 'object') return '';
  if (isPersonalPersonPictogramTile(tile)) return '';

  const conceptId = normalizeText(
    tile.semanticRecord && tile.semanticRecord.conceptId
  );
  if (conceptId) return `concept:${normalizeKey(conceptId)}`;

  const keyPath = normalizeKey(tile.keyPath || tile.labelKey);
  if (keyPath) return `key:${keyPath}`;

  const label = normalizeKey(tile.label);
  if (label) return `label:${label}`;

  const tileId = normalizeText(tile.id);
  const resolvedBoardId = normalizeText(boardId || tile.boardId);
  if (tileId) {
    return resolvedBoardId
      ? `tile:${resolvedBoardId}:${tileId}`
      : `tile:${tileId}`;
  }
  return '';
}

function getTransitionCandidateKeys(tile, boardId = '') {
  const keys = [];
  const primary = getTransitionEntityKey(tile, boardId);
  if (primary) keys.push(primary);
  const label = normalizeKey(tile && tile.label);
  if (label) {
    const labelKey = `label:${label}`;
    if (!keys.includes(labelKey)) keys.push(labelKey);
  }
  return keys;
}

function isSafeTransitionKey(rawKey) {
  const key = normalizeText(rawKey);
  if (
    !key ||
    key.length > MAX_TRANSITION_KEY_LENGTH ||
    key === '__proto__' ||
    key === 'constructor' ||
    key === 'prototype'
  ) {
    return false;
  }
  const match = TRANSITION_KEY_PATTERN.exec(key);
  if (!match) return false;
  const [, , lhs, rhs] = match;
  if (
    lhs.includes('person:') ||
    lhs.includes('person-tile:') ||
    rhs.includes('person:') ||
    rhs.includes('person-tile:')
  ) {
    return false;
  }
  return true;
}

function computeDecayedCount(record, referenceNow) {
  const count = normalizeUsageCount(record && record.count);
  if (!count) return 0;
  const lastUsedAt = normalizeTimestamp(record && record.lastUsedAt);
  if (!lastUsedAt || !referenceNow || referenceNow <= lastUsedAt) {
    return count;
  }
  const elapsed = Math.max(0, referenceNow - lastUsedAt);
  return count * Math.pow(0.5, elapsed / TRANSITION_HALF_LIFE_MS);
}

function normalizeTransitionMap(rawMap, maxEntries, referenceNow = 0) {
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) {
    return {};
  }
  const entries = [];
  Object.keys(rawMap).forEach(rawKey => {
    const key = normalizeText(rawKey);
    if (!isSafeTransitionKey(key)) return;
    const record = rawMap[rawKey];
    const count = normalizeUsageCount(record && record.count);
    if (!count) return;
    const lastUsedAt = normalizeTimestamp(record && record.lastUsedAt);
    entries.push([key, { count, lastUsedAt }]);
  });

  if (entries.length > maxEntries) {
    const effectiveNow =
      referenceNow ||
      entries.reduce((maxTs, [, rec]) => Math.max(maxTs, rec.lastUsedAt), 0);
    entries.sort((left, right) => {
      const scoreDiff =
        computeDecayedCount(right[1], effectiveNow) -
        computeDecayedCount(left[1], effectiveNow);
      if (Math.abs(scoreDiff) > 1e-9) return scoreDiff;
      return (
        right[1].lastUsedAt - left[1].lastUsedAt ||
        right[1].count - left[1].count ||
        left[0].localeCompare(right[0])
      );
    });
    entries.length = maxEntries;
  }

  const out = {};
  entries.forEach(([key, value]) => {
    out[key] = value;
  });
  return out;
}

function normalizeBoardTileIds(tiles, savedOrder) {
  const sourceTiles = Array.isArray(tiles) ? tiles : [];
  const sourceIds = normalizeIdList(sourceTiles.map(tile => tile && tile.id));
  const availableIds = new Set(sourceIds);
  const orderedIds = normalizeIdList(savedOrder).filter(id =>
    availableIds.has(id)
  );
  const seen = new Set(orderedIds);

  sourceIds.forEach(id => {
    if (!seen.has(id)) {
      seen.add(id);
      orderedIds.push(id);
    }
  });

  return orderedIds;
}

export function getPictogramTileKey(boardId, tileId) {
  const normalizedBoardId = normalizeText(boardId);
  const normalizedTileId = normalizeText(tileId);
  return normalizedBoardId && normalizedTileId
    ? `${normalizedBoardId}:${normalizedTileId}`
    : '';
}

export function normalizePictogramSortMode(value) {
  return PICTOGRAM_SORT_MODES.includes(value)
    ? value
    : DEFAULT_PICTOGRAM_SORT_MODE;
}

export function normalizePictogramOrderingState(value) {
  const input = value && typeof value === 'object' ? value : {};
  const rawOrders =
    input.manualOrderByBoard && typeof input.manualOrderByBoard === 'object'
      ? input.manualOrderByBoard
      : {};
  const rawUsage =
    input.usageByTileKey && typeof input.usageByTileKey === 'object'
      ? input.usageByTileKey
      : {};
  const rawTransitions =
    input.transitions && typeof input.transitions === 'object'
      ? input.transitions
      : {};
  const manualOrderByBoard = {};
  const usageByTileKey = {};

  Object.keys(rawOrders)
    .slice(0, MAX_BOARD_COUNT)
    .forEach(rawBoardId => {
      const boardId = normalizeText(rawBoardId);
      const tileIds = normalizeIdList(rawOrders[rawBoardId]);
      if (boardId && tileIds.length) manualOrderByBoard[boardId] = tileIds;
    });

  Object.keys(rawUsage)
    .slice(0, MAX_TILE_COUNT)
    .forEach(rawKey => {
      const key = normalizeText(rawKey);
      const record = rawUsage[rawKey];
      const count = normalizeUsageCount(record && record.count);
      if (!key || !count) return;
      usageByTileKey[key] = {
        count,
        lastUsedAt: normalizeTimestamp(record && record.lastUsedAt)
      };
    });

  return {
    schemaVersion: PICTOGRAM_ORDERING_SCHEMA_VERSION,
    manualOrderByBoard,
    usageByTileKey,
    transitions: {
      bigrams: normalizeTransitionMap(
        rawTransitions.bigrams,
        MAX_TRANSITION_BIGRAMS
      ),
      trigrams: normalizeTransitionMap(
        rawTransitions.trigrams,
        MAX_TRANSITION_TRIGRAMS
      )
    }
  };
}

export function getManualPictogramOrder(tiles, state, boardId) {
  const normalized = normalizePictogramOrderingState(state);
  return normalizeBoardTileIds(
    tiles,
    normalized.manualOrderByBoard[normalizeText(boardId)]
  );
}

export function getPictogramUsageCount(state, boardId, tileId) {
  const key = getPictogramTileKey(boardId, tileId);
  const normalized = normalizePictogramOrderingState(state);
  return key && normalized.usageByTileKey[key]
    ? normalized.usageByTileKey[key].count
    : 0;
}

export function sortPictogramsForDisplay(tiles, mode, state, boardId) {
  const sourceTiles = Array.isArray(tiles) ? tiles : [];
  const normalizedState = normalizePictogramOrderingState(state);
  const normalizedBoardId = normalizeText(boardId);
  const tilesById = new Map(
    sourceTiles
      .filter(tile => tile && normalizeText(tile.id))
      .map(tile => [normalizeText(tile.id), tile])
  );
  const manualIds = normalizeBoardTileIds(
    sourceTiles,
    normalizedState.manualOrderByBoard[normalizedBoardId]
  );
  const manualTiles = manualIds.map(id => tilesById.get(id)).filter(Boolean);

  if (normalizePictogramSortMode(mode) === 'manual') return manualTiles;

  const manualIndex = new Map(manualIds.map((id, index) => [id, index]));
  const usageCount = tileId => {
    const key = getPictogramTileKey(normalizedBoardId, tileId);
    const record = key && normalizedState.usageByTileKey[key];
    return record ? record.count : 0;
  };
  const popularTiles = manualTiles
    .filter(tile => !isNavigationTile(tile))
    .sort((left, right) => {
      const usageDifference = usageCount(right.id) - usageCount(left.id);
      if (usageDifference) return usageDifference;
      return manualIndex.get(left.id) - manualIndex.get(right.id);
    });
  let popularIndex = 0;

  return manualTiles.map(tile =>
    isNavigationTile(tile) ? tile : popularTiles[popularIndex++]
  );
}

export function movePictogramManualOrder(
  tiles,
  state,
  boardId,
  tileId,
  direction
) {
  const normalized = normalizePictogramOrderingState(state);
  const normalizedBoardId = normalizeText(boardId);
  const normalizedTileId = normalizeText(tileId);
  if (
    !normalizedBoardId ||
    !normalizedTileId ||
    (direction !== 'up' && direction !== 'down')
  ) {
    return normalized;
  }

  const sourceTiles = Array.isArray(tiles) ? tiles : [];
  const tilesById = new Map(
    sourceTiles
      .filter(tile => tile && normalizeText(tile.id))
      .map(tile => [normalizeText(tile.id), tile])
  );
  const order = normalizeBoardTileIds(
    sourceTiles,
    normalized.manualOrderByBoard[normalizedBoardId]
  );
  const movableIds = order.filter(id => !isNavigationTile(tilesById.get(id)));
  const movableIndex = movableIds.indexOf(normalizedTileId);
  const targetIndex = direction === 'up' ? movableIndex - 1 : movableIndex + 1;

  if (movableIndex < 0 || targetIndex < 0 || targetIndex >= movableIds.length) {
    return normalized;
  }

  const nextOrder = [...order];
  const currentPosition = nextOrder.indexOf(movableIds[movableIndex]);
  const targetPosition = nextOrder.indexOf(movableIds[targetIndex]);
  [nextOrder[currentPosition], nextOrder[targetPosition]] = [
    nextOrder[targetPosition],
    nextOrder[currentPosition]
  ];

  return {
    ...normalized,
    manualOrderByBoard: {
      ...normalized.manualOrderByBoard,
      [normalizedBoardId]: nextOrder
    }
  };
}

export function recordPictogramUsage(state, boardId, tileId, now = Date.now()) {
  const normalized = normalizePictogramOrderingState(state);
  const key = getPictogramTileKey(boardId, tileId);
  if (!key) return normalized;
  const previous = normalized.usageByTileKey[key];

  return {
    ...normalized,
    usageByTileKey: {
      ...normalized.usageByTileKey,
      [key]: {
        count: Math.min(
          Number.MAX_SAFE_INTEGER,
          (previous ? previous.count : 0) + 1
        ),
        lastUsedAt: normalizeTimestamp(now)
      }
    }
  };
}

export function revertPictogramUsage(state, boardId, tileId) {
  const normalized = normalizePictogramOrderingState(state);
  const key = getPictogramTileKey(boardId, tileId);
  if (!key || !normalized.usageByTileKey[key]) return normalized;
  const previous = normalized.usageByTileKey[key];
  const nextUsageByTileKey = { ...normalized.usageByTileKey };

  if (previous.count <= 1) {
    delete nextUsageByTileKey[key];
  } else {
    nextUsageByTileKey[key] = {
      ...previous,
      count: previous.count - 1
    };
  }

  return {
    ...normalized,
    usageByTileKey: nextUsageByTileKey
  };
}

// Layer 3: Commit-only personal co-occurrence learning with negation polarity
// isolation ("pos:" vs "neg:"), privacy filtering, and bounded eviction.
export function recordConfirmedSequence(state, tiles, now = Date.now()) {
  const normalized = normalizePictogramOrderingState(state);
  if (!Array.isArray(tiles) || tiles.length < 2) {
    return normalized;
  }

  const timestamp = normalizeTimestamp(now) || Date.now();
  const validEntries = tiles
    .filter(
      tile =>
        tile &&
        typeof tile === 'object' &&
        !isNavigationTile(tile) &&
        !(tile.type === 'live' && !normalizeText(tile.label))
    )
    .map(tile => ({
      tile,
      isPrivatePerson: isPersonalPersonPictogramTile(tile),
      entityKey: getTransitionEntityKey(tile, tile.boardId),
      role: inferPictogramRole(tile, tile.boardId),
      isNegation: isNegationTile(tile, tile.boardId),
      isAffirmativeConflict: isAffirmativeConflictTile(tile, tile.boardId)
    }));

  if (validEntries.length < 2) {
    return normalized;
  }

  const nextBigrams = { ...normalized.transitions.bigrams };
  const nextTrigrams = { ...normalized.transitions.trigrams };
  let changed = false;

  let prefixHasNegation = validEntries[0].isNegation;
  let prefixHasModal = validEntries[0].role === PREDICTION_ROLES.modal;

  for (let i = 1; i < validEntries.length; i += 1) {
    const prev = validEntries[i - 1];
    const curr = validEntries[i];
    const polarity = prefixHasNegation ? 'neg' : 'pos';

    const skipForPrivacy =
      prev.isPrivatePerson ||
      curr.isPrivatePerson ||
      !prev.entityKey ||
      !curr.entityKey;
    const skipSelfLoop = prev.entityKey === curr.entityKey;
    const skipContradiction =
      (prefixHasNegation && curr.isAffirmativeConflict) ||
      (!prefixHasNegation &&
        prefixHasModal &&
        (curr.isNegation || curr.role === PREDICTION_ROLES.subject));

    if (!skipForPrivacy && !skipSelfLoop && !skipContradiction) {
      const bigramKey = `${polarity}:${prev.entityKey}->${curr.entityKey}`;
      const existingBigram = nextBigrams[bigramKey];
      nextBigrams[bigramKey] = {
        count: Math.min(
          Number.MAX_SAFE_INTEGER,
          (existingBigram ? existingBigram.count : 0) + 1
        ),
        lastUsedAt: timestamp
      };
      changed = true;

      if (i >= 2) {
        const prev2 = validEntries[i - 2];
        if (
          !prev2.isPrivatePerson &&
          prev2.entityKey &&
          prev2.entityKey !== prev.entityKey
        ) {
          const trigramKey = `${polarity}:${prev2.entityKey}|${prev.entityKey}->${curr.entityKey}`;
          const existingTrigram = nextTrigrams[trigramKey];
          nextTrigrams[trigramKey] = {
            count: Math.min(
              Number.MAX_SAFE_INTEGER,
              (existingTrigram ? existingTrigram.count : 0) + 1
            ),
            lastUsedAt: timestamp
          };
        }
      }
    }

    if (curr.isNegation) prefixHasNegation = true;
    if (curr.role === PREDICTION_ROLES.modal) prefixHasModal = true;
  }

  if (!changed) return normalized;

  return {
    ...normalized,
    transitions: {
      bigrams: normalizeTransitionMap(
        nextBigrams,
        MAX_TRANSITION_BIGRAMS,
        timestamp
      ),
      trigrams: normalizeTransitionMap(
        nextTrigrams,
        MAX_TRANSITION_TRIGRAMS,
        timestamp
      )
    }
  };
}

function scoreTransitionRecord(record, referenceNow) {
  if (!record || !record.count) return 0;
  const decayed = computeDecayedCount(record, referenceNow);
  if (decayed <= 0) return 0;
  const capped = Math.min(1, Math.log(1 + decayed) / Math.log(1 + 10));
  // Cold-start guard: single occurrence is halved to resist isolated noise
  return record.count < 2 ? capped * 0.5 : capped;
}

export function getTransitionCooccurrenceScore(
  state,
  selectedTiles,
  candidateTile,
  options = {}
) {
  const transitions = state && state.transitions;
  if (!transitions || !Array.isArray(selectedTiles) || !selectedTiles.length) {
    return 0;
  }
  if (!candidateTile || isPersonalPersonPictogramTile(candidateTile)) {
    return 0;
  }

  const candKeys = getTransitionCandidateKeys(
    candidateTile,
    options.boardId || candidateTile.boardId
  );
  if (!candKeys.length) return 0;

  const hasNegation = selectedTiles.some(t => isNegationTile(t, t && t.boardId));
  const polarity = hasNegation ? 'neg' : 'pos';
  const referenceNow = normalizeTimestamp(options.now);

  const lastTile = selectedTiles[selectedTiles.length - 1];
  const prev1Keys = getTransitionCandidateKeys(
    lastTile,
    lastTile && lastTile.boardId
  );
  if (!prev1Keys.length) return 0;

  let bestBigram = 0;
  const bigrams = transitions.bigrams || {};
  for (let i = 0; i < prev1Keys.length; i += 1) {
    for (let j = 0; j < candKeys.length; j += 1) {
      const rec = bigrams[`${polarity}:${prev1Keys[i]}->${candKeys[j]}`];
      if (rec) {
        const s = scoreTransitionRecord(rec, referenceNow);
        if (s > bestBigram) bestBigram = s;
      }
    }
  }

  if (selectedTiles.length < 2) {
    return bestBigram;
  }

  let bestTrigram = 0;
  const prev2Tile = selectedTiles[selectedTiles.length - 2];
  const prev2Keys = getTransitionCandidateKeys(
    prev2Tile,
    prev2Tile && prev2Tile.boardId
  );
  const trigrams = transitions.trigrams || {};
  for (let p2 = 0; p2 < prev2Keys.length; p2 += 1) {
    for (let p1 = 0; p1 < prev1Keys.length; p1 += 1) {
      for (let c = 0; c < candKeys.length; c += 1) {
        const rec =
          trigrams[
            `${polarity}:${prev2Keys[p2]}|${prev1Keys[p1]}->${candKeys[c]}`
          ];
        if (rec) {
          const s = scoreTransitionRecord(rec, referenceNow);
          if (s > bestTrigram) bestTrigram = s;
        }
      }
    }
  }

  if (bestTrigram > 0 && bestBigram > 0) {
    return Math.min(1, Math.max(bestTrigram, 0.7 * bestTrigram + 0.45 * bestBigram));
  }
  if (bestTrigram > 0) return bestTrigram;
  return bestBigram * 0.85;
}

export function createDisplayOrderingSnapshot(state) {
  return normalizePictogramOrderingState(state);
}

export function shouldRefreshDisplayOrdering({
  prevOutputLength = 0,
  nextOutputLength = 0,
  prevSortMode,
  nextSortMode,
  roundLocked = false
} = {}) {
  if (prevSortMode !== nextSortMode) return true;
  if (prevOutputLength > 0 && nextOutputLength === 0) return true;
  return !roundLocked && nextOutputLength === 0;
}
