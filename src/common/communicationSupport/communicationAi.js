import {
  buildExpressionLoopState,
  DEFAULT_EXPRESSION_CANDIDATE_COUNT
} from './expressionPipeline';
import {
  buildReceiverLoopState,
  buildReceiverMatchQuality
} from './receiverPipeline';
import { buildCommunicationTileCatalog } from './symbolMatching';
import { hasEquivalentReceiverPicture } from './receiverContract';
import {
  getPersonalPeople,
  getPersonalPersonTerms,
  isPrivatePerson
} from './personalPeople';
import {
  getPictogramAttribution,
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER
} from './pictogramAttribution';
import { findCommunicationPersonSpans } from './segmentation';
import {
  attachPrivatePersonContext,
  createPrivatePersonMarkers
} from './privatePersonAi';
import { normalizeConversationScene } from './conversationSession';
import {
  buildExpressionClarificationChoices,
  filterExpressionClarificationCandidates,
  filterFaithfulExpressionCandidates
} from './phraseSuggestions';
import {
  RESEGMENT_CONTRACT_VERSION,
  normalizeResegmentResponse
} from './resegmentationContract';
import { inferPictogramRole } from './predictionSlots';
export {
  normalizeResegmentResponse,
  validateResegmentSource
} from './resegmentationContract';

export const COMMUNICATION_AI_CONTRACT_VERSION = 1;
export const MAX_COMMUNICATION_AI_LABELS = 12;
export const MAX_COMMUNICATION_AI_CANDIDATES = 5;
export const MAX_COMMUNICATION_AI_CONTEXT_TURNS = 6;
export const MAX_CLARIFICATION_CONTEXT_SENTENCES = 3;
export const MAX_CLARIFICATION_CONTEXT_LENGTH = 80;
export const MAX_COMMUNICATION_AI_VOCABULARY = 200;
export const MAX_RECOMMEND_CANDIDATE_TILES = 120;
export const MAX_RECOMMEND_RETURN_TILES = 6;
export const COMMUNICATION_AI_SOFT_TIMEOUT_MS = 1500;
export const COMMUNICATION_AI_ACTIVE_TIMEOUT_MS = 4000;
export const DEFAULT_COMMUNICATION_AI_TIMEOUT_MS = 20000;
export const DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS = 30000;
export const MAX_COMMUNICATION_AI_TIMEOUT_MS = 60000;

export function resolveCommunicationRequestTimeout(
  timeout,
  fallbackMs = DEFAULT_COMMUNICATION_AI_TIMEOUT_MS
) {
  const numeric = Number(timeout);
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.min(Math.round(numeric), MAX_COMMUNICATION_AI_TIMEOUT_MS);
  }
  return fallbackMs;
}

export function createCommunicationRequestTimeoutError(timeoutMs) {
  return Object.assign(
    new Error(`Communication AI request timed out after ${timeoutMs}ms`),
    {
      code: 'AI_REQUEST_TIMEOUT',
      isTimeout: true
    }
  );
}

export function isCommunicationRequestTimeoutError(error) {
  const code = error?.code;
  return Boolean(
    error?.isTimeout === true ||
      code === 'AI_REQUEST_TIMEOUT' ||
      code === 'ECONNABORTED' ||
      code === 'ETIMEDOUT'
  );
}

export function isCommunicationAiFallbackError(error) {
  if (!error) return false;
  if (isCommunicationRequestTimeoutError(error)) return true;
  if (error.name === 'AbortError' || error.code === 'ERR_CANCELED') {
    return true;
  }
  const status = Number(error.response?.status || error.status);
  if (status === 503) return true;
  if (!error.response) {
    const code = String(error.code || '');
    const message = String(error.message || '');
    if (
      code === 'ERR_NETWORK' ||
      code === 'NETWORK_ERROR' ||
      /network error|failed to fetch/i.test(message)
    ) {
      return true;
    }
  }
  return false;
}

const CLARIFICATION_REDACTION_PATTERNS = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  /https?:\/\/\S+/gi,
  /(?<!\d)\d{17}[\dXx](?!\d)/g,
  /(?<!\d)1[3-9]\d{9}(?!\d)/g,
  /(?<!\d)\d{3,4}-\d{7,8}(?!\d)/g,
  /(?:病房|房号|门牌|单元|住院号|床号)[A-Za-z0-9#-]{1,12}(?:室|床|号)?/g,
  /[A-Za-z]?\d{2,4}(?:室|床|病房|病床)/g
];

export function sanitizeClarificationContextSentence(
  value,
  {
    maxLength = MAX_CLARIFICATION_CONTEXT_LENGTH,
    personNames = [],
    markers = null
  } = {}
) {
  let text = Array.from(String(value || ''))
    .map(ch => {
      const code = ch.charCodeAt(0);
      return code <= 0x1f || code === 0x7f ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';

  // Mask known personal names before slicing to avoid leaving partial names.
  const sortedNames = (Array.isArray(personNames) ? personNames : [])
    .map(name => String(name || '').trim())
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);
  sortedNames.forEach(name => {
    if (!text.includes(name)) return;
    const matchedEntry =
      markers &&
      Array.isArray(markers.entries) &&
      markers.entries.find(entry => entry.name === name);
    const replacement = matchedEntry ? matchedEntry.marker : '某人';
    text = text.split(name).join(replacement);
  });

  // Neutralize any stray marker-like brackets that were not issued here.
  const allowedMarkers = new Set(
    markers && Array.isArray(markers.entries)
      ? markers.entries.map(entry => entry.marker)
      : []
  );
  text = text.replace(/⟦P\d+⟧/g, token =>
    allowedMarkers.has(token) ? token : '某人'
  );

  CLARIFICATION_REDACTION_PATTERNS.forEach(pattern => {
    text = text.replace(pattern, '[已脱敏]');
  });

  const bounded = Math.max(
    1,
    Math.min(MAX_CLARIFICATION_CONTEXT_LENGTH, Number(maxLength) || MAX_CLARIFICATION_CONTEXT_LENGTH)
  );
  return Array.from(text)
    .slice(0, bounded)
    .join('')
    .trim();
}

export function extractRawClarificationContext(
  context,
  {
    maxItems = MAX_CLARIFICATION_CONTEXT_SENTENCES,
    maxLength = MAX_CLARIFICATION_CONTEXT_LENGTH
  } = {}
) {
  const limit = Math.max(
    1,
    Math.min(
      MAX_CLARIFICATION_CONTEXT_SENTENCES,
      Number(maxItems) || MAX_CLARIFICATION_CONTEXT_SENTENCES
    )
  );
  const bounded = Math.max(
    1,
    Math.min(
      MAX_CLARIFICATION_CONTEXT_LENGTH,
      Number(maxLength) || MAX_CLARIFICATION_CONTEXT_LENGTH
    )
  );
  const rawList = [];
  if (Array.isArray(context?.recentSentences) && context.recentSentences.length) {
    rawList.push(...context.recentSentences);
  } else if (Array.isArray(context?.turns) && context.turns.length) {
    context.turns.forEach(turn => {
      if (!turn || turn.recordStatus === 'draft') return;
      const candidate =
        typeof turn.text === 'string'
          ? turn.text
          : typeof turn.sentence === 'string'
          ? turn.sentence
          : '';
      if (candidate.trim()) rawList.push(candidate);
    });
  }
  const seen = new Set();
  const result = [];
  rawList.forEach(item => {
    const clean = Array.from(String(item || ''))
      .map(ch => {
        const code = ch.charCodeAt(0);
        return code <= 0x1f || code === 0x7f ? ' ' : ch;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return;
    const clipped = Array.from(clean)
      .slice(0, bounded)
      .join('')
      .trim();
    if (!clipped || seen.has(clipped)) return;
    seen.add(clipped);
    result.push(clipped);
  });
  return result.slice(-limit);
}

export function extractSanitizedClarificationContext(
  context,
  {
    maxItems = MAX_CLARIFICATION_CONTEXT_SENTENCES,
    maxLength = MAX_CLARIFICATION_CONTEXT_LENGTH,
    personNames = [],
    markers = null
  } = {}
) {
  const limit = Math.max(
    1,
    Math.min(MAX_CLARIFICATION_CONTEXT_SENTENCES, Number(maxItems) || MAX_CLARIFICATION_CONTEXT_SENTENCES)
  );
  const rawList = [];
  if (Array.isArray(context?.recentSentences) && context.recentSentences.length) {
    rawList.push(...context.recentSentences);
  } else if (Array.isArray(context?.turns) && context.turns.length) {
    context.turns.forEach(turn => {
      if (!turn || turn.recordStatus === 'draft') return;
      const candidate =
        typeof turn.text === 'string'
          ? turn.text
          : typeof turn.sentence === 'string'
          ? turn.sentence
          : '';
      if (candidate.trim()) rawList.push(candidate);
    });
  }
  const seen = new Set();
  const sanitized = [];
  rawList.forEach(item => {
    const clean = sanitizeClarificationContextSentence(item, {
      maxLength,
      personNames,
      markers
    });
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    sanitized.push(clean);
  });
  return sanitized.slice(-limit);
}

export function raceWithCommunicationRequestTimeout(
  promise,
  timeoutMs,
  { onTimeout, registerTimer, unregisterTimer } = {}
) {
  const boundedTimeout = resolveCommunicationRequestTimeout(timeoutMs, 0);
  if (!boundedTimeout) return Promise.resolve(promise);
  let timerId = null;
  let settled = false;
  const clear = () => {
    if (timerId !== null) {
      const id = timerId;
      timerId = null;
      clearTimeout(id);
      if (unregisterTimer) unregisterTimer(id);
    }
  };
  return new Promise((resolve, reject) => {
    timerId = setTimeout(() => {
      if (settled) return;
      settled = true;
      const id = timerId;
      timerId = null;
      if (unregisterTimer) unregisterTimer(id);
      if (onTimeout) {
        try {
          onTimeout();
        } catch (_) {
          // Ignore cleanup errors during timeout invalidation.
        }
      }
      reject(createCommunicationRequestTimeoutError(boundedTimeout));
    }, boundedTimeout);
    if (registerTimer) registerTimer(timerId);
    Promise.resolve(promise).then(
      value => {
        if (settled) return;
        settled = true;
        clear();
        resolve(value);
      },
      error => {
        if (settled) return;
        settled = true;
        clear();
        reject(error);
      }
    );
  });
}

function normalizeStringList(values, maxItems, maxLength) {
  const seen = new Set();

  return (Array.isArray(values) ? values : [])
    .map(value =>
      String(value || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, maxLength)
    )
    .filter(value => {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .slice(0, maxItems);
}

function normalizeCandidateCount(value) {
  const count = Number(value);
  return Number.isInteger(count) && count > 0
    ? Math.min(count, MAX_COMMUNICATION_AI_CANDIDATES)
    : Math.min(
        DEFAULT_EXPRESSION_CANDIDATE_COUNT,
        MAX_COMMUNICATION_AI_CANDIDATES
      );
}

export function buildCommunicationAiSentenceRequest({
  output,
  context,
  candidateCount,
  candidateMode,
  boards,
  intl,
  allowClarificationContext = false,
  aiContextDataMode
} = {}) {
  const effectiveContextMode =
    aiContextDataMode === 'raw' ||
    aiContextDataMode === 'redacted' ||
    aiContextDataMode === 'off'
      ? aiContextDataMode
      : allowClarificationContext === true
      ? 'redacted'
      : 'off';
  const scene = normalizeConversationScene(context && context.scene);
  const catalog = buildCommunicationTileCatalog(boards || [], intl);
  const markers = createPrivatePersonMarkers();
  const explicitPersonNames = [];
  (Array.isArray(output) ? output : []).forEach(item => {
    if (item && item.personId && item.label) {
      explicitPersonNames.push(String(item.label).trim());
    }
  });
  (Array.isArray(boards) ? boards : []).forEach(board => {
    (Array.isArray(board?.tiles) ? board.tiles : []).forEach(tile => {
      if (tile && tile.personId && tile.label) {
        explicitPersonNames.push(String(tile.label).trim());
      }
    });
  });
  const personalNames = Array.from(
    new Set([...getPersonalPersonTerms(catalog), ...explicitPersonNames])
  ).filter(Boolean);
  const labels = (Array.isArray(output) ? output : [])
    .filter(Boolean)
    .slice(0, MAX_COMMUNICATION_AI_LABELS)
    .map(item => {
      const known = catalog.find(tile => tile.id === item.id);
      const attribution = getPictogramAttribution(item);
      const privatePerson =
        item.personId ||
        (known && isPrivatePerson(known)) ||
        (attribution &&
          attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
          (!known || item.communicationCategory === 'people'));
      return privatePerson && effectiveContextMode !== 'raw'
        ? markers.marker(
            String(
              item.personId ||
                item.id ||
                (attribution && attribution.tileId) ||
                ''
            ),
            String(item.label || '')
          )
        : String(item.label || '')
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, 24);
    })
    .filter(Boolean)
    .slice(0, MAX_COMMUNICATION_AI_LABELS);
  // Only include bounded recent turns when explicitly authorized:
  // 'redacted' masks personal names/PII; 'raw' keeps original names/titles (never photos).
  const recentSentences =
    candidateMode === 'clarification' && effectiveContextMode === 'raw'
      ? extractRawClarificationContext(context)
      : candidateMode === 'clarification' &&
        effectiveContextMode === 'redacted'
      ? extractSanitizedClarificationContext(context, {
          personNames: personalNames,
          markers
        })
      : [];
  const candidateFeedback = [];
  return attachPrivatePersonContext(
    {
      contractVersion: COMMUNICATION_AI_CONTRACT_VERSION,
      pictogramLabels: labels,
      candidateCount:
        candidateMode === 'clarification'
          ? 2
          : normalizeCandidateCount(candidateCount),
      ...(candidateMode === 'clarification' ? { candidateMode } : {}),
      context: {
        recentSentences,
        candidateFeedback,
        ...(scene ? { scene } : {})
      }
    },
    {
      entries: markers.entries,
      sequence: labels.filter(label => /^⟦P\d+⟧$/.test(label))
    }
  );
}

export function applyOnlineExpressionClarifications(localState, response) {
  if (!localState?.candidateSentences?.[0]) return localState;
  const output = localState.outputSnapshot;
  const labels = output.map(item => item.label);
  const allowed = buildExpressionClarificationChoices(labels);
  if (!allowed.length || response?.isOfflineFallback === true) return localState;
  const ranked = filterExpressionClarificationCandidates(allowed, response?.candidates);
  if (!ranked.length) return localState;
  const candidateSentences = [...new Set([localState.candidateSentences[0], ...ranked, ...allowed])];
  return {
    ...localState,
    candidateSentences,
    aiCandidateIndices: candidateSentences.flatMap((text, index) =>
      index > 0 && ranked.includes(text) ? [index] : []
    ),
    selectedIndex: null,
    needsPartnerChoice: true,
    partnerSelected: false,
    candidateProvider: response.provider || 'cboard-api-ai',
    isOfflineFallback: false
  };
}

export function applyCommunicationAiSentenceResponse(
  localState,
  response,
  candidateCount
) {
  const labels = ((localState && localState.outputSnapshot) || []).map(
    item => item.label
  );
  const candidates = filterFaithfulExpressionCandidates(
    labels,
    response && response.candidates
  )
    .filter(candidate => candidate.length <= 120)
    .slice(0, normalizeCandidateCount(candidateCount));

  if (!localState || !candidates.length) return localState;

  // Keep valid AI alternatives first. A short/duplicate response is topped
  // up locally, never by issuing another paid request.
  const candidateSentences = filterFaithfulExpressionCandidates(labels, [
    ...candidates,
    ...localState.candidateSentences
  ]).slice(0, normalizeCandidateCount(candidateCount));
  return {
    ...localState,
    candidateSentences,
    aiCandidateIndices: candidateSentences.flatMap((text, index) =>
      candidates.includes(text) ? [index] : []
    ),
    selectedIndex: null,
    candidateProvider: String(
      (response && response.provider) || 'cboard-api-ai'
    ),
    isOfflineFallback: false
  };
}

export function buildCommunicationAiExpressionState(
  output,
  response,
  candidateCount
) {
  const localState = buildExpressionLoopState(output, candidateCount);
  return (
    applyCommunicationAiSentenceResponse(
      localState,
      response,
      candidateCount
    ) || localState
  );
}

export function buildCommunicationAiResegmentRequest({
  text,
  reviewItems,
  boards,
  intl
} = {}) {
  const catalog = buildCommunicationTileCatalog(boards, intl);
  const vocabulary = [];
  const people = getPersonalPeople(catalog);
  const names = getPersonalPersonTerms(catalog);
  const markers = createPrivatePersonMarkers();
  const sourceText = String(text || '');
  const spans = findCommunicationPersonSpans(sourceText, names).filter(
    span => span.personal || span.privatePrefix
  );
  let cursor = 0;
  const pieces = [],
    sequence = [];
  spans.forEach(span => {
    const exact = people.filter(item => item.tile.label === span.text);
    const selected = (reviewItems || []).find(
      item =>
        item.token === span.text &&
        item.tile &&
        item.sourceSpan &&
        item.sourceSpan.start ===
          Array.from(sourceText.slice(0, span.start)).length
    );
    const id = selected
      ? selected.tile.id
      : exact.length === 1
      ? exact[0].id
      : `mention:${span.start}`;
    const marker = markers.marker(id, span.text);
    pieces.push(sourceText.slice(cursor, span.start), marker);
    sequence.push(marker);
    cursor = span.end;
  });
  pieces.push(sourceText.slice(cursor));
  const privateTerm = token =>
    names.some(name => token.includes(name)) ||
    spans.some(span => token.includes(span.text));
  catalog
    .filter(item => !isPrivatePerson(item))
    .forEach(item => {
      vocabulary.push(item.displayLabel);
      vocabulary.push(...item.labels);
      vocabulary.push(...item.synonyms);
    });

  return attachPrivatePersonContext(
    {
      contractVersion: RESEGMENT_CONTRACT_VERSION,
      text: pieces.join(''),
      unmatchedTokens: normalizeStringList(
        (Array.isArray(reviewItems) ? reviewItems : [])
          .filter(item => item && !item.tile)
          .filter(item => !item.personalReference)
          .map(item => item.token)
          .filter(token => !privateTerm(token)),
        MAX_COMMUNICATION_AI_LABELS,
        24
      ),
      pictogramVocabulary: normalizeStringList(
        vocabulary.filter(token => !privateTerm(token)),
        MAX_COMMUNICATION_AI_VOCABULARY,
        24
      )
    },
    { entries: markers.entries, sequence, sourceText }
  );
}

function hasCorrectReceiverPicture(item) {
  return Boolean(
    item?.tile?.tile?.image &&
    item.matchType !== 'partial' &&
    hasEquivalentReceiverPicture(item.token, item.tile)
  );
}

function preserveAlignedReviewChoices(aligned, currentItems, nextAligned, nextItems) {
  // Reuse the source contract instead of matching by token text: repeated
  // words may have different manual pictures, and emoji use code-point offsets.
  if (!aligned) return nextItems;
  const choices = new Map();
  aligned.segments.forEach((segment, index) => {
    const item = currentItems[index];
    if (
      item.tile &&
      (item.tile.textOnly ||
        ['manual', 'online'].includes(item.matchType) ||
        ['manual', 'corrected'].includes(item.source) ||
        hasCorrectReceiverPicture(item))
    ) {
      choices.set(segment.start, { item, segment });
    }
  });
  return nextItems.map((item, index) => {
    const span = nextAligned.segments[index];
    const previous = span && choices.get(span.start);
    if (
      !previous ||
      previous.segment.end !== span.end ||
      previous.segment.surface !== item.token
    )
      return item;
    return {
      ...item,
      tile: previous.item.tile,
      matchType: previous.item.matchType,
      source: previous.item.source,
      lookupToken: previous.item.lookupToken
    };
  });
}

export function applyCommunicationAiResegmentation({
  currentReviewItems,
  response,
  text,
  boards,
  intl,
  missingTokenRecords,
  correctionMemory,
  createId
} = {}) {
  const currentItems = Array.isArray(currentReviewItems)
    ? currentReviewItems
    : [];
  const currentQuality = buildReceiverMatchQuality(currentItems);
  const normalized = normalizeResegmentResponse(text, response);

  if (!normalized) {
    return {
      applied: false,
      reason: 'source-mismatch',
      reviewItems: currentItems,
      quality: currentQuality
    };
  }
  const candidateTokens = normalized.tokens;

  const next = buildReceiverLoopState(text, boards, {
    intl,
    preSegmented: candidateTokens,
    preserveSegments: true,
    allowPartial: false,
    missingTokenRecords,
    correctionMemory,
    createId
  });

  // No image-count optimization may erase original text. Check the mapped
  // sequence too, including existing correction-memory/missing-token hooks.
  const nextAligned = normalizeResegmentResponse(text, {
    tokens: next.reviewItems.map(item => item.token)
  });
  if (!nextAligned) {
    return {
      applied: false,
      reason: 'source-mismatch',
      reviewItems: currentItems,
      quality: currentQuality
    };
  }

  const aligned = normalizeResegmentResponse(text, {
    tokens: currentItems.map(item => item && item.token)
  });
  const reviewItems = preserveAlignedReviewChoices(
    aligned, currentItems, nextAligned, next.reviewItems
  );
  const nextByStart = new Map(nextAligned.segments.map((span, index) => [
    span.start, { end: span.end, item: reviewItems[index] }
  ]));
  const losesPicture = currentItems.some((item, index) => {
    if (!hasCorrectReceiverPicture(item)) return false;
    const span = aligned?.segments[index];
    const next = span && nextByStart.get(span.start);
    return !next || next.end !== span.end || !hasCorrectReceiverPicture(next.item);
  });
  if (losesPicture) {
    return {
      applied: false,
      reason: 'picture-regression',
      reviewItems: currentItems,
      quality: currentQuality
    };
  }
  return {
    applied: true,
    requiresConfirmation: true,
    sourceText: normalized.sourceText,
    segments: normalized.segments,
    // AI proposes boundaries; the existing matcher/backfill/human still chooses
    // the pictures. Keep that provenance for review and restored-draft guards.
    reviewItems,
    quality: buildReceiverMatchQuality(reviewItems),
    segmentation: candidateTokens,
    provider: String((response && response.provider) || 'cboard-api-ai')
  };
}

function isNavigableBoardTile(tile) {
  return Boolean(
    tile &&
      (String(tile.loadBoardId || '').trim() ||
        (tile.loadBoard &&
          (typeof tile.loadBoard === 'string'
            ? tile.loadBoard.trim()
            : String(tile.loadBoard.id || '').trim())))
  );
}

function isPrivateRecommendationTile(tile, catalogEntry) {
  if (!tile) return true;
  if (tile.personId) return true;
  if (catalogEntry && isPrivatePerson(catalogEntry)) return true;
  const attribution = getPictogramAttribution(tile);
  return Boolean(
    attribution &&
      attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
      tile.communicationCategory === 'people'
  );
}

export function collectRecommendCandidateTiles({
  candidateTiles,
  boards,
  intl,
  activeBoardId,
  output,
  includePrivateTileNames = false,
  limit = MAX_RECOMMEND_CANDIDATE_TILES
} = {}) {
  const maxItems = Math.max(
    1,
    Math.min(
      MAX_RECOMMEND_CANDIDATE_TILES,
      Number(limit) || MAX_RECOMMEND_CANDIDATE_TILES
    )
  );
  const selectedIds = new Set(
    (Array.isArray(output) ? output : [])
      .map(item => String(item?.id || '').trim())
      .filter(Boolean)
  );
  const catalog = buildCommunicationTileCatalog(boards || [], intl);
  const catalogById = new Map();
  catalog.forEach(entry => {
    const id = String(entry?.tile?.id || entry?.id || '').trim();
    if (id && !catalogById.has(id)) catalogById.set(id, entry);
  });

  const pool = [];
  if (Array.isArray(candidateTiles) && candidateTiles.length) {
    candidateTiles.forEach(tile => {
      if (tile && typeof tile === 'object') pool.push(tile);
    });
  } else {
    const orderedBoards = (Array.isArray(boards) ? boards : []).slice();
    if (activeBoardId) {
      orderedBoards.sort((left, right) => {
        const leftActive = left?.id === activeBoardId ? 0 : 1;
        const rightActive = right?.id === activeBoardId ? 0 : 1;
        return leftActive - rightActive;
      });
    }
    orderedBoards.forEach(board => {
      const boardId = String(board?.id || '').trim();
      (Array.isArray(board?.tiles) ? board.tiles : []).forEach(tile => {
        if (tile && typeof tile === 'object') {
          pool.push(tile.boardId ? tile : { ...tile, boardId });
        }
      });
    });
  }

  const seenIds = new Set();
  const result = [];
  for (const tile of pool) {
    const id = String(tile.id || '').trim();
    const label = String(tile.label || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 24);
    if (!id || id.length > 64 || !label) continue;
    if (seenIds.has(id) || selectedIds.has(id)) continue;
    if (isNavigableBoardTile(tile)) continue;
    if (
      includePrivateTileNames !== true &&
      isPrivateRecommendationTile(tile, catalogById.get(id))
    ) {
      continue;
    }
    seenIds.add(id);
    result.push(tile);
    if (result.length >= maxItems) break;
  }
  return result;
}

export function buildCommunicationAiRecommendTilesRequest({
  output,
  candidateTiles,
  boards,
  intl,
  activeBoardId,
  context,
  includePrivateTileNames = false,
  aiContextDataMode = 'off',
  limit = MAX_RECOMMEND_RETURN_TILES
} = {}) {
  const scene = normalizeConversationScene(context && context.scene);
  const catalog = buildCommunicationTileCatalog(boards || [], intl);
  const markers = createPrivatePersonMarkers();
  const effectiveContextMode =
    aiContextDataMode === 'raw' || aiContextDataMode === 'redacted'
      ? aiContextDataMode
      : 'off';
  const selectedTileIds = normalizeStringList(
    (Array.isArray(output) ? output : []).map(item => item?.id),
    MAX_COMMUNICATION_AI_LABELS,
    64
  );
  const selectedLabels = (Array.isArray(output) ? output : [])
    .filter(Boolean)
    .slice(0, MAX_COMMUNICATION_AI_LABELS)
    .map(item => {
      const known = catalog.find(tile => tile.id === item.id);
      if (
        effectiveContextMode !== 'raw' &&
        includePrivateTileNames !== true &&
        isPrivateRecommendationTile(item, known)
      ) {
        const attribution = getPictogramAttribution(item);
        return markers.marker(
          String(
            item.personId ||
              item.id ||
              (attribution && attribution.tileId) ||
              ''
          ),
          String(item.label || '')
        );
      }
      return String(item.label || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 24);
    })
    .filter(Boolean)
    .slice(0, MAX_COMMUNICATION_AI_LABELS);

  const localCandidates = collectRecommendCandidateTiles({
    candidateTiles,
    boards,
    intl,
    activeBoardId,
    output,
    includePrivateTileNames,
    limit: MAX_RECOMMEND_CANDIDATE_TILES
  });

  // Never include image/photo/audio fields in candidates — strictly { id, label, role? }.
  const candidates = localCandidates.map(tile => {
    const id = String(tile.id || '').trim().slice(0, 64);
    const label = String(tile.label || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 24);
    let role = '';
    try {
      const inferred = inferPictogramRole({ tile, label, labelKeyNorm: label });
      role = typeof inferred === 'string' ? inferred.slice(0, 24) : '';
    } catch (_) {
      role = '';
    }
    return {
      id,
      label,
      ...(role && role !== 'other' ? { role } : {})
    };
  });

  const personalNames = getPersonalPersonTerms(catalog);
  const recentSentences =
    effectiveContextMode === 'raw'
      ? extractRawClarificationContext(context)
      : effectiveContextMode === 'redacted'
      ? extractSanitizedClarificationContext(context, {
          personNames: personalNames,
          markers
        })
      : [];

  const boundedLimit = Math.max(
    1,
    Math.min(
      MAX_RECOMMEND_RETURN_TILES,
      Number(limit) || MAX_RECOMMEND_RETURN_TILES
    )
  );

  const requestContext = {
    ...(scene ? { scene } : {}),
    ...(recentSentences.length ? { recentSentences } : {})
  };

  return {
    contractVersion: COMMUNICATION_AI_CONTRACT_VERSION,
    selectedLabels,
    selectedTileIds,
    candidates,
    limit: boundedLimit,
    ...(Object.keys(requestContext).length ? { context: requestContext } : {})
  };
}

export function filterWhitelistedTileRecommendations(
  response,
  localTiles,
  { limit = MAX_RECOMMEND_RETURN_TILES } = {}
) {
  const boundedLimit = Math.max(
    1,
    Math.min(
      MAX_RECOMMEND_RETURN_TILES,
      Number(limit) || MAX_RECOMMEND_RETURN_TILES
    )
  );
  const whitelist = new Map();
  (Array.isArray(localTiles) ? localTiles : []).forEach(tile => {
    const id = String(tile?.id || '').trim();
    if (id && !whitelist.has(id)) {
      whitelist.set(id, tile);
    }
  });
  const rawIds = Array.isArray(response?.tileIds) ? response.tileIds : [];
  const seen = new Set();
  const tiles = [];
  const rejectedIds = [];
  rawIds.forEach(rawId => {
    if (typeof rawId !== 'string') {
      rejectedIds.push(String(rawId));
      return;
    }
    const id = rawId.trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    const matched = whitelist.get(id);
    if (!matched) {
      rejectedIds.push(id);
      return;
    }
    if (tiles.length < boundedLimit) {
      tiles.push(matched);
    }
  });
  if (!tiles.length) {
    return {
      tiles: [],
      rejectedIds,
      provider: 'local',
      isOfflineFallback: true
    };
  }
  return {
    tiles,
    rejectedIds,
    provider: String(response?.provider || 'cboard-api-ai'),
    isOfflineFallback: false
  };
}

export function mergeTileRecommendationsWithLocal(
  aiResult,
  localTiles,
  { limit = MAX_RECOMMEND_RETURN_TILES } = {}
) {
  const boundedLimit = Math.max(
    1,
    Math.min(
      MAX_RECOMMEND_RETURN_TILES,
      Number(limit) || MAX_RECOMMEND_RETURN_TILES
    )
  );
  const fallback = (Array.isArray(localTiles) ? localTiles : []).slice(
    0,
    boundedLimit
  );
  if (!aiResult || aiResult.isOfflineFallback || !Array.isArray(aiResult.tiles)) {
    return fallback;
  }
  const seenIds = new Set();
  const merged = [];
  [...aiResult.tiles, ...fallback].forEach(tile => {
    const id = String(tile?.id || '').trim();
    if (!id || seenIds.has(id) || merged.length >= boundedLimit) return;
    seenIds.add(id);
    merged.push(tile);
  });
  return merged;
}
