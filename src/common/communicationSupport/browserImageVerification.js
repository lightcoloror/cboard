/* global globalThis, URL */
import { classifyImageReference } from './imageAvailability';
import { isPrivatePerson } from './personalPeople';

// The project's real sw-precache template stores precached entries under the
// absolute URL with its content hash appended as the `_sw-precache` query
// parameter (service-worker.tmpl: `hashParamName = '_sw-precache'`, keys built
// by `urlsToCacheKeys`), inside a cache named
// `sw-precache-<version>-<cacheId>-<scope>` (service-worker.tmpl line 41).
// Application requests use the plain URL, so an exact CacheStorage.match()
// misses those entries even while the service worker can serve them offline.
const SW_PRECACHE_CACHE_PREFIX = 'sw-precache-';
const SW_PRECACHE_HASH_PARAM = '_sw-precache';
// sw-precache's getHash returns crypto.createHash('md5').update(data).digest('hex'),
// i.e. a non-empty 32-character hexadecimal digest. Only that exact single
// parameter shape is accepted as this project's cache-busting key.
const SW_PRECACHE_HASH_PATTERN = /^[0-9a-f]{32}$/i;
export const DEFAULT_IMAGE_CACHE_TIMEOUT_MS = 1500;

export function withCacheTimeout(
  work,
  timeoutMs = DEFAULT_IMAGE_CACHE_TIMEOUT_MS,
  message = 'Image cache timed out',
  signal = null
) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.resolve().then(work);
  }
  let timer = null;
  let onAbort = null;
  const operation = Promise.resolve().then(work);
  operation.catch(() => {});
  return Promise.race([
    operation,
    new Promise((_, reject) => {
      if (signal && signal.aborted) {
        reject(new Error('Image cache operation aborted'));
        return;
      }
      timer = setTimeout(() => {
        reject(new Error(message));
      }, timeoutMs);
      if (signal && typeof signal.addEventListener === 'function') {
        onAbort = () => {
          if (timer !== null) {
            clearTimeout(timer);
            timer = null;
          }
          reject(new Error('Image cache operation aborted'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
      }
    })
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer);
    if (signal && onAbort && typeof signal.removeEventListener === 'function') {
      signal.removeEventListener('abort', onAbort);
    }
  });
}

function resolveUrl(value, baseUrl) {
  try {
    if (baseUrl) return new URL(String(value), baseUrl);
    return new URL(String(value));
  } catch (_) { return null; }
}

function splitPrecacheHash(url) {
  const pairs = [];
  const hashes = [];
  url.searchParams.forEach((value, name) => {
    if (name === SW_PRECACHE_HASH_PARAM) { hashes.push(value); return; }
    pairs.push([name, value]);
  });
  return { pairs, hashes };
}

const precacheIndexByStorage = new WeakMap();

function serializeQueryPairs(pairs) {
  return pairs
    .map(pair => `${encodeURIComponent(pair[0])}=${encodeURIComponent(pair[1])}`)
    .join('&');
}

function buildSourceLookupKey(sourceUrl) {
  const source = splitPrecacheHash(sourceUrl);
  if (source.hashes.length) return null;
  return `${sourceUrl.origin}${sourceUrl.pathname}?${serializeQueryPairs(source.pairs)}`;
}

function buildCandidateLookupKey(candidateUrl) {
  const candidate = splitPrecacheHash(candidateUrl);
  // Exactly one cache-busting parameter carrying the 32-hex md5 digest that
  // sw-precache's getHash produces. Empty, repeated, placeholder or unknown
  // parameter values are not proof of this project's precache key.
  if (candidate.hashes.length !== 1) return null;
  if (!SW_PRECACHE_HASH_PATTERN.test(candidate.hashes[0])) return null;
  return `${candidateUrl.origin}${candidateUrl.pathname}?${serializeQueryPairs(candidate.pairs)}`;
}

async function buildPrecacheIndex(cacheStorage) {
  const index = new Map();
  const cacheNames = await cacheStorage.keys();
  for (const cacheName of cacheNames || []) {
    if (typeof cacheName !== 'string' || !cacheName.startsWith(SW_PRECACHE_CACHE_PREFIX)) continue;
    const cache = await cacheStorage.open(cacheName);
    if (!cache || typeof cache.keys !== 'function' || typeof cache.match !== 'function') continue;
    const requests = await cache.keys();
    for (const request of requests || []) {
      const requestUrl = typeof request === 'string' ? request : request && request.url;
      const candidateUrl = resolveUrl(requestUrl);
      if (!candidateUrl) continue;
      const key = buildCandidateLookupKey(candidateUrl);
      if (!key) continue;
      const bucket = index.get(key);
      if (bucket) bucket.push({ cache, request });
      else index.set(key, [{ cache, request }]);
    }
  }
  return index;
}

function getPrecacheIndex(cacheStorage, forceRebuild = false) {
  if (!forceRebuild && precacheIndexByStorage.has(cacheStorage)) {
    return { promise: precacheIndexByStorage.get(cacheStorage), fresh: false };
  }
  const promise = buildPrecacheIndex(cacheStorage).catch(error => {
    if (precacheIndexByStorage.get(cacheStorage) === promise) {
      precacheIndexByStorage.delete(cacheStorage);
    }
    throw error;
  });
  precacheIndexByStorage.set(cacheStorage, promise);
  return { promise, fresh: true };
}

async function matchFromPrecacheIndex(index, lookupKey) {
  const entries = index.get(lookupKey);
  if (!entries) return undefined;
  for (const entry of entries) {
    const response = await entry.cache.match(entry.request);
    if (response) return response;
  }
  return undefined;
}

async function findPrecacheResponse(sourceUrl, cacheStorage) {
  if (typeof cacheStorage.keys !== 'function' || typeof cacheStorage.open !== 'function') return undefined;
  const lookupKey = buildSourceLookupKey(sourceUrl);
  if (!lookupKey) return undefined;
  const first = getPrecacheIndex(cacheStorage, false);
  const hit = await matchFromPrecacheIndex(await first.promise, lookupKey);
  if (hit) return hit;
  if (first.fresh) return undefined;
  const rebuilt = getPrecacheIndex(cacheStorage, true);
  return matchFromPrecacheIndex(await rebuilt.promise, lookupKey);
}

async function findCachedImageResponse(source, { cacheStorage, kind, pageUrl }) {
  // Direct Cache API match first: an exact entry stays authoritative, so a
  // corrupt exact entry is never silently replaced by another cached version.
  const response = await cacheStorage.match(source);
  if (response) return response;
  if (kind !== 'packaged' && kind !== 'remote-only') return undefined;
  if (!pageUrl) return undefined;
  const sourceUrl = resolveUrl(source, pageUrl.href);
  if (!sourceUrl) return undefined;
  // CacheStorage is origin-scoped, but precache keys are still accepted only for
  // references that resolve to this page's origin; cross-origin sources are
  // never mapped onto local bytes.
  if (sourceUrl.origin !== pageUrl.origin) return undefined;
  return findPrecacheResponse(sourceUrl, cacheStorage);
}

// Read-only lookup for renderers that must display already-cached local bytes.
// It classifies the reference and reuses the strict direct-first CacheStorage
// match plus the sw-precache revision-keyed lookup above; it never fetches,
// writes or deletes, and a present-but-corrupt direct entry is never replaced by
// another cached version.
export async function findLocalImageResponse(source, {
  cacheStorage = globalThis.caches,
  baseUrl = globalThis.location && globalThis.location.href,
  cacheTimeoutMs = DEFAULT_IMAGE_CACHE_TIMEOUT_MS,
  signal = null
} = {}) {
  if (!cacheStorage) return undefined;
  const kind = classifyImageReference(source);
  if (kind !== 'packaged' && kind !== 'remote-only') return undefined;
  return withCacheTimeout(
    () =>
      findCachedImageResponse(source, {
        cacheStorage,
        kind,
        pageUrl: resolveUrl(baseUrl)
      }),
    cacheTimeoutMs,
    'Image cache lookup timed out',
    signal
  );
}

export function decodeBrowserImage(source, ImageClass = globalThis.Image) {
  return new Promise((resolve, reject) => {
    if (typeof ImageClass !== 'function') return reject(new Error('Image decoder unavailable'));
    const image = new ImageClass();
    const timer = setTimeout(() => finish(new Error('Image check timed out')), 5000);
    function finish(error) {
      clearTimeout(timer); image.onload = null; image.onerror = null;
      if (error) reject(error);
      else if (image.naturalWidth > 0 && image.naturalHeight > 0)
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      else reject(new Error('Invalid image dimensions'));
    }
    image.onload = () => finish();
    image.onerror = () => finish(new Error('Image decode failed'));
    image.src = source;
  });
}

export async function verifyBrowserLocalImage(source, {
  decode = decodeBrowserImage,
  cacheStorage = globalThis.caches,
  baseUrl = globalThis.location && globalThis.location.href,
  cacheTimeoutMs = DEFAULT_IMAGE_CACHE_TIMEOUT_MS
} = {}) {
  const kind = classifyImageReference(source);
  if (kind === 'embedded') {
    try { return { status: 'available', ...(await decode(source)) }; }
    catch (error) { return { status: /decode|dimensions/i.test(String(error)) ? 'corrupt' : 'check-failed' }; }
  }
  // Cache API is a local read. Never use fetch to discover availability.
  if ((kind === 'packaged' || kind === 'remote-only') && cacheStorage) {
    let url;
    try {
      const pageUrl = resolveUrl(baseUrl);
      const response = await withCacheTimeout(
        () => findCachedImageResponse(source, { cacheStorage, kind, pageUrl }),
        cacheTimeoutMs,
        'Image cache lookup timed out'
      );
      // A cold browser may display the resource from HTTP cache while the
      // Service Worker cache is still preparing. Absence here proves neither
      // a deleted file nor offline availability; never fetch during a check.
      if (!response) return { status: kind === 'remote-only' ? 'remote-only' : 'not-cached' };
      // A cached entry that reports a non-success status is not usable local
      // evidence, even if its bytes could still be decoded.
      if (response.ok === false) return { status: 'corrupt' };
      const blob = await withCacheTimeout(
        () => response.blob(),
        cacheTimeoutMs,
        'Image cache blob timed out'
      );
      if (!blob || !blob.size) return { status: 'corrupt' };
      url = URL.createObjectURL(blob);
      return { status: 'available', ...(await decode(url)) };
    } catch (error) { return { status: /decode|dimensions/i.test(String(error)) ? 'corrupt' : 'check-failed' }; }
    finally { if (url) URL.revokeObjectURL(url); }
  }
  return { status: kind === 'packaged' || kind === 'local-file' ? 'unverified' : kind };
}

// Already-mounted local-only views may have missed the cache before a match
// finishes preparing its public image. Notify only subscribers to that source.
const packagedImageReaders = new Map();
export function watchPackagedImage(source, refresh) {
  const readers = packagedImageReaders.get(source) || new Set();
  readers.add(refresh);
  packagedImageReaders.set(source, readers);
  return () => {
    readers.delete(refresh);
    if (!readers.size) packagedImageReaders.delete(source);
  };
}

function refreshPackagedImage(source) {
  const readers = packagedImageReaders.get(source);
  if (readers) Array.from(readers).forEach(refresh => refresh());
}

// Called only for the images selected by an explicit match action. Restore and
// availability checks must remain local-only. Reuse the existing symbol cache.
export async function prepareSelectedPackagedImages(items, {
  cacheStorage = globalThis.caches, fetchImage = globalThis.fetch,
  decode = decodeBrowserImage, isCurrent = () => true,
  baseUrl = globalThis.location && globalThis.location.href,
  cacheTimeoutMs = DEFAULT_IMAGE_CACHE_TIMEOUT_MS
} = {}) {
  if (!cacheStorage || typeof fetchImage !== 'function') return [];
  const pageUrl = resolveUrl(baseUrl);
  const sources = [...new Set((items || []).map(item => item.tile && (item.tile.tile || item.tile))
    .filter(tile => tile && !isPrivatePerson(tile) &&
      (!tile.pictogramAttribution || tile.pictogramAttribution.provider !== 'device-private'))
    .map(tile => tile.image)
    .filter(source => typeof source === 'string' &&
      /^\/symbols\/(arasaac|mulberry|cboard|jellow|picom|tuyujia|curated-v1)\/[A-Za-z0-9_.,()' /-]+\.(png|jpe?g|gif|webp|svg)$/i.test(source) &&
      !source.split('/').includes('..')))];
  const results = [];
  for (const source of sources) {
    if (!isCurrent()) break;
    let objectUrl, timer;
    try {
      // Same lookup as the read-only availability check, so an entry under the
      // sw-precache hash key is not downloaded a second time.
      const cached = await withCacheTimeout(
        () => findCachedImageResponse(source, { cacheStorage, kind: 'packaged', pageUrl }),
        cacheTimeoutMs,
        'Image cache lookup timed out'
      );
      if (!isCurrent()) break;
      // A corrupt existing item needs the explicit repair flow; never silently
      // replace an existing cached image during text matching.
      if (cached) { results.push({ source, status: 'existing-cache' }); continue; }
      const controller = typeof globalThis.AbortController === 'function' ? new globalThis.AbortController() : null;
      const response = await Promise.race([
        fetchImage(source, { credentials: 'omit', redirect: 'error', ...(controller ? { signal: controller.signal } : {}) }),
        new Promise((_, reject) => { timer = setTimeout(() => {
          if (controller) controller.abort();
          reject(new Error('Packaged image timed out'));
        }, 5000); })
      ]);
      clearTimeout(timer);
      if (!isCurrent()) break;
      if (!response.ok) throw new Error('Packaged image unavailable');
      const blob = await withCacheTimeout(
        () => response.clone().blob(),
        cacheTimeoutMs,
        'Packaged image blob timed out'
      );
      if (!blob || !blob.size) throw new Error('Empty image');
      objectUrl = URL.createObjectURL(blob);
      await decode(objectUrl);
      if (!isCurrent()) break;
      const cache = await withCacheTimeout(
        () => cacheStorage.open(`symbols-${source.split('/')[2]}`),
        cacheTimeoutMs,
        'Image cache open timed out'
      );
      if (!isCurrent()) break;
      // Re-check after the download: another tab or the service worker may have
      // written the same image meanwhile. Existing bytes, including corrupt
      // ones, are preserved and repaired only by the explicit repair flow.
      if (await withCacheTimeout(
        () => findCachedImageResponse(source, { cacheStorage, kind: 'packaged', pageUrl }),
        cacheTimeoutMs,
        'Image cache lookup timed out'
      )) {
        if (isCurrent()) refreshPackagedImage(source);
        results.push({ source, status: 'existing-cache' });
        continue;
      }
      if (!isCurrent()) break;
      await withCacheTimeout(
        () => cache.put(source, response),
        cacheTimeoutMs,
        'Image cache write timed out'
      );
      if (!isCurrent()) break;
      const result = await verifyBrowserLocalImage(source, { cacheStorage, decode, baseUrl, cacheTimeoutMs });
      if (!isCurrent()) break;
      results.push({ source, ...result });
      if (result.status === 'available') refreshPackagedImage(source);
    } catch (_) { results.push({ source, status: 'check-failed' }); }
    finally { clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl); }
  }
  return results;
}
