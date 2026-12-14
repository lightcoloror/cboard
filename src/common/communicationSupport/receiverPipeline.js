import {
  applyCommunicationContextGuards,
  buildCommunicationTileCatalog,
  createCommunicationOutputFromMatches,
  createTextCommunicationCatalogItem,
  matchTextToCommunicationTiles,
  matchCommunicationConceptsToTiles
} from './symbolMatching';
import {
  applyMissingTokenResolutions,
  filterMissingTokenResolutionsByCorrectionMemory
} from './missingTokens';

import {
  RECEIVER_PIPELINE_CONTRACT_VERSION,
  buildReceiverMeaningAssessment,
  getReceiverMatchConfidence,
  hasEquivalentReceiverPicture,
  isUnverifiedManualReceiverPicture,
  normalizeReceiverMatchType,
  receiverReviewMatchesSource
} from './receiverContract';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution
} from './pictogramAttribution';
import { isAutomaticCommunicationCandidateAllowed } from './chineseLexicon';
import {
  assessPictogramCandidate,
  normalizePictogramSemantics
} from './pictogramSemantics';
import { isPictogramAllowedInContext } from './pictogramSearchContext';
import { isQuestionNegationAt } from './receiverReading';
import {
  prepareReceiverSequence,
  readReceiverSnapshot
} from './receiverOutputEvidence';
import {
  receiverQualifierTiles,
  receiverQualifierLabel,
  qualifierPictureAgrees
} from './receiverQualifiers';

const tonightTokens = new Set(['今晚', '今夜', '今天晚上']);
const tonightPicture = {
  id: 'tuyujia-receiver-tonight',
  label: '今晚',
  vocalization: '今晚',
  image: '/symbols/mulberry/tuyujia-today-tonight.png',
  communicationCategory: 'time',
  pictogramAttribution: {
    provider: 'tuyujia-curated',
    originalId: 'today-tonight',
    name: '图语家组合图 / Mulberry Symbols',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    author: 'Mulberry Symbols by Steve Lee',
    authorUrl: 'https://mulberrysymbols.org',
    sourceUrl:
      'https://github.com/mulberrysymbols/mulberry-symbols/blob/master/docs/README.md#licence',
    repoKey: 'tuyujia-curated'
  }
};

const receiverBuiltinBoard = {
  id: 'tuyujia-receiver-builtins',
  name: '内置图卡',
  tiles: [
    {
      id: 'tuyujia-builtin-corrective-no',
      label: '不是',
      vocalization: '不是',
      image: '/symbols/arasaac/no.png',
      communicationCategory: 'core',
      pictogramProvider: 'arasaac',
      pictogramOriginalId: 'no.png'
    },
    {
      id: 'tuyujia-builtin-walk',
      label: '步行',
      vocalization: '步行',
      image: '/symbols/mulberry/walk_,_to.svg',
      communicationCategory: 'actions'
    },
    {
      id: 'tuyujia-builtin-drink-water',
      label: '喝水',
      vocalization: '喝水',
      image: '/symbols/arasaac/picinterpreter-care/37207.png',
      communicationCategory: 'actions',
      pictogramProvider: 'arasaac',
      pictogramOriginalId: '37207'
    },
    tonightPicture,
    ...receiverQualifierTiles,
    {
      id: 'Hy68mAcpQ9Kb',
      label: '二',
      vocalization: '二',
      image: '/symbols/mulberry/two.svg',
      communicationCategory: 'numbers'
    }
  ]
};

export {
  RECEIVER_LOW_CONFIDENCE_THRESHOLD,
  RECEIVER_PIPELINE_CONTRACT_VERSION,
  buildReceiverMatchQuality,
  buildReceiverMeaningAssessment,
  isReceiverPunctuation,
  isUnverifiedManualReceiverPicture,
  getReceiverMatchConfidence,
  normalizeReceiverMatchType
} from './receiverContract';

function getReceiverItemDisplayLabel(item) {
  if (!item || !item.tile) {
    return '';
  }

  return (
    item.tile.displayLabel ||
    (item.tile.tile && (item.tile.tile.label || item.tile.tile.vocalization)) ||
    ''
  );
}
export function createReceiverReviewId(prefix = 'review') {
  return (
    prefix +
    '_' +
    Math.random()
      .toString(36)
      .slice(2, 10)
  );
}

export function buildReceiverReviewItems(
  matches,
  createId = createReceiverReviewId
) {
  return (matches || []).map(match => ({
    id: createId('review'),
    token: match.token,
    tile: match.tile,
    matchType: match.matchType,
    ...(match.personalReference
      ? { personalReference: true, personCandidates: match.personCandidates }
      : {}),
    ...(match.lookupToken ? { lookupToken: match.lookupToken } : {}),
    ...(match.sourceSpan ? { sourceSpan: match.sourceSpan } : {}),
    ...(match.source ? { source: match.source } : {}),
    ...(match.correctionDecision
      ? { correctionDecision: match.correctionDecision }
      : {})
  }));
}

// In A-not-A questions a split 不 / 没 / 唔 is not a separate refusal.
// Use the original occurrence, so a later “不喝” keeps its own negation.
function isQuestionFragment(item, points) {
  const span = item.sourceSpan;
  return (
    span?.offsetUnit === 'unicode-code-point' &&
    isQuestionNegationAt(points, span.start) &&
    points.slice(span.start, span.end).join('') === item.token
  );
}

export function buildReceiverLoopState(text, boards, options = {}) {
  const { concepts, ...matchOptions } = options;
  let result;
  if (concepts?.length) {
    const matches = matchCommunicationConceptsToTiles(
      concepts,
      boards,
      matchOptions
    );
    result = {
      inputText: text,
      matches,
      segmentation: {
        source: 'omni-audio',
        segments: matches.map(match => match.token)
      },
      matchRate: 0
    };
  } else {
    result = matchTextToCommunicationTiles(text, boards, matchOptions);
  }
  const initialReviewItems = buildReceiverReviewItems(
    result.matches,
    options.createId
  );
  const missingTokenRecords = Array.isArray(options.missingTokenRecords)
    ? options.missingTokenRecords
    : [];
  const applicableMissingTokenRecords = filterMissingTokenResolutionsByCorrectionMemory(
    missingTokenRecords,
    options.correctionMemory
  );
  const catalog = missingTokenRecords.length
    ? buildCommunicationTileCatalog(boards, options.intl)
    : [];
  const resolvedReviewItems = missingTokenRecords.length
    ? applyCommunicationContextGuards(
        applyMissingTokenResolutions(
          initialReviewItems,
          applicableMissingTokenRecords,
          catalog,
          result.inputText
        ),
        catalog
      )
    : initialReviewItems;
  let preceding = '';
  let builtinCatalog;
  const source = Array.from(result.inputText || '');
  const matchedItems = resolvedReviewItems.map(item => {
    if (isQuestionFragment(item, source)) {
      preceding += item.token;
      return { ...item, tile: null, matchType: 'none' };
    }
    const isCorrectiveNegation =
      item.token === '不是' && !/(?:^|[^不])是$/u.test(preceding);
    // Two before the cup measure, only at an attested boundary. Exclude
    // approximate quantities (一两杯) and unrelated meanings of 两.
    const span = item.sourceSpan;
    const twoCups =
      /^[两兩二]$/u.test(item.token) &&
      span &&
      source.slice(span.start, span.end).join('') === item.token &&
      source[span.end] === '杯' &&
      (!span.start ||
        /[喝饮飲要拿倒给給買买来來，。！？、\s]/u.test(source[span.start - 1]));
    const qualifier = receiverQualifierLabel(item.token, result.inputText);
    const neutralDrinkWaterFallback =
      item.token === '喝水' && Array.isArray(boards) && boards.length > 0;
    const builtinLabel =
      qualifier ||
      (tonightTokens.has(item.token) ? '今晚' : twoCups ? '二' : item.token);
    preceding += item.token;
    if (
      (!isCorrectiveNegation &&
        item.token !== '步行' &&
        !neutralDrinkWaterFallback &&
        builtinLabel !== '今晚' &&
        !twoCups &&
        !qualifier) ||
      item.tile ||
      item.personalReference
    )
      return item;
    // Saved boards can pre-date these reviewed bundled pictures.
    builtinCatalog =
      builtinCatalog ||
      buildCommunicationTileCatalog([receiverBuiltinBoard], options.intl);
    const tile = builtinCatalog.find(
      candidate => candidate.displayLabel === builtinLabel
    );
    if (!tile) return item;
    const picture =
      builtinLabel === item.token
        ? tile
        : {
            ...tile,
            displayLabel: item.token,
            labels: [item.token],
            tile: { ...tile.tile, label: item.token, vocalization: item.token }
          };
    return { ...item, tile: picture, matchType: 'exact' };
  });
  const reviewItems = addReviewedMedicinePictures(
    result.inputText || String(text || ''),
    matchedItems,
    options
  );
  const matchedCount = reviewItems.filter(item => item.tile).length;

  return {
    inputText: result.inputText,
    segmentation:
      reviewItems === matchedItems
        ? result.segmentation
        : {
            ...result.segmentation,
            segments: reviewItems.map(item => item.token)
          },
    matches: result.matches,
    reviewItems,
    missingTokens: reviewItems
      .filter(item => !item.tile && !item.personalReference)
      .map(item => item.token),
    outputPreview: buildReceiverOutputPreview(reviewItems),
    matchRate: reviewItems.length
      ? matchedCount / reviewItems.length
      : result.matchRate
  };
}

function createPersistedCatalogItem(sequenceItem, outputItem) {
  const pictogramId = String(sequenceItem.pictogramId || '').trim();
  if (!pictogramId || !outputItem || !outputItem.image) return null;
  const pictogramAttribution =
    getPictogramAttribution(sequenceItem) ||
    getPictogramAttribution(outputItem);
  const pictogramSemantics = normalizePictogramSemantics(
    sequenceItem.pictogramSemantics
  );

  const displayLabel = String(
    sequenceItem.label ||
      outputItem.label ||
      sequenceItem.originalToken ||
      pictogramId
  ).trim();
  const tile = {
    id: pictogramId,
    label: displayLabel,
    vocalization: String(outputItem.vocalization || displayLabel).trim(),
    image: outputItem.image,
    ...(outputItem.mediaType ? { mediaType: outputItem.mediaType } : {}),
    ...(outputItem.video ? { video: outputItem.video } : {}),
    ...(pictogramAttribution ? { pictogramAttribution } : {}),
    ...(pictogramSemantics ? { pictogramSemantics } : {})
  };
  if (outputItem.personId) tile.semanticDomain = 'people';
  if (outputItem.personId) tile.personId = outputItem.personId;
  if (outputItem.keyPath) tile.keyPath = outputItem.keyPath;
  if (outputItem.backgroundColor) {
    tile.backgroundColor = outputItem.backgroundColor;
  }

  return {
    id: pictogramId,
    tile,
    persistedOutput: { ...outputItem },
    ...(pictogramAttribution ? { pictogramAttribution } : {}),
    boardId: String(sequenceItem.boardId || ''),
    boardName: '已保存图片',
    displayLabel,
    labels: [displayLabel],
    synonyms: [],
    excludeTokens: [],
    semanticDomain: outputItem.personId ? 'people' : null
  };
}

export function restoreReceiverLoopState(entry, boards, options = {}) {
  return restoreReceiverSnapshot(
    entry,
    readReceiverSnapshot(entry),
    boards,
    options
  );
}

function restoreReceiverSnapshot(entry, snapshot, boards, options) {
  if (
    !entry ||
    entry.direction !== 'receive' ||
    (!Array.isArray(entry.pictogramSequence) && entry.recordStatus !== 'draft')
  ) {
    return null;
  }

  const inputText = String(entry.inputText || '');
  // Storage omits empty sequences: an unfinished text-only draft is still resumable.
  const { sequence } = snapshot;
  if (!inputText || (!sequence.length && entry.recordStatus !== 'draft'))
    return null;

  const catalogById = new Map(
    buildCommunicationTileCatalog(boards, options.intl).map(item => [
      item.id,
      item
    ])
  );
  const createId =
    typeof options.createId === 'function'
      ? options.createId
      : createReceiverReviewId;
  let reviewItems = sequence.map((item, index) => {
    const pictogramId = String(item.pictogramId || '').trim();
    const token = String(item.originalToken || item.label || '');
    const saved = snapshot.aligned[index];
    let tile =
      item.textOnly === true
        ? createTextCommunicationCatalogItem(
            token,
            saved ? saved.id : `text-restored-${createId('text')}`
          )
        : pictogramId
        ? saved
          ? createPersistedCatalogItem(item, saved)
          : snapshot.allowCatalog
          ? catalogById.get(pictogramId)
          : null
        : null;
    if (tile && item.textOnly && saved) tile.persistedOutput = { ...saved };

    // Drafts may outlive a dictionary repair. Recheck automatic choices while
    // preserving manual order, explicit choices, text and completed history.
    const matchType = normalizeReceiverMatchType(item.matchType);
    const explicitChoice = ['manual', 'corrected'].includes(item.source);
    const automatic =
      !explicitChoice &&
      ['exact', 'synonym', 'lexicon', 'partial', 'ai'].includes(matchType);
    if (
      entry.recordStatus === 'draft' &&
      tile &&
      !tile.textOnly &&
      automatic &&
      (matchType === 'partial' ||
        !isAutomaticCommunicationCandidateAllowed(
          token,
          tile.displayLabel,
          tile.tile.vocalization || tile.displayLabel,
          tile.tile
        ))
    ) {
      tile = null;
    }

    return {
      id: createId('review'),
      token,
      tile: tile || null,
      matchType: tile ? matchType : 'none',
      ...(item.lookupToken ? { lookupToken: item.lookupToken } : {}),
      ...(item.sourceSpan ? { sourceSpan: item.sourceSpan } : {}),
      ...(item.source ? { source: String(item.source) } : {}),
      ...(Number.isInteger(item.preparedOutputIndex)
        ? { preparedOutputIndex: item.preparedOutputIndex }
        : {})
    };
  });
  if (entry.recordStatus === 'draft') {
    reviewItems = applyCommunicationContextGuards(
      reviewItems,
      Array.from(catalogById.values()),
      { preserveExplicitChoices: true }
    );
  }
  const outputPreview = buildReceiverOutputPreview(reviewItems);
  const matchedCount = reviewItems.filter(item => item.tile).length;

  return {
    inputText,
    segmentation: {
      segments: reviewItems.map(item => item.token).filter(Boolean),
      engine: 'persisted-receiver-record'
    },
    matches: reviewItems,
    reviewItems,
    missingTokens: reviewItems
      .filter(item => !item.tile && !item.personalReference)
      .map(item => item.token),
    outputPreview,
    matchRate: reviewItems.length ? matchedCount / reviewItems.length : 0
  };
}

export function moveReceiverReviewItem(reviewItems, itemId, offset) {
  const currentIndex = reviewItems.findIndex(item => item.id === itemId);
  const targetIndex = currentIndex + offset;

  if (
    currentIndex < 0 ||
    targetIndex < 0 ||
    targetIndex >= reviewItems.length
  ) {
    return reviewItems;
  }

  const nextItems = reviewItems.slice();
  const currentItem = nextItems[currentIndex];
  nextItems.splice(currentIndex, 1);
  nextItems.splice(targetIndex, 0, currentItem);
  return nextItems;
}

export function deleteReceiverReviewItem(reviewItems, itemId) {
  return reviewItems.filter(item => item.id !== itemId);
}

export function insertReceiverReviewItem(
  reviewItems,
  afterItemId,
  candidate,
  { itemId = createReceiverReviewId('review') } = {}
) {
  if (!candidate || !candidate.tile) {
    return reviewItems;
  }

  const nextItems = reviewItems.slice();
  const targetIndex = nextItems.findIndex(item => item.id === afterItemId);
  const displayLabel =
    candidate.displayLabel ||
    candidate.tile.label ||
    candidate.tile.vocalization ||
    '';
  const insertedItem = {
    id: itemId,
    token: String(displayLabel).trim(),
    tile: candidate,
    matchType: 'manual',
    source: 'manual'
  };

  nextItems.splice(
    targetIndex >= 0 ? targetIndex + 1 : nextItems.length,
    0,
    insertedItem
  );
  return nextItems;
}

export function replaceReceiverReviewItem(reviewItems, itemId, candidate) {
  return reviewItems.map(item => {
    if (item.id !== itemId) {
      return item;
    }

    return {
      ...item,
      tile: candidate,
      personCandidates: [],
      matchType: 'manual',
      source: candidate && candidate.textOnly ? 'text' : 'corrected'
    };
  });
}

export function retainReceiverReviewItemAsText(reviewItems, itemId) {
  const item = reviewItems.find(value => value.id === itemId);
  if (!item) return reviewItems;
  return replaceReceiverReviewItem(
    reviewItems,
    itemId,
    createTextCommunicationCatalogItem(item.token, `text-${itemId}`)
  );
}

const MEDICATION_ACTION = '吃药|服用药物|服药|用药|食[药藥]';
const MEDICATION_PICTURE_ID = 'reviewed-action-30117';
const MEDICATION_CARDS = {
  optional: {
    id: 'tuyujia-receiver-no-need-medicine',
    asset: 'no-need-to-take-medicine'
  },
  repeat: {
    id: 'tuyujia-receiver-no-need-repeat-medicine',
    asset: 'no-need-to-retake-medicine'
  },
  question: {
    id: 'tuyujia-receiver-medicine-question',
    asset: 'whether-to-take-medicine'
  },
  repeatQuestion: {
    id: 'tuyujia-receiver-repeat-medicine-question',
    asset: 'whether-to-retake-medicine'
  }
};
const REVIEWED_MEDICATION_IDS = new Set(
  Object.values(MEDICATION_CARDS).map(card => card.id)
);
const MEDICATION_NEGATION_PICTURES = new Map([
  ['不要吃药', { token: '不要', picture: 'pi-home-dont-want' }],
  ['不吃药', { token: '不', picture: 'SkBQMRqpX5t-' }]
]);

function medicineCardImage(card) {
  return `/symbols/mulberry/tuyujia-${card.asset}.png`;
}

function reviewedMedicineSpans(text) {
  // Match whole, supported clauses. A question must retain its question card,
  // and a statement with “再” must retain the repeat cue on the same action.
  const spans = new Map();
  for (const match of text.matchAll(
    /(?:^|[，。！？!?；;、,.]|[啊呀](?=\s*[我你他她佢您]))\s*(?:[我你他她佢](?:们|哋)?|您)?\s*((?:不用|不需要|不必|无需|要不要)再?吃药)(?=\s*[𡃉㗎喇啦啊呀吖]*\s*([。；;.!！?？](?![.。!?？！])|$))/gu
  )) {
    const token = match[1];
    const question = token.startsWith('要不要');
    if (!question && /[?？]/u.test(match[2])) continue;
    const repeats = token.endsWith('再吃药');
    const card = question
      ? MEDICATION_CARDS[repeats ? 'repeatQuestion' : 'question']
      : MEDICATION_CARDS[repeats ? 'repeat' : 'optional'];
    const end = match.index + match[0].length;
    spans.set(end - token.length, { end, card });
  }
  return spans;
}

function locateReceiverItems(text, items) {
  let offset = 0;
  return items.map(item => {
    const start = text.indexOf(item.token, offset);
    const end = start + item.token.length;
    if (start >= 0) offset = end;
    return { item, start, end };
  });
}

function addReviewedMedicinePictures(text, items, { intl, preSegmented }) {
  const spans = reviewedMedicineSpans(text);
  if (!spans.size || !receiverReviewMatchesSource(text, items)) return items;
  const locations = locateReceiverItems(text, items);
  if (locations.some(({ start }) => start < 0)) return items;
  const combined = items.slice();
  for (const [start, { end, card }] of [...spans].reverse()) {
    const first = locations.findIndex(location => location.start === start);
    const last = locations.findIndex(location => location.end === end);
    if (first < 0 || last < first || (preSegmented && first !== last)) continue;
    const group = items.slice(first, last + 1);
    if (
      group.some(
        item =>
          item.personalReference ||
          item.source === 'manual' ||
          item.source === 'corrected'
      )
    )
      continue;
    const token = text.slice(start, end);
    const [tile] = buildCommunicationTileCatalog(
      [
        {
          id: 'tuyujia-receiver-builtins',
          tiles: [
            {
              id: card.id,
              label: token,
              vocalization: token,
              image: medicineCardImage(card),
              communicationCategory: 'actions',
              pictogramAttribution: {
                provider: 'tuyujia-curated',
                originalId: card.asset,
                name: '图语家组合图 / Mulberry Symbols',
                license: 'CC BY-SA 4.0',
                licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
                author: 'Mulberry Symbols by Steve Lee',
                authorUrl: 'https://mulberrysymbols.org',
                sourceUrl:
                  'https://github.com/mulberrysymbols/mulberry-symbols/blob/master/docs/README.md#licence',
                repoKey: 'tuyujia-curated'
              }
            }
          ]
        }
      ],
      intl
    );
    const startOffset = Array.from(text.slice(0, start)).length;
    combined.splice(first, group.length, {
      id: group[0].id,
      token,
      tile,
      matchType: 'exact',
      sourceSpan: {
        start: startOffset,
        end: startOffset + Array.from(token).length,
        offsetUnit: 'unicode-code-point'
      }
    });
  }
  return combined;
}

export function protectReceiverDisplayItems(inputText, reviewItems) {
  const text = String(inputText || '');
  const points = Array.from(text);
  const aligned = receiverReviewMatchesSource(text, reviewItems);
  const conflicts = new Set(
    buildReceiverMeaningAssessment(text, reviewItems)
      .unresolvedMeaningItems.filter(item =>
        [
          'partial-meaning',
          'candidate-partial-meaning',
          'manual-picture-unverified'
        ].includes(item.reason)
      )
      .map(item => item.itemId)
  );
  reviewItems.forEach(item => {
    if (isQuestionFragment(item, points) || !qualifierPictureAgrees(item, text, aligned))
      conflicts.add(item.id);
  });
  const restrictions = [
    ...text.matchAll(
      new RegExp(
        `(不得不|要不要|用不用|需不需要|可不可以|能不能|不需要|不用|不必|无需|不要|不能|不可|禁止|别|不|唔使|唔好)\\s*(?:(?:先|再|现在|马上)\\s*)?(?:${MEDICATION_ACTION})`,
        'gu'
      )
    )
  ].filter(match => match[1] !== '不得不');
  const departurePositions = new Set(
    [
      ...text.matchAll(
        /(?:别(?:先)?|不要(?:先)?|先别|先不要)走(?=[，、,]\s*等)/gu
      )
    ].map(match => match.index + match[0].length - 1)
  );
  if (restrictions.length || departurePositions.size) {
    const occurrences = locateReceiverItems(text, reviewItems);
    if (
      !receiverReviewMatchesSource(text, reviewItems) ||
      occurrences.some(({ start }) => start < 0)
    ) {
      // If an edited sequence cannot be aligned, a medication image must not
      // stand in for the original restricted action.
      if (restrictions.length) {
        const medication = new RegExp(MEDICATION_ACTION, 'u');
        reviewItems.forEach(item => {
          if (
            medication.test(item.token) ||
            item.tile?.id === MEDICATION_PICTURE_ID ||
            REVIEWED_MEDICATION_IDS.has(item.tile?.id)
          )
            conflicts.add(item.id);
        });
      }
    } else {
      occurrences.forEach(({ item, start }) => {
        // In “别先走，等家属”, 走 means leaving, independently of travel mode.
        if (
          departurePositions.has(start) &&
          item.token === '走' &&
          item.tile?.id === 'tuyujia-builtin-walk'
        )
          conflicts.add(item.id);
      });
      const reviewedSpans = reviewedMedicineSpans(text);
      for (const match of restrictions) {
        const group = occurrences
          .filter(
            ({ start, end }) =>
              start < match.index + match[0].length && end > match.index
          )
          .map(({ item }) => item);
        const modifier = MEDICATION_NEGATION_PICTURES.get(match[0]);
        const reviewedNegation =
          modifier &&
          group.length === 2 &&
          group.every(
            (item, index) =>
              item.tile?.id ===
                (index === 0 ? modifier.picture : MEDICATION_PICTURE_ID) &&
              item.token === (index === 0 ? modifier.token : '吃药') &&
              !conflicts.has(item.id)
          );
        const compound = group[0];
        const span = reviewedSpans.get(match.index);
        const reviewedCompound =
          span?.end === match.index + match[0].length &&
          group.length === 1 &&
          compound.token === match[0] &&
          compound.tile?.id === span.card.id &&
          compound.tile.tile?.image === medicineCardImage(span.card);
        if (!reviewedNegation && !reviewedCompound)
          group.forEach(item => conflicts.add(item.id));
      }
    }
  }
  return reviewItems.reduce(
    (items, item) =>
      conflicts.has(item.id) && item.tile && !item.tile.textOnly
        ? retainReceiverReviewItemAsText(items, item.id)
        : items,
    reviewItems
  );
}

// Called only after explicit partner confirmation. No correction learning,
// picture substitution, or inferred patient feedback is produced here.
export function prepareReceiverAssistedItems(
  reviewItems,
  inputText = reviewItems.map(item => item.token).join('')
) {
  const safeItems = protectReceiverDisplayItems(inputText, reviewItems);
  return safeItems.reduce(
    (items, item) =>
      !item.tile || isUnverifiedManualReceiverPicture(item)
        ? retainReceiverReviewItemAsText(items, item.id)
        : items,
    safeItems
  );
}

function hasHistoryPictureEvidence(item, saved, inputText) {
  const picture = item.tile;
  const output = picture?.persistedOutput;
  // Automatic output uses the original token as its caption. Verify the
  // picture's own label separately so a caption cannot vouch for a wrong image.
  if (
    !saved?.originalToken ||
    !output ||
    item.matchType === 'partial' ||
    (output.label !== picture.displayLabel && output.label !== item.token)
  )
    return false;
  if (!qualifierPictureAgrees(item, inputText, true)) return false;
  if (
    !isPictogramAllowedInContext(item.token, picture.tile, {
      sourceText: inputText
    })
  )
    return false;
  if (item.matchType !== 'online')
    return hasEquivalentReceiverPicture(item.token, picture);

  const source = getPictogramAttribution(saved);
  const outputSource = getPictogramAttribution(output);
  if (
    !source ||
    source.provider !== outputSource?.provider ||
    source.originalId !== outputSource?.originalId
  )
    return false;
  const evidence = assessPictogramCandidate(item.token, {
    id: picture.id,
    image: output.image,
    source,
    semantics: picture.tile.pictogramSemantics
  });
  // These are the already-confirmed occurrence's reviewed or individually
  // audited matches. A merely related public search result still falls back.
  return (
    evidence.eligible &&
    ['reviewed-source', 'audited-action-destination'].includes(evidence.reason)
  );
}

// A playback is a projection, never an update of the confirmed snapshot.
export function buildReceiverHistoryPlayback(
  record,
  originalSnapshot = record
) {
  const inputText = String(record?.inputText || record?.sentence || '');
  const snapshot = readReceiverSnapshot(record);
  const archive =
    originalSnapshot === record
      ? snapshot
      : readReceiverSnapshot(originalSnapshot);
  const restored = restoreReceiverSnapshot(record, snapshot, [], {});
  const savedSequence = snapshot.sequence;
  let needsReview = snapshot.needsReview || archive.needsReview;
  let reviewItems;
  if (
    !restored ||
    !receiverReviewMatchesSource(inputText, restored.reviewItems)
  ) {
    needsReview = true;
    reviewItems = inputText
      ? retainReceiverReviewItemAsText(
          [{ id: 'original', token: inputText }],
          'original'
        )
      : [];
  } else {
    const points = Array.from(inputText);
    reviewItems = restored.reviewItems.map((item, index) => {
      if (item.tile?.textOnly) return item;
      if (!isQuestionFragment(item, points) &&
          hasHistoryPictureEvidence(item, savedSequence[index], inputText))
        return item;
      needsReview = true;
      return retainReceiverReviewItemAsText([item], item.id)[0];
    });
  }
  const entry = buildReceiverHistoryEntry(inputText, reviewItems);
  // Rebuilding a display projection is not a new confirmation. A legacy row
  // must not gain a path or an index that was absent from the saved record.
  entry.pictogramSequence.forEach((row, index) => {
    const saved = savedSequence[index];
    if (saved?.preparedOutputIndex !== row.preparedOutputIndex)
      delete row.preparedOutputIndex;
    if (saved?.preparedImage !== row.preparedImage)
      delete row.preparedImage;
  });
  return {
    inputText,
    reviewItems,
    needsReview,
    sequence: entry.pictogramSequence,
    items: entry.output.map((item, index) => ({
      ...item,
      originalToken: reviewItems[index]?.token || inputText
    })),
    snapshotItems: archive.snapshotItems
  };
}

export function buildReceiverOutputPreview(reviewItems) {
  return reviewItems.flatMap(item =>
    item.tile && item.tile.persistedOutput
      ? [{ ...item.tile.persistedOutput }]
      : createCommunicationOutputFromMatches([item], {
          preserveAutomaticSource: true
        })
  );
}

export function buildReceiverHistoryEntry(
  inputText,
  reviewItems,
  originalInputText = ''
) {
  const safeReviewItems = Array.isArray(reviewItems)
    ? reviewItems.filter(item => item && typeof item === 'object')
    : [];
  const outputItems = buildReceiverOutputPreview(safeReviewItems);
  const pictogramSequence = safeReviewItems.map(item => {
    const matchType = normalizeReceiverMatchType(item && item.matchType);
    const tile = item && item.tile;
    const explicitSource = String((item && item.source) || '').trim();
    const attribution = getPictogramAttribution(tile);
    const provider = String((attribution && attribution.provider) || '').trim();
    const pictogramSemantics =
      matchType === 'online'
        ? normalizePictogramSemantics(tile?.tile?.pictogramSemantics)
        : null;
    const source = !tile
      ? 'unresolved'
      : provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
      ? 'user'
      : matchType === 'online' &&
        (provider === 'arasaac' || provider === 'opensymbols')
      ? provider
      : explicitSource || (matchType === 'online' ? 'online' : 'local_dict');

    return {
      pictogramId: tile && !tile.textOnly ? tile.id : null,
      label: getReceiverItemDisplayLabel(item) || String(item.token || ''),
      source,
      boardId: (tile && tile.boardId) || '',
      matchType,
      confidence: getReceiverMatchConfidence(matchType),
      originalToken: String((item && item.token) || ''),
      ...(tile && tile.textOnly ? { textOnly: true } : {}),
      ...(item.lookupToken ? { lookupToken: item.lookupToken } : {}),
      ...(item.sourceSpan ? { sourceSpan: item.sourceSpan } : {}),
      ...(attribution ? { attribution } : {}),
      ...(pictogramSemantics ? { pictogramSemantics } : {})
    };
  });

  return {
    contractVersion: RECEIVER_PIPELINE_CONTRACT_VERSION,
    direction: 'receive',
    inputText,
    ...(typeof originalInputText === 'string' &&
    originalInputText.trim() &&
    originalInputText !== inputText
      ? { originalInputText }
      : {}),
    labels: outputItems.map(item => item.label).filter(Boolean),
    output: outputItems,
    pictogramSequence: prepareReceiverSequence(pictogramSequence, outputItems)
  };
}
