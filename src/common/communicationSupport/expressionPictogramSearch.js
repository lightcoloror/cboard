import { buildCommunicationTileCatalog } from './symbolMatching';
import {
  hasDosageOrQuantityMismatch,
  hasNegationPolarityMismatch,
  searchCatalogWithMiniSearch
} from './offlineFuzzyPictogramSearch';

export const EXPRESSION_PICTOGRAM_MATCH_TYPES = Object.freeze({
  exactLabel: 'exact-label',
  exactSynonym: 'exact-synonym',
  labelPrefix: 'label-prefix',
  synonymPrefix: 'synonym-prefix',
  labelContains: 'label-contains',
  synonymContains: 'synonym-contains',
  fuzzyLabel: 'fuzzy-label',
  fuzzySynonym: 'fuzzy-synonym'
});

const DEFAULT_SEARCH_LIMIT = 24;
const MAX_SEARCH_LIMIT = 48;
const BOARD_CATALOG_CACHE = new WeakMap();

const MATCH_SCORE = Object.freeze({
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.exactLabel]: 600,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.exactSynonym]: 550,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.labelPrefix]: 500,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.synonymPrefix]: 450,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.labelContains]: 400,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.synonymContains]: 350,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzyLabel]: 250,
  [EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzySynonym]: 200
});

export function normalizeExpressionPictogramSearchQuery(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function normalizeLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_SEARCH_LIMIT;
  return Math.max(0, Math.min(MAX_SEARCH_LIMIT, Math.floor(parsed)));
}

function uniqueNormalizedTerms(values) {
  const seen = new Set();

  return (Array.isArray(values) ? values : []).flatMap(value => {
    const normalized = normalizeExpressionPictogramSearchQuery(value);
    if (!normalized || seen.has(normalized)) return [];
    seen.add(normalized);
    return [{ raw: String(value).trim(), normalized }];
  });
}

function isSafePartialMatch(query, term) {
  return (
    !hasNegationPolarityMismatch(query, term) &&
    !hasDosageOrQuantityMismatch(query, term)
  );
}

function classifyTermMatch(term, query, source) {
  if (term.normalized === query) {
    return source === 'label'
      ? EXPRESSION_PICTOGRAM_MATCH_TYPES.exactLabel
      : EXPRESSION_PICTOGRAM_MATCH_TYPES.exactSynonym;
  }

  if (!isSafePartialMatch(query, term.normalized)) return null;

  if (term.normalized.startsWith(query)) {
    return source === 'label'
      ? EXPRESSION_PICTOGRAM_MATCH_TYPES.labelPrefix
      : EXPRESSION_PICTOGRAM_MATCH_TYPES.synonymPrefix;
  }

  if (term.normalized.includes(query)) {
    return source === 'label'
      ? EXPRESSION_PICTOGRAM_MATCH_TYPES.labelContains
      : EXPRESSION_PICTOGRAM_MATCH_TYPES.synonymContains;
  }

  return null;
}

function findBestCatalogMatch(item, query) {
  const excludedTokens = new Set(
    uniqueNormalizedTerms(item.excludeTokens).map(term => term.normalized)
  );
  if (excludedTokens.has(query)) return null;

  const terms = [
    ...uniqueNormalizedTerms([
      ...(item.labels || []),
      item.displayLabel,
      item.tile && item.tile.label,
      item.tile && item.tile.vocalization
    ]).map(term => ({ ...term, source: 'label' })),
    ...uniqueNormalizedTerms(item.synonyms).map(term => ({
      ...term,
      source: 'synonym'
    }))
  ];

  return terms.reduce((best, term) => {
    const matchType = classifyTermMatch(term, query, term.source);
    if (!matchType) return best;
    const candidate = {
      matchType,
      matchedText: term.raw,
      score: MATCH_SCORE[matchType]
    };

    if (
      !best ||
      candidate.score > best.score ||
      (candidate.score === best.score &&
        candidate.matchedText.length < best.matchedText.length)
    ) {
      return candidate;
    }

    return best;
  }, null);
}

function getCommunicationTileCatalog(boards, intl) {
  if (intl || !Array.isArray(boards)) {
    return buildCommunicationTileCatalog(boards, intl);
  }

  let catalog = BOARD_CATALOG_CACHE.get(boards);
  if (!catalog) {
    catalog = buildCommunicationTileCatalog(boards);
    BOARD_CATALOG_CACHE.set(boards, catalog);
  }
  return catalog;
}

export function filterReceiverSwapCatalog(
  tileCatalog,
  swapQuery,
  limit = DEFAULT_SEARCH_LIMIT
) {
  if (!swapQuery || !String(swapQuery).trim()) return tileCatalog.slice(0, 16);

  const normalizedQuery = normalizeExpressionPictogramSearchQuery(swapQuery);
  const exactLabelMatches = [];
  const exactSynonymMatches = [];
  const containsMatches = [];
  const seenIndices = new Set();
  const containsQuery = term =>
    term.includes(normalizedQuery) && isSafePartialMatch(normalizedQuery, term);

  tileCatalog.forEach((item, index) => {
    const labels = (item.labels || []).map(
      normalizeExpressionPictogramSearchQuery
    );
    if (labels.includes(normalizedQuery)) {
      exactLabelMatches.push(item);
    } else {
      const excluded = (item.excludeTokens || []).map(
        normalizeExpressionPictogramSearchQuery
      );
      if (excluded.includes(normalizedQuery)) return;

      const synonyms = (item.synonyms || []).map(
        normalizeExpressionPictogramSearchQuery
      );
      if (synonyms.includes(normalizedQuery)) {
        exactSynonymMatches.push(item);
      } else if (labels.some(containsQuery) || synonyms.some(containsQuery)) {
        containsMatches.push(item);
      } else {
        return;
      }
    }
    seenIndices.add(index);
  });

  const deterministic = [
    ...exactLabelMatches,
    ...exactSynonymMatches,
    ...containsMatches
  ];
  const fuzzyHits =
    deterministic.length < limit
      ? searchCatalogWithMiniSearch(tileCatalog, normalizedQuery, {
          limit: Math.min(MAX_SEARCH_LIMIT, limit)
        })
          .filter(hit => !seenIndices.has(hit.index))
          .map(hit => hit.item)
      : [];
  return [...deterministic, ...fuzzyHits].slice(0, limit);
}

export function searchExpressionPictograms(boards, query, options = {}) {
  const normalizedQuery = normalizeExpressionPictogramSearchQuery(query);
  const limit = normalizeLimit(options.limit);

  if (!normalizedQuery || !limit) {
    return {
      query: normalizedQuery,
      matches: []
    };
  }

  const catalog = getCommunicationTileCatalog(boards, options.intl);
  const matchedIndices = new Set();
  const deterministicMatches = catalog
    .map((item, index) => {
      const match = findBestCatalogMatch(item, normalizedQuery);
      if (!match) return null;
      matchedIndices.add(index);
      return {
        item,
        index,
        ...match,
        editDistance: 0,
        fuzzyScore: 0
      };
    })
    .filter(Boolean);

  const fuzzyMatches = searchCatalogWithMiniSearch(catalog, normalizedQuery, {
    limit
  })
    .filter(hit => !matchedIndices.has(hit.index))
    .map(hit => {
      const matchType =
        hit.source === 'label'
          ? EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzyLabel
          : EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzySynonym;
      return {
        item: hit.item,
        index: hit.index,
        matchType,
        matchedText: hit.matchedText,
        score: MATCH_SCORE[matchType],
        editDistance: hit.editDistance,
        fuzzyScore: hit.fuzzyScore
      };
    });

  const matches = [...deterministicMatches, ...fuzzyMatches]
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.editDistance - right.editDistance ||
        right.fuzzyScore - left.fuzzyScore ||
        left.matchedText.length - right.matchedText.length ||
        left.index - right.index
    )
    .slice(0, limit)
    .map(match => ({
      tile: match.item.tile,
      boardId: match.item.boardId,
      boardName: match.item.boardName,
      matchType: match.matchType,
      matchedText: match.matchedText
    }));

  return {
    query: normalizedQuery,
    matches
  };
}
