import { DEVICE_PRIVATE_PICTOGRAM_PROVIDER } from './pictogramAttribution';

const STANDARD_AAC_PROVIDERS = new Set([
  'tuyujia',
  'tuyujia-curated',
  'arasaac',
  'mulberry',
  'cboard',
  'cboard-default'
]);

const STANDARD_AAC_REPO_KEYS = new Set([
  'tuyujia',
  'tuyujia-curated',
  'arasaac',
  'mulberry',
  'cboard',
  'cboard-default'
]);

const SECONDARY_AAC_REPO_KEYS = new Set(['sclera', 'bliss', 'tawasol']);

const EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE = /(?:ai[-_\s]?realistic|realistic[-_\s]?symbols?|picom\s*ai\s*realistic|photo[-_\s]?symbols?|photosymbols?|real[-_\s]?photos?|stock[-_\s]?photo|shutterstock|istockphoto|gettyimages|unsplash|pexels|pixabay|ad[-_\s]?banner|advertisement)/i;

const JPEG_URL_RE = /\.(?:jpe?g)(?:[?#]|$)/i;

function normalizeLower(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function extractAttribution(candidate) {
  if (!candidate || typeof candidate !== 'object') return {};
  return (
    candidate.pictogramAttribution ||
    candidate.attribution ||
    candidate.source ||
    {}
  );
}

export function isUserPrivatePhotoCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  const attr = extractAttribution(candidate);
  const provider = normalizeLower(
    attr.provider || candidate.pictogramProvider || candidate.provider
  );
  if (
    provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
    provider === 'user' ||
    candidate.scope === 'device-private' ||
    candidate.source === 'user' ||
    candidate.source === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
    Boolean(candidate.personId) ||
    (typeof candidate.id === 'string' && candidate.id.startsWith('device_private_'))
  ) {
    return true;
  }
  const image = String(candidate.image || candidate.imageUrl || candidate.src || '').trim();
  if (/^data:image\//i.test(image) && !provider) {
    return true;
  }
  return false;
}

export function isStandardAacLibraryCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  if (isUserPrivatePhotoCandidate(candidate)) return false;
  const attr = extractAttribution(candidate);
  const provider = normalizeLower(
    attr.provider || candidate.pictogramProvider || candidate.provider
  );
  const repoKey = normalizeLower(attr.repoKey || candidate.repoKey);
  const name = normalizeLower(attr.name || candidate.sourceName);
  const image = normalizeLower(candidate.image || candidate.imageUrl || candidate.src);

  if (STANDARD_AAC_PROVIDERS.has(provider) || STANDARD_AAC_REPO_KEYS.has(repoKey)) {
    return true;
  }
  if (
    candidate.fromArasaac ||
    candidate.fromCboardSymbols ||
    image.startsWith('/symbols/mulberry/') ||
    image.startsWith('/symbols/arasaac/') ||
    image.startsWith('/symbols/tuyujia/') ||
    image.startsWith('/symbols/cboard/') ||
    /\/pictograms\/arasaac\//.test(image)
  ) {
    return true;
  }
  if (
    (provider === 'globalsymbols' || provider === 'opensymbols') &&
    (/\bmulberry\b/.test(name) || /\barasaac\b/.test(name)) &&
    !EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(name) &&
    !EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(repoKey)
  ) {
    return true;
  }
  return false;
}

export function isExternalNonAacPhotoCandidate(candidate) {
  if (!candidate || typeof candidate !== 'object') return false;
  // Never filter or penalize caregiver camera/album uploads or device-private photos.
  if (isUserPrivatePhotoCandidate(candidate)) return false;

  const attr = extractAttribution(candidate);
  const provider = normalizeLower(
    attr.provider || candidate.pictogramProvider || candidate.provider
  );
  const repoKey = normalizeLower(attr.repoKey || candidate.repoKey);
  const name = String(attr.name || candidate.sourceName || '');
  const author = String(attr.author || '');
  const sourceUrl = String(attr.sourceUrl || candidate.sourceUrl || '');
  const image = String(candidate.image || candidate.imageUrl || candidate.src || '');
  const nativeFormat = normalizeLower(
    candidate.native_format || candidate.picto?.native_format
  );

  // Curated local transparent PNGs (e.g. offline background-removed Wikimedia PNG) are allowed.
  if (
    image.toLowerCase().startsWith('/symbols/tuyujia/') ||
    (provider === 'wikimedia-commons' &&
      String(attr.modifications || '').includes('透明 PNG'))
  ) {
    return false;
  }

  if (
    EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(repoKey) ||
    EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(name) ||
    EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(sourceUrl) ||
    EXTERNAL_NON_AAC_PHOTO_SIGNAL_RE.test(author)
  ) {
    return true;
  }

  if (isStandardAacLibraryCandidate(candidate)) {
    return false;
  }

  // External opaque JPEG images cannot have a transparent AAC background.
  if (
    nativeFormat === 'jpg' ||
    nativeFormat === 'jpeg' ||
    JPEG_URL_RE.test(sourceUrl) ||
    JPEG_URL_RE.test(image)
  ) {
    return true;
  }

  return false;
}

export function getAacSourcePriority(candidate) {
  if (!candidate || typeof candidate !== 'object') return 5;
  if (isExternalNonAacPhotoCandidate(candidate)) return 9;
  if (isStandardAacLibraryCandidate(candidate)) return 0;

  const attr = extractAttribution(candidate);
  const provider = normalizeLower(
    attr.provider || candidate.pictogramProvider || candidate.provider
  );
  const repoKey = normalizeLower(attr.repoKey || candidate.repoKey);

  if (provider === 'opensymbols' || SECONDARY_AAC_REPO_KEYS.has(repoKey)) {
    return 1;
  }
  if (provider === 'wikimedia-commons') {
    return 1;
  }
  if (provider === 'globalsymbols' || candidate.fromGlobalsymbols) {
    return 2;
  }
  if (isUserPrivatePhotoCandidate(candidate)) {
    return 3;
  }
  return 4;
}
