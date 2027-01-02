import axios from 'axios';
import JSZip from 'jszip';
import { prepareContent } from 'jszip/lib/utils';
import ZipEntries from 'jszip/lib/zipEntries';
import { utf8decode } from 'jszip/lib/utf8';
import moment from 'moment';
import { saveAs } from 'file-saver';
import { recordVerifiedDeviceBackup } from '../../../common/communicationSupport/storagePersistence';

import {
  PICTURE_LIBRARY_ARCHIVE_MANIFEST,
  PICTURE_LIBRARY_ARCHIVE_SCOPES,
  PICTURE_LIBRARY_PROGRESS_PHASES,
  createPictureLibraryArchivePlan,
  createPictureLibraryProgress,
  normalizePictureLibraryArchiveManifest,
  restorePictureLibraryArchive,
  updatePictureLibraryArchiveAssetMetadata
} from '../../../common/communicationSupport/pictureLibraryArchive';
import {
  LOCAL_DEVICE_DATA_CATEGORIES,
  LOCAL_DEVICE_DATA_EXPRESSIONS,
  LOCAL_DEVICE_DATA_MANIFEST,
  LOCAL_DEVICE_DATA_PICTOGRAMS,
  LOCAL_DEVICE_DATA_PURPOSES,
  buildLocalDeviceDataFiles,
  mergeLocalDeviceDataRestore,
  normalizeLocalDeviceDataArchiveFiles
} from '../../../common/communicationSupport/localDeviceData';
import {
  loadAllPersonalImagePreferences,
  loadCommunicationHistory,
  loadCommunicationSavedPhrases,
  loadCommunicationSavedPhraseTombstones,
  loadExpressionCandidateFeedbackDrafts,
  loadMissingTokens,
  loadPersonalImageRuntime,
  loadPictogramOrdering,
  loadReceiverCorrections,
  loadReceiverRecords,
  overwriteCommunicationHistory,
  overwriteCommunicationSavedPhrases,
  overwriteCommunicationSavedPhraseTombstones,
  overwriteExpressionCandidateFeedbackDrafts,
  overwriteMissingTokens,
  overwritePersonalImagePreferences,
  overwriteReceiverCorrections,
  overwriteReceiverRecords,
  savePictogramOrdering
} from '../../../common/communicationSupport/localData';
import { CBOARD_ZIP_OPTIONS } from './Export.constants';

export const PICTURE_LIBRARY_ARCHIVE_NOT_FOUND =
  'PICTURE_LIBRARY_ARCHIVE_NOT_FOUND';
export const PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED =
  'PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED';

function createIntegrityError(message) {
  const error = new TypeError(message);
  error.code = PICTURE_LIBRARY_ARCHIVE_INTEGRITY_FAILED;
  return error;
}

async function loadValidatedZipArchive(fileOrBytes) {
  const binary =
    fileOrBytes instanceof Uint8Array || fileOrBytes instanceof ArrayBuffer
      ? fileOrBytes
      : await readFileAsArrayBuffer(fileOrBytes);
  const byteLength =
    binary && Number.isFinite(binary.byteLength) ? binary.byteLength : 0;
  if (!byteLength) {
    throw createIntegrityError('备份 ZIP 文件为空或无法读取，未覆盖当前工作区');
  }
  let bytes;
  let directory;
  try {
    bytes = await prepareContent('ZIP', binary, true, false, false);
    directory = new ZipEntries({ decodeFileName: utf8decode });
    directory.load(bytes);
  } catch (error) {
    throw createIntegrityError('备份 ZIP 文件损坏或格式无效，未覆盖当前工作区');
  }
  const seen = new Set();
  for (const { fileNameStr: name } of directory.files) {
    const normalizedPath = name.replace(/\/+/g, '/').replace(/\/$/, '');
    if (
      !normalizedPath ||
      normalizedPath.startsWith('/') ||
      /[\\:]/.test(name) ||
      name.includes('\0') ||
      normalizedPath.split('/').some(part => part === '.' || part === '..') ||
      seen.has(normalizedPath)
    ) {
      throw createIntegrityError(
        `备份 ZIP 包含异常或重复条目：${name}，已拦截未覆盖当前工作区`
      );
    }
    seen.add(normalizedPath);
  }
  try {
    return await JSZip.loadAsync(bytes);
  } catch (error) {
    throw createIntegrityError('备份 ZIP 无法在内存解压校验，未覆盖当前工作区');
  }
}

export async function verifyPictureLibraryArchiveZip(
  fileOrBytes,
  { expectedScope, existingBoards = [], conflictStrategy = 'merge' } = {}
) {
  const zip = await loadValidatedZipArchive(fileOrBytes);
  const manifestFile = zip.file(PICTURE_LIBRARY_ARCHIVE_MANIFEST);
  if (!manifestFile) {
    const error = new TypeError(
      'ZIP does not contain a picture library manifest'
    );
    error.code = PICTURE_LIBRARY_ARCHIVE_NOT_FOUND;
    throw error;
  }
  let manifest;
  try {
    manifest = normalizePictureLibraryArchiveManifest(
      JSON.parse(await manifestFile.async('text'))
    );
  } catch (error) {
    throw createIntegrityError(
      `备份清单 library.json 校验失败：${error?.message || '格式无效'}`
    );
  }
  if (expectedScope && manifest.scope !== expectedScope) {
    throw createIntegrityError(
      `备份范围不符：预期 ${expectedScope}，实际 ${manifest.scope}`
    );
  }
  const deviceDataManifestFile = zip.file(LOCAL_DEVICE_DATA_MANIFEST);
  let localDeviceDataArchive = null;
  if (deviceDataManifestFile) {
    try {
      localDeviceDataArchive = normalizeLocalDeviceDataArchiveFiles({
        manifest: JSON.parse(await deviceDataManifestFile.async('text')),
        pictograms: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_PICTOGRAMS)
        ),
        categories: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_CATEGORIES)
        ),
        expressions: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_EXPRESSIONS)
        ),
        libraryManifest: manifest
      });
    } catch (error) {
      throw createIntegrityError(
        `本机数据清单校验失败：${error?.message || '条目缺失或计数不符'}`
      );
    }
  }
  const assetLocations = {};
  const mediaTotals = { sound: 0, video: 0 };
  for (let index = 0; index < manifest.assets.length; index += 1) {
    const asset = manifest.assets[index];
    const archiveFile = zip.file(asset.path);
    if (!archiveFile) {
      throw createIntegrityError(
        `备份缺少媒体条目：${asset.path}，已拦截未覆盖当前工作区`
      );
    }
    let bytes;
    try {
      bytes = await archiveFile.async('uint8array');
    } catch (error) {
      throw createIntegrityError(
        `备份媒体条目损坏无法读取：${asset.path}，已拦截未覆盖当前工作区`
      );
    }
    if (!bytes.byteLength) {
      throw createIntegrityError(
        `备份媒体条目为空：${asset.path}，已拦截未覆盖当前工作区`
      );
    }
    if (asset.size && asset.size !== bytes.byteLength) {
      throw createIntegrityError(
        `备份媒体大小校验不符：${asset.path}，已拦截未覆盖当前工作区`
      );
    }
    const mediaKind = mediaKindFromPath(asset.path);
    validateMediaSize(mediaKind, bytes.byteLength, mediaTotals);
    assetLocations[asset.path] =
      `data:${asset.mediaType ||
        inferMediaType(asset.path, mediaKind)};base64,` + encodeBase64(bytes);
  }
  let trialRestored;
  try {
    trialRestored = restorePictureLibraryArchive({
      manifest,
      assetLocations,
      existingBoards,
      existingPersonalImagePreferences: [],
      existingMissingTokens: [],
      existingOrderingState: null,
      identity: { patientId: 'trial-verify', workspaceId: 'trial-verify' },
      conflictStrategy
    });
    if (localDeviceDataArchive) {
      mergeLocalDeviceDataRestore({
        current: {
          savedPhrases: [],
          savedPhraseTombstones: [],
          history: [],
          receiverRecords: [],
          receiverCorrections: [],
          expressionCandidateFeedbackDrafts: []
        },
        imported: localDeviceDataArchive,
        identity: { patientId: 'trial-verify', workspaceId: 'trial-verify' },
        conflictStrategy
      });
    }
  } catch (error) {
    throw createIntegrityError(
      `备份内存隔离试读失败：${error?.message || '引用不完整'}`
    );
  }
  return {
    ok: true,
    manifest,
    deviceDataManifest: localDeviceDataArchive
      ? localDeviceDataArchive.manifest
      : null,
    verifiedAssetCount: manifest.assets.length,
    boardCount: trialRestored.boards.length,
    summary: trialRestored.summary
  };
}

const MAX_PICTURE_LIBRARY_IMAGE_SIZE = 2 * 1024 * 1024;
const MAX_PICTURE_LIBRARY_SOUND_SIZE = 5 * 1024 * 1024;
const MAX_PICTURE_LIBRARY_TOTAL_SOUND_SIZE = 20 * 1024 * 1024;
const MAX_PICTURE_LIBRARY_VIDEO_SIZE = 8 * 1024 * 1024;
const MAX_PICTURE_LIBRARY_TOTAL_VIDEO_SIZE = 40 * 1024 * 1024;

function reportProgress(onProgress, phase, completed, total, detail) {
  if (typeof onProgress === 'function') {
    onProgress(createPictureLibraryProgress(phase, completed, total, detail));
  }
}

function inferMediaType(source, mediaKind = 'image') {
  const normalized = String(source || '').toLocaleLowerCase();
  const dataMatch = normalized.match(/^data:([^;,]+)[;,]/);
  if (dataMatch) return dataMatch[1];
  if (mediaKind === 'video') {
    if (normalized.includes('.webm')) return 'video/webm';
    return 'video/mp4';
  }
  if (mediaKind === 'sound') {
    if (normalized.includes('.aac')) return 'audio/aac';
    if (normalized.includes('.m4a') || normalized.includes('.mp4')) {
      return 'audio/mp4';
    }
    if (normalized.includes('.ogg')) return 'audio/ogg';
    if (normalized.includes('.wav')) return 'audio/wav';
    if (normalized.includes('.webm')) return 'audio/webm';
    return 'audio/mpeg';
  }
  if (normalized.includes('.svg')) return 'image/svg+xml';
  if (normalized.includes('.jpg') || normalized.includes('.jpeg')) {
    return 'image/jpeg';
  }
  if (normalized.includes('.gif')) return 'image/gif';
  if (normalized.includes('.webp')) return 'image/webp';
  return 'image/png';
}

function decodeBase64(value) {
  const decoded = atob(value);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) {
    bytes[index] = decoded.charCodeAt(index);
  }
  return bytes;
}

function encodeBase64(bytes) {
  const chunkSize = 0x8000;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode.apply(
      null,
      bytes.subarray(offset, offset + chunkSize)
    );
  }
  return btoa(binary);
}

function mediaKindFromPath(path) {
  if (path.startsWith('sounds/')) return 'sound';
  if (path.startsWith('videos/')) return 'video';
  return 'image';
}

function validateMediaSize(mediaKind, size, totals) {
  const maxSize =
    mediaKind === 'sound'
      ? MAX_PICTURE_LIBRARY_SOUND_SIZE
      : mediaKind === 'video'
      ? MAX_PICTURE_LIBRARY_VIDEO_SIZE
      : MAX_PICTURE_LIBRARY_IMAGE_SIZE;
  if (!Number.isFinite(size) || size <= 0 || size > maxSize) {
    throw new TypeError(`Unsupported or oversized ${mediaKind} asset`);
  }
  if (mediaKind === 'sound') {
    totals.sound += size;
    if (totals.sound > MAX_PICTURE_LIBRARY_TOTAL_SOUND_SIZE) {
      throw new TypeError('Tile recordings exceed the picture library limit');
    }
  } else if (mediaKind === 'video') {
    totals.video += size;
    if (totals.video > MAX_PICTURE_LIBRARY_TOTAL_VIDEO_SIZE) {
      throw new TypeError('Tile videos exceed the picture library limit');
    }
  }
}

function decodeDataUri(source) {
  const match = String(source || '').match(/^data:([^;,]+)?(;base64)?,(.*)$/s);
  if (!match) return null;
  const mediaType = match[1] || 'application/octet-stream';
  const bytes = match[2]
    ? decodeBase64(match[3])
    : Uint8Array.from(decodeURIComponent(match[3]), character =>
        character.charCodeAt(0)
      );
  return {
    data: bytes,
    mediaType,
    size: bytes.byteLength
  };
}

export async function readBrowserPictureLibraryImage(
  source,
  mediaKind = 'image'
) {
  const dataUri = decodeDataUri(source);
  if (dataUri) return dataUri;

  const response = await axios({
    method: 'get',
    url: source,
    responseType: 'arraybuffer'
  });
  const data = response.data;
  const size = data && Number.isFinite(data.byteLength) ? data.byteLength : 0;
  if (!data || !size) {
    throw new TypeError('Picture library image is empty');
  }
  return {
    data,
    mediaType:
      (response.headers && response.headers['content-type']) ||
      inferMediaType(source, mediaKind),
    size
  };
}

function readFileAsArrayBuffer(file) {
  if (file && typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

async function readRequiredZipText(zip, fileName) {
  const file = zip.file(fileName);
  if (!file) {
    throw new TypeError(`Local device data archive is missing: ${fileName}`);
  }
  return file.async('text');
}

export async function buildPictureLibraryArchive({
  boards = [],
  scope = PICTURE_LIBRARY_ARCHIVE_SCOPES.custom,
  personalImagePreferences,
  missingTokens,
  orderingState,
  sourcePlatform = 'cboard-web',
  createdAt = Date.now(),
  readImage = readBrowserPictureLibraryImage,
  deviceData = null,
  onProgress,
  zipType = 'blob'
} = {}) {
  const personalRuntime =
    personalImagePreferences === undefined ? loadPersonalImageRuntime() : null;
  const plan = createPictureLibraryArchivePlan({
    scope,
    boards,
    personalImagePreferences:
      personalImagePreferences === undefined
        ? personalRuntime.preferences
        : personalImagePreferences,
    missingTokens:
      missingTokens === undefined ? loadMissingTokens() : missingTokens,
    orderingState:
      orderingState === undefined ? loadPictogramOrdering() : orderingState,
    sourcePlatform,
    createdAt
  });
  const zip = new JSZip();
  const assetMetadata = [];
  const total = plan.assets.length;
  const mediaTotals = { sound: 0, video: 0 };

  for (let index = 0; index < plan.assets.length; index += 1) {
    const asset = plan.assets[index];
    reportProgress(
      onProgress,
      PICTURE_LIBRARY_PROGRESS_PHASES.collecting,
      index,
      total,
      `正在读取媒体 ${index + 1}/${total}`
    );
    const media = await readImage(asset.source, asset.mediaKind);
    if (
      !media ||
      !media.data ||
      !Number.isFinite(media.size) ||
      media.size <= 0
    ) {
      throw new TypeError(
        `Picture library media could not be read: ${asset.path}`
      );
    }
    const actualSize = Number.isFinite(media.data.byteLength)
      ? media.data.byteLength
      : media.data.size;
    if (actualSize !== media.size) {
      throw new TypeError(
        `Picture library media size does not match: ${asset.path}`
      );
    }
    validateMediaSize(asset.mediaKind, actualSize, mediaTotals);
    zip.file(asset.path, media.data);
    assetMetadata.push({
      path: asset.path,
      mediaType:
        media.mediaType || inferMediaType(asset.source, asset.mediaKind),
      size: media.size
    });
    reportProgress(
      onProgress,
      PICTURE_LIBRARY_PROGRESS_PHASES.collecting,
      index + 1,
      total,
      `已读取媒体 ${index + 1}/${total}`
    );
  }

  const manifest = updatePictureLibraryArchiveAssetMetadata(
    plan.manifest,
    assetMetadata
  );
  zip.file(PICTURE_LIBRARY_ARCHIVE_MANIFEST, JSON.stringify(manifest, null, 2));
  let deviceDataManifest = null;
  if (deviceData) {
    const localDeviceData = buildLocalDeviceDataFiles({
      libraryManifest: manifest,
      ...deviceData,
      sourcePlatform: deviceData.sourcePlatform || sourcePlatform,
      createdAt:
        deviceData.createdAt === undefined ? createdAt : deviceData.createdAt
    });
    Object.keys(localDeviceData.files).forEach(fileName => {
      zip.file(
        fileName,
        JSON.stringify(localDeviceData.files[fileName], null, 2)
      );
    });
    deviceDataManifest = localDeviceData.manifest;
  }
  reportProgress(
    onProgress,
    PICTURE_LIBRARY_PROGRESS_PHASES.compressing,
    0,
    100,
    '正在压缩图库'
  );
  const content = await zip.generateAsync(
    {
      ...CBOARD_ZIP_OPTIONS,
      type: zipType
    },
    metadata => {
      reportProgress(
        onProgress,
        PICTURE_LIBRARY_PROGRESS_PHASES.compressing,
        Math.round(metadata.percent),
        100,
        `正在压缩 ${Math.round(metadata.percent)}%`
      );
    }
  );
  reportProgress(
    onProgress,
    PICTURE_LIBRARY_PROGRESS_PHASES.complete,
    1,
    1,
    '图库备份已生成'
  );

  return { content, manifest, deviceDataManifest };
}

function currentLocalDeviceData(createdAt) {
  return {
    savedPhrases: loadCommunicationSavedPhrases(),
    savedPhraseTombstones: loadCommunicationSavedPhraseTombstones(),
    history: loadCommunicationHistory(),
    receiverRecords: loadReceiverRecords(),
    receiverCorrections: loadReceiverCorrections(),
    expressionCandidateFeedbackDrafts: loadExpressionCandidateFeedbackDrafts(),
    sourcePlatform: 'cboard-web',
    createdAt
  };
}

export async function buildPrivateDeviceDataArchive({
  onProgress,
  createdAt = Date.now(),
  zipType = 'blob'
} = {}) {
  return buildPictureLibraryArchive({
    boards: [],
    scope: PICTURE_LIBRARY_ARCHIVE_SCOPES.custom,
    personalImagePreferences: loadAllPersonalImagePreferences(),
    missingTokens: loadMissingTokens(),
    orderingState: loadPictogramOrdering(),
    sourcePlatform: 'cboard-web',
    createdAt,
    deviceData: {
      ...currentLocalDeviceData(createdAt),
      purpose: LOCAL_DEVICE_DATA_PURPOSES.accountPrivateSnapshot
    },
    onProgress,
    zipType
  });
}

export async function pictureLibraryExportAdapter({
  boards,
  scope,
  onProgress
}) {
  const { content, manifest } = await buildPictureLibraryArchive({
    boards,
    scope,
    onProgress
  });
  await verifyPictureLibraryArchiveZip(content, {
    expectedScope: manifest.scope
  });
  const scopeName =
    manifest.scope === PICTURE_LIBRARY_ARCHIVE_SCOPES.full ? 'full' : 'custom';
  const fileName =
    `${moment().format('YYYY-MM-DD_HH-mm-ss')}-` +
    `picinterpreter-picture-library-${scopeName}.zip`;
  saveAs(content, fileName);
  recordVerifiedDeviceBackup({ stats: manifest.stats, verified: true });
  return manifest.stats;
}

export async function buildLocalDeviceDataArchive({
  boards,
  onProgress,
  createdAt = Date.now(),
  zipType = 'blob',
  readImage = readBrowserPictureLibraryImage
}) {
  return buildPictureLibraryArchive({
    boards,
    scope: PICTURE_LIBRARY_ARCHIVE_SCOPES.full,
    personalImagePreferences: loadAllPersonalImagePreferences(),
    missingTokens: loadMissingTokens(),
    orderingState: loadPictogramOrdering(),
    sourcePlatform: 'cboard-web',
    createdAt,
    deviceData: currentLocalDeviceData(createdAt),
    onProgress,
    zipType,
    readImage
  });
}

export async function localDeviceDataExportAdapter({ boards, onProgress }) {
  const { content, deviceDataManifest } = await buildLocalDeviceDataArchive({
    boards,
    onProgress
  });
  await verifyPictureLibraryArchiveZip(content, {
    expectedScope: PICTURE_LIBRARY_ARCHIVE_SCOPES.full
  });
  const fileName =
    `${moment().format('YYYY-MM-DD_HH-mm-ss')}-` +
    'picinterpreter-local-device-data.zip';
  saveAs(content, fileName);
  recordVerifiedDeviceBackup({
    stats: deviceDataManifest && deviceDataManifest.stats,
    verified: true
  });
  return deviceDataManifest && deviceDataManifest.stats;
}

export async function readPictureLibraryArchive({
  file,
  existingBoards = [],
  existingPersonalImagePreferences,
  existingMissingTokens,
  existingOrderingState,
  existingLocalDeviceData,
  identity,
  conflictStrategy,
  onProgress
} = {}) {
  const zip = await loadValidatedZipArchive(file);
  const manifestFile = zip.file(PICTURE_LIBRARY_ARCHIVE_MANIFEST);
  if (!manifestFile) {
    const error = new TypeError(
      'ZIP does not contain a picture library manifest'
    );
    error.code = PICTURE_LIBRARY_ARCHIVE_NOT_FOUND;
    throw error;
  }
  const manifest = normalizePictureLibraryArchiveManifest(
    JSON.parse(await manifestFile.async('text'))
  );
  const deviceDataManifestFile = zip.file(LOCAL_DEVICE_DATA_MANIFEST);
  const localDeviceDataArchive = deviceDataManifestFile
    ? normalizeLocalDeviceDataArchiveFiles({
        manifest: JSON.parse(await deviceDataManifestFile.async('text')),
        pictograms: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_PICTOGRAMS)
        ),
        categories: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_CATEGORIES)
        ),
        expressions: JSON.parse(
          await readRequiredZipText(zip, LOCAL_DEVICE_DATA_EXPRESSIONS)
        ),
        libraryManifest: manifest
      })
    : null;
  const assetLocations = {};
  const total = manifest.assets.length;
  const mediaTotals = { sound: 0, video: 0 };

  for (let index = 0; index < manifest.assets.length; index += 1) {
    const asset = manifest.assets[index];
    const archiveFile = zip.file(asset.path);
    if (!archiveFile) {
      throw new TypeError(`Picture library archive is missing: ${asset.path}`);
    }
    reportProgress(
      onProgress,
      PICTURE_LIBRARY_PROGRESS_PHASES.reading,
      index,
      total,
      `正在校验媒体 ${index + 1}/${total}`
    );
    const bytes = await archiveFile.async('uint8array');
    if (!bytes.byteLength) {
      throw new TypeError(
        `Picture library archive media is empty: ${asset.path}`
      );
    }
    if (asset.size && asset.size !== bytes.byteLength) {
      throw new TypeError(
        `Picture library archive media size does not match: ${asset.path}`
      );
    }
    const mediaKind = mediaKindFromPath(asset.path);
    validateMediaSize(mediaKind, bytes.byteLength, mediaTotals);
    assetLocations[asset.path] =
      `data:${asset.mediaType ||
        inferMediaType(asset.path, mediaKind)};base64,` + encodeBase64(bytes);
    reportProgress(
      onProgress,
      PICTURE_LIBRARY_PROGRESS_PHASES.reading,
      index + 1,
      total,
      `已校验媒体 ${index + 1}/${total}`
    );
  }

  const personalRuntime =
    existingPersonalImagePreferences === undefined || !identity
      ? loadPersonalImageRuntime()
      : null;
  reportProgress(
    onProgress,
    PICTURE_LIBRARY_PROGRESS_PHASES.restoring,
    0,
    1,
    '正在合并图库'
  );
  const restored = restorePictureLibraryArchive({
    manifest,
    assetLocations,
    existingBoards,
    existingPersonalImagePreferences:
      existingPersonalImagePreferences === undefined
        ? personalRuntime.preferences
        : existingPersonalImagePreferences,
    existingMissingTokens:
      existingMissingTokens === undefined
        ? loadMissingTokens()
        : existingMissingTokens,
    existingOrderingState:
      existingOrderingState === undefined
        ? loadPictogramOrdering()
        : existingOrderingState,
    identity: identity || personalRuntime.identity,
    conflictStrategy
  });
  const restoredLocalDeviceData = localDeviceDataArchive
    ? mergeLocalDeviceDataRestore({
        current:
          existingLocalDeviceData === undefined
            ? {
                savedPhrases: loadCommunicationSavedPhrases(),
                savedPhraseTombstones: loadCommunicationSavedPhraseTombstones(),
                history: loadCommunicationHistory(),
                receiverRecords: loadReceiverRecords(),
                receiverCorrections: loadReceiverCorrections(),
                expressionCandidateFeedbackDrafts: loadExpressionCandidateFeedbackDrafts()
              }
            : existingLocalDeviceData,
        imported: localDeviceDataArchive,
        identity: identity || personalRuntime.identity,
        conflictStrategy
      })
    : null;
  reportProgress(
    onProgress,
    PICTURE_LIBRARY_PROGRESS_PHASES.complete,
    1,
    1,
    '图库校验和合并完成'
  );
  return restoredLocalDeviceData
    ? {
        ...restored,
        localDeviceData: restoredLocalDeviceData,
        summary: {
          ...restored.summary,
          deviceDataStats: localDeviceDataArchive.manifest.stats
        }
      }
    : restored;
}

export function persistPictureLibraryRestore(restored) {
  overwritePersonalImagePreferences(restored.personalImagePreferences);
  overwriteMissingTokens(restored.missingTokens);
  savePictogramOrdering(restored.orderingState);
  if (restored.localDeviceData) {
    overwriteCommunicationSavedPhraseTombstones(
      restored.localDeviceData.savedPhraseTombstones
    );
    overwriteCommunicationSavedPhrases(restored.localDeviceData.savedPhrases);
    overwriteCommunicationHistory(restored.localDeviceData.history);
    overwriteReceiverRecords(restored.localDeviceData.receiverRecords);
    overwriteReceiverCorrections(restored.localDeviceData.receiverCorrections);
    overwriteExpressionCandidateFeedbackDrafts(
      restored.localDeviceData.expressionCandidateFeedbackDrafts
    );
  }
  return restored.summary;
}
