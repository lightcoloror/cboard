import { normalizeExpressionCandidateFeedbackDraft } from './candidateFeedback';
import { normalizePersonalImagePreferences } from './personalImagePreferences';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER as ATTRIBUTION_DEVICE_PRIVATE_PROVIDER,
  getPictogramAttribution,
  normalizePublicPictogramAttribution
} from './pictogramAttribution';
import {
  PICTURE_LIBRARY_ARCHIVE_MANIFEST,
  PICTURE_LIBRARY_CONFLICT_STRATEGIES,
  PICTURE_LIBRARY_ARCHIVE_SCOPES,
  normalizePictureLibraryArchiveManifest
} from './pictureLibraryArchive';
import { normalizeSavedPhraseTombstones } from './savedPhraseSync';
import {
  normalizeCommunicationHistory,
  normalizeCommunicationMissingTokens,
  normalizeCommunicationReceiverCorrections,
  normalizeCommunicationReceiverRecords,
  normalizeCommunicationSavedPhrases
} from './storage';

export const LOCAL_DEVICE_DATA_FORMAT = 'picinterpreter-local-device-data';
export const LOCAL_DEVICE_DATA_VERSION = 1;
export const LOCAL_DEVICE_DATA_MANIFEST = 'device-data.json';
export const LOCAL_DEVICE_DATA_PICTOGRAMS = 'pictograms.json';
export const LOCAL_DEVICE_DATA_CATEGORIES = 'categories.json';
export const LOCAL_DEVICE_DATA_EXPRESSIONS = 'expressions.json';
export const LOCAL_DEVICE_DATA_PURPOSES = Object.freeze({
  completeDeviceBackup: 'complete-device-backup',
  accountPrivateSnapshot: 'account-private-snapshot'
});

const DEVICE_PRIVATE_PROVIDER = 'device-private';

function normalizeText(value) {
  return String(value || '').trim();
}

function clonePlainValue(value) {
  if (Array.isArray(value)) return value.map(clonePlainValue);
  if (value && typeof value === 'object') {
    return Object.keys(value).reduce((result, key) => {
      if (key !== '__proto__' && key !== 'prototype' && key !== 'constructor') {
        result[key] = clonePlainValue(value[key]);
      }
      return result;
    }, {});
  }
  return value;
}

function getProvider(value) {
  return normalizeText(
    value && value.source && value.source.provider
      ? value.source.provider
      : value &&
          value.pictogramAttribution &&
          value.pictogramAttribution.provider
  ).toLocaleLowerCase();
}

function getScope(value) {
  return getProvider(value) === DEVICE_PRIVATE_PROVIDER
    ? 'device-private'
    : 'public';
}

function normalizeDrafts(value) {
  return (Array.isArray(value) ? value : [])
    .map(normalizeExpressionCandidateFeedbackDraft)
    .filter(Boolean);
}

function buildCategoryFile(archive) {
  return {
    format: LOCAL_DEVICE_DATA_FORMAT,
    version: LOCAL_DEVICE_DATA_VERSION,
    createdAt: archive.createdAt,
    items: archive.boards.map(board => ({
      id: board.id,
      name: board.name,
      nameKey: board.nameKey,
      category: board.category,
      locale: board.locale,
      hidden: board.hidden,
      grid: clonePlainValue(board.grid),
      pictogramIds: board.tiles.map(tile => tile.id)
    }))
  };
}

function buildPictogramFile(archive) {
  const boardPictograms = archive.boards.flatMap(board =>
    board.tiles.map(tile => ({
      ...clonePlainValue(tile),
      kind: 'board-tile',
      categoryId: board.id,
      scope: getScope(tile)
    }))
  );
  const personalPictograms = archive.personalImagePreferences.map(
    preference => ({
      ...clonePlainValue(preference),
      id: `personal:${preference.boardId}:${preference.tileId}`,
      kind: 'personal-override',
      scope: 'device-private'
    })
  );
  const runtimePictograms = archive.missingTokenResolutions.map(record => ({
    ...clonePlainValue(record.resolvedPictogram),
    id:
      record.resolvedPictogramId ||
      (record.resolvedPictogram && record.resolvedPictogram.id),
    kind: 'missing-token-resolution',
    normalizedToken: record.normalizedToken,
    scope: getScope(record.resolvedPictogram)
  }));

  return {
    format: LOCAL_DEVICE_DATA_FORMAT,
    version: LOCAL_DEVICE_DATA_VERSION,
    createdAt: archive.createdAt,
    items: [...boardPictograms, ...personalPictograms, ...runtimePictograms]
  };
}

export function buildLocalDeviceDataFiles({
  libraryManifest,
  savedPhrases = [],
  savedPhraseTombstones = [],
  history = [],
  receiverRecords = [],
  receiverCorrections = [],
  expressionCandidateFeedbackDrafts = [],
  purpose = LOCAL_DEVICE_DATA_PURPOSES.completeDeviceBackup,
  sourcePlatform = '',
  createdAt
} = {}) {
  const archive = normalizePictureLibraryArchiveManifest(libraryManifest);
  const normalizedPurpose = normalizeText(purpose);
  const isCompleteBackup =
    normalizedPurpose === LOCAL_DEVICE_DATA_PURPOSES.completeDeviceBackup &&
    archive.scope === PICTURE_LIBRARY_ARCHIVE_SCOPES.full;
  const isAccountPrivateSnapshot =
    normalizedPurpose === LOCAL_DEVICE_DATA_PURPOSES.accountPrivateSnapshot &&
    archive.scope === PICTURE_LIBRARY_ARCHIVE_SCOPES.custom;
  if (!isCompleteBackup && !isAccountPrivateSnapshot) {
    throw new TypeError(
      'Local device data purpose does not match the picture library scope'
    );
  }
  const exportedAt = Number.isFinite(Number(createdAt))
    ? Math.max(0, Math.floor(Number(createdAt)))
    : archive.createdAt;
  const categories = buildCategoryFile(archive);
  const pictograms = buildPictogramFile(archive);
  const expressions = {
    format: LOCAL_DEVICE_DATA_FORMAT,
    version: LOCAL_DEVICE_DATA_VERSION,
    createdAt: exportedAt,
    savedPhrases: normalizeCommunicationSavedPhrases(savedPhrases),
    savedPhraseTombstones: normalizeSavedPhraseTombstones(
      savedPhraseTombstones
    ),
    history: normalizeCommunicationHistory(history),
    receiverRecords: normalizeCommunicationReceiverRecords(receiverRecords),
    receiverCorrections: normalizeCommunicationReceiverCorrections(
      receiverCorrections
    ),
    expressionCandidateFeedbackDrafts: normalizeDrafts(
      expressionCandidateFeedbackDrafts
    )
  };
  const manifest = {
    format: LOCAL_DEVICE_DATA_FORMAT,
    version: LOCAL_DEVICE_DATA_VERSION,
    createdAt: exportedAt,
    sourcePlatform: normalizeText(sourcePlatform),
    purpose: normalizedPurpose,
    libraryManifest: 'library.json',
    files: {
      pictograms: LOCAL_DEVICE_DATA_PICTOGRAMS,
      categories: LOCAL_DEVICE_DATA_CATEGORIES,
      expressions: LOCAL_DEVICE_DATA_EXPRESSIONS
    },
    stats: {
      pictogramCount: pictograms.items.length,
      categoryCount: categories.items.length,
      expressionCount:
        expressions.history.length + expressions.receiverRecords.length,
      savedPhraseCount: expressions.savedPhrases.length,
      savedPhraseTombstoneCount: expressions.savedPhraseTombstones.length,
      correctionCount: expressions.receiverCorrections.length,
      draftCount: expressions.expressionCandidateFeedbackDrafts.length
    }
  };

  return {
    manifest,
    files: {
      [LOCAL_DEVICE_DATA_MANIFEST]: manifest,
      [LOCAL_DEVICE_DATA_PICTOGRAMS]: pictograms,
      [LOCAL_DEVICE_DATA_CATEGORIES]: categories,
      [LOCAL_DEVICE_DATA_EXPRESSIONS]: expressions
    }
  };
}

function normalizeLocalDeviceDataEnvelope(value, label) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.format !== LOCAL_DEVICE_DATA_FORMAT ||
    value.version !== LOCAL_DEVICE_DATA_VERSION
  ) {
    throw new TypeError(`Invalid local device data ${label}`);
  }
  return value;
}

function assertLocalDeviceDataCount(stats, key, actual) {
  if (!stats || typeof stats !== 'object' || Number(stats[key]) !== actual) {
    throw new TypeError(`Invalid local device data ${key}`);
  }
}

export function normalizeLocalDeviceDataArchiveFiles({
  manifest,
  pictograms,
  categories,
  expressions,
  libraryManifest
} = {}) {
  const sourceManifest = normalizeLocalDeviceDataEnvelope(manifest, 'manifest');
  const sourcePictograms = normalizeLocalDeviceDataEnvelope(
    pictograms,
    'pictograms'
  );
  const sourceCategories = normalizeLocalDeviceDataEnvelope(
    categories,
    'categories'
  );
  const sourceExpressions = normalizeLocalDeviceDataEnvelope(
    expressions,
    'expressions'
  );
  const files = sourceManifest.files;
  const purpose =
    normalizeText(sourceManifest.purpose) ||
    LOCAL_DEVICE_DATA_PURPOSES.completeDeviceBackup;

  if (libraryManifest) {
    const archive = normalizePictureLibraryArchiveManifest(libraryManifest);
    const validPurpose =
      (purpose === LOCAL_DEVICE_DATA_PURPOSES.completeDeviceBackup &&
        archive.scope === PICTURE_LIBRARY_ARCHIVE_SCOPES.full) ||
      (purpose === LOCAL_DEVICE_DATA_PURPOSES.accountPrivateSnapshot &&
        archive.scope === PICTURE_LIBRARY_ARCHIVE_SCOPES.custom);
    if (!validPurpose) {
      throw new TypeError(
        'Local device data purpose does not match the picture library scope'
      );
    }
  }

  if (
    sourceManifest.libraryManifest !== PICTURE_LIBRARY_ARCHIVE_MANIFEST ||
    !files ||
    files.pictograms !== LOCAL_DEVICE_DATA_PICTOGRAMS ||
    files.categories !== LOCAL_DEVICE_DATA_CATEGORIES ||
    files.expressions !== LOCAL_DEVICE_DATA_EXPRESSIONS ||
    !Array.isArray(sourcePictograms.items) ||
    !Array.isArray(sourceCategories.items)
  ) {
    throw new TypeError('Invalid local device data file map');
  }

  const normalizedExpressions = {
    format: LOCAL_DEVICE_DATA_FORMAT,
    version: LOCAL_DEVICE_DATA_VERSION,
    createdAt: Number.isFinite(Number(sourceExpressions.createdAt))
      ? Math.max(0, Math.floor(Number(sourceExpressions.createdAt)))
      : 0,
    savedPhrases: normalizeCommunicationSavedPhrases(
      sourceExpressions.savedPhrases
    ),
    savedPhraseTombstones: normalizeSavedPhraseTombstones(
      sourceExpressions.savedPhraseTombstones
    ),
    history: normalizeCommunicationHistory(sourceExpressions.history),
    receiverRecords: normalizeCommunicationReceiverRecords(
      sourceExpressions.receiverRecords
    ),
    receiverCorrections: normalizeCommunicationReceiverCorrections(
      sourceExpressions.receiverCorrections
    ),
    expressionCandidateFeedbackDrafts: normalizeDrafts(
      sourceExpressions.expressionCandidateFeedbackDrafts
    )
  };
  const stats = sourceManifest.stats;

  assertLocalDeviceDataCount(
    stats,
    'pictogramCount',
    sourcePictograms.items.length
  );
  assertLocalDeviceDataCount(
    stats,
    'categoryCount',
    sourceCategories.items.length
  );
  assertLocalDeviceDataCount(
    stats,
    'expressionCount',
    normalizedExpressions.history.length +
      normalizedExpressions.receiverRecords.length
  );
  assertLocalDeviceDataCount(
    stats,
    'savedPhraseCount',
    normalizedExpressions.savedPhrases.length
  );
  if (
    Object.prototype.hasOwnProperty.call(stats, 'savedPhraseTombstoneCount')
  ) {
    assertLocalDeviceDataCount(
      stats,
      'savedPhraseTombstoneCount',
      normalizedExpressions.savedPhraseTombstones.length
    );
  }
  assertLocalDeviceDataCount(
    stats,
    'correctionCount',
    normalizedExpressions.receiverCorrections.length
  );
  assertLocalDeviceDataCount(
    stats,
    'draftCount',
    normalizedExpressions.expressionCandidateFeedbackDrafts.length
  );

  return {
    manifest: {
      ...clonePlainValue(sourceManifest),
      purpose
    },
    pictograms: {
      ...clonePlainValue(sourcePictograms),
      items: clonePlainValue(sourcePictograms.items)
    },
    categories: {
      ...clonePlainValue(sourceCategories),
      items: clonePlainValue(sourceCategories.items)
    },
    expressions: normalizedExpressions
  };
}

function mergeEntriesById(current, imported, conflictStrategy) {
  const ordered =
    conflictStrategy === PICTURE_LIBRARY_CONFLICT_STRATEGIES.merge
      ? [...imported, ...current]
      : [...current, ...imported];
  const seen = new Set();

  return ordered.filter(entry => {
    const id = normalizeText(entry && entry.id);
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function indexEntriesById(entries) {
  const result = new Map();

  entries.forEach(entry => {
    const id = normalizeText(entry && entry.id);
    if (id) result.set(id, entry);
  });
  return result;
}

function mergeSavedPhraseState(
  currentPhrases,
  currentTombstones,
  importedPhrases,
  importedTombstones,
  conflictStrategy
) {
  const currentPhraseById = indexEntriesById(currentPhrases);
  const currentTombstoneById = indexEntriesById(currentTombstones);
  const importedPhraseById = indexEntriesById(importedPhrases);
  const importedTombstoneById = indexEntriesById(importedTombstones);
  const ids = new Set([
    ...currentPhraseById.keys(),
    ...currentTombstoneById.keys(),
    ...importedPhraseById.keys(),
    ...importedTombstoneById.keys()
  ]);
  const savedPhrases = [];
  const savedPhraseTombstones = [];

  ids.forEach(id => {
    const importedWins =
      conflictStrategy === PICTURE_LIBRARY_CONFLICT_STRATEGIES.merge;
    const primaryPhrase = importedWins
      ? importedPhraseById.get(id)
      : currentPhraseById.get(id);
    const primaryTombstone = importedWins
      ? importedTombstoneById.get(id)
      : currentTombstoneById.get(id);
    const fallbackPhrase = importedWins
      ? currentPhraseById.get(id)
      : importedPhraseById.get(id);
    const fallbackTombstone = importedWins
      ? currentTombstoneById.get(id)
      : importedTombstoneById.get(id);

    if (primaryPhrase) savedPhrases.push(primaryPhrase);
    else if (primaryTombstone) {
      savedPhraseTombstones.push(primaryTombstone);
    } else if (fallbackPhrase) savedPhrases.push(fallbackPhrase);
    else if (fallbackTombstone) {
      savedPhraseTombstones.push(fallbackTombstone);
    }
  });

  return { savedPhrases, savedPhraseTombstones };
}

function rebindIdentity(entries, identity) {
  return entries.map(entry => ({
    ...entry,
    ...(Object.prototype.hasOwnProperty.call(entry, 'patientId')
      ? { patientId: identity.patientId }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(entry, 'workspaceId')
      ? { workspaceId: identity.workspaceId }
      : {})
  }));
}

function requiresIdentity(entries) {
  return entries.some(
    entry =>
      Object.prototype.hasOwnProperty.call(entry, 'patientId') ||
      Object.prototype.hasOwnProperty.call(entry, 'workspaceId')
  );
}

export function mergeLocalDeviceDataRestore({
  current = {},
  imported,
  identity = {},
  conflictStrategy = PICTURE_LIBRARY_CONFLICT_STRATEGIES.merge
} = {}) {
  if (
    !Object.values(PICTURE_LIBRARY_CONFLICT_STRATEGIES).includes(
      conflictStrategy
    )
  ) {
    throw new TypeError(
      'Local device data restore requires a valid conflict strategy'
    );
  }

  const expressions =
    imported && imported.expressions ? imported.expressions : imported || {};
  const currentSavedPhrases = normalizeCommunicationSavedPhrases(
    current.savedPhrases
  );
  const currentSavedPhraseTombstones = normalizeSavedPhraseTombstones(
    current.savedPhraseTombstones
  );
  const importedSavedPhrases = normalizeCommunicationSavedPhrases(
    expressions.savedPhrases
  );
  const importedSavedPhraseTombstones = normalizeSavedPhraseTombstones(
    expressions.savedPhraseTombstones
  );
  const currentHistory = normalizeCommunicationHistory(current.history);
  const importedHistory = normalizeCommunicationHistory(expressions.history);
  const currentReceiverRecords = normalizeCommunicationReceiverRecords(
    current.receiverRecords
  );
  const importedReceiverRecords = normalizeCommunicationReceiverRecords(
    expressions.receiverRecords
  );
  const currentReceiverCorrections = normalizeCommunicationReceiverCorrections(
    current.receiverCorrections
  );
  const importedReceiverCorrections = normalizeCommunicationReceiverCorrections(
    expressions.receiverCorrections
  );
  const currentFeedbackDrafts = normalizeDrafts(
    current.expressionCandidateFeedbackDrafts
  );
  const importedFeedbackDrafts = normalizeDrafts(
    expressions.expressionCandidateFeedbackDrafts
  );
  const importedIdentityEntries = [
    ...importedHistory,
    ...importedReceiverRecords,
    ...importedReceiverCorrections,
    ...importedFeedbackDrafts
  ];
  const normalizedIdentity = {
    patientId: normalizeText(identity.patientId),
    workspaceId: normalizeText(identity.workspaceId)
  };

  if (
    requiresIdentity(importedIdentityEntries) &&
    (!normalizedIdentity.patientId || !normalizedIdentity.workspaceId)
  ) {
    throw new TypeError(
      'Local device data restore requires the current local identity'
    );
  }

  return {
    ...mergeSavedPhraseState(
      currentSavedPhrases,
      currentSavedPhraseTombstones,
      importedSavedPhrases,
      importedSavedPhraseTombstones,
      conflictStrategy
    ),
    history: mergeEntriesById(
      currentHistory,
      rebindIdentity(importedHistory, normalizedIdentity),
      conflictStrategy
    ),
    receiverRecords: mergeEntriesById(
      currentReceiverRecords,
      rebindIdentity(importedReceiverRecords, normalizedIdentity),
      conflictStrategy
    ),
    receiverCorrections: mergeEntriesById(
      currentReceiverCorrections,
      rebindIdentity(importedReceiverCorrections, normalizedIdentity),
      conflictStrategy
    ),
    expressionCandidateFeedbackDrafts: mergeEntriesById(
      currentFeedbackDrafts,
      rebindIdentity(importedFeedbackDrafts, normalizedIdentity),
      conflictStrategy
    )
  };
}

function isPrivateRuntimePictogram(value) {
  return getProvider(value) === DEVICE_PRIVATE_PROVIDER;
}

function isDeviceLocalImageReference(value) {
  const image = normalizeText(value);
  return (
    /^(?:blob|data|file|local|wxfile):/i.test(image) ||
    /^https?:\/\/(?:tmp|usr)\//i.test(image) ||
    /^[a-z]:[\\/]/i.test(image)
  );
}

function isPrivateSnapshotItem(item, clearedImageSources = new Set()) {
  if (!item || typeof item !== 'object') return false;
  const attribution = getPictogramAttribution(item);
  const publicAttribution = normalizePublicPictogramAttribution(attribution);
  const source = item.source;
  const sourceProvider =
    source && typeof source === 'object'
      ? normalizeText(source.provider).toLocaleLowerCase()
      : normalizeText(source).toLocaleLowerCase();
  const id = normalizeText(item.id).toLocaleLowerCase();
  const pictogramId = normalizeText(item.pictogramId).toLocaleLowerCase();
  const boardId = normalizeText(item.boardId).toLocaleLowerCase();
  const image = normalizeText(item.image);

  if (
    (attribution &&
      attribution.provider === ATTRIBUTION_DEVICE_PRIVATE_PROVIDER) ||
    sourceProvider === DEVICE_PRIVATE_PROVIDER ||
    sourceProvider === 'user' ||
    normalizeText(item.scope).toLocaleLowerCase() === DEVICE_PRIVATE_PROVIDER ||
    boardId === 'device-private-pictograms' ||
    id.startsWith('device_private_') ||
    pictogramId.startsWith('device_private_') ||
    Boolean(normalizeText(item.personId)) ||
    (image && clearedImageSources.has(image))
  ) {
    return true;
  }

  return Boolean(image && isDeviceLocalImageReference(image) && !publicAttribution);
}

function collectPrivateImageSourcesFromList(items, targetSet) {
  (Array.isArray(items) ? items : []).forEach(item => {
    if (!item || typeof item !== 'object') return;
    if (isPrivateSnapshotItem(item, targetSet)) {
      const image = normalizeText(item.image);
      if (image) targetSet.add(image);
    }
  });
}

function scrubPrivateOutputItems(items, clearedImageSources) {
  if (!Array.isArray(items)) return { items, removedCount: 0 };
  let removedCount = 0;
  const next = items.map((item, index) => {
    if (!isPrivateSnapshotItem(item, clearedImageSources)) return item;
    removedCount += 1;
    const label = normalizeText(item && item.label) || '图片已清除';
    return {
      id: `missing-${index}`,
      label,
      textOnly: true
    };
  });
  return { items: next, removedCount };
}

function scrubPrivateReceiverSequence(items, clearedImageSources) {
  if (!Array.isArray(items)) return { items, removedCount: 0 };
  let removedCount = 0;
  const next = items.map(item => {
    if (!isPrivateSnapshotItem(item, clearedImageSources)) return item;
    removedCount += 1;
    const label = normalizeText(item && (item.label || item.originalToken)) || '图片已清除';
    const originalToken = normalizeText(item && (item.originalToken || item.label)) || label;
    return {
      pictogramId: null,
      label,
      source: 'text',
      boardId: '',
      matchType: item.matchType === 'online' ? 'manual' : item.matchType || 'manual',
      confidence: Number.isFinite(Number(item.confidence)) ? item.confidence : 0,
      originalToken,
      textOnly: true,
      ...(item.lookupToken ? { lookupToken: item.lookupToken } : {}),
      ...(item.sourceSpan ? { sourceSpan: item.sourceSpan } : {})
    };
  });
  return { items: next, removedCount };
}

function scrubPrivateCollectionEntries(entries, clearedImageSources, timestamp) {
  let removedCount = 0;
  const next = (Array.isArray(entries) ? entries : []).map(entry => {
    if (!entry || typeof entry !== 'object') return entry;
    let entryChanged = false;
    const updated = { ...entry };
    if (Array.isArray(entry.output)) {
      const scrubbedOutput = scrubPrivateOutputItems(entry.output, clearedImageSources);
      if (scrubbedOutput.removedCount > 0) {
        removedCount += scrubbedOutput.removedCount;
        updated.output = scrubbedOutput.items;
        entryChanged = true;
      }
    }
    if (Array.isArray(entry.pictogramSequence)) {
      const scrubbedSequence = scrubPrivateReceiverSequence(entry.pictogramSequence, clearedImageSources);
      if (scrubbedSequence.removedCount > 0) {
        removedCount += scrubbedSequence.removedCount;
        updated.pictogramSequence = scrubbedSequence.items;
        entryChanged = true;
      }
    }
    if (Array.isArray(entry.confirmedPictures)) {
      const hasPrivateConfirmed = entry.confirmedPictures.some(picture =>
        isPrivateSnapshotItem(picture, clearedImageSources)
      );
      if (hasPrivateConfirmed) {
        delete updated.confirmedPictures;
        removedCount += 1;
        entryChanged = true;
      }
    }
    if (entry.sourceSnapshot && typeof entry.sourceSnapshot === 'object') {
      const scrubbedSnapshot = scrubPrivateCollectionEntries(
        [entry.sourceSnapshot],
        clearedImageSources,
        timestamp
      );
      if (scrubbedSnapshot.removedCount > 0) {
        removedCount += scrubbedSnapshot.removedCount;
        updated.sourceSnapshot = scrubbedSnapshot.items[0];
        entryChanged = true;
      }
    }
    if (entryChanged) {
      updated.updatedAt = timestamp;
    }
    return updated;
  });
  return { items: next, removedCount };
}

function scrubPrivateCorrections(entries, clearedImageSources) {
  let changed = false;
  const next = (Array.isArray(entries) ? entries : []).map(entry => {
    if (!entry || typeof entry !== 'object') return entry;
    let entryChanged = false;
    const updated = { ...entry };
    ['revisionBefore', 'revisionAfter'].forEach(field => {
      const revision = entry[field];
      if (!revision || typeof revision !== 'object') return;
      const nextRevision = { ...revision };
      let revisionChanged = false;
      if (Array.isArray(revision.output)) {
        const scrubbedOutput = scrubPrivateOutputItems(revision.output, clearedImageSources);
        if (scrubbedOutput.removedCount > 0) {
          nextRevision.output = scrubbedOutput.items;
          revisionChanged = true;
        }
      }
      if (Array.isArray(revision.pictogramSequence)) {
        const scrubbedSequence = scrubPrivateReceiverSequence(
          revision.pictogramSequence,
          clearedImageSources
        );
        if (scrubbedSequence.removedCount > 0) {
          nextRevision.pictogramSequence = scrubbedSequence.items;
          revisionChanged = true;
        }
      }
      if (revisionChanged) {
        updated[field] = nextRevision;
        entryChanged = true;
      }
    });
    if (
      updated.pictogramIdBefore &&
      String(updated.pictogramIdBefore).startsWith('device_private_')
    ) {
      updated.pictogramIdBefore = null;
      entryChanged = true;
    }
    if (
      updated.pictogramIdAfter &&
      String(updated.pictogramIdAfter).startsWith('device_private_')
    ) {
      updated.pictogramIdAfter = null;
      entryChanged = true;
    }
    if (entryChanged) changed = true;
    return updated;
  });
  return { items: next, changed };
}

function clearPrivateMissingToken(record, timestamp) {
  const hasPrivatePictogram =
    isPrivateRuntimePictogram(record.resolvedPictogram) ||
    isPrivateRuntimePictogram(record.suggestedPictogram);
  if (!hasPrivatePictogram) return record;

  return {
    ...record,
    status: 'new',
    suggestedPictogramId: null,
    suggestedPictogram: null,
    resolvedPictogramId: null,
    resolvedPictogram: null,
    source: null,
    reviewedByCaregiver: false,
    updatedAt: timestamp
  };
}

export function buildPrivatePictogramClearPlan({
  personalImagePreferences = [],
  missingTokens = [],
  savedPhrases = [],
  history = [],
  receiverRecords = [],
  savedPhrasePreparation = null,
  expressionCandidateFeedbackDrafts = [],
  receiverCorrections = [],
  now = Date.now()
} = {}) {
  const preferences = normalizePersonalImagePreferences(
    personalImagePreferences
  );
  const records = normalizeCommunicationMissingTokens(missingTokens);
  const timestamp = Number.isFinite(Number(now))
    ? Math.max(0, Math.floor(Number(now)))
    : Date.now();
  const privateRuntimeRecords = records.filter(
    record =>
      isPrivateRuntimePictogram(record.resolvedPictogram) ||
      isPrivateRuntimePictogram(record.suggestedPictogram)
  );
  const clearedImageSources = new Set(
    [
      ...preferences.map(preference => preference.image),
      ...privateRuntimeRecords.flatMap(record => [
        record.resolvedPictogram && record.resolvedPictogram.image,
        record.suggestedPictogram && record.suggestedPictogram.image
      ])
    ]
      .map(normalizeText)
      .filter(Boolean)
  );

  (Array.isArray(savedPhrases) ? savedPhrases : []).forEach(phrase =>
    collectPrivateImageSourcesFromList(phrase && phrase.output, clearedImageSources)
  );
  [...(Array.isArray(history) ? history : []), ...(Array.isArray(receiverRecords) ? receiverRecords : [])]
    .forEach(entry => {
      collectPrivateImageSourcesFromList(entry && entry.output, clearedImageSources);
      collectPrivateImageSourcesFromList(entry && entry.pictogramSequence, clearedImageSources);
    });
  if (savedPhrasePreparation && typeof savedPhrasePreparation === 'object') {
    collectPrivateImageSourcesFromList(savedPhrasePreparation.output, clearedImageSources);
    collectPrivateImageSourcesFromList(
      savedPhrasePreparation.pictogramSequence,
      clearedImageSources
    );
    if (
      savedPhrasePreparation.sourceSnapshot &&
      typeof savedPhrasePreparation.sourceSnapshot === 'object'
    ) {
      collectPrivateImageSourcesFromList(
        savedPhrasePreparation.sourceSnapshot.output,
        clearedImageSources
      );
    }
  }
  (Array.isArray(expressionCandidateFeedbackDrafts)
    ? expressionCandidateFeedbackDrafts
    : []
  ).forEach(draft => {
    collectPrivateImageSourcesFromList(draft && draft.output, clearedImageSources);
    collectPrivateImageSourcesFromList(
      draft && draft.outputSnapshot,
      clearedImageSources
    );
  });

  const scrubbedSavedPhrases = scrubPrivateCollectionEntries(
    savedPhrases,
    clearedImageSources,
    timestamp
  );
  const scrubbedHistory = scrubPrivateCollectionEntries(
    history,
    clearedImageSources,
    timestamp
  );
  const scrubbedReceiverRecords = scrubPrivateCollectionEntries(
    receiverRecords,
    clearedImageSources,
    timestamp
  );
  let nextPreparation = savedPhrasePreparation;
  let savedPhrasePreparationChanged = false;
  if (savedPhrasePreparation && typeof savedPhrasePreparation === 'object') {
    const scrubbedPrep = scrubPrivateCollectionEntries(
      [savedPhrasePreparation],
      clearedImageSources,
      timestamp
    );
    if (scrubbedPrep.removedCount > 0) {
      nextPreparation = scrubbedPrep.items[0];
      savedPhrasePreparationChanged = true;
    }
  }
  let draftFeedbackChanged = false;
  const nextFeedbackDrafts = (Array.isArray(expressionCandidateFeedbackDrafts)
    ? expressionCandidateFeedbackDrafts
    : []
  ).map(draft => {
    if (!draft || typeof draft !== 'object') return draft;
    let changed = false;
    const updated = { ...draft };
    if (Array.isArray(draft.output)) {
      const s = scrubPrivateOutputItems(draft.output, clearedImageSources);
      if (s.removedCount > 0) {
        updated.output = s.items;
        changed = true;
      }
    }
    if (Array.isArray(draft.outputSnapshot)) {
      const s = scrubPrivateOutputItems(draft.outputSnapshot, clearedImageSources);
      if (s.removedCount > 0) {
        updated.outputSnapshot = s.items;
        changed = true;
      }
    }
    if (changed) draftFeedbackChanged = true;
    return updated;
  });
  const scrubbedCorrections = scrubPrivateCorrections(
    receiverCorrections,
    clearedImageSources
  );

  return {
    personalImagePreferences: [],
    missingTokens: records.map(record =>
      clearPrivateMissingToken(record, timestamp)
    ),
    savedPhrases: scrubbedSavedPhrases.items,
    history: scrubbedHistory.items,
    receiverRecords: scrubbedReceiverRecords.items,
    savedPhrasePreparation: nextPreparation,
    savedPhrasePreparationChanged,
    expressionCandidateFeedbackDrafts: nextFeedbackDrafts,
    draftFeedbackChanged,
    receiverCorrections: scrubbedCorrections.items,
    correctionsChanged: scrubbedCorrections.changed,
    imageSources: Array.from(clearedImageSources),
    removedPreferenceCount: preferences.length,
    removedRuntimePictogramCount: privateRuntimeRecords.length,
    removedSavedPhraseImageCount: scrubbedSavedPhrases.removedCount,
    removedHistoryImageCount:
      scrubbedHistory.removedCount + scrubbedReceiverRecords.removedCount
  };
}
