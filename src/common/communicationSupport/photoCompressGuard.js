import { readStorageEstimate } from './storagePersistence.js';

export const PHOTO_MAX_BYTES = 150_000;
export const PHOTO_MAX_EDGE = 800;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const MAX_SOURCE_EDGE = 4096;
const MAX_SOURCE_PIXELS = 16_000_000;
const WEB_STORAGE_CAP = 3 * 1024 * 1024;
const QUALITIES = [0.88, 0.75, 0.62, 0.5, 0.38];
const SOF = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];

function failure(code) {
  return Object.assign(new Error(code), { code });
}

async function readDimensions(file) {
  if (!file?.size || file.size > MAX_SOURCE_BYTES) throw failure('photo-file-size');
  const header = file.slice(0, 256 * 1024);
  const bytes = typeof header.arrayBuffer === 'function' ? await header.arrayBuffer() :
    await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reader.onabort = reject;
      reader.readAsArrayBuffer(header);
    });
  const view = new DataView(bytes);
  const has = (offset, length) => offset + length <= view.byteLength;
  const u8 = offset => view.getUint8(offset);
  const tag = (offset, name) => has(offset, name.length) &&
    Array.from(name).every((value, index) => u8(offset + index) === value.charCodeAt(0));
  const u24 = offset => u8(offset) + (u8(offset + 1) << 8) + (u8(offset + 2) << 16);
  if (has(33, 8) && view.getUint32(0) === 0x89504e47 &&
      view.getUint32(4) === 0x0d0a1a0a && view.getUint32(8) === 13 && tag(12, 'IHDR')) {
    // An APNG animation control chunk must precede the first IDAT.
    for (let offset = 33; has(offset, 8); ) {
      if (tag(offset + 4, 'acTL')) break;
      if (tag(offset + 4, 'IDAT')) {
        return [view.getUint32(16), view.getUint32(20)];
      }
      offset += 12 + view.getUint32(offset);
    }
  }
  if (tag(0, 'RIFF') && tag(8, 'WEBP') && has(20, 10)) {
    if (tag(12, 'VP8X') && !(u8(20) & 0x02)) return [1 + u24(24), 1 + u24(27)];
    if (tag(12, 'VP8L') && u8(20) === 0x2f) {
      const bits = view.getUint32(21, true);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    if (tag(12, 'VP8 ') && u8(23) === 0x9d && u8(24) === 1 && u8(25) === 0x2a) {
      return [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff];
    }
  }
  if (has(0, 2) && view.getUint16(0) === 0xffd8) {
    for (let offset = 2; has(offset, 4) && u8(offset) === 0xff; ) {
      while (has(offset, 1) && u8(offset) === 0xff) offset++;
      if (!has(offset, 3)) break;
      const marker = u8(offset++);
      if (marker === 0xda || marker === 0xd9) break;
      const length = view.getUint16(offset);
      if (length < 2 || !has(offset, length)) break;
      if (SOF.includes(marker) && length >= 8) {
        return [view.getUint16(offset + 5), view.getUint16(offset + 3)];
      }
      offset += length;
    }
  }
  throw failure('photo-format');
}

function checkDimensions(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width > MAX_SOURCE_EDGE || height > MAX_SOURCE_EDGE ||
      width * height > MAX_SOURCE_PIXELS) throw failure('photo-dimensions');
}

async function decodePhoto(file) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  const release = () => {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(failure('photo-decode'));
      image.src = url;
    });
    return { image, width: image.naturalWidth, height: image.naturalHeight, release };
  } catch (error) {
    release();
    throw error;
  }
}

function assertCurrent(isCurrent) {
  if (!isCurrent()) throw failure('photo-stale');
}

// Export one shared instance to all still-camera photo callers.
export function createPhotoCompressGuard({
  decode = decodePhoto,
  createCanvas = () => document.createElement('canvas'),
  estimate = readStorageEstimate
} = {}) {
  let active = false;
  return async function compressPhoto(file, {
    isCurrent = () => true,
    maxEdge = PHOTO_MAX_EDGE,
    maxBytes = PHOTO_MAX_BYTES,
    writesToOrigin = true
  } = {}) {
    if (active) throw failure('photo-busy');
    if (!Number.isSafeInteger(maxEdge) || maxEdge < 1 || maxEdge > PHOTO_MAX_EDGE ||
        !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > PHOTO_MAX_BYTES) {
      throw failure('photo-limits');
    }
    active = true;
    let decoded;
    let canvas;
    try {
      assertCurrent(isCurrent);
      checkDimensions(...await readDimensions(file));
      assertCurrent(isCurrent);
      decoded = await decode(file);
      assertCurrent(isCurrent);
      const { width, height, image } = decoded;
      checkDimensions(width, height);
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      canvas = createCanvas();
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw failure('photo-canvas');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      decoded.release();
      decoded = null;
      for (const quality of QUALITIES) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        assertCurrent(isCurrent);
        if (!blob?.size || blob.type !== 'image/jpeg') throw failure('photo-encode');
        if (blob.size > maxBytes) continue;
        if (writesToOrigin) {
          const capacity = await estimate();
          assertCurrent(isCurrent);
          if (capacity && capacity.availableBytes < blob.size) throw failure('photo-origin-quota');
        }
        return blob;
      }
      throw failure('photo-output-size');
    } finally {
      try {
        decoded?.release();
        if (canvas) canvas.width = canvas.height = 0;
      } finally {
        active = false;
      }
    }
  };
}

export const compressPhoto = createPhotoCompressGuard();

// Call at the storage adapter with the final serialized value.
// Count JS string units, including existing keys, data URLs and JSON overhead.
export function writeLocalStoragePhotoValue(storage, key, serialized, {
  isCurrent = () => true,
  maxUnits = WEB_STORAGE_CAP
} = {}) {
  assertCurrent(isCurrent);
  if (typeof key !== 'string' || typeof serialized !== 'string' ||
      !Number.isSafeInteger(maxUnits) || maxUnits < 1 || maxUnits > WEB_STORAGE_CAP) {
    throw failure('photo-limits');
  }
  const previous = storage.getItem(key);
  if (previous === serialized) return;
  let total = key.length + serialized.length;
  for (let i = 0; i < storage.length; i++) {
    const existingKey = storage.key(i);
    if (existingKey === null || existingKey === key) continue;
    total += existingKey.length + (storage.getItem(existingKey)?.length || 0);
  }
  // Permit a replacement that reduces usage even on a legacy over-budget device.
  if (total > maxUnits && (previous === null || serialized.length >= previous.length)) {
    throw failure('photo-local-budget');
  }
  assertCurrent(isCurrent);
  try {
    storage.setItem(key, serialized);
  } catch (error) {
    if (error?.name === 'QuotaExceededError') throw failure('photo-local-quota');
    throw error;
  }
  if (storage.getItem(key) !== serialized) throw failure('photo-write-unverified');
}
