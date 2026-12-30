const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const property = require('../../src/testProperty');
const accent = require('./accent.cjs');
const touchChat = require('./touchchat.cjs');

const sha = bytes =>
  createHash('sha256')
    .update(bytes)
    .digest('hex');
const imageHash = uri => {
  const media = /^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(uri);
  return media ? sha(Buffer.from(media[1], 'base64')) : null;
};

// The trace contains only replayable scalars. No image, expected hash, board
// object or lookup table is supplied to either decoder.
function generate(pick) {
  const duplicate = pick(2);
  return Array.from({ length: 4 + pick(4) }, (_, i) => ({
    kind: ['missing', 'corrupt'][i] || 'good',
    label: i === 3 && duplicate ? 2 : i,
    pixels: pick(0x7fffffff),
    size: pick(20) + 2,
    jpeg: !!pick(2)
  }));
}

async function picture(sharp, step, jpeg) {
  const width = step.pixels % 53 === 0 ? 58 : step.size;
  const height = width + 1;
  const data = Buffer.alloc(3 * width * height);
  let color = step.pixels;
  for (let i = 0; i < data.length; i++) {
    color = (Math.imul(1664525, color) + 1013904223) >>> 0;
    data[i] = color >>> 24;
  }
  const raster = sharp(data, { raw: { width, height, channels: 3 } });
  const type = jpeg ? 'jpeg' : 'png';
  return (
    'data:image/' +
    type +
    ';base64,' +
    (await raster[type]().toBuffer()).toString('base64')
  );
}

async function run({ format, apiRoot, mode, report, web }) {
  const fromApi = createRequire(path.resolve(apiRoot, 'package.json'));
  const sharp = fromApi('sharp');
  const ce = format === 'touchchat';
  const codec = ce ? touchChat(fromApi) : accent;
  const seed = ce ? 26042000 : 26041000;
  const count = { inject: 1, smoke: 5, baseline: 1000, verify: 1000 }[mode];
  assert(count && report && (ce || format === 'accent'));
  const previous = [];
  for (let i = 0; i < 7; i++)
    previous.push(await picture(sharp, { pixels: 17 + i, size: 1 }, false));
  const total = {
    format,
    mode,
    seed,
    count,
    groups: 0,
    png: 0,
    jpeg: 0,
    duplicateLabels: 0,
    cleanHashes: 0,
    afterDamage: 0,
    missing: 0,
    corrupt: 0,
    existing: 0,
    freshApplied: 0,
    conflictsById: 0,
    conflictsByPrevId: 0,
    violations: 0,
    failures: {},
    minimal: {}
  };
  const digest = createHash('sha256');

  async function exercise(trace, collect) {
    const failures = new Set();
    const add = (key, n = 1) => {
      if (collect) total[key] += n;
    };
    if (!trace.length) return failures;
    const tiles = [];
    for (const step of trace) {
      const label = (ce ? '水杯' : 'CUP') + step.label;
      const jpeg = ce && step.jpeg;
      add(jpeg ? 'jpeg' : 'png');
      tiles.push({
        id: String(tiles.length + 1),
        label,
        vocalization: ce ? '请拿' + label : label,
        image: await picture(sharp, step, jpeg)
      });
    }
    if (new Set(tiles.map(t => t.label)).size !== tiles.length)
      add('duplicateLabels');
    const board = {
      id: ce ? '135' : 'accent-activity',
      name: ce ? 'Activity' : 'Cards',
      tiles
    };
    const expected = tiles.map(tile => imageHash(tile.image));
    assert(expected.every(Boolean) && new Set(expected).size === tiles.length);
    let file;
    if (ce) {
      const original = await codec.writeVocabulary(board);
      if (mode === 'baseline') {
        const stock = await codec.decode(original);
        const doc = stock.documents[0].board;
        if (!doc.images.length || doc.buttons.some(b => !b.image_id))
          failures.add('stockWriterLostImages');
      }
      file = await codec.addPictures(original, board);
    } else {
      file = codec.encode(board);
    }
    assert(Buffer.isBuffer(file) && file.length > 32);
    if (collect) digest.update(file);
    if (collect && total.groups === 0 && mode === 'verify') {
      // Only synthetic test bytes. Allow a second parser to check this file
      // without consulting our reader or the intermediate OBF documents.
      const sample = format + (ce ? '.ce' : '.mti');
      fs.writeFileSync(path.join(path.dirname(report), sample), file);
      total.sample = {
        sample,
        fileSha256: sha(file),
        originalHashes: expected
      };
    }
    const clean = await web.importDocuments(
      await codec.decode(Buffer.from(file))
    );
    const damagedFile = codec.damage(file, (id, data) => {
      const kind = trace[Number(id) - 1].kind;
      if (kind === 'missing' || (mode === 'inject' && kind === 'good'))
        return null;
      // Keep the magic bytes. Signature-only sniffing must fail this check.
      if (kind === 'corrupt') return data.subarray(0, 16);
      return data;
    });
    if (collect) digest.update(damagedFile);
    const converted = await codec.decode(damagedFile);
    const raw = converted.documents[0].board;
    // Count the actual decoder outputs, not just requested damage modes.
    for (const [i, step] of trace.entries()) {
      const b = raw.buttons.find(button => button.id === tiles[i].id);
      assert(b);
      const media = raw.images.find(img => img.id === b.image_id);
      if (step.kind === 'missing') {
        assert(!media);
        add('missing');
      } else if (step.kind === 'corrupt') {
        assert(media);
        const prefix = Buffer.from(
          tiles[i].image.split(',')[1],
          'base64'
        ).subarray(0, 16);
        assert(prefix.equals(Buffer.from(media.url.split(',')[1], 'base64')));
        add('corrupt');
      }
    }
    const damaged = await web.importDocuments(converted);
    const { boards: restored, paths } = await web.archive(clean);
    assert.equal(paths.length, tiles.length);
    if (new Set(paths).size !== tiles.length)
      failures.add('archivePathCollision');

    for (const result of [clean, damaged, restored]) {
      assert.equal(result.length, 1);
      assert.equal(result[0].id, board.id);
      assert.equal(result[0].name, board.name);
      assert.equal(result[0].tiles.length, tiles.length);
      assert.deepEqual(
        Array.from(result[0].grid.order[0]),
        tiles.map(t => t.id)
      );
      const byId = new Map(result[0].tiles.map(t => [t.id, t]));
      assert.equal(byId.size, tiles.length);
      for (const [i, input] of tiles.entries()) {
        const actual = byId.get(input.id);
        assert(
          actual &&
            actual.label === input.label &&
            actual.vocalization === input.vocalization
        );
        const kind = trace[i].kind;
        if (result === damaged && kind !== 'good') {
          if (actual.image) failures.add(kind + 'Accepted');
        } else if (imageHash(actual.image) !== expected[i]) {
          failures.add(
            result === restored ? 'archiveImageChanged' : 'nativeImageChanged'
          );
        } else if (result === damaged) add('afterDamage');
        else if (result === clean) add('cleanHashes');
      }
    }

    // Exercise both branches of the real review: every new card can be
    // applied, but neither an id nor a prevId collision may reach the writer.
    const existing = {
      id: 'local',
      prevId: board.id,
      tiles: tiles.map((t, i) => ({ ...t, image: previous[i] }))
    };
    if (trace[0].pixels % 2) {
      existing.id = board.id;
      delete existing.prevId;
    }
    add(existing.prevId ? 'conflictsByPrevId' : 'conflictsById');
    const before = JSON.stringify(existing);
    const fresh = web.review({ boards: damaged, existingBoards: [] });
    assert(fresh.canApply && fresh.applicableBoards.length === 1);
    const inserted = await web.apply(fresh, []);
    assert(inserted.length === 1 && inserted[0].prevId === board.id);
    assert.equal(
      JSON.stringify(inserted[0].tiles),
      JSON.stringify(damaged[0].tiles)
    );
    add('freshApplied');
    const other = { ...clean[0], id: 'unrelated' };
    const review = web.review({
      boards: [...damaged, other],
      existingBoards: [existing]
    });
    const applied = await web.apply(review, [existing]);
    if (mode === 'inject') applied[0].tiles[0].image = undefined;
    if (
      review.summary.conflictCount !== 1 ||
      review.applicableBoards.length !== 1 ||
      review.applicableBoards[0] !== other ||
      applied.length !== 2 ||
      applied[1].prevId !== 'unrelated' ||
      before !== JSON.stringify(applied[0]) ||
      applied[0].tiles.some(
        (t, i) => imageHash(t.image) !== imageHash(previous[i])
      )
    ) {
      failures.add('existingImageOverwrite');
    } else add('existing', existing.tiles.length);
    return failures;
  }

  // Aggregate the whole run, then shrink the first witness of EACH error
  // independently. Errors unrelated to the selected invariant must not count.
  for (let index = 0; index < count; index++) {
    const current = seed + index;
    let failures;
    await property(current, 1, generate, async trace => {
      failures = await exercise(trace, true);
    });
    total.groups++;
    if (failures.size) total.violations++;
    for (const code of failures) {
      total.failures[code] = (total.failures[code] || 0) + 1;
      if (total.minimal[code]) continue;
      try {
        await property(current, 1, generate, async trace => {
          if ((await exercise(trace, false)).has(code)) throw Error(code);
        });
        assert.fail('Failure did not reproduce: ' + code);
      } catch (err) {
        if (!err.message.includes('\nError: ' + code)) throw err;
        const { seed: replay, trace, minimal } = JSON.parse(
          err.message.split('\n')[0]
        );
        assert(minimal.length && (await exercise(minimal, false)).has(code));
        total.minimal[code] = {
          seed: replay,
          initialLength: trace.length,
          minimal
        };
      }
    }
    if (total.groups % 100 === 0)
      process.stdout.write(format + ' ' + total.groups + '/' + count + '\n');
  }
  total.wireSha256 = digest.digest('hex');
  fs.writeFileSync(report, JSON.stringify(total, null, 2) + '\n');
  assert.equal(total.groups, count);
  assert.equal(total.freshApplied, count);
  assert.equal(total.conflictsById + total.conflictsByPrevId, count);
  assert.equal(total.missing, count);
  assert.equal(total.corrupt, count);
  assert.equal(total.cleanHashes, total.png + total.jpeg);
  if (mode === 'verify' || mode === 'baseline') {
    assert(
      total.duplicateLabels > 0 &&
        total.duplicateLabels < count &&
        total.png > 0
    );
    assert(total.conflictsById > 0 && total.conflictsByPrevId > 0);
    assert(!ce || total.jpeg > 0);
  }
  assert.equal(total.violations, 0, JSON.stringify(total.failures));
  assert.equal(total.existing, total.cleanHashes);
  assert.equal(total.afterDamage, total.cleanHashes - 2 * count);
  return total;
}

module.exports = run;
