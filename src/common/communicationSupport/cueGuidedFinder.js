import cuePilotIndex from './cuePilotIndex.json';
import { buildCommunicationTileCatalog } from './symbolMatching';
import { getCommunicationTileMetadata } from './tileMetadata';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution,
  normalizePublicPictogramAttribution
} from './pictogramAttribution';
import { isPrivatePerson } from './personalPeople';

export const CUE_STEPS = Object.freeze(['location', 'purpose', 'related']);
export const MAX_CUE_OPTIONS_PER_SCREEN = 6;
export const MAX_CANDIDATES_PER_GROUP = 4;
export const MAX_DIFFERENCE_HINT_LENGTH = 12;

export const CUE_STEP_LABELS = Object.freeze({
  location: '地点',
  purpose: '用途',
  related: '相关物'
});

export const CUE_STEP_QUESTIONS = Object.freeze({
  location: '一般在哪个地方用？',
  purpose: '主要是用来做什么的？',
  related: '旁边经常有什么？'
});

const SIMILAR_PAIR_HINTS = Object.freeze({
  'tuyujia-builtin-liquid-soap': '按压瓶装液体皂',
  'SywVBAcTQ5tW': '手拿的固体皂块',
  'SJSB4Rqp75Fb': '带把手的马克杯',
  'rJEBNRq6QctW': '透明无把玻璃杯',
  'r1mpNRqaX5YZ': '瓶装或通用药品',
  'HyDTN05pX9KW': '颗粒状固体药片',
  'SJgvNRcpQ9KZ': '按按键换台调音',
  'B13UECcaXct-': '打电话发消息',
  'ryaNSAq675YW': '盒装抽出来擦拭',
  'rJVrBC96m9Kb': '成卷上厕所专用'
});

const PRIORITY_CUE_OPTIONS = Object.freeze({
  purpose: Object.freeze([
    '吃药与照护',
    '出门随身',
    '洗漱与清洁',
    '喝水与吃饭',
    '穿戴与保暖',
    '休息与照明',
    '看电视与通讯'
  ])
});

const ALWAYS_PRIVATE_IMAGE_URI_PATTERN = /^(?:device-private|synthetic-private):/i;
const UNATTRIBUTED_PRIVATE_IMAGE_URI_PATTERN = /^(?:data:|blob:|file:|wxfile:)/i;

const EMPTY_FILTERS = Object.freeze({
  location: null,
  purpose: null,
  related: null
});

function normalizeToken(value) {
  return String(value || '')
    .trim()
    .toLocaleLowerCase();
}

function cleanText(value) {
  return String(value || '').trim();
}

function truncateHint(value, maxLength = MAX_DIFFERENCE_HINT_LENGTH) {
  const text = cleanText(value);
  if (!text) return '';
  return Array.from(text).slice(0, maxLength).join('');
}

function parseList(value) {
  if (Array.isArray(value)) {
    return value.map(cleanText).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,，\n、;；]/)
      .map(cleanText)
      .filter(Boolean);
  }
  return [];
}

function uniqueNormalized(values) {
  const seen = new Set();
  const result = [];
  (values || []).forEach(raw => {
    const label = cleanText(raw);
    const key = normalizeToken(label);
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push(label);
  });
  return result;
}

function hasDevicePrivateScope(target) {
  return Boolean(
    target &&
      typeof target === 'object' &&
      normalizeToken(target.scope) === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  );
}

function hasDevicePrivateDeclaredProvider(target) {
  if (!target || typeof target !== 'object') return false;
  if (
    normalizeToken(target.pictogramProvider) ===
    DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    return true;
  }
  return ['pictogramAttribution', 'attribution', 'source'].some(key => {
    const value = target[key];
    return Boolean(
      value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        normalizeToken(value.provider) === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
    );
  });
}

function isPrivateImageUri(uri, hasPublicAttribution) {
  const cleaned = cleanText(uri);
  if (!cleaned) return false;
  if (ALWAYS_PRIVATE_IMAGE_URI_PATTERN.test(cleaned)) return true;
  if (UNATTRIBUTED_PRIVATE_IMAGE_URI_PATTERN.test(cleaned)) {
    return !hasPublicAttribution;
  }
  return false;
}

export function isPrivateCueCandidate(item) {
  if (!item || typeof item !== 'object') return true;
  if (item.semanticDomain === 'people') return true;
  if (item.personalReference) return true;
  if (item.tile && item.tile.personId) return true;
  if (isPrivatePerson(item)) return true;
  if (hasDevicePrivateScope(item) || hasDevicePrivateScope(item.tile)) {
    return true;
  }
  if (
    hasDevicePrivateDeclaredProvider(item) ||
    hasDevicePrivateDeclaredProvider(item.tile)
  ) {
    return true;
  }
  const attribution = getPictogramAttribution(item);
  if (attribution && attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER) {
    return true;
  }
  const tileAttribution = item.tile ? getPictogramAttribution(item.tile) : null;
  if (
    tileAttribution &&
    tileAttribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    return true;
  }
  const hasPublicAttribution = Boolean(
    normalizePublicPictogramAttribution(attribution) ||
      normalizePublicPictogramAttribution(tileAttribution)
  );
  if (
    isPrivateImageUri(item.image, hasPublicAttribution) ||
    isPrivateImageUri(item.tile && item.tile.image, hasPublicAttribution)
  ) {
    return true;
  }
  return false;
}

function getMetadataCues(tile) {
  if (!tile || typeof tile !== 'object') {
    return { related: [], category: [], synonyms: [], excludeTokens: [] };
  }
  const metadata = getCommunicationTileMetadata(tile);
  return {
    related: parseList(metadata.relatedTerms),
    category: parseList(metadata.category),
    synonyms: parseList(metadata.synonyms),
    excludeTokens: parseList(metadata.excludeTokens).map(normalizeToken)
  };
}

function buildCueIndexMap(pilotIndex) {
  const map = new Map();
  const source = pilotIndex && Array.isArray(pilotIndex.items) ? pilotIndex.items : [];
  source.forEach(entry => {
    if (!entry || !entry.tileId) return;
    map.set(entry.tileId, entry);
  });
  return map;
}

function normalizeCandidateItem(item, pilotEntry) {
  const tile = item.tile || {};
  const meta = getMetadataCues(tile);
  const existingExclude = Array.isArray(item.excludeTokens)
    ? item.excludeTokens.map(normalizeToken).filter(Boolean)
    : [];
  const excludeTokenSet = new Set([...existingExclude, ...meta.excludeTokens]);

  const rawLocations = pilotEntry ? parseList(pilotEntry.locations) : [];
  const rawPurposes = [
    ...(pilotEntry ? parseList(pilotEntry.purposes) : []),
    ...meta.category
  ];
  const rawRelated = [
    ...(pilotEntry ? parseList(pilotEntry.related) : []),
    ...meta.related,
    ...meta.synonyms
  ];

  const filterExcluded = values =>
    uniqueNormalized(values).filter(
      term => !excludeTokenSet.has(normalizeToken(term))
    );

  const locations = filterExcluded(rawLocations);
  const purposes = filterExcluded(rawPurposes);
  const related = filterExcluded(rawRelated);
  const cues = { location: locations, purpose: purposes, related };
  const hasCues = locations.length > 0 || purposes.length > 0 || related.length > 0;
  const differenceHint = truncateHint(
    (pilotEntry && pilotEntry.differenceHint) ||
      SIMILAR_PAIR_HINTS[item.id] ||
      item.differenceHint ||
      ''
  );

  return {
    id: item.id,
    displayLabel: item.displayLabel || tile.label || '',
    boardId: item.boardId || '',
    boardName: item.boardName || '',
    semanticDomain: item.semanticDomain || null,
    tile: item.tile,
    imageHint: (pilotEntry && pilotEntry.imageHint) || '',
    cues,
    locations,
    purposes,
    related,
    excludeTokens: Array.from(excludeTokenSet),
    hasCues,
    differenceHint
  };
}

export function buildCueGuidedCatalog(
  boards,
  intl,
  pilotIndex = cuePilotIndex
) {
  const baseCatalog = buildCommunicationTileCatalog(boards || [], intl);
  const indexMap = buildCueIndexMap(pilotIndex);
  return baseCatalog
    .filter(item => !isPrivateCueCandidate(item))
    .map(item => normalizeCandidateItem(item, indexMap.get(item.id)));
}

export function sanitizeCueCatalog(catalog, pilotIndex = cuePilotIndex) {
  const indexMap = buildCueIndexMap(pilotIndex);
  return (catalog || [])
    .filter(item => !isPrivateCueCandidate(item))
    .map(item => {
      if (item && item.cues && Array.isArray(item.cues.location)) {
        const excludeSet = new Set(
          (item.excludeTokens || []).map(normalizeToken).filter(Boolean)
        );
        const entry = indexMap.get(item.id);
        const location = uniqueNormalized([
          ...item.cues.location,
          ...(entry ? parseList(entry.locations) : [])
        ]).filter(t => !excludeSet.has(normalizeToken(t)));
        const purpose = uniqueNormalized([
          ...item.cues.purpose,
          ...(entry ? parseList(entry.purposes) : [])
        ]).filter(t => !excludeSet.has(normalizeToken(t)));
        const related = uniqueNormalized([
          ...item.cues.related,
          ...(entry ? parseList(entry.related) : [])
        ]).filter(t => !excludeSet.has(normalizeToken(t)));
        return {
          ...item,
          cues: { location, purpose, related },
          locations: location,
          purposes: purpose,
          related,
          hasCues: location.length > 0 || purpose.length > 0 || related.length > 0,
          differenceHint: truncateHint(
            item.differenceHint ||
              (entry && entry.differenceHint) ||
              SIMILAR_PAIR_HINTS[item.id] ||
              ''
          )
        };
      }
      return normalizeCandidateItem(item, indexMap.get(item.id));
    });
}

function getValuesForDimension(candidate, dimension) {
  if (!candidate || !candidate.cues) return [];
  const list = candidate.cues[dimension];
  return Array.isArray(list) ? list : [];
}

export function filterCandidatesByCues(
  catalog,
  filters = EMPTY_FILTERS,
  rejectedTileIds = []
) {
  const rejectedSet = new Set(rejectedTileIds || []);
  const activeFilters = CUE_STEPS.map(dim => [
    dim,
    normalizeToken(filters && filters[dim])
  ]).filter(([, value]) => Boolean(value));

  return (catalog || []).filter(item => {
    if (!item || !item.id || rejectedSet.has(item.id)) return false;
    if (isPrivateCueCandidate(item)) return false;
    if (!activeFilters.length) {
      return Boolean(item.hasCues);
    }
    const excludeSet = new Set(
      (item.excludeTokens || []).map(normalizeToken).filter(Boolean)
    );
    return activeFilters.every(([dim, target]) => {
      if (excludeSet.has(target)) return false;
      const values = getValuesForDimension(item, dim);
      if (!values.length) return false;
      return values.some(value => normalizeToken(value) === target);
    });
  });
}

function getSortedCueOptions(candidatePool, dimension) {
  if (!CUE_STEPS.includes(dimension)) return [];
  const counts = new Map();
  (candidatePool || []).forEach(item => {
    if (!item || isPrivateCueCandidate(item)) return;
    const values = getValuesForDimension(item, dimension);
    if (!values.length) return;
    const seenForItem = new Set();
    values.forEach(value => {
      const label = cleanText(value);
      const key = normalizeToken(label);
      if (!key || seenForItem.has(key)) return;
      seenForItem.add(key);
      const current = counts.get(key);
      if (current) {
        current.count += 1;
      } else {
        counts.set(key, { value: label, count: 1 });
      }
    });
  });
  const priorityList = PRIORITY_CUE_OPTIONS[dimension] || [];
  const getPriorityRank = label => {
    const target = normalizeToken(label);
    const index = priorityList.findIndex(
      entry => normalizeToken(entry) === target
    );
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return Array.from(counts.values())
    .filter(option => option.count > 0)
    .sort((a, b) => {
      const rankDiff = getPriorityRank(a.value) - getPriorityRank(b.value);
      if (rankDiff !== 0) return rankDiff;
      if (b.count !== a.count) return b.count - a.count;
      return a.value.localeCompare(b.value, 'zh-CN');
    });
}

export function getCueOptionsForStep(
  candidatePool,
  dimension,
  { maxOptions = MAX_CUE_OPTIONS_PER_SCREEN, offset = 0 } = {}
) {
  const sorted = getSortedCueOptions(candidatePool, dimension);
  const safeMax = Math.max(0, maxOptions);
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);
  return sorted.slice(safeOffset, safeOffset + safeMax);
}

export function getCueOptionPage(
  candidatePool,
  dimension,
  { page = 0, maxOptions = MAX_CUE_OPTIONS_PER_SCREEN } = {}
) {
  const allOptions = getSortedCueOptions(candidatePool, dimension);
  const safeMax = Math.max(1, maxOptions);
  const totalOptions = allOptions.length;
  const pageCount = totalOptions > 0 ? Math.ceil(totalOptions / safeMax) : 1;
  const requestedPage = Number.isFinite(page) ? Math.floor(page) : 0;
  const safePage = Math.min(Math.max(0, requestedPage), pageCount - 1);
  const start = safePage * safeMax;
  return {
    options: allOptions.slice(start, start + safeMax),
    page: safePage,
    pageCount,
    totalOptions,
    hasPrev: safePage > 0,
    hasNext: safePage + 1 < pageCount
  };
}

function buildFallbackDifferenceHint(item, group) {
  if (item.differenceHint) return truncateHint(item.differenceHint);
  const myRelated = item.related || [];
  const diffRelated = myRelated.find(term =>
    group.some(
      other =>
        other.id !== item.id &&
        !(other.related || []).some(r => normalizeToken(r) === normalizeToken(term))
    )
  );
  if (diffRelated) {
    return truncateHint(`常搭配${diffRelated}`);
  }
  const myLocations = item.locations || [];
  const diffLocation = myLocations.find(loc =>
    group.some(
      other =>
        other.id !== item.id &&
        !(other.locations || []).some(l => normalizeToken(l) === normalizeToken(loc))
    )
  );
  if (diffLocation) {
    return truncateHint(`常见于${diffLocation}`);
  }
  const myPurposes = item.purposes || [];
  if (myPurposes[0]) {
    return truncateHint(myPurposes[0]);
  }
  return truncateHint(item.boardName || '请看图核对');
}

export function buildCandidateDisplayList(
  candidatePool,
  { limit = MAX_CANDIDATES_PER_GROUP } = {}
) {
  const safePool = (candidatePool || []).filter(
    item => item && !isPrivateCueCandidate(item)
  );
  const group = safePool.slice(0, Math.max(1, limit));
  const isSimilarGroup = group.length >= 2;
  return group.map(item => ({
    ...item,
    isSimilarGroup,
    differenceHint: isSimilarGroup
      ? buildFallbackDifferenceHint(item, group)
      : truncateHint(item.differenceHint || item.related?.[0] || '')
  }));
}

function findNextStep(currentStep, filters, skippedSteps) {
  const visited = new Set([
    ...(skippedSteps || []),
    ...CUE_STEPS.filter(dim => Boolean(filters && filters[dim]))
  ]);
  const startIndex = CUE_STEPS.indexOf(currentStep);
  for (let offset = 1; offset <= CUE_STEPS.length; offset += 1) {
    const nextDim = CUE_STEPS[(Math.max(0, startIndex) + offset) % CUE_STEPS.length];
    if (!visited.has(nextDim)) {
      return nextDim;
    }
  }
  return 'candidates';
}

function snapshotHistoryEntry(state) {
  return {
    step: state.step,
    filters: { ...state.filters },
    skippedSteps: [...state.skippedSteps],
    rejectedTileIds: [...state.rejectedTileIds]
  };
}

function computePoolAndStatus(allCatalog, filters, rejectedTileIds, nextStep) {
  const candidatePool = filterCandidatesByCues(
    allCatalog,
    filters,
    rejectedTileIds
  );
  if (candidatePool.length === 0) {
    return {
      candidatePool,
      step: 'not_found',
      status: 'empty_miss',
      lastNotice: '当前图库暂时没有这张图，已保留你的原话。'
    };
  }
  return {
    candidatePool,
    step: nextStep,
    status: 'browsing',
    lastNotice:
      candidatePool.length === 1
        ? '只剩 1 张候选，请本人确认是不是它；不是可点「都不是」。'
        : ''
  };
}

export function createCueGuidedFinderState({
  catalog,
  boards,
  intl,
  pilotIndex = cuePilotIndex,
  initialStep,
  startDimension,
  originalSentence = '',
  originalItems = []
} = {}) {
  const requestedStep = startDimension || initialStep || 'location';
  const startStep = CUE_STEPS.includes(requestedStep)
    ? requestedStep
    : 'location';
  const allCatalog = Array.isArray(catalog)
    ? sanitizeCueCatalog(catalog, pilotIndex)
    : buildCueGuidedCatalog(boards || [], intl, pilotIndex);
  const filters = { ...EMPTY_FILTERS };
  const candidatePool = filterCandidatesByCues(allCatalog, filters, []);
  const safeOriginalItems = Object.freeze(
    Array.isArray(originalItems) ? originalItems.map(item => item) : []
  );

  return {
    step: startStep,
    startStep,
    originalSentence: typeof originalSentence === 'string' ? originalSentence : '',
    originalItems: safeOriginalItems,
    filters,
    history: [],
    skippedSteps: [],
    rejectedTileIds: [],
    focusedCandidateId: null,
    selectedCandidateId: null,
    allCatalog,
    candidatePool,
    status: 'browsing',
    lastNotice: '',
    error: null
  };
}

export function cueGuidedFinderReducer(state, action) {
  if (!state || !action || typeof action.type !== 'string') {
    return state;
  }

  switch (action.type) {
    case 'SELECT_CUE': {
      const { dimension, value } = action;
      const cleanValue = cleanText(value);
      if (!CUE_STEPS.includes(dimension) || !cleanValue) {
        return { ...state, error: '无效的线索选项。' };
      }
      const nextFilters = {
        ...state.filters,
        [dimension]: cleanValue
      };
      const nextSkipped = state.skippedSteps.filter(step => step !== dimension);
      const nextStep = findNextStep(dimension, nextFilters, nextSkipped);
      const derived = computePoolAndStatus(
        state.allCatalog,
        nextFilters,
        state.rejectedTileIds,
        nextStep
      );
      return {
        ...state,
        history: [...state.history, snapshotHistoryEntry(state)],
        filters: nextFilters,
        skippedSteps: nextSkipped,
        focusedCandidateId: null,
        selectedCandidateId: null,
        ...derived,
        error: null
      };
    }

    case 'SKIP_STEP': {
      const dimension = CUE_STEPS.includes(action.dimension)
        ? action.dimension
        : state.step;
      if (!CUE_STEPS.includes(dimension)) {
        return state;
      }
      const nextSkipped = state.skippedSteps.includes(dimension)
        ? state.skippedSteps
        : [...state.skippedSteps, dimension];
      const nextStep = findNextStep(dimension, state.filters, nextSkipped);
      const derived = computePoolAndStatus(
        state.allCatalog,
        state.filters,
        state.rejectedTileIds,
        nextStep
      );
      return {
        ...state,
        history: [...state.history, snapshotHistoryEntry(state)],
        skippedSteps: nextSkipped,
        focusedCandidateId: null,
        selectedCandidateId: null,
        ...derived,
        error: null
      };
    }

    case 'UNDO_STEP': {
      if (!state.history.length) {
        const emptyFilters = { ...EMPTY_FILTERS };
        const candidatePool = filterCandidatesByCues(
          state.allCatalog,
          emptyFilters,
          []
        );
        return {
          ...state,
          step: state.startStep || 'location',
          filters: emptyFilters,
          skippedSteps: [],
          rejectedTileIds: [],
          focusedCandidateId: null,
          selectedCandidateId: null,
          candidatePool,
          status: 'browsing',
          lastNotice: '',
          error: null
        };
      }
      const previous = state.history[state.history.length - 1];
      const remainingHistory = state.history.slice(0, -1);
      const candidatePool = filterCandidatesByCues(
        state.allCatalog,
        previous.filters,
        previous.rejectedTileIds
      );
      return {
        ...state,
        step: previous.step,
        filters: { ...previous.filters },
        skippedSteps: [...previous.skippedSteps],
        rejectedTileIds: [...previous.rejectedTileIds],
        history: remainingHistory,
        focusedCandidateId: null,
        selectedCandidateId: null,
        candidatePool,
        status: candidatePool.length === 0 ? 'empty_miss' : 'browsing',
        lastNotice: '',
        error: null
      };
    }

    case 'REJECT_ALL_CANDIDATES': {
      const targetIds = Array.isArray(action.tileIds) && action.tileIds.length
        ? action.tileIds
        : state.candidatePool
            .slice(0, MAX_CANDIDATES_PER_GROUP)
            .map(item => item.id);
      const nextRejected = Array.from(
        new Set([...state.rejectedTileIds, ...targetIds.filter(Boolean)])
      );
      const derived = computePoolAndStatus(
        state.allCatalog,
        state.filters,
        nextRejected,
        'candidates'
      );
      return {
        ...state,
        history: [...state.history, snapshotHistoryEntry(state)],
        rejectedTileIds: nextRejected,
        focusedCandidateId: null,
        selectedCandidateId: null,
        ...derived,
        error: null
      };
    }

    case 'FOCUS_CANDIDATE': {
      const { tileId } = action;
      const inPool = state.candidatePool.some(
        item => item.id === tileId && !state.rejectedTileIds.includes(tileId)
      );
      if (!tileId || !inPool) {
        return {
          ...state,
          error: '只能点选当前候选列表中的图卡。'
        };
      }
      return {
        ...state,
        focusedCandidateId: tileId,
        selectedCandidateId: null,
        status: 'awaiting_confirm',
        lastNotice: '已高亮选中，请再点一次「确认选这张」。',
        error: null
      };
    }

    case 'CLEAR_FOCUS': {
      return {
        ...state,
        focusedCandidateId: null,
        selectedCandidateId: null,
        status: state.candidatePool.length === 0 ? 'empty_miss' : 'browsing',
        lastNotice: '',
        error: null
      };
    }

    case 'EXPLICIT_CONFIRM_CANDIDATE': {
      const { tileId, trigger } = action;
      if (trigger !== undefined && trigger !== 'explicit') {
        return {
          ...state,
          selectedCandidateId: null,
          error: '只能由本人明确点击确认。'
        };
      }
      if (!tileId || !state.focusedCandidateId || state.focusedCandidateId !== tileId) {
        return {
          ...state,
          selectedCandidateId: null,
          error: '请先点选一张候选图卡，再点击确认。'
        };
      }
      const inPool = state.candidatePool.some(
        item => item.id === tileId && !state.rejectedTileIds.includes(tileId)
      );
      if (!inPool) {
        return {
          ...state,
          selectedCandidateId: null,
          error: '该图卡不在当前候选中。'
        };
      }
      return {
        ...state,
        selectedCandidateId: tileId,
        status: 'confirmed',
        lastNotice: '已由本人确认选中图卡。',
        error: null
      };
    }

    case 'RESET_TO_STEP': {
      const targetStep = action.step;
      if (!CUE_STEPS.includes(targetStep) && targetStep !== 'candidates') {
        return state;
      }
      if (CUE_STEPS.includes(targetStep)) {
        const nextFilters = {
          ...state.filters,
          [targetStep]: null
        };
        const nextSkipped = state.skippedSteps.filter(
          step => step !== targetStep
        );
        const shouldResetRejected =
          state.step === 'not_found' ||
          state.status === 'empty_miss' ||
          state.candidatePool.length === 0;
        const nextRejected = shouldResetRejected ? [] : state.rejectedTileIds;
        const candidatePool = filterCandidatesByCues(
          state.allCatalog,
          nextFilters,
          nextRejected
        );
        return {
          ...state,
          history: [...state.history, snapshotHistoryEntry(state)],
          step: targetStep,
          filters: nextFilters,
          skippedSteps: nextSkipped,
          rejectedTileIds: nextRejected,
          focusedCandidateId: null,
          selectedCandidateId: null,
          candidatePool,
          status: candidatePool.length === 0 ? 'empty_miss' : 'browsing',
          lastNotice: '',
          error: null
        };
      }
      if (state.candidatePool.length === 0) {
        return {
          ...state,
          step: 'not_found',
          focusedCandidateId: null,
          selectedCandidateId: null,
          status: 'empty_miss',
          error: null
        };
      }
      return {
        ...state,
        history: [...state.history, snapshotHistoryEntry(state)],
        step: 'candidates',
        focusedCandidateId: null,
        selectedCandidateId: null,
        status: 'browsing',
        lastNotice:
          state.candidatePool.length === 1
            ? '只剩 1 张候选，请本人确认是不是它；不是可点「都不是」。'
            : '',
        error: null
      };
    }

    case 'RESTART_SEARCH': {
      const targetStep = CUE_STEPS.includes(action.step)
        ? action.step
        : state.startStep || 'location';
      const emptyFilters = { ...EMPTY_FILTERS };
      const candidatePool = filterCandidatesByCues(
        state.allCatalog,
        emptyFilters,
        []
      );
      return {
        ...state,
        history: [...state.history, snapshotHistoryEntry(state)],
        step: targetStep,
        filters: emptyFilters,
        skippedSteps: [],
        rejectedTileIds: [],
        focusedCandidateId: null,
        selectedCandidateId: null,
        candidatePool,
        status: 'browsing',
        lastNotice: '',
        error: null
      };
    }

    case 'RETURN_TO_BOARD': {
      return {
        ...state,
        focusedCandidateId: null,
        selectedCandidateId: null,
        status: 'returned',
        lastNotice: '已保留原话并返回原图板。',
        error: null
      };
    }

    default:
      return state;
  }
}

export function getPilotIndexCoverage(pilotIndex = cuePilotIndex) {
  const items = pilotIndex && Array.isArray(pilotIndex.items) ? pilotIndex.items : [];
  return items.length;
}
