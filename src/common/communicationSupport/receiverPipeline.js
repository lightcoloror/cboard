import { getCommunicationMatchingVocalization } from './resolvers';
import { HIGH_RISK_FIELDS } from './explicitConfirmationStateMachine';
import {
  applyCommunicationContextGuards,
  buildCommunicationTileCatalog,
  createCommunicationOutputFromMatches,
  createTextCommunicationCatalogItem,
  matchTextToCommunicationTiles
} from './symbolMatching';
import {
  applyMissingTokenResolutions,
  filterMissingTokenResolutionsByCorrectionMemory
} from './missingTokens';

import {
  RECEIVER_PIPELINE_CONTRACT_VERSION,
  getReceiverMatchConfidence,
  hasEquivalentReceiverPicture,
  isUnverifiedManualReceiverPicture,
  isReceiverPunctuation,
  isGrammaticalFunctionWord,
  normalizeReceiverMatchType,
  receiverReviewMatchesSource
} from './receiverContract';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution
} from './pictogramAttribution';
import { isAutomaticCommunicationCandidateAllowed } from './chineseLexicon';
import { assessPictogramCandidate, normalizePictogramSemantics } from './pictogramSemantics';
import { ensureTilePastelBackgroundColor } from './pastelColorGate';
import { isPictogramAllowedInContext } from './pictogramSearchContext';
import { getPersonalPersonTerms } from './personalPeople';
import { projectReceiverSource, receiverStructuralToken } from './receiverSource';
import { receiverConstructionSegments, receiverQualifierPicture } from './receiverQualifiers';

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

  const tile = item.tile.tile;
  return (
    item.tile.displayLabel ||
    tile?.label ||
    getCommunicationMatchingVocalization(tile) ||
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
    ...(match.structural ? { structural: true } : {}),
    ...(match.personalReference
      ? { personalReference: true, personCandidates: match.personCandidates }
      : {}),
    ...(match.lookupToken ? { lookupToken: match.lookupToken } : {}),
    ...(match.sourceSpan ? { sourceSpan: match.sourceSpan } : {}),
    ...(match.source ? { source: match.source } : {})
  }));
}

export function getReceiverMissingTokens(reviewItems) {
  return reviewItems
    .filter(item => !item.tile && !item.personalReference &&
      !isReceiverPunctuation(item.token) && !isGrammaticalFunctionWord(item.token))
    .map(item => item.token);
}

function matchReceiverSource(text, boards, options) {
  if (options.preSegmented) return matchTextToCommunicationTiles(text, boards, options);
  const names = getPersonalPersonTerms(buildCommunicationTileCatalog(boards, options.intl));
  const source = projectReceiverSource(text, names);
  const preSegmented = receiverConstructionSegments(source.matchedText);
  const result = matchTextToCommunicationTiles(source.matchedText, boards,
    preSegmented ? { ...options, preSegmented, preserveSegments: true } : options);
  const matches = [];
  for (const item of result.matches) {
    const span = item.sourceSpan;
    if (!span || source.bounds[span.start] == null || source.bounds[span.end] == null) {
      if (source.text === source.matchedText) return result;
      return matchTextToCommunicationTiles(text, boards, options);
    }
    const start = source.bounds[span.start];
    const end = source.bounds[span.end];
    const token = source.points.slice(start, end).join('');
    const structural = receiverStructuralToken(source.text, token, start);
    const qualifier = !structural && !item.personalReference && !['manual', 'corrected'].includes(item.source) &&
      receiverQualifierPicture(item.token, source.matchedText);
    const tile = structural
      ? createTextCommunicationCatalogItem(token, 'receiver-relation-' + start)
      : qualifier || item.tile;
    matches.push({
      ...item, token, tile,
      ...(structural ? { matchType: 'exact' } : qualifier ? { matchType: 'exact' } : {}),
      ...(item.token !== token ? { lookupToken: item.token } : {}),
      sourceSpan: { ...span, start, end }
    });
  }
  return {
    ...result, inputText: source.text, normalizedText: source.matchedText, matches,
    segmentation: { ...result.segmentation, segments: matches.map(item => item.token) }
  };
}

export function buildReceiverLoopState(text, boards, options = {}) {
  const result = matchReceiverSource(text, boards, options);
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
  const reviewItems = missingTokenRecords.length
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
  const matchedCount = reviewItems.filter(item => item.tile).length;

  return {
    inputText: result.inputText,
    normalizedText: result.normalizedText || result.inputText,
    segmentation: result.segmentation,
    matches: result.matches,
    reviewItems,
    missingTokens: getReceiverMissingTokens(reviewItems),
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
  const pictogramSemantics = normalizePictogramSemantics(sequenceItem.pictogramSemantics);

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
  tile.backgroundColor = ensureTilePastelBackgroundColor(tile, {
    boardId: sequenceItem.boardId,
    resolvedLabel: displayLabel
  }).backgroundColor;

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
  if (
    !entry ||
    entry.direction !== 'receive' ||
    (!Array.isArray(entry.pictogramSequence) && entry.recordStatus !== 'draft')
  ) {
    return null;
  }

  const inputText = String(entry.inputText || '');
  // Storage omits empty sequences: an unfinished text-only draft is still resumable.
  const sequence = (Array.isArray(entry.pictogramSequence)
    ? entry.pictogramSequence
    : []
  ).filter(item => item && (item.originalToken || item.label));
  if (!inputText || (!sequence.length && entry.recordStatus !== 'draft'))
    return null;

  const catalogById = new Map(
    buildCommunicationTileCatalog(boards, options.intl).map(item => [
      item.id,
      item
    ])
  );
  const savedOutput = Array.isArray(entry.output) ? entry.output : [];
  let outputCursor = 0;
  const createId =
    typeof options.createId === 'function'
      ? options.createId
      : createReceiverReviewId;
  let reviewItems = sequence.map(item => {
    const pictogramId = String(item.pictogramId || '').trim();
    const token = String(item.originalToken || item.label || '');
    const outputIndex = Number.isInteger(item.preparedOutputIndex) ? item.preparedOutputIndex : outputCursor;
    const saved = savedOutput[outputIndex];
    if (pictogramId || item.textOnly) outputCursor += 1;
    const aligned = saved && (item.textOnly
      ? saved.textOnly && saved.label === token
      : String(saved.id) === pictogramId);
    let tile =
      item.textOnly === true
        ? createTextCommunicationCatalogItem(
            token,
            aligned ? saved.id : `text-restored-${createId('text')}`
          )
        : pictogramId
        ? (aligned ? createPersistedCatalogItem(item, saved)
          : savedOutput.length ? null : catalogById.get(pictogramId))
        : null;
    if (tile && item.textOnly && aligned) tile.persistedOutput = { ...saved };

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
          item.lookupToken || token,
          tile.displayLabel,
          getCommunicationMatchingVocalization(tile.tile) || tile.displayLabel,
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
      ...(Number.isInteger(item.preparedOutputIndex) ? { preparedOutputIndex: item.preparedOutputIndex } : {})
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
    missingTokens: getReceiverMissingTokens(reviewItems),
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

export function restoreReceiverReviewOrder(inputText, reviewItems) {
  if (reviewItems.length < 2 || reviewItems.some(item => {
    const span = item?.sourceSpan;
    return span?.offsetUnit !== 'unicode-code-point' ||
      !Number.isInteger(span.start) || !Number.isInteger(span.end) ||
      typeof item.token !== 'string' || !item.token.length;
  })) return null;

  const sorted = [...reviewItems].sort((a, b) => a.sourceSpan.start - b.sourceSpan.start);
  if (sorted.every((item, index) => item === reviewItems[index])) return null;

  const source = Array.from(inputText.trim());
  let cursor = 0;
  for (const { token, sourceSpan } of sorted) {
    const end = cursor + Array.from(token).length;
    if (sourceSpan.start !== cursor || sourceSpan.end !== end ||
        source.slice(cursor, end).join('') !== token) return null;
    cursor = end;
  }
  return cursor === source.length ? sorted : null;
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
    getCommunicationMatchingVocalization(candidate.tile) ||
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
      ...(item.structural ? { structural: false } : {}),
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

// Called only after explicit partner confirmation. No correction learning,
// picture substitution, or inferred patient feedback is produced here.
export function prepareReceiverAssistedItems(reviewItems) {
  return reviewItems.reduce((items, item) => !item.tile || isUnverifiedManualReceiverPicture(item)
    ? retainReceiverReviewItemAsText(items, item.id) : items, reviewItems);
}

function hasHistoryPictureEvidence(item, saved, inputText) {
  const picture = item.tile;
  const output = picture?.persistedOutput;
  // Automatic output uses the original token as its caption. Verify the
  // picture's own label separately so a caption cannot vouch for a wrong image.
  if (!saved?.originalToken || !output || item.matchType === 'partial' ||
      (output.label !== picture.displayLabel && output.label !== item.token)) return false;
  if (!isPictogramAllowedInContext(item.token, picture.tile, { sourceText: inputText })) return false;
  if (item.matchType !== 'online') {
    const normalized = projectReceiverSource(inputText).matchedText;
    const qualifier = receiverQualifierPicture(item.lookupToken || item.token, normalized);
    if (qualifier && qualifier.id === picture.id && qualifier.tile.image === output.image) return true;
    return hasEquivalentReceiverPicture(item.lookupToken || item.token, picture);
  }

  const source = getPictogramAttribution(saved);
  const outputSource = getPictogramAttribution(output);
  if (!source || source.provider !== outputSource?.provider ||
      source.originalId !== outputSource?.originalId) return false;
  const evidence = assessPictogramCandidate(item.token, {
    id: picture.id, image: output.image, source, semantics: picture.tile.pictogramSemantics
  });
  // These are the already-confirmed occurrence's reviewed or individually
  // audited matches. A merely related public search result still falls back.
  return evidence.eligible &&
    ['reviewed-source', 'audited-action-destination'].includes(evidence.reason);
}

// A playback is a projection, never an update of the confirmed snapshot.
export function buildReceiverHistoryPlayback(record, originalSnapshot = record) {
  const inputText = String(record?.inputText || record?.sentence || '');
  const restored = restoreReceiverLoopState(record, []);
  const savedSequence = (Array.isArray(record?.pictogramSequence) ? record.pictogramSequence : [])
    .filter(item => item && (item.originalToken || item.label));
  let needsReview = false;
  let reviewItems;
  if (!restored || !receiverReviewMatchesSource(inputText, restored.reviewItems)) {
    needsReview = true;
    reviewItems = inputText ? retainReceiverReviewItemAsText([{ id: 'original', token: inputText }], 'original') : [];
  } else {
    reviewItems = restored.reviewItems.map((item, index) => {
      if (item.tile?.textOnly) return item;
      if (hasHistoryPictureEvidence(item, savedSequence[index], inputText)) return item;
      needsReview = true;
      return retainReceiverReviewItemAsText([item], item.id)[0];
    });
  }
  const entry = buildReceiverHistoryEntry(inputText, reviewItems);
  return {
    inputText,
    reviewItems,
    needsReview,
    sequence: entry.pictogramSequence,
    items: entry.output.map((item, index) => ({ ...item, originalToken: reviewItems[index]?.token || inputText })),
    snapshotItems: (Array.isArray(originalSnapshot?.output) ? originalSnapshot.output : [])
      .filter(item => item && typeof item.label === 'string')
  };
}

export function buildReceiverOutputPreview(reviewItems) {
  return reviewItems.flatMap(item => item.tile && item.tile.persistedOutput
    ? [{ ...item.tile.persistedOutput }]
    : createCommunicationOutputFromMatches([item], { preserveAutomaticSource: true }));
}

export function buildReceiverHistoryEntry(inputText, reviewItems) {
  const safeReviewItems = Array.isArray(reviewItems)
    ? reviewItems.filter(item => item && typeof item === 'object')
    : [];
  const outputItems = [];
  const pictogramSequence = safeReviewItems.map(item => {
    const matchType = normalizeReceiverMatchType(item && item.matchType);
    const tile = item && item.tile;
    // Meaning placeholders also consume an output index. Index by the
    // emitted occurrence, not by the review row (or by a repeated tile ID).
    const prepared = buildReceiverOutputPreview([item]);
    const emitsOutput = prepared.length > 0;
    const preparedOutputIndex = outputItems.length;
    outputItems.push(...prepared);
    const explicitSource = String((item && item.source) || '').trim();
    const attribution = getPictogramAttribution(tile);
    const provider = String((attribution && attribution.provider) || '').trim();
    const pictogramSemantics = matchType === 'online'
      ? normalizePictogramSemantics(tile?.tile?.pictogramSemantics) : null;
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
      ...(emitsOutput ? { preparedOutputIndex } : {}),
      ...(attribution ? { attribution } : {}),
      ...(pictogramSemantics ? { pictogramSemantics } : {})
    };
  });

  return {
    contractVersion: RECEIVER_PIPELINE_CONTRACT_VERSION,
    direction: 'receive',
    inputText,
    labels: outputItems.map(item => item.label).filter(Boolean),
    output: outputItems,
    pictogramSequence
  };
}


// Output is always based on the whole original, including during segmented viewing.
export function buildReceiverConfirmationSnapshot(inputText, reviewItems) {
  const text = inputText.trim();
  const complete = Boolean(text && reviewItems.length && reviewItems.every(item => item.tile));
  return {
    inputText,
    reviewItems,
    requiredFields: HIGH_RISK_FIELDS,
    candidates: [{ id: 'receiver-original', text, presentedFields: complete ? HIGH_RISK_FIELDS : [] }]
  };
}
