import {
  DEVICE_PRIVATE_RUNTIME_PICTOGRAM_PROVIDER,
  buildRuntimeCommunicationCatalogItem,
  normalizeRuntimePictogram
} from './runtimePictogram';
import {
  findChineseCommunicationEntry,
  isAutomaticCommunicationCandidateAllowed
} from './chineseLexicon';
import {
  assessPictogramCandidateList,
  rankPictogramCandidates
} from './pictogramSemantics';
import { isPictogramAllowedInContext } from './pictogramSearchContext';
import { applyCommunicationContextGuards } from './symbolMatching';
import {
  isContextSensitiveCorrectionToken,
  normalizeCorrectionContextScope,
  resolveCorrectionContextScope
} from './correctionMemory';
import {
  expressionVisualIntent,
  isPublicPictogramReviewIntent,
  receiverVisualIntent,
  validatePictogramVisualReview
} from './pictogramVisualReview';

export const MISSING_TOKEN_STATUSES = {
  new: 'new',
  suggested: 'suggested',
  resolved: 'resolved',
  ignored: 'ignored'
};

export const MAX_MISSING_TOKEN_SAMPLES = 5;
export const MAX_MISSING_TOKEN_SUGGESTIONS = 4;

export function normalizeMissingTokenText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

export function normalizeMissingTokenSuggestions(
  value,
  legacyValue = null,
  token = null
) {
  const seen = new Set();
  const values = [...(Array.isArray(value) ? value : []), legacyValue];

  const normalized = values
    .map(normalizeMissingTokenPicture)
    .filter(pictogram => {
      if (!pictogram || (!token && seen.has(pictogram.id))) return false;
      seen.add(pictogram.id);
      return true;
    });
  return token
    ? rankPictogramCandidates(token, normalized, {
        limit: MAX_MISSING_TOKEN_SUGGESTIONS
      })
    : normalized.slice(0, MAX_MISSING_TOKEN_SUGGESTIONS);
}

function normalizeMissingTokenPicture(value) {
  const picture = normalizeRuntimePictogram(value);
  if (!picture) return null;
  const sha256 = value.sha256 || value.imageSha256 || value.contentSha256;
  const assetVersion = value.assetVersion ?? value.revision;
  return {
    ...picture,
    ...(typeof sha256 === 'string' && sha256.trim() ? { sha256 } : {}),
    ...(typeof assetVersion === 'string' && assetVersion.trim()
      ? { assetVersion }
      : {})
  };
}

function findVisualReview(visual, picture, options = {}) {
  const matched = visual?.reviews?.find(review => review?.id === picture?.id);
  return validatePictogramVisualReview(
    matched,
    picture,
    currentReviewOptions(options, picture?.id)
  ).review;
}

export function getMissingTokenVisualReview(record, picture, options = {}) {
  return findVisualReview(record?.contextualVisualReview, picture, options);
}

// A receipt is a constraint for the download, not approval of the URL.
export function getStoredMissingTokenReview(record, picture) {
  return record?.contextualVisualReview?.reviews?.find(
    review => review?.id === picture?.id
  ) || null;
}

export function getMissingTokenVisualReviewStatus(
  record,
  picture,
  options = {}
) {
  const item = record?.contextualVisualReview?.reviews?.find(
    review => review?.id === picture?.id
  );
  const {
    valid,
    reason,
    requiresReReview,
    review
  } = validatePictogramVisualReview(
    item,
    picture,
    currentReviewOptions(options, picture?.id)
  );
  return {
    status: valid ? 'valid' : item ? 'invalidated' : 'missing',
    valid,
    reason,
    requiresReReview,
    review
  };
}

function currentReviewOptions(
  { currentDigestsById, currentAssetVersionsById, ...options },
  id
) {
  const lookup = values =>
    values instanceof Map
      ? values.get(id)
      : values && Object.prototype.hasOwnProperty.call(values, id)
      ? values[id]
      : undefined;
  const byIdDigest = lookup(currentDigestsById);
  const byIdVersion = lookup(currentAssetVersionsById);
  return {
    currentSha256:
      byIdDigest !== undefined ? byIdDigest : options.currentSha256,
    currentAssetVersion:
      byIdVersion !== undefined ? byIdVersion : options.currentAssetVersion
  };
}

export function getMissingTokenSuggestions(record, sourceText, options = {}) {
  const visual = record?.contextualVisualReview;
  const candidates = normalizeMissingTokenSuggestions(
    record && record.suggestedPictograms,
    record && record.suggestedPictogram,
    record && record.normalizedToken
  ).filter(
    picture =>
      isPictogramAllowedInContext(record.normalizedToken, picture, {
        sourceText
      }) &&
      !visual?.reviews?.some(
        review => review.id === picture.id &&
          review.image === picture.image && review.verdict === 'conflict'
      )
  );
  const intent = receiverVisualIntent(record?.normalizedToken, sourceText)
    ?.intent;
  const preferred =
    intent &&
    intent === visual?.intent &&
    candidates.find(
      picture =>
        picture.id === visual.preferredId &&
        findVisualReview(
          visual,
          picture,
          currentReviewOptions(options, picture.id)
        )?.verdict === 'match'
    );
  return preferred
    ? [preferred, ...candidates.filter(picture => picture !== preferred)]
    : candidates;
}

export function getReceiverOnlineSuggestions(
  records,
  token,
  sourceText,
  options = {}
) {
  const normalized = normalizeMissingTokenText(token);
  const record = (records || []).find(
    item => item.status === 'suggested' && item.normalizedToken === normalized
  );
  if (!record) return [];
  const intent = receiverVisualIntent(normalized, sourceText)?.intent;
  const sameIntent = Boolean(
    intent && intent === record.contextualVisualReview?.intent
  );
  const suggestions = getMissingTokenSuggestions(
    record,
    sourceText,
    options
  ).map(picture => ({
    picture,
    review: getMissingTokenVisualReview(
      record,
      picture,
      currentReviewOptions(options, picture.id)
    ),
    storedReview: getStoredMissingTokenReview(record, picture)
  }));
  const verifiedMatches = sameIntent
    ? suggestions.filter(item => item.review?.verdict === 'match')
    : [];
  const pendingMatches = sameIntent
    ? suggestions.filter(({ picture, storedReview }) =>
        storedReview?.verdict === 'match' &&
        getMissingTokenVisualReviewStatus(
          record, picture, currentReviewOptions(options, picture.id)
        ).reason === 'image-digest-unavailable'
      )
    : [];
  return suggestions.map(item => ({
    ...item,
    canPrefill:
      pendingMatches.length === 0 &&
      verifiedMatches.length === 1 &&
      verifiedMatches[0] === item,
    verifyBeforePrefill:
      verifiedMatches.length === 0 &&
      pendingMatches.length === 1 &&
      pendingMatches[0] === item
  }));
}

export function normalizeMissingTokenVisualReview(value, candidates = []) {
  const intent = value?.intent;
  if (!isPublicPictogramReviewIntent(intent) || !Array.isArray(value?.reviews))
    return null;
  const reviews = value.reviews
    .filter(item => {
      if (
        !item ||
        !/^[a-f0-9]{64}$/.test(item.sha256) ||
        typeof item.id !== 'string' ||
        typeof item.image !== 'string' ||
        !['match', 'uncertain', 'conflict'].includes(item.verdict)
      )
        return false;
      const picture = candidates.find(candidate => candidate.id === item.id);
      if (!picture) return item.verdict === 'conflict';
      // Keep the receipt even when pending or stale so a later download
      // cannot accidentally fall back to an unreviewed confirmation.
      return true;
    })
    .slice(0, MAX_MISSING_TOKEN_SUGGESTIONS)
    .map(({ id, image, sha256, verdict, assetVersion }) => ({
      id,
      image,
      sha256,
      verdict,
      ...(typeof assetVersion === 'string' && assetVersion.trim()
        ? { assetVersion: assetVersion.trim() }
        : {})
    }));
  if (!reviews.length) return null;
  const preferred = reviews.find(
    item => item.id === value.preferredId && item.verdict === 'match'
  );
  return { intent, reviews, preferredId: preferred?.id || null };
}

export function evaluateMissingTokenCandidates(
  record,
  sourceText,
  options = {}
) {
  const token = normalizeMissingTokenText(record?.normalizedToken);
  const scope =
    receiverVisualIntent(token, sourceText) ||
    (token === '眼镜' ? expressionVisualIntent(sourceText) : null);
  const intent =
    token === '眼镜' && scope?.intent !== token ? null : scope?.intent || null;
  const candidates = [...(record?.suggestedPictograms || [])];
  if (
    record?.suggestedPictogram &&
    !candidates.includes(record.suggestedPictogram)
  )
    candidates.push(record.suggestedPictogram);
  const assessed = assessPictogramCandidateList(token, candidates, options);
  const excluded = assessed.excluded;
  const accepted = [];
  const verified = [];
  const pendingReviewReasons = [];
  const sameIntent =
    intent && intent === record?.contextualVisualReview?.intent;
  for (const picture of assessed.accepted) {
    const { id, label } = picture;
    const image = picture.image || picture.imageUrl || '';
    const exclude = (reason, stage) =>
      excluded.push({ id, image, label, reason, stage });
    if (!isPictogramAllowedInContext(token, picture, { sourceText })) {
      exclude('context-conflict', 'context-assessment');
      continue;
    }
    const status = getMissingTokenVisualReviewStatus(
      record,
      picture,
      currentReviewOptions(options, id)
    );
    if (status.status === 'invalidated') {
      pendingReviewReasons.push({ id, reason: status.reason });
      exclude(status.reason, 'visual-review');
      continue;
    }
    if (status.review?.verdict === 'conflict') {
      exclude('visual-conflict', 'visual-review');
      continue;
    }
    accepted.push(picture);
    if (sameIntent && status.review?.verdict === 'match')
      verified.push(picture);
    else if (intent)
      pendingReviewReasons.push({
        id,
        reason:
          status.valid && !sameIntent
            ? 'visual-intent-changed'
            : status.valid
            ? 'visual-review-uncertain'
            : status.reason
      });
  }
  return {
    token,
    intent,
    accepted,
    excluded,
    finalPictogram: verified.length === 1 ? verified[0] : null,
    requiresReReview: pendingReviewReasons.length > 0,
    pendingReviewReasons
  };
}

export function countPendingMissingTokens(
  records,
  excludedRecordIds = new Set()
) {
  const excluded =
    excludedRecordIds instanceof Set
      ? excludedRecordIds
      : new Set(Array.isArray(excludedRecordIds) ? excludedRecordIds : []);

  return (Array.isArray(records) ? records : []).filter(
    record =>
      record &&
      [MISSING_TOKEN_STATUSES.new, MISSING_TOKEN_STATUSES.suggested].includes(
        record.status
      ) &&
      !excluded.has(record.id)
  ).length;
}

export function countCatalogAutoResolvedMissingTokens(records) {
  return (Array.isArray(records) ? records : []).filter(
    record =>
      record &&
      record.status === MISSING_TOKEN_STATUSES.resolved &&
      record.source === 'catalog-auto'
  ).length;
}

export function findSafeLocalMissingTokenResolutions(records, catalog) {
  const candidates = Array.isArray(catalog) ? catalog : [];

  return (Array.isArray(records) ? records : []).flatMap(record => {
    if (
      !record ||
      !record.id ||
      ![MISSING_TOKEN_STATUSES.new, MISSING_TOKEN_STATUSES.suggested].includes(
        record.status
      )
    ) {
      return [];
    }

    const normalizedToken = normalizeMissingTokenText(record.normalizedToken);
    if (!normalizedToken) return [];

    const matchingCandidates = candidates.filter(candidate => {
      const tile = candidate && candidate.tile;
      if (!tile || !tile.id || !tile.image) return false;
      if (
        !isAutomaticCommunicationCandidateAllowed(
          normalizedToken,
          candidate.displayLabel || tile.label,
          tile.vocalization || candidate.displayLabel || tile.label,
          tile
        )
      )
        return false;

      const excludeTokens = (candidate.excludeTokens || []).map(
        normalizeMissingTokenText
      );
      if (excludeTokens.includes(normalizedToken)) return false;

      const labels = [
        ...(candidate.labels || []),
        candidate.displayLabel,
        tile.label,
        tile.vocalization
      ].map(normalizeMissingTokenText);
      const synonyms = (candidate.synonyms || []).map(
        normalizeMissingTokenText
      );
      const entry = findChineseCommunicationEntry(normalizedToken);
      const explicitVariants = (entry && entry.automaticLabels) || [];

      return (
        labels.includes(normalizedToken) ||
        synonyms.includes(normalizedToken) ||
        labels.some(label => explicitVariants.includes(label))
      );
    });
    const uniqueCandidates = Array.from(
      new Map(
        matchingCandidates.map(candidate => [candidate.tile.id, candidate])
      ).values()
    );

    if (!uniqueCandidates.length) return [];

    if (uniqueCandidates.length > 1) {
      const semanticKeys = uniqueCandidates.map(candidate =>
        String(candidate.tile.labelKey || '').trim()
      );
      if (semanticKeys.some(key => !key) || new Set(semanticKeys).size !== 1) {
        return [];
      }
    }

    const candidate = uniqueCandidates[0];
    const labels = [
      ...(candidate.labels || []),
      candidate.displayLabel,
      candidate.tile.label,
      candidate.tile.vocalization
    ].map(normalizeMissingTokenText);

    return [
      {
        recordId: record.id,
        normalizedToken,
        resolvedPictogramId: candidate.tile.id,
        source: 'catalog-auto',
        reviewedByCaregiver: false,
        matchType: labels.includes(normalizedToken) ? 'exact' : 'synonym'
      }
    ];
  });
}

function appendUnique(list, value, limit) {
  const normalizedValue = String(value || '').trim();
  const current = Array.isArray(list) ? list : [];

  if (!normalizedValue) {
    return current.slice(0, limit);
  }

  return [
    normalizedValue,
    ...current.filter(item => item !== normalizedValue)
  ].slice(0, limit);
}

export function recordMissingTokenOccurrences(
  records,
  tokens,
  {
    rawText = '',
    scene = 'receiver',
    identity = {},
    now = Date.now,
    createId = prefix =>
      `${prefix}_${now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 10)}`
  } = {}
) {
  const occurrenceCounts = new Map();

  (Array.isArray(tokens) ? tokens : []).forEach(token => {
    const normalizedToken = normalizeMissingTokenText(token);
    if (normalizedToken) {
      occurrenceCounts.set(
        normalizedToken,
        (occurrenceCounts.get(normalizedToken) || 0) + 1
      );
    }
  });

  if (!occurrenceCounts.size) {
    return Array.isArray(records) ? records.slice() : [];
  }

  const current = Array.isArray(records) ? records : [];
  const timestamp = now();
  const updated = [];

  occurrenceCounts.forEach((occurrenceCount, normalizedToken) => {
    const existing = current.find(
      record => record.normalizedToken === normalizedToken
    );
    const suggestedPictograms = getMissingTokenSuggestions(existing);

    updated.push({
      ...(existing || {}),
      id: existing && existing.id ? existing.id : createId('missing_token'),
      normalizedToken,
      status:
        existing &&
        Object.values(MISSING_TOKEN_STATUSES).includes(existing.status)
          ? existing.status
          : MISSING_TOKEN_STATUSES.new,
      occurrenceCount:
        (existing && Number.isInteger(existing.occurrenceCount)
          ? existing.occurrenceCount
          : 0) + occurrenceCount,
      scenes: appendUnique(existing && existing.scenes, scene, 20),
      rawTextSamples: appendUnique(
        existing && existing.rawTextSamples,
        rawText,
        MAX_MISSING_TOKEN_SAMPLES
      ),
      suggestedPictogramId: suggestedPictograms[0]
        ? suggestedPictograms[0].id
        : existing && existing.suggestedPictogramId
        ? existing.suggestedPictogramId
        : null,
      suggestedPictogram: suggestedPictograms[0] || null,
      suggestedPictograms,
      source: existing && existing.source ? existing.source : null,
      resolvedPictogramId:
        existing && existing.resolvedPictogramId
          ? existing.resolvedPictogramId
          : null,
      resolvedPictogram: normalizeRuntimePictogram(
        existing && existing.resolvedPictogram
      ),
      reviewedByCaregiver: Boolean(existing && existing.reviewedByCaregiver),
      patientId: String(
        (existing && existing.patientId) || identity.patientId || ''
      ).trim(),
      workspaceId: String(
        (existing && existing.workspaceId) || identity.workspaceId || ''
      ).trim(),
      createdAt:
        existing && Number.isFinite(existing.createdAt)
          ? existing.createdAt
          : timestamp,
      updatedAt: timestamp
    });
  });

  const updatedTokens = new Set(updated.map(item => item.normalizedToken));
  return [
    ...updated,
    ...current.filter(item => !updatedTokens.has(item.normalizedToken))
  ];
}

export function reviewMissingTokenRecord(
  records,
  recordId,
  review,
  { now = Date.now } = {}
) {
  const current = Array.isArray(records) ? records : [];
  const target = current.find(record => record.id === recordId);
  const status = String((review && review.status) || '').trim();

  if (!target) {
    return current.slice();
  }

  if (!Object.values(MISSING_TOKEN_STATUSES).includes(status)) {
    throw new TypeError('Missing token review requires a valid status');
  }

  const suggestedPictograms = normalizeMissingTokenSuggestions(
    review && review.suggestedPictograms,
    review && review.suggestedPictogram,
    target.normalizedToken
  );
  const suggestedPictogram = suggestedPictograms[0] || null;
  const suggestedPictogramId = String(
    (suggestedPictogram && suggestedPictogram.id) ||
      (review && review.suggestedPictogramId) ||
      ''
  ).trim();
  const requestedResolvedPictogramId = String(
    (review && review.resolvedPictogramId) || ''
  ).trim();
  const targetSuggestions = getMissingTokenSuggestions(target);
  const targetSuggestion = requestedResolvedPictogramId
    ? targetSuggestions.find(
        pictogram => pictogram.id === requestedResolvedPictogramId
      ) || null
    : targetSuggestions[0] || null;
  const resolvedPictogram =
    normalizeRuntimePictogram(review && review.resolvedPictogram) ||
    (targetSuggestion &&
    (!requestedResolvedPictogramId ||
      targetSuggestion.id === requestedResolvedPictogramId)
      ? targetSuggestion
      : null);
  const resolvedPictogramId =
    requestedResolvedPictogramId ||
    String((resolvedPictogram && resolvedPictogram.id) || '').trim();

  if (status === MISSING_TOKEN_STATUSES.resolved && !resolvedPictogramId) {
    throw new TypeError('Resolved missing token requires a pictogram id');
  }

  if (status === MISSING_TOKEN_STATUSES.suggested && !suggestedPictogramId) {
    throw new TypeError('Suggested missing token requires a pictogram id');
  }

  const updated = {
    ...target,
    status,
    updatedAt: now()
  };
  delete updated.contextualVisualReview;

  if (status === MISSING_TOKEN_STATUSES.resolved) {
    updated.resolvedPictogramId = resolvedPictogramId;
    updated.resolvedPictogram = resolvedPictogram;
    updated.suggestedPictogramId = null;
    updated.suggestedPictogram = null;
    updated.suggestedPictograms = [];
    updated.source = String((review && review.source) || 'caregiver').trim();
    updated.reviewedByCaregiver =
      review && typeof review.reviewedByCaregiver === 'boolean'
        ? review.reviewedByCaregiver
        : true;
    // The caregiver confirms a mapping for this source phrase. Keep its spoken
    // Chinese text, without turning that choice into provider-label evidence.
    if (
      updated.reviewedByCaregiver &&
      updated.resolvedPictogram &&
      updated.resolvedPictogram.semantics
    ) {
      updated.resolvedPictogram = {
        ...updated.resolvedPictogram,
        label: target.normalizedToken,
        vocalization: target.normalizedToken
      };
    }
  } else if (status === MISSING_TOKEN_STATUSES.suggested) {
    updated.suggestedPictogramId = suggestedPictogramId;
    updated.suggestedPictogram = suggestedPictogram;
    updated.suggestedPictograms = suggestedPictograms;
    updated.resolvedPictogramId = null;
    updated.resolvedPictogram = null;
    updated.source = String((review && review.source) || '').trim() || null;
    updated.reviewedByCaregiver = false;
  } else {
    updated.suggestedPictogramId = null;
    updated.suggestedPictogram = null;
    updated.suggestedPictograms = [];
    updated.resolvedPictogramId = null;
    updated.resolvedPictogram = null;
    updated.source = null;
    updated.reviewedByCaregiver = status === MISSING_TOKEN_STATUSES.ignored;
  }

  if (
    status === MISSING_TOKEN_STATUSES.suggested ||
    status === MISSING_TOKEN_STATUSES.new
  ) {
    const visual = normalizeMissingTokenVisualReview(
      review?.contextualVisualReview,
      updated.suggestedPictograms
    );
    if (visual) updated.contextualVisualReview = visual;
  }
  return [updated, ...current.filter(record => record.id !== recordId)];
}

export function filterMissingTokenResolutionsByCorrectionMemory(
  records,
  correctionMemory
) {
  const list = Array.isArray(records) ? records : [];
  const rules =
    correctionMemory && Array.isArray(correctionMemory.rules)
      ? correctionMemory.rules
      : [];

  if (!rules.length) return list.slice();

  const rulesByToken = new Map();
  for (const rule of rules) {
    if (!rule) continue;
    const token = normalizeMissingTokenText(rule.token);
    if (!rulesByToken.has(token)) rulesByToken.set(token, []);
    rulesByToken.get(token).push(rule);
  }

  return list.filter(record => {
    if (!record || record.status !== MISSING_TOKEN_STATUSES.resolved) {
      return true;
    }

    const matchingRules =
      rulesByToken.get(normalizeMissingTokenText(record.normalizedToken)) || [];
    const pictogramId = String(
      record.resolvedPictogramId ||
        (record.resolvedPictogram && record.resolvedPictogram.id) ||
        ''
    ).trim();

    if (!pictogramId) return true;

    return matchingRules.every(rule => {
      if (
        record.contextScope &&
        rule.contextKey &&
        record.contextScope !== rule.contextKey
      )
        return true;
      const tombstone = (rule.tombstones || []).find(
        item => item && item.pictogramId === pictogramId
      );
      if (!tombstone && !(rule.blockedPictogramIds || []).includes(pictogramId))
        return true;
      if (record.reviewedByCaregiver !== true) return false;
      const resolutionAt = Number(record.updatedAt);
      const tombstoneAt = Number(tombstone && tombstone.createdAt);
      return (
        Number.isFinite(resolutionAt) &&
        Number.isFinite(tombstoneAt) &&
        resolutionAt > tombstoneAt
      );
    });
  });
}

export function applyMissingTokenResolutions(
  reviewItems,
  records,
  catalog,
  sourceText
) {
  const resolvedByToken = new Map();
  (Array.isArray(records) ? records : []).forEach(record => {
    if (
      !record ||
      record.status !== MISSING_TOKEN_STATUSES.resolved ||
      (!record.resolvedPictogramId && !record.resolvedPictogram)
    ) {
      return;
    }
    const tokenKey = normalizeMissingTokenText(record.normalizedToken);
    if (!tokenKey) return;
    const bucket = resolvedByToken.get(tokenKey) || [];
    bucket.push(record);
    resolvedByToken.set(tokenKey, bucket);
  });
  const catalogByPictogramId = new Map();

  (Array.isArray(catalog) ? catalog : []).forEach(candidate => {
    if (candidate && candidate.id) {
      catalogByPictogramId.set(candidate.id, candidate);
    }
    if (candidate && candidate.tile && candidate.tile.id) {
      catalogByPictogramId.set(candidate.tile.id, candidate);
    }
  });

  const original = Array.isArray(reviewItems) ? reviewItems : [];
  const effectiveSourceText =
    sourceText !== undefined && sourceText !== null
      ? String(sourceText)
      : original.map(entry => (entry && entry.token) || '').join('');
  const resolved = original.map((item, index) => {
    // Personal identities are resolved in the current conversation, never by
    // a public or previous speaker's cached token-to-picture resolution.
    if (item && item.personalReference) return item;
    // A legacy automatic substring guess must not block a confirmed mapping.
    // Preserve exact matches and every explicit manual/text choice.
    const replaceablePartial =
      item &&
      item.matchType === 'partial' &&
      item.source !== 'manual' &&
      item.source !== 'corrected' &&
      !(item.tile && item.tile.textOnly);
    if (!item || (item.tile && !replaceablePartial)) {
      return item;
    }

    const tokenKey = normalizeMissingTokenText(item.token);
    const candidateRecords = resolvedByToken.get(tokenKey);
    if (!candidateRecords || !candidateRecords.length) {
      return item;
    }

    const occurrenceContext = resolveCorrectionContextScope(item.token, {
      sourceText: effectiveSourceText,
      matches: original,
      matchIndex: index,
      catalog
    });
    const contextSensitive = isContextSensitiveCorrectionToken(item.token);
    const matchingRecords = candidateRecords.filter(candidateRecord => {
      const recordScope = normalizeCorrectionContextScope(
        candidateRecord.contextScope || candidateRecord.senseKey
      );
      if (recordScope) {
        return Boolean(occurrenceContext && recordScope === occurrenceContext);
      }
      return !contextSensitive;
    });
    if (!matchingRecords.length) {
      return item;
    }
    const distinctTargetIds = new Set(
      matchingRecords
        .map(candidateRecord =>
          String(
            candidateRecord.resolvedPictogramId ||
              (candidateRecord.resolvedPictogram &&
                candidateRecord.resolvedPictogram.id) ||
              ''
          ).trim()
        )
        .filter(Boolean)
    );
    if (distinctTargetIds.size > 1) {
      return item;
    }
    const record = matchingRecords
      .slice()
      .sort(
        (left, right) =>
          (Number(right.updatedAt) || 0) - (Number(left.updatedAt) || 0) ||
          Number(Boolean(right.reviewedByCaregiver)) -
            Number(Boolean(left.reviewedByCaregiver)) ||
          String(left.id || '').localeCompare(String(right.id || ''))
      )[0];

    const candidate =
      catalogByPictogramId.get(record.resolvedPictogramId) ||
      buildRuntimeCommunicationCatalogItem(record.resolvedPictogram);
    if (
      candidate &&
      !isPictogramAllowedInContext(item.token, candidate.tile, {
        sourceText: effectiveSourceText,
        label: candidate.displayLabel
      })
    )
      return item;
    // Re-check old automatic resolutions as well as newly proposed ones. An
    // explicitly reviewed caregiver choice remains available as a manual choice.
    if (
      candidate &&
      record.reviewedByCaregiver !== true &&
      !isAutomaticCommunicationCandidateAllowed(
        normalizeMissingTokenText(item.token),
        candidate.displayLabel || (candidate.tile && candidate.tile.label),
        (candidate.tile && candidate.tile.vocalization) ||
          candidate.displayLabel ||
          (candidate.tile && candidate.tile.label),
        candidate.tile || {}
      )
    ) {
      return item;
    }
    const runtimeProvider = String(
      record.resolvedPictogram &&
        record.resolvedPictogram.source &&
        record.resolvedPictogram.source.provider
    )
      .trim()
      .toLocaleLowerCase();
    const isDevicePrivate =
      record.source === DEVICE_PRIVATE_RUNTIME_PICTOGRAM_PROVIDER ||
      runtimeProvider === DEVICE_PRIVATE_RUNTIME_PICTOGRAM_PROVIDER;

    return candidate
      ? {
          ...item,
          tile: candidate,
          matchType:
            record.resolvedPictogram && !isDevicePrivate ? 'online' : 'manual'
        }
      : item;
  });
  // Web and mini-program both refresh reviewed backfill directly through here.
  // A token-level confirmation is not consent to reuse that meaning in every
  // sentence. Guard only new replacements; preserve existing per-item choices
  // and object identity when a rejected replacement leaves the state unchanged.
  if (resolved.every((item, index) => item === original[index]))
    return resolved;
  const guarded = applyCommunicationContextGuards(
    resolved.map(item => item || { token: '', tile: null }),
    catalog || []
  );
  return resolved.map((item, index) =>
    item === original[index] || !guarded[index].tile ? original[index] : item
  );
}
