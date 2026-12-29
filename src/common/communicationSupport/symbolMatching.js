import { getCboardCommunicationConceptProfile } from './cboardConceptProfiles';
import {
  findChineseCommunicationEntry,
  GENERIC_PAIN_WORDS,
  isAutomaticCommunicationCandidateAllowed,
  isChestPainDrawing,
  isDoNotTouchDrawing,
  isHeadLightningPainDrawing,
  isRedDotWantDrawing,
  isReviewedBackAcheTile,
  LEGACY_REFUSAL_GUARD_WORDS,
  LEGACY_WANT_GUARD_WORDS
} from './chineseLexicon';
import {
  getCommunicationMatchingVocalization,
  resolveCommunicationBoardName,
  resolveCommunicationTileLabel
} from './resolvers';
import {
  segmentChineseCommunicationText,
  splitCommunicationGrammarPair,
  hasHelpPossessiveContinuation,
  findCommunicationPersonSpans
} from './segmentation';
import { getCommunicationTileMetadata } from './tileMetadata';
import { applyWorkspaceCorrectionMemory } from './correctionMemory';
import {
  getPictogramAttribution,
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER
} from './pictogramAttribution';
import { getReviewedLookupToken } from './reviewedArasaac';
import {
  getPersonalPersonTerms,
  resolvePersonalReference,
  applyPersonalReferenceGuard,
  isPrivatePerson
} from './personalPeople';

import { supplementalImage, STRUCTURAL } from './supplementalImages';

const NEGATION_PREFIXES = ['不', '没', '别', '勿', '莫', '未'];
// Do not let picture availability change grammatical relationships on either
// side of a boundary. Repairing character fragments remains available elsewhere.
const COMPOSITION_BOUNDARY_TERMS = new Set([
  ...NEGATION_PREFIXES,
  '没有',
  '不是',
  '不要',
  '想',
  '要',
  '有',
  '是'
]);
// An exact whole-word card may keep the reviewed speed/degree boundary only
// for this narrow head/tail set. Everything else stays split as today.
const WHOLE_UNIT_SPLIT_HEADS = new Set(['慢']);
const WHOLE_UNIT_SPLIT_TAILS = new Set(['一点', '点']);
const MATCH_STAGE_GAP = 100;
const DOMAIN_MATCH_BONUS = 40;
const TEXT_SEPARATOR_CHARS = new Set(
  Array.from('，。？！、；：,.!?;:"\'“”‘’（）()【】[]{}《》<>…—-')
);

function isSeparatorToken(token) {
  return (
    Boolean(token) &&
    Array.from(token).every(
      char => /\s/.test(char) || TEXT_SEPARATOR_CHARS.has(char)
    )
  );
}

// A plain UI upload is persisted as a base64 bitmap data URI on the user's own
// board and declares no provider. A cached public-gallery picture can also be
// inline, so a declared provider, attribution or source object must keep it out
// of this shape. SVG is used for system/bundled inline icons and blob: URLs are
// temporary object URLs, so neither is evidence of a persisted user upload. No
// tile id, board id or label is hard-coded: only the persisted shape is used.
const LOCAL_UPLOAD_IMAGE_PATTERN = /^data:image\/(?:png|jpe?g|gif|webp);base64,/i;
const PICTOGRAM_DECLARATION_KEYS = [
  'pictogramAttribution',
  'attribution',
  'source'
];

function hasDeclaredPictogramSource(tile) {
  if (!tile || typeof tile !== 'object') return false;
  if (
    String(tile.pictogramProvider || '').trim() ||
    String(tile.pictogramOriginalId || '').trim()
  ) {
    return true;
  }
  for (let index = 0; index < PICTOGRAM_DECLARATION_KEYS.length; index += 1) {
    const value = tile[PICTOGRAM_DECLARATION_KEYS[index]];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return true;
    }
  }
  return false;
}

function isOrdinaryUploadedPicture(tile) {
  if (!tile || hasDeclaredPictogramSource(tile)) return false;
  return LOCAL_UPLOAD_IMAGE_PATTERN.test(String(tile.image || ''));
}

export function createTextCommunicationCatalogItem(token, id) {
  return {
    id,
    displayLabel: token,
    textOnly: true,
    boardId: '',
    boardName: '',
    labels: [token],
    synonyms: [],
    excludeTokens: [],
    semanticDomain: null,
    tile: { id, label: token, vocalization: token, image: '' }
  };
}

const MATCH_STAGE_SCORE = {
  exact: MATCH_STAGE_GAP * 4,
  synonym: MATCH_STAGE_GAP * 3,
  'lexicon-synonym': MATCH_STAGE_GAP * 2,
  partial: MATCH_STAGE_GAP
};

function parseHintList(value) {
  if (!value) return [];
  return String(value)
    .split(/[,\n]/)
    .map(item => item.trim())
    .filter(Boolean);
}

function uniqueStrings(values) {
  return Array.from(
    new Set(
      (values || []).map(value => String(value || '').trim()).filter(Boolean)
    )
  );
}

function inferSemanticDomain(board, boardName) {
  const normalizedText = [boardName, board && board.id, board && board.nameKey]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/emotion|feeling|happy|sad|angry/.test(normalizedText)) {
    return 'emotions';
  }

  if (/food|drink|snack|eat|bread|kitchen/.test(normalizedText)) {
    return 'food';
  }

  if (/body|hygiene|doctor|medical|pain|toilet/.test(normalizedText)) {
    return 'medical';
  }

  if (/people|family|teacher|friend/.test(normalizedText)) {
    return 'people';
  }

  if (/place|school|transport|weather|time|position/.test(normalizedText)) {
    return 'places';
  }

  if (
    /action|activity|sport|question|quick chat|quickchat/.test(normalizedText)
  ) {
    return 'actions';
  }

  if (/clothing|furniture|technology|toy|animal|plant/.test(normalizedText)) {
    return 'objects';
  }

  return null;
}

function normalizeTile(tile, board, intl) {
  const resolvedLabel = resolveCommunicationTileLabel(tile, intl);
  const resolvedBoardName = resolveCommunicationBoardName(board, intl);
  const tileMetadata = getCommunicationTileMetadata(tile);
  const boardMetadata = getCommunicationTileMetadata(board);
  const conceptProfile = tile.label
    ? null
    : getCboardCommunicationConceptProfile(tile.labelKey, tile.image);
  const matchingVocalization = getCommunicationMatchingVocalization(tile);
  const displayLabel = conceptProfile
    ? conceptProfile.label
    : resolvedLabel || tile.label || matchingVocalization;
  const isReviewedBackAche =
    displayLabel === '背痛' && isReviewedBackAcheTile(tile);
  const labels = uniqueStrings([
    conceptProfile?.label,
    resolvedLabel,
    tile.label,
    matchingVocalization,
    isReviewedBackAche ? '腰背痛' : ''
  ]);
  const synonyms = uniqueStrings([
    ...parseHintList(tileMetadata.synonyms),
    ...((conceptProfile && conceptProfile.synonyms) || []),
    ...(isReviewedBackAche ? ['后腰痛', '腰痛', '后背痛'] : [])
  ]);
  const excludeTokens = uniqueStrings([
    // Previously saved stock boards may still carry the broad IV synonym.
    ...(tile.image?.endsWith('/clinic-iv-drip.svg') ? ['打针'] : []),
    ...parseHintList(tileMetadata.excludeTokens),
    ...((conceptProfile && conceptProfile.excludeTokens) || [])
  ]);

  return {
    id: tile.id,
    tile,
    boardId: board.id,
    boardName: resolvedBoardName,
    displayLabel,
    labels,
    synonyms,
    excludeTokens,
    semanticDomain:
      (conceptProfile && conceptProfile.category) ||
      tileMetadata.category ||
      boardMetadata.category ||
      inferSemanticDomain(board, resolvedBoardName)
  };
}

export function buildCommunicationTileCatalog(boards, intl) {
  const seen = new Set();
  const catalog = [];

  (boards || []).forEach(board => {
    (board.tiles || []).forEach(tile => {
      if (
        !tile ||
        !tile.id ||
        tile.loadBoard ||
        tile.loadBoardId ||
        seen.has(tile.id)
      ) {
        return;
      }

      const normalized = normalizeTile(tile, board, intl);
      if (!normalized.labels.length) {
        return;
      }

      seen.add(tile.id);
      catalog.push(normalized);
    });
  });

  return catalog;
}

function buildExclusionTerms(token, candidate, lexiconEntry) {
  return [token, candidate.matchedKey, lexiconEntry && lexiconEntry.zh].filter(
    Boolean
  );
}

function scoreCandidate(token, candidate, lexiconEntry) {
  // Private people are resolved above with occurrence and ambiguity checks.
  // Lexicon, synonym, partial and merge fallbacks must never bypass them.
  if (isPrivatePerson(candidate.tile)) return Number.NEGATIVE_INFINITY;
  // Old/default/user-saved board synonym fields may still contain the unsafe
  // aliases. Apply the same guard at every automatic candidate stage.
  if (
    !isAutomaticCommunicationCandidateAllowed(
      token,
      candidate.tile.displayLabel,
      getCommunicationMatchingVocalization(candidate.tile.tile) ||
        candidate.tile.displayLabel,
      candidate.tile.tile
    )
  ) {
    return Number.NEGATIVE_INFINITY;
  }
  const base = MATCH_STAGE_SCORE[candidate.matchType];
  const excludedTokens = new Set(candidate.tile.excludeTokens || []);
  const exclusionTerms = buildExclusionTerms(token, candidate, lexiconEntry);

  for (let index = 0; index < exclusionTerms.length; index += 1) {
    if (excludedTokens.has(exclusionTerms[index])) {
      return Number.NEGATIVE_INFINITY;
    }
  }

  let score = base;
  const rawTile = candidate.tile.tile;
  // Scoped boards already apply patient/workspace preferences. Within the
  // same match stage prefer their explicit personal photo over a generic
  // card, without letting an alias outrank an exact label. This applies to
  // objects/actions too: new public defaults must not displace a user's own
  // explicitly labelled picture of the same concept.
  const attribution = getPictogramAttribution(candidate.tile);
  if (
    attribution &&
    attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    if (token !== rawTile.label) return Number.NEGATIVE_INFINITY;
    score += 50; // domain bonus + photo bonus stays below the 100 stage gap
  } else if (
    candidate.matchType === 'exact' &&
    token === rawTile.label &&
    isOrdinaryUploadedPicture(rawTile)
  ) {
    // A plain UI upload (inline data URI, random tile id, no provider) is the
    // user's own picture of exactly that label. Give it the same same-stage
    // preference so a later generic default cannot displace it. Never apply it
    // in a synonym/partial stage: a different word, a near-synonym or a
    // role/action conflict must not climb with the data URI.
    score += 50; // stays below MATCH_STAGE_GAP
  }

  if (candidate.matchType === 'partial') {
    score += candidate.matchedLabelLength || 0;
  }

  if (
    lexiconEntry &&
    lexiconEntry.category &&
    candidate.tile.semanticDomain === lexiconEntry.category
  ) {
    score += DOMAIN_MATCH_BONUS;
  }

  return score;
}

function pickBestCandidate(token, candidates, lexiconEntry) {
  let bestCandidate = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  candidates.forEach(candidate => {
    const score = scoreCandidate(token, candidate, lexiconEntry);
    if (score > bestScore) {
      bestCandidate = candidate;
      bestScore = score;
    }
  });

  return bestScore === Number.NEGATIVE_INFINITY ? null : bestCandidate;
}

function mapCandidates(items, matchType, matchedKey, matchedLabelLength) {
  return items.map(item => ({
    tile: item,
    matchType,
    matchedKey,
    matchedLabelLength
  }));
}

function normalizeSegments(segments, protectedNames = []) {
  const normalized = [];

  for (let index = 0; index < segments.length; index += 1) {
    const token = segments[index];
    if (protectedNames.includes(token)) {
      normalized.push(token);
      continue;
    }
    const nextToken = segments[index + 1];
    const tailChar = token ? token[token.length - 1] : '';
    const entry = findChineseCommunicationEntry(token);

    if (
      token &&
      token.length > 1 &&
      !(entry && entry.exactOnly) &&
      NEGATION_PREFIXES.includes(tailChar) &&
      nextToken &&
      nextToken.length >= 2
    ) {
      const headToken = token.slice(0, -1);
      if (headToken) {
        normalized.push(headToken);
      }
      // Keep the grammatical negation separate from the following action.
      // Curated lexical units (不得不/不要/不舒服) are handled by segmentation.
      normalized.push(tailChar);
      continue;
    }

    normalized.push(token);
  }

  return normalized;
}

// Reuse the registered-name spans to repair only external token boundaries.
// Keep every character and all non-name boundaries supplied by the caregiver;
// this is not another tokenizer or an inference about unfamiliar people.
function preserveRegisteredNameBoundaries(segments, registeredNames) {
  const text = segments.join('');
  const spans = findCommunicationPersonSpans(text, registeredNames).filter(
    span => span.personal || span.privatePrefix
  );
  if (!spans.length) return segments.slice();
  let cursor = 0;
  const boundaries = new Set([0, text.length]);
  segments.forEach(token => {
    cursor += token.length;
    boundaries.add(cursor);
  });
  spans.forEach(span => {
    for (const boundary of boundaries) {
      if (boundary > span.start && boundary < span.end)
        boundaries.delete(boundary);
    }
    boundaries.add(span.start);
    boundaries.add(span.end);
  });
  const ordered = [...boundaries].sort((a, b) => a - b);
  return ordered.slice(1).map((end, index) => text.slice(ordered[index], end));
}

function mergeUnmatchedWithNextToken(matches, catalog, personalTerms) {
  const merged = [];
  const registeredNames = getPersonalPersonTerms(catalog);

  for (let index = 0; index < matches.length; index += 1) {
    const current = matches[index];
    const next = matches[index + 1];

    const currentEntry = findChineseCommunicationEntry(current.token);
    const nextEntry = next && findChineseCommunicationEntry(next.token);
    if (
      !current.tile &&
      !current.personalReference &&
      next &&
      !next.personalReference &&
      !registeredNames.includes(next.token) &&
      !hasHelpPossessiveContinuation(
        current.token + next.token,
        matches
          .slice(index + 2)
          .map(item => item.token)
          .join(''),
        personalTerms
      ) &&
      !splitCommunicationGrammarPair(current.token + next.token) &&
      !COMPOSITION_BOUNDARY_TERMS.has(current.token) &&
      !COMPOSITION_BOUNDARY_TERMS.has(next.token) &&
      !(currentEntry && currentEntry.exactOnly) &&
      !(nextEntry && nextEntry.exactOnly)
    ) {
      const combinedToken = current.token + next.token;
      const lexiconEntry = findChineseCommunicationEntry(combinedToken);
      const exactCandidates = catalog.filter(item =>
        item.labels.includes(combinedToken)
      );
      const synonymCandidates = exactCandidates.length
        ? []
        : catalog.filter(item => item.synonyms.includes(combinedToken));
      const matchType = exactCandidates.length ? 'exact' : 'synonym';
      const candidate = pickBestCandidate(
        combinedToken,
        mapCandidates(
          exactCandidates.length ? exactCandidates : synonymCandidates,
          matchType,
          combinedToken
        ),
        lexiconEntry
      );

      if (candidate) {
        merged.push({
          token: combinedToken,
          tile: candidate.tile,
          matchType: candidate.matchType
        });
        index += 1;
        continue;
      }
    }

    merged.push(current);
  }

  return merged;
}

function hasNonPersonTemperatureSubject(prefix, personalTerms) {
  // Clause-local, nearest explicit subject wins: 水太热，但我觉得热 and
  // 水太热我也热 must not let the first water subject suppress the person.
  const clause = prefix.split(/[，。！？；,.!?;\n]|但是|可是|不过|但/).pop();
  if (/(?:觉得|感觉)(?:很|太|有点|有些|特别|不)?$/.test(clause)) return false;
  const subjects = /我|你|他|她|自己|妈妈|爸爸|奶奶|爷爷|外婆|外公|水|茶|汤|粥|饭|咖啡|牛奶|饮料|食物|杯子|碗|天气|房间|屋里|室内|地板/g;
  let last = null,
    found;
  while ((found = subjects.exec(clause)))
    last = {
      index: found.index,
      object: !/^(我|你|他|她|自己|妈妈|爸爸|奶奶|爷爷|外婆|外公)$/.test(
        found[0]
      )
    };
  personalTerms.forEach(name => {
    const index = clause.lastIndexOf(name);
    if (index >= 0 && (!last || index >= last.index))
      last = { index, object: false };
  });
  return !!last && last.object;
}

export function applyCommunicationContextGuards(
  matches,
  catalog,
  { preserveExplicitChoices = false } = {}
) {
  matches = applyPersonalReferenceGuard(matches, catalog);
  const personalTerms = catalog
    .filter(
      item =>
        item.semanticDomain === 'people' &&
        item.tile.label &&
        !Object.prototype.hasOwnProperty.call(
          CALL_PERSON_SPLIT_TARGETS,
          item.tile.label
        )
    )
    .map(item => item.tile.label)
    .concat(getPersonalPersonTerms(catalog));
  const source = matches.map(item => item.token).join('');
  const names = findCommunicationPersonSpans(source, personalTerms, {
    contextualNames: getPersonalPersonTerms(catalog)
  });
  // Occurrence spans also cover AI/manual token boundaries such as 热 / 一下
  // and 加 / 热. A learned 热 picture must not erase the heating action.
  const heatingActions = [],
    heatingPattern = /加热|热一下|热一热|(?:再|重新|不用|不要|别)热/g;
  let heatingMatch;
  while ((heatingMatch = heatingPattern.exec(source))) {
    heatingActions.push({
      start: heatingMatch.index,
      end: heatingMatch.index + heatingMatch[0].length
    });
  }
  let cursor = 0;
  return matches.map((match, index) => {
    const start = cursor;
    cursor += match.token.length;
    if (!match.tile || match.tile.textOnly) return match;
    const helpPossessive = hasHelpPossessiveContinuation(
      match.token,
      matches
        .slice(index + 1)
        .map(item => item.token)
        .join(''),
      personalTerms
    );
    const explicitChoice =
      preserveExplicitChoices && ['manual', 'corrected'].includes(match.source);
    const nameFragment = names.some(
      name =>
        start < name.end &&
        cursor > name.start &&
        (start !== name.start || cursor !== name.end)
    );
    const image = String(match.tile.tile.image || '').split(/[?#]/)[0];
    // A standalone person as the complement of 想 may mean missing them.
    // A following action (想妈妈陪我) leaves the request reading available.
    const next = matches[index + 1];
    const personEnd =
      names.find(name => name.start === cursor)?.end ??
      (next?.tile?.semanticDomain === 'people'
        ? cursor + next.token.length
        : null);
    const ambiguousWant =
      match.token === '想' &&
      (match.tile.id === 'pi-home-want' ||
        image === '/symbols/tuyujia/want.svg' ||
        image === '/symbols/mulberry/want_,_to.svg') &&
      personEnd !== null &&
      /^(?:\s*[，。！？；、,!?;]|\s*$)/.test(source.slice(personEnd));
    const rawTile = match.tile.tile || {};
    const isAutomaticLegacyCandidate =
      !['manual', 'corrected'].includes(match.source) &&
      !['manual', 'online'].includes(match.matchType);
    const blockedLegacyPain =
      isAutomaticLegacyCandidate &&
      GENERIC_PAIN_WORDS.has(match.token) &&
      (isChestPainDrawing(rawTile) || isHeadLightningPainDrawing(rawTile));
    const blockedLegacyRefusal =
      isAutomaticLegacyCandidate &&
      LEGACY_REFUSAL_GUARD_WORDS.has(match.token) &&
      isDoNotTouchDrawing(rawTile);
    const blockedLegacyWant =
      isAutomaticLegacyCandidate &&
      LEGACY_WANT_GUARD_WORDS.has(match.token) &&
      isRedDotWantDrawing(rawTile);
    const personHeatPicture =
      match.tile.id === 'SyS0fA96XqtW' ||
      /(?:^|\/)(?:hot_person\.svg|38329bea3476fac5\.png)$/.test(image);
    const heatingAction = heatingActions.some(
      span => start < span.end && cursor > span.start
    );
    const objectHeatPicture =
      match.tile.id === 'tuyujia-builtin-object-heat' ||
      /(?:^|\/)hot\.svg$/.test(image);
    const wrongHeatingAction =
      heatingAction && (personHeatPicture || objectHeatPicture);
    const objectSubject = hasNonPersonTemperatureSubject(
      source.slice(0, start),
      personalTerms
    );
    const wrongObjectHeat =
      match.tile.id === 'tuyujia-builtin-object-heat' &&
      /^(?:热|很热|好热)$/.test(match.token) &&
      !objectSubject;
    const wrongTemperature =
      /热/.test(match.token) && personHeatPicture && objectSubject;
    if (
      !explicitChoice &&
      wrongTemperature &&
      !wrongHeatingAction &&
      !helpPossessive &&
      !nameFragment
    ) {
      const objectHeat = catalog.find(
        item =>
          item.id === 'tuyujia-builtin-object-heat' &&
          item.displayLabel === '物体热' &&
          item.tile.image
      );
      if (objectHeat)
        return { ...match, tile: objectHeat, matchType: 'synonym' };
    }
    return !explicitChoice &&
      (helpPossessive ||
        ambiguousWant ||
        nameFragment ||
        wrongTemperature ||
        wrongObjectHeat ||
        wrongHeatingAction ||
        blockedLegacyPain ||
        blockedLegacyRefusal ||
        blockedLegacyWant)
      ? { ...match, tile: null, matchType: 'none' }
      : match;
  });
}

// Keep the old export for existing adapters; all restoration/backfill paths use
// the same occurrence-aware guard rather than a second matching dictionary.
export const applyCommunicationPersonContextGuard = applyCommunicationContextGuards;

// Exact whole-unit cards win over the generic speed/degree split, but only when
// the same exact-candidate availability, excludeTokens and alias guards used by
// normal matching accept the card. A picture string alone is not equivalence,
// and the unit is never registered as a person name.
function getExactWholeUnitTokens(catalog) {
  const labels = new Set();
  catalog.forEach(item => {
    if (!item || isPrivatePerson(item)) return;
    item.labels.forEach(label => {
      const pair = splitCommunicationGrammarPair(label);
      if (
        pair &&
        WHOLE_UNIT_SPLIT_HEADS.has(pair[0]) &&
        WHOLE_UNIT_SPLIT_TAILS.has(pair[1])
      ) {
        labels.add(label);
      }
    });
  });
  const tokens = new Set();
  labels.forEach(label => {
    const exactCandidates = catalog.filter(
      item => !isPrivatePerson(item) && item.labels.includes(label)
    );
    const best = pickBestCandidate(
      label,
      mapCandidates(exactCandidates, 'exact', label),
      findChineseCommunicationEntry(label)
    );
    if (best) tokens.add(label);
  });
  return tokens;
}

const CALL_PERSON_SPLIT_TARGETS = Object.freeze({
  请叫医生: ['请叫', '医生'],
  叫医生: ['叫', '医生'],
  请叫家人: ['请叫', '家人'],
  叫家人: ['叫', '家人']
});

const REFUSAL_CORE_TOKENS = new Set(['不要', '不想', '不需要', '不用']);

function findCallActionCatalogItem(catalog) {
  const isForbiddenCallComposite = item =>
    /(?:^|\/)(?:32085|39610)\.png(?:[?#]|$)/i.test(
      String(item?.tile?.image || '')
    ) ||
    ['32085', '39610'].includes(String(item?.tile?.pictogramOriginalId || ''));

  for (const preferredId of ['b9aD6gqYg', 'Bkk6XAc6m9KZ']) {
    const found = catalog.find(
      item =>
        item.id === preferredId &&
        item.tile &&
        item.tile.image &&
        !isPrivatePerson(item) &&
        !isForbiddenCallComposite(item)
    );
    if (found) return found;
  }

  return (
    catalog.find(
      item =>
        item.tile &&
        !isPrivatePerson(item) &&
        !isForbiddenCallComposite(item) &&
        [
          '/symbols/mulberry/call_out_,_to.svg',
          '/symbols/tuyujia/shout.png'
        ].includes(String(item.tile.image || '').split(/[?#]/)[0])
    ) || null
  );
}

function findPersonTargetCandidate(personToken, catalog) {
  const registeredNames = getPersonalPersonTerms(catalog);
  if (registeredNames.includes(personToken)) {
    const resolved = resolvePersonalReference(personToken, catalog);
    if (resolved && !resolved.ordinary) {
      return resolved.resolved || null;
    }
  }
  const lexiconEntry = findChineseCommunicationEntry(personToken);
  const exact = pickBestCandidate(
    personToken,
    mapCandidates(
      catalog.filter(
        item => !isPrivatePerson(item) && item.labels.includes(personToken)
      ),
      'exact',
      personToken
    ),
    lexiconEntry
  );
  if (exact) return exact.tile;
  const synonym = pickBestCandidate(
    personToken,
    mapCandidates(
      catalog.filter(
        item => !isPrivatePerson(item) && item.synonyms.includes(personToken)
      ),
      'synonym',
      personToken
    ),
    lexiconEntry
  );
  return synonym ? synonym.tile : null;
}

export function expandCallPersonSegments(segments, catalog) {
  const callTile = findCallActionCatalogItem(catalog);
  const politeCall = catalog.find(item =>
    item.id === 'quick-call-action' && item.labels.includes('请叫') &&
    item.tile?.image === '/symbols/mulberry/call_out_,_to.svg' &&
    !isPrivatePerson(item)
  );
  if (!callTile && !politeCall) {
    return {
      segments: segments.slice(),
      callBindings: new Map()
    };
  }
  const expanded = [];
  const callBindings = new Map();

  for (let index = 0; index < segments.length; index += 1) {
    let token = segments[index];
    let consumedNext = false;
    if (
      token === '请' &&
      (segments[index + 1] === '叫医生' || segments[index + 1] === '叫家人')
    ) {
      token = '请' + segments[index + 1];
      consumedNext = true;
    }

    if (
      Object.prototype.hasOwnProperty.call(CALL_PERSON_SPLIT_TARGETS, token)
    ) {
      const [callToken, personToken] = CALL_PERSON_SPLIT_TARGETS[token];
      const personTile = findPersonTargetCandidate(personToken, catalog);
      const action = callToken === '请叫' && politeCall ? politeCall : callTile;
      if (personTile && action) {
        callBindings.set(expanded.length, action);
        expanded.push(callToken, personToken);
        if (consumedNext) index += 1;
        continue;
      }
    }

    expanded.push(segments[index]);
  }

  return { segments: expanded, callBindings };
}

function findPrivateExactCandidate(token, catalog, lexiconEntry) {
  const privateItems = catalog.filter(item => {
    if (isPrivatePerson(item) || !item.labels.includes(token)) return false;
    const rawTile = item.tile || {};
    const attribution = getPictogramAttribution(item);
    return (
      (attribution &&
        attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER &&
        token === rawTile.label) ||
      (token === rawTile.label && isOrdinaryUploadedPicture(rawTile))
    );
  });
  return privateItems.length
    ? pickBestCandidate(
        token,
        mapCandidates(privateItems, 'exact', token),
        lexiconEntry
      )
    : null;
}

export function matchTextToCommunicationTiles(text, boards, options = {}) {
  const catalog = buildCommunicationTileCatalog(boards, options.intl);
  const coreWant = catalog.find(
    item =>
      item.displayLabel === '要' &&
      item.tile.image === '/symbols/tuyujia/want.svg'
  );
  const coreRefusal = catalog.find(
    item =>
      item.displayLabel === '不要' &&
      ['/symbols/tuyujia/decline.svg', '/symbols/tuyujia/dont-want.svg'].includes(item.tile.image)
  );
  const registeredNames = getPersonalPersonTerms(catalog);
  // Reuse the existing person/category metadata and labels. User phrases and
  // synonyms are not a second segmentation dictionary; names stay workspace scoped.
  const personalTerms = catalog
    .filter(item => item.semanticDomain === 'people' && item.tile.label)
    .map(item => item.tile.label)
    .concat(registeredNames);
  const rawSegmentation = options.preSegmented
    ? {
        segments: preserveRegisteredNameBoundaries(
          options.preSegmented,
          registeredNames
        ),
        engine: 'intl-segmenter'
      }
    : segmentChineseCommunicationText(text, {
        personalTerms,
        contextualNames: registeredNames,
        exactWholeUnits: getExactWholeUnitTokens(catalog)
      });
  const toiletSentence = '我想上厕所';
  if (
    !options.preSegmented &&
    /^\s*我想上厕所[\s。！？.!?]*$/u.test(text) &&
    catalog.some(item => item.labels.includes(toiletSentence))
  ) {
    const segments = rawSegmentation.segments;
    const start = segments.findIndex(token => !isSeparatorToken(token));
    const count = segments.filter(token => !isSeparatorToken(token)).length;
    if (segments.slice(start, start + count).join('') === toiletSentence) {
      segments.splice(start, count, toiletSentence);
    }
  }
  const normalizedSegments = options.preserveSegments
    ? rawSegmentation.segments.slice()
    : normalizeSegments(rawSegmentation.segments, personalTerms);
  const callExpansion =
    !options.preSegmented && !options.preserveSegments
      ? expandCallPersonSegments(normalizedSegments, catalog)
      : { segments: normalizedSegments, callBindings: new Map() };
  const segmentation = {
    ...rawSegmentation,
    segments: callExpansion.segments
  };
  const personSpans = findCommunicationPersonSpans(text, registeredNames);
  let mentionCursor = 0;
  let matches = segmentation.segments.map((token, index) => {
    const start = mentionCursor;
    mentionCursor += token.length;
    const forcedCallTile = callExpansion.callBindings.get(index);
    if (forcedCallTile) {
      return {
        token,
        tile: forcedCallTile,
        matchType: 'synonym',
        ...(forcedCallTile.displayLabel && forcedCallTile.displayLabel !== token
          ? { lookupToken: forcedCallTile.displayLabel }
          : {})
      };
    }
    const person = resolvePersonalReference(token, catalog, {
      source: text,
      start,
      personSpans
    });
    if (person && !person.ordinary)
      return {
        token,
        tile: person.resolved,
        matchType: person.resolved ? 'synonym' : 'none',
        personalReference: true,
        personCandidates: person.resolved ? [] : person.candidates
      };
    const lexiconEntry = findChineseCommunicationEntry(token);
    let matched = null;
    // Match this occurrence only. Looking across a preserved boundary used to
    // turn [不, 开心] into [不, 伤心], duplicating the negation in the output.

    // Keep the original token for review while selecting the shared core picture.
    if (coreWant && lexiconEntry?.zh === '要' && token !== '希望') {
      matched =
        findPrivateExactCandidate(token, catalog, lexiconEntry) ||
        pickBestCandidate(
          token,
          mapCandidates([coreWant], token === '要' ? 'exact' : 'synonym', '要'),
          lexiconEntry
        );
    } else if (coreRefusal && REFUSAL_CORE_TOKENS.has(token)) {
      matched =
        findPrivateExactCandidate(token, catalog, lexiconEntry) ||
        pickBestCandidate(
          token,
          mapCandidates(
            [coreRefusal],
            token === '不要' ? 'exact' : 'synonym',
            '不要'
          ),
          lexiconEntry
        );
    }
    const exactCandidate =
      matched ||
      pickBestCandidate(
        token,
        mapCandidates(
          catalog.filter(
            item => !isPrivatePerson(item) && item.labels.includes(token)
          ),
          'exact',
          token
        ),
        lexiconEntry
      );

    if (exactCandidate) {
      matched = exactCandidate;
    }

    if (!matched) {
      const synonymCandidate = pickBestCandidate(
        token,
        mapCandidates(
          catalog.filter(
            item => !isPrivatePerson(item) && item.synonyms.includes(token)
          ),
          'synonym',
          token
        ),
        lexiconEntry
      );

      if (synonymCandidate) {
        matched = synonymCandidate;
      }
    }

    if (!matched && lexiconEntry) {
      const allowedLabels = lexiconEntry.automaticLabels || [lexiconEntry.zh];
      const lexiconCandidate = pickBestCandidate(
        token,
        mapCandidates(
          catalog.filter(item =>
            item.labels.some(label => allowedLabels.includes(label))
          ),
          'lexicon-synonym',
          lexiconEntry.zh
        ),
        lexiconEntry
      );

      if (lexiconCandidate) {
        matched = lexiconCandidate;
      }
    }

    // A curated lookup alias may select an image without replacing the source.
    const lookupToken = getReviewedLookupToken(token);
    if (!matched && lookupToken !== token) {
      matched = pickBestCandidate(
        token,
        mapCandidates(
          catalog.filter(item => item.labels.includes(lookupToken)),
          'lexicon-synonym',
          lookupToken
        ),
        findChineseCommunicationEntry(lookupToken)
      );
    }

    if (
      !matched &&
      // Containment is a retrieval hint, not evidence of the same meaning:
      // 葡萄柚/葡萄, 洗手液/洗手 and 手机壳/手机 must reach backfill.
      // Keep explicit opt-in for diagnostics; normal receiver/AI flows use
      // exact labels and maintained synonyms before requesting confirmation.
      options.allowPartial === true &&
      token.length >= 3 &&
      !NEGATION_PREFIXES.some(prefix => token.startsWith(prefix))
    ) {
      const partialCandidates = [];

      catalog.forEach(item => {
        let bestLabel = null;
        item.labels.forEach(label => {
          if (label.length >= 2 && token.includes(label)) {
            if (!bestLabel || label.length > bestLabel.length) {
              bestLabel = label;
            }
          }
        });

        if (bestLabel) {
          partialCandidates.push({
            tile: item,
            matchType: 'partial',
            matchedKey: bestLabel,
            matchedLabelLength: bestLabel.length
          });
        }
      });

      const partialCandidate = pickBestCandidate(
        token,
        partialCandidates,
        lexiconEntry
      );

      if (partialCandidate) {
        matched = partialCandidate;
      }
    }

    if (!matched && isSeparatorToken(token)) {
      return {
        token,
        tile: createTextCommunicationCatalogItem(
          token,
          `text-separator-${index}`
        ),
        matchType: 'manual',
        source: 'text'
      };
    }
    return {
      token,
      tile: matched ? matched.tile : null,
      matchType: matched ? matched.matchType : 'none',
      ...(matched && matched.matchedKey !== token
        ? { lookupToken: matched.matchedKey }
        : {})
    };
  });

  if (!options.preSegmented) {
    matches = mergeUnmatchedWithNextToken(matches, catalog, personalTerms);
    segmentation.segments = matches.map(match => match.token);
  }

  const beforeMemory = matches;
  matches = applyWorkspaceCorrectionMemory(
    matches,
    catalog,
    options.correctionMemory
  ).map((item, index) =>
    beforeMemory[index].personalReference ? beforeMemory[index] : item
  );
  // The extra vocabulary belongs to the Universal Core board in the
  // default combined set. A standalone advanced board has a narrower
  // reviewed inventory and must still surface its missing-picture prompts.
  const combinedStock = coreWant && coreRefusal &&
    boards.some(board => board.id === 'jjmlUcQs19');
  if (combinedStock) {
    matches = matches.map((item, index) => {
      if (item.personalReference || item.source === 'corrected' ||
          item.source === 'manual' ||
          (item.matchType === 'manual' && !(item.source === 'text' && isSeparatorToken(item.token)))) return item;
      const image = supplementalImage(item, index, matches);
      if (image === STRUCTURAL) {
        const tile = createTextCommunicationCatalogItem(item.token, 'tyj-grammar-' + index);
        return { ...item, tile, structural: true, matchType: 'exact' };
      }
      if (!image) return item;
      const id = 'tyj-word-' + item.token + '-' + image.split('/').pop();
      const tile = normalizeTile(
        { id, image, label: item.token, vocalization: item.token },
        { id: 'tyj-words', name: '常用词' },
        options.intl
      );
      return { ...item, tile, matchType: 'exact' };
    });
  }
  // Context guards also apply to supplementary and learned pictures.
  matches = applyCommunicationContextGuards(matches, catalog);
  if (matches.map(item => item.token).join('') === text) {
    let cursor = 0;
    matches = matches.map(item => {
      const start = cursor;
      cursor += Array.from(item.token).length;
      return {
        ...item,
        ...(combinedStock ? { stockSource: true } : {}),
        sourceSpan: { start, end: cursor, offsetUnit: 'unicode-code-point' }
      };
    });
  }
  const matchedCount = matches.filter(item => item.tile).length;

  return {
    inputText: text,
    segmentation,
    matches,
    matchRate: matches.length ? matchedCount / matches.length : 0
  };
}

export function matchCommunicationConceptsToTiles(
  concepts,
  boards,
  options = {}
) {
  const normalizedConcepts = (Array.isArray(concepts) ? concepts : [])
    .map(item => String(item || '').trim())
    .filter(Boolean);

  if (!normalizedConcepts.length) {
    return matchTextToCommunicationTiles('', boards, options);
  }

  const baseOptions = { ...options };
  delete baseOptions.preSegmented;

  const combinedMatches = [];
  const combinedSegments = [];

  normalizedConcepts.forEach(concept => {
    const direct = matchTextToCommunicationTiles(concept, boards, {
      ...baseOptions,
      preSegmented: [concept]
    });
    const directItem =
      direct.matches && direct.matches.length === 1 ? direct.matches[0] : null;
    if (directItem && directItem.tile && !directItem.tile.textOnly) {
      combinedMatches.push(directItem);
      combinedSegments.push(directItem.token);
      return;
    }

    // Unmatched compound concept (e.g. "不吃药", "喝茶", "喝水"):
    // fall back to standard segmentation so negation and verb/object tiles split cleanly.
    const fallback = matchTextToCommunicationTiles(
      concept,
      boards,
      baseOptions
    );
    (fallback.matches || []).forEach(item => {
      combinedMatches.push(item);
      combinedSegments.push(item.token);
    });
  });

  const matchedCount = combinedMatches.filter(item => item.tile).length;
  return {
    inputText: normalizedConcepts.join(''),
    segmentation: {
      source: 'omni-concepts-fallback',
      segments: combinedSegments
    },
    matches: combinedMatches,
    matchRate: combinedMatches.length
      ? matchedCount / combinedMatches.length
      : 0
  };
}

// Keep review rows unresolved (and unsendable) while showing meaning-bearing
// words in the preview. Never assign a picture or credit a dictionary hit.
function needsMeaningPlaceholder(item) {
  return !item.tile && /^(?:降压药|止痛药|药水|胰岛素|胶囊|不许|不必|暂停|停用|禁止|冇|不想|不可以|唔要|不用|不能|不只|唔|没|没有|未|还没|不是|不|别|勿|不要|而是|是|已经|已|了|过|完|完了|停药|停服|打针)$/u.test(item.token);
}

export function createCommunicationOutputFromMatches(matches, options = {}) {
  const receiverOutput = options.preserveAutomaticSource === true;
  return (matches || [])
    .filter(
      item =>
        (item.stockSource && !item.tile && /[一-鿿0-9℃]/u.test(item.token)) ||
        (item.stockSource && /[\n\r]/.test(item.token)) ||
        needsMeaningPlaceholder(item) ||
        (item.tile && !(item.tile.textOnly && !String(item.token || '').trim()))
    )
    .map((item, index) => {
      if (!item.tile) {
        return {
          id: item.id || 'unresolved-' + (item.sourceSpan?.start ?? index),
          label: item.token,
          vocalization: item.token,
          image: '',
          textOnly: true,
          unresolvedMeaning: true
        };
      }
      if (item.tile.textOnly) {
        const label = /[\n\r]/.test(item.token) ? '，' : item.token;
        return {
          id: item.tile.id,
          ...(item.structural ? { structural: true } : {}),
          label,
          vocalization: label,
          image: '',
          textOnly: true
        };
      }
      const rawTile = item.tile.tile;
      const matchingVocalization = getCommunicationMatchingVocalization(
        rawTile
      );
      const displayLabel =
        item.tile.displayLabel || rawTile.label || matchingVocalization;
      const vocalization = receiverOutput
        ? matchingVocalization
        : rawTile.vocalization;
      const attribution = getPictogramAttribution(item.tile);
      // Receiving words and choosing a picture are separate operations. Only
      // an explicit manual replacement may change the received utterance.
      // Preserve typed words on stock boards too: a card's standalone
      // subject or politeness prefix can conflict with its sentence.
      const preserveSource =
        (receiverOutput || item.stockSource) &&
        item.matchType !== 'manual' &&
        item.source !== 'manual' &&
        item.source !== 'corrected' &&
        typeof item.token === 'string' &&
        item.token.length > 0;

      return {
        id: item.tile.id,
        ...(item.token === '没' && item.tile.id.startsWith('tyj-word-')
          ? { unresolvedMeaning: true } : {}),
        image: item.tile.tile.image,
        mediaType: item.tile.tile.mediaType,
        video: item.tile.tile.video,
        label: preserveSource ? item.token.replace(/[\r\n]+/g, '，') : displayLabel,
        vocalization: preserveSource
          ? item.token
          : vocalization || displayLabel,
        ...(!receiverOutput && rawTile.standaloneVocalization === true
          ? { standaloneVocalization: true }
          : {}),
        keyPath: item.tile.tile.keyPath,
        backgroundColor: item.tile.tile.backgroundColor,
        ...(isPrivatePerson(item.tile) ? { personId: item.tile.id } : {}),
        ...(attribution ? { attribution } : {})
      };
    });
}
