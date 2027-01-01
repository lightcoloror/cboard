import assert from 'assert/strict';
import { Blob } from 'buffer';
import {
  createPhotoCompressGuard, writeLocalStoragePhotoValue, PHOTO_MAX_BYTES
} from './photoCompressGuard.js';

// A synthetic SOF header. The decode adapter deliberately has no file I/O.
function jpeg(width = 3840, height = 2160) {
  return new Blob([Uint8Array.of(255, 216, 255, 192, 0, 8, 8,
    height >> 8, height & 255, width >> 8, width & 255, 1)], { type: 'image/jpeg' });
}

function fixture(sizes, estimate, { width = 3840, height = 2160 } = {}) {
  const events = [];
  const canvas = {
    getContext: () => ({ fillRect() {}, drawImage() { events.push('draw'); } }),
    toBlob(callback, type, quality) {
      events.push(['encode', this.width, this.height, quality]);
      const size = sizes.shift();
      callback(size ? new Blob([new Uint8Array(size)], { type }) : null);
    }
  };
  const compress = createPhotoCompressGuard({
    estimate,
    createCanvas: () => canvas,
    decode: async () => {
      events.push('decode');
      return { width, height, release: () => events.push('release') };
    }
  });
  return { compress, events, canvas };
}

function memoryStorage(seed = {}) {
  const keys = new Map(Object.entries(seed));
  return {
    get length() { return keys.size; },
    key: index => [...keys.keys()][index] ?? null,
    setItem: (key, value) => keys.set(key, value),
    getItem: key => keys.get(key) ?? null
  };
}

test('one decode with smaller canvas and progressive bounded quality', async () => {
  const { compress, events, canvas } = fixture([200_000, PHOTO_MAX_BYTES], async () => null);
  assert.equal((await compress(jpeg())).size, 150_000);
  assert.deepEqual(events, ['decode', 'draw', 'release',
    ['encode', 800, 450, 0.88], ['encode', 800, 450, 0.75]]);
  assert.equal(canvas.width + canvas.height, 0);
});

test('respects oriented dimensions and tighter source-specific output caps', async () => {
  const { compress, events } = fixture([129_000], async () => null, { width: 2160, height: 3840 });
  await compress(jpeg(), { maxEdge: 600, maxBytes: 131_072 });
  assert.deepEqual(events.at(-1), ['encode', 338, 600, 0.88]);
});

test('oversize and malformed headers fail before decode', async () => {
  const { compress, events } = fixture([]);
  await assert.rejects(compress(jpeg(4096, 4096)), { code: 'photo-dimensions' });
  await assert.rejects(compress(new Blob(['fixture'])), { code: 'photo-format' });
  assert.deepEqual(events, []);
});

test('rejects simultaneous decode, releases after scope change, and permits retry', async () => {
  let current = true;
  let finish;
  let decoding;
  let released = 0;
  const ready = new Promise(resolve => { decoding = resolve; });
  const compress = createPhotoCompressGuard({
    decode: () => new Promise(resolve => { finish = resolve; decoding(); }),
    createCanvas: () => { throw new Error('canvas fixture'); }
  });
  const first = compress(jpeg(), { isCurrent: () => current });
  await ready;
  await assert.rejects(compress(jpeg()), { code: 'photo-busy' });
  current = false;
  finish({ width: 1, height: 1, release: () => released++ });
  await assert.rejects(first, { code: 'photo-stale' });
  assert.equal(released, 1);
  await assert.rejects(compress(jpeg(4096, 4096)), { code: 'photo-dimensions' });
});

test('rejects exhausted quality ladder, null encoder and low browser origin quota', async () => {
  const tooLarge = fixture(Array(5).fill(PHOTO_MAX_BYTES + 1));
  await assert.rejects(tooLarge.compress(jpeg()), { code: 'photo-output-size' });
  assert.equal(tooLarge.events.filter(Array.isArray).length, 5);
  await assert.rejects(fixture([null]).compress(jpeg()), { code: 'photo-encode' });
  const low = fixture([100], async () => ({ availableBytes: 99 }));
  await assert.rejects(low.compress(jpeg()), { code: 'photo-origin-quota' });
});

test('eight capped photo data URLs fit alongside existing keys, ninth may exceed local budget', () => {
  const storage = memoryStorage({ board: 'x'.repeat(1_450_000) });
  const photos = [];
  const image = 'data:image/jpeg;base64,' + 'A'.repeat(4 * Math.ceil(PHOTO_MAX_BYTES / 3));
  for (let i = 0; i < 8; i++) {
    photos.push({ image, tileId: String(i), labelSnapshot: '熟人' });
    writeLocalStoragePhotoValue(storage, 'photos', JSON.stringify(photos));
  }
  const prior = storage.getItem('photos');
  photos.push({ image, tileId: '9' });
  assert.throws(() => writeLocalStoragePhotoValue(storage, 'photos', JSON.stringify(photos)),
    { code: 'photo-local-budget' });
  assert.equal(storage.getItem('photos'), prior);
});

test('quota exception and pretend-write preserve the prior collection', () => {
  const storage = memoryStorage({ photos: 'original' });
  assert.throws(() => writeLocalStoragePhotoValue(storage, 'photos', 'new', {
    isCurrent: () => false
  }), { code: 'photo-stale' });
  storage.setItem = () => { throw new DOMException('fixture', 'QuotaExceededError'); };
  assert.throws(() => writeLocalStoragePhotoValue(storage, 'photos', 'new'), { code: 'photo-local-quota' });
  storage.setItem = () => {};
  assert.throws(() => writeLocalStoragePhotoValue(storage, 'photos', 'new'), { code: 'photo-write-unverified' });
  assert.equal(storage.getItem('photos'), 'original');
});
