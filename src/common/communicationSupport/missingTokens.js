import { getCommunicationMatchingVocalization } from './resolvers';
import {
  DEVICE_PRIVATE_RUNTIME_PICTOGRAM_PROVIDER,
  buildRuntimeCommunicationCatalogItem,
  normalizeRuntimePictogram
} from './runtimePictogram';
import {
  findChineseCommunicationEntry,
  isAutomaticCommunicationCandidateAllowed
} from './chineseLexicon';
import { rankPictogramCandidates } from './pictogramSemantics';
import { getAacSourcePriority } from './aacSourcePolicy';
import { isPictogramAllowedInContext } from './pictogramSearchContext';
import { applyCommunicationContextGuards } from './symbolMatching';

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
  token = null,
  options = {}
) {
  const seen = new Set();
  const values = [...(Array.isArray(value) ? value : []), legacyValue];

  const normalized = values.map(normalizeRuntimePictogram).filter(pictogram => {
    if (!pictogram || (!token && seen.has(pictogram.id))) return false;
    seen.add(pictogram.id);
    return true;
  });
  return token
    ? rankPictogramCandidates(token, normalized, {
        limit: MAX_MISSING_TOKEN_SUGGESTIONS,
        allowExternalPhotos: Boolean(options && options.allowExternalPhotos)
      })
    : normalized.slice(0, MAX_MISSING_TOKEN_SUGGESTIONS);
}

export function rejectedPictureIds(record) {
  return Array.isArray(record?.rejectedPictureIds)
    ? record.rejectedPictureIds.filter(id => typeof id === 'string' && id.length <= 200).slice(-32)
    : [];
}

export function rejectSuggestion(record, picture) {
  const remaining = getMissingTokenSuggestions(record).filter(item => item.id !== picture.id);
  return {
    status: remaining.length ? 'suggested' : 'new',
    rejectedPictureId: picture.id,
    suggestedPictograms: remaining
  };
}

export function getMissingTokenSuggestions(record, sourceText) {
  const rejected = rejectedPictureIds(record);
  const allowExternalPhotos = Boolean(
    record && record.allowExternalPhotos === true
  );
  const score = picture => {
    if (picture.semantics?.relation === 'reviewed') return 0;
    return ({ clear: 1, ambiguous: 3, uncertain: 4 })[picture.visualReview] || 2;
  };
  return normalizeMissingTokenSuggestions(
    record && record.suggestedPictograms,
    record && record.suggestedPictogram,
    record && record.normalizedToken,
    { allowExternalPhotos }
  )
    .filter(
      picture =>
        !rejected.includes(picture.id) &&
        isPictogramAllowedInContext(record.normalizedToken, picture, {
          sourceText
        })
    )
    .sort(
      (a, b) =>
        score(a) - score(b) ||
        getAacSourcePriority(a) - getAacSourcePriority(b)
    );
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
    // A verified standalone negative remains useful. Do not infer a whole
    // negative or a transfer from an isolated action/object synonym.
    if (!normalizedToken || /^(?:不要|不能|不想|不是|没有|禁止).+|递给|给我|给你|我给|你给/.test(normalizedToken)) return [];

    const matchingCandidates = candidates.filter(candidate => {
      const tile = candidate && candidate.tile;
      if (!tile || !tile.id || !tile.image) return false;
      const matchingVocalization = getCommunicationMatchingVocalization(tile);
      if (
        !isAutomaticCommunicationCandidateAllowed(
          normalizedToken,
          candidate.displayLabel || tile.label,
          matchingVocalization || candidate.displayLabel || tile.label,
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
        matchingVocalization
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
      getCommunicationMatchingVocalization(candidate.tile)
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

  const allowExternalPhotos = Boolean(
    review && review.allowExternalPhotos === true
  );
  const suggestedPictograms = normalizeMissingTokenSuggestions(
    review && review.suggestedPictograms,
    review && review.suggestedPictogram,
    target.normalizedToken,
    { allowExternalPhotos }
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
    ...(Number.isInteger(review.nextLibraryPage) ? { nextLibraryPage: review.nextLibraryPage } : {}),
    ...(typeof review.libraryChecked === 'boolean' ? { libraryChecked: review.libraryChecked } : {}),
    status,
    updatedAt: now()
  };

  if (review.rejectedPictureId) {
    if (!getMissingTokenSuggestions(target).some(p => p.id === review.rejectedPictureId))
      throw new TypeError('Only a current suggestion can be rejected');
    updated.rejectedPictureIds = [...rejectedPictureIds(target), review.rejectedPictureId].slice(-32);
  }
  delete updated.destinationBoardId;
  if (status === MISSING_TOKEN_STATUSES.resolved) {
    if (resolvedPictogram && typeof review.destinationBoardId === 'string' && review.destinationBoardId.trim()) {
      updated.destinationBoardId = review.destinationBoardId.trim();
    }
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
    if (allowExternalPhotos) {
      updated.allowExternalPhotos = true;
    } else {
      delete updated.allowExternalPhotos;
    }
  } else {
    delete updated.allowExternalPhotos;
    updated.suggestedPictogramId = null;
    updated.suggestedPictogram = null;
    updated.suggestedPictograms = [];
    updated.resolvedPictogramId = null;
    updated.resolvedPictogram = null;
    updated.source = null;
    updated.reviewedByCaregiver = status === MISSING_TOKEN_STATUSES.ignored;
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

  const rulesByToken = new Map(
    rules.map(rule => [normalizeMissingTokenText(rule && rule.token), rule])
  );

  return list.filter(record => {
    if (!record || record.status !== MISSING_TOKEN_STATUSES.resolved) {
      return true;
    }

    const rule = rulesByToken.get(
      normalizeMissingTokenText(record.normalizedToken)
    );
    const pictogramId = String(
      record.resolvedPictogramId ||
        (record.resolvedPictogram && record.resolvedPictogram.id) ||
        ''
    ).trim();

    if (!rule || !pictogramId) return true;

    const tombstone = (rule.tombstones || []).find(
      item => item && item.pictogramId === pictogramId
    );
    const isBlocked =
      Boolean(tombstone) ||
      (rule.blockedPictogramIds || []).includes(pictogramId);

    if (!isBlocked) return true;
    if (record.reviewedByCaregiver !== true) return false;

    const resolutionAt = Number(record.updatedAt);
    const tombstoneAt = Number(tombstone && tombstone.createdAt);
    return (
      Number.isFinite(resolutionAt) &&
      Number.isFinite(tombstoneAt) &&
      resolutionAt > tombstoneAt
    );
  });
}

export function applyMissingTokenResolutions(reviewItems, records, catalog, sourceText) {
  const resolvedByToken = new Map(
    (Array.isArray(records) ? records : [])
      .filter(
        record =>
          record &&
          record.status === MISSING_TOKEN_STATUSES.resolved &&
          (record.resolvedPictogramId || record.resolvedPictogram)
      )
      .map(record => [record.normalizedToken, record])
  );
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
  const resolved = original.map(item => {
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

    const record = resolvedByToken.get(normalizeMissingTokenText(item.token));
    if (!record) {
      return item;
    }

    const candidate =
      catalogByPictogramId.get(record.resolvedPictogramId) ||
      buildRuntimeCommunicationCatalogItem(record.resolvedPictogram);
    if (candidate && !isPictogramAllowedInContext(item.token, candidate.tile, {
      sourceText, label: candidate.displayLabel
    })) return item;
    // Re-check old automatic resolutions as well as newly proposed ones. An
    // explicitly reviewed caregiver choice remains available as a manual choice.
    if (
      candidate &&
      record.reviewedByCaregiver !== true &&
      !isAutomaticCommunicationCandidateAllowed(
        normalizeMissingTokenText(item.token),
        candidate.displayLabel || (candidate.tile && candidate.tile.label),
        getCommunicationMatchingVocalization(candidate.tile) ||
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
