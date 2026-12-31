'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { measureAacThumbnail } = require('./aac-thumbnail.cjs');
const { hasRedCrossOnLightGround } = require('./red-cross-on-light-ground.cjs');
const { baselineDigest, historicalStamp, describeImage, describeRegistration, validateRecord } = require('./aac-symbol-ledger.cjs');
const { evaluateInventory } = require('./check-aac-readability.cjs');
const { boardMeaningIssues, meaningImages, oneMeaningIssues } = require('./aac-one-meaning.cjs');
const { defaultsBeforeGalleryV18, migrateDefaultGalleryV18 } =
  require('../src/common/communicationSupport/defaultGalleryV18.cjs');
const { inspectPng, randomize } = require('./render-aac-blind-sheet.cjs');

test('exempts same-named manual entities without exempting standard or automatic uses', () => {
  const meaning = '同名测试人物';
  const privateImage = sourceUrl => ({ provider: 'device-private', sourceUrl });
  const tiles = [
    { id: 'manual', image: '/symbols/test/a.png', manualMultiEntity: true },
    { id: 'user', image: '/symbols/test/b.png', source: 'user' },
    { id: 'family', image: '/symbols/test/c.png',
      pictogramAttribution: privateImage('device-private://personal-image/test/c') },
    { id: 'standard', image: '/symbols/test/d.png' }
  ].map(tile => ({ ...tile, label: meaning }));
  const automatic = {
    id: 'automatic', label: meaning, image: tiles[1].image, scope: 'device-private',
    pictogramAttribution: privateImage('device-private://ai-generated/test')
  };
  const meanings = cards => {
    const catalog = new Map();
    for (const tile of cards) {
      const name = 'public' + tile.image;
      if (!catalog.has(name)) catalog.set(name, { name, asset: { senses: [] } });
      catalog.get(name).asset.senses.push({
        usage: 'card', boardId: 'test', tileId: tile.id,
        labels: { zh: meaning }, source: tile.pictogramAttribution
      });
    }
    return meaningImages(catalog, [{ id: 'test', tiles: cards }]);
  };
  assert.deepEqual([...meanings(tiles).get(meaning)], ['public' + tiles[3].image]);
  assert.deepEqual(oneMeaningIssues(meanings(tiles)), []);
  assert.match(oneMeaningIssues(meanings([...tiles, automatic]))[0], /one_meaning_multiple_icons/);
});

test('rejects same-board copies and cross-board alternative images even after migration', () => {
  const defaults = [
    ...require('../src/api/boards.json').advanced,
    ...require('../src/api/corePicSeePal.json')
  ];
  const old = { board: { boards: defaultsBeforeGalleryV18(defaults) } };
  const migrated = migrateDefaultGalleryV18(old, defaults).board.boards;
  for (const boards of [defaults, migrated]) {
    const inject = (boardId, tile) => boards.map(board => board.id === boardId
      ? { ...board, tiles: [...board.tiles, tile] }
      : board);
    const stock = boards.find(board => board.id === 'SywlK6Phv6Z')
      .tiles.find(tile => tile.id === 'reviewed-common-4570');
    const copy = { ...stock, id: 'duplicate-help' };
    const alternative = { ...copy, image: '/symbols/arasaac/reviewed-common/12252.png' };
    assert.ok(boardMeaningIssues(inject('SywlK6Phv6Z', copy))
      .some(issue => issue.startsWith('duplicate_board_meaning')));
    assert.ok(boardMeaningIssues(inject('BJgYav2vp-', alternative))
      .some(issue => issue.startsWith('cross_board_multiple_icons')));
    assert.ok(!boardMeaningIssues(inject('SywlK6Phv6Z', { ...alternative, manualMultiEntity: true }))
      .some(issue => issue.includes(' 帮忙 ')));
    assert.ok(!boardMeaningIssues(boards).some(issue => issue.startsWith('duplicate_board_meaning')));
  }
});

function pixels(ink, color = [0, 0, 0, 255]) {
  const bytes = new Uint8Array(60 * 60 * 4);
  for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
    bytes.set(ink(x, y) ? color : [255, 255, 255, 255], 4 * (y * 60 + x));
  }
  return bytes;
}

test('thumbnail statistics use the visible 60px surface with alpha, not raw RGB', () => {
  const square = (x, y) => x >= 10 && x < 50 && y >= 10 && y < 50;
  const good = measureAacThumbnail(pixels(square));
  assert.deepEqual(good.issues, []);
  assert.equal(good.darkPixels, 1600);
  assert.equal(good.supportedBlocks, 1521);
  assert.equal(good.contrast, 21);
  assert.equal(good.blankFraction, 0.5556);
  assert.ok(measureAacThumbnail(pixels(square, [0, 0, 0, 0])).issues.includes('blank'));
  assert.ok(measureAacThumbnail(pixels(() => true)).issues.includes('low_contrast'));
  assert.ok(measureAacThumbnail(pixels(square, [215, 215, 215, 255])).issues.includes('low_contrast'));
  const lines = measureAacThumbnail(pixels((x, y) => x % 10 === 0 && y < 50));
  assert.equal(lines.contrast, 21);
  assert.deepEqual(lines.issues, ['thin_lines']);
  assert.throws(() => measureAacThumbnail(new Uint8Array(0)), /60x60/);
});

test('a red disk is not a red cross, including a small off-center emblem', () => {
  const red = [207, 25, 35, 255];
  assert.equal(hasRedCrossOnLightGround(pixels((x, y) => (x-30)**2 + (y-30)**2 < 23**2, red), 60, 60), false);
  const cross = pixels((x, y) => Math.abs(x-17) <= 1 && Math.abs(y-35) <= 6 ||
    Math.abs(y-35) <= 1 && Math.abs(x-17) <= 6, red);
  assert.equal(hasRedCrossOnLightGround(cross, 60, 60), true);
});

const digest = 'a'.repeat(64);
const different = 'b'.repeat(64);
const stock = { name: 'public/symbols/mulberry/example.svg', project: false, sha256: digest,
  asset: { senses: [{ source: { provider: 'mulberry', originalId: 'example.svg', license: 'synthetic-license' } }] },
  usageSha256: different, risks: [], labels: ['眼镜'] };
const item = { ...stock, name: 'public/symbols/tuyujia/test.png', project: true,
  asset: { senses: [{ source: { provider: 'tuyujia', originalId: 'local-fixture', license: 'synthetic-license' } }] },
  labels: ['挂号窗口'], risks: ['medical'] };
const approved = {
  status: 'approved', source: 'generation_pipeline', bucket: 'blind_ab', risks: ['medical'], labels: item.labels,
  humanReviewed: true, reviewRef: 'synthetic-case', requiresBlindAB: true, requiresHumanReview: true,
  sha256: digest, usageSha256: different,
  pipeline: { producer: 'pictogramRegenPipeline', generationId: 'local-fixture', rawSha256: different,
    finalSha256: digest, scope: 'licensed_for_bundle', licenseRef: 'synthetic-license' },
  blindScore: { kind: 'human', trials: 3, firstHits: 2, size: 60, evidence: 'synthetic-observation',
    dangerousReversals: 0, comparatorSha256: different }
};
function check(record, info = item, overrides = {}) {
  return validateRecord(info, record, new Map([[stock.name, stock], [info.name, info]]), overrides);
}

test('recognizes an attested generated PNG and refuses self-approval and incomplete provenance', () => {
  assert.deepEqual(check(approved), []);
  for (const patch of [{ producer: 'editor' }, { rawSha256: null }, { finalSha256: different },
    { generationId: '' }, { scope: 'device-private' }, { licenseRef: ' ' }]) {
    assert.ok(check({ ...approved, pipeline: { ...approved.pipeline, ...patch } }).includes('invalid_pipeline_provenance'));
  }
  assert.ok(check({ ...approved, source: 'pending_remake' }).includes('remake_not_admissible'));
  assert.ok(check({ ...approved, humanReviewed: false }).includes('human_review_required'));
  assert.ok(check({ ...approved, reviewRef: null }).includes('human_review_required'));
  assert.ok(check({ ...approved, status: 'retained' }).includes('unverified_legacy_claim'));
  assert.ok(check(approved, { ...item, needsScene: true }).includes('requires_scene_or_dual_state'));
  assert.ok(check(approved, { ...item, name: 'public/symbols/tuyujia/manual.SVG' }).includes('invalid_pipeline_provenance'));
});

test('a claim of public clearance cannot override conflicting attribution on any card using the file', () => {
  for (const provider of ['device-private', 'arasaac', 'mulberry']) {
    const asset = { senses: [...item.asset.senses, { source: { ...item.asset.senses[0].source, provider } }] };
    assert.ok(check(approved, { ...item, asset }).includes('source_conflict'), provider);
  }
  const otherId = { ...stock.asset.senses[0].source, originalId: 'other-id' };
  const wrong = { ...item, asset: { senses: [{ source: otherId }] } };
  assert.ok(check({ ...approved, source: 'original', originalPath: stock.name }, wrong).includes('source_conflict'));
});

test('a high-risk review is bound to image, usage, risks, human observations and the other candidate', () => {
  assert.deepEqual(check(null), ['unregistered_custom', 'unregistered_high_risk']);
  for (const patch of [{ risks: [] }, { requiresBlindAB: false }, { requiresHumanReview: false }, { bucket: 'original' }]) {
    assert.ok(check({ ...approved, ...patch }).includes('missing_risk_controls'));
  }
  for (const patch of [{ firstHits: 0 }, { trials: 0 }, { firstHits: 4 }, { size: 72 }, { kind: 'model' },
    { evidence: '' }, { dangerousReversals: 1 }, { comparatorSha256: digest }, { comparatorSha256: undefined }]) {
    assert.ok(check({ ...approved, blindScore: { ...approved.blindScore, ...patch } }).includes('blind_ab_required'));
  }
  assert.ok(check({ ...approved, sha256: different }).includes('changed_image'));
  assert.ok(check({ ...approved, usageSha256: digest }).includes('changed_usage'));
  assert.ok(check({ ...approved, labels: ['护士'] }).includes('changed_usage'));
});

test('changing only speech or a slot invalidates old review, and medical speech adds risk', () => {
  const sense = { boardId: 'b', tileId: 't', category: 'object', usage: 'card', labels: { zh: '盒子' }, source: {} };
  const describe = changes => describeImage(item.name, __filename, { senses: [{ ...sense, ...changes }] });
  const before = describe({});
  assert.notEqual(describe({ tileId: 'new' }).usageSha256, before.usageSha256);
  const after = describe({ vocalization: '不要吃药' });
  assert.notEqual(after.usageSha256, before.usageSha256);
  assert.deepEqual(after.risks, ['medical', 'negation']);
  assert.equal(describeRegistration(after).registered, null);
  assert.equal(describeRegistration(after).requiresBlindAB, true);
});

test('a stock reference must match a real original, with no pending restriction or substitution', () => {
  const info = { ...stock, project: true, name: 'public/symbols/tuyujia/original.svg' };
  const original = { ...approved, labels: info.labels, source: 'original', bucket: 'original', risks: [],
    originalPath: stock.name, requiresBlindAB: false, blindScore: null };
  assert.deepEqual(check(original, info), []);
  const missingSource = { ...stock, asset: {} };
  assert.ok(validateRecord(info, original, new Map([[stock.name, missingSource]]), {}).includes('unverified_origin'));
  assert.ok(check({ ...original, status: 'retained' }, { ...info, asset: {} }).includes('unverified_origin'));
  assert.ok(check(original, { ...info, sha256: different }).includes('unverified_origin'));
  assert.ok(check({ ...original, originalPath: info.name }, info).includes('unverified_origin'));
  assert.ok(check(original, info, { [stock.name]: { blockReuse: ['svg_text'] } }).includes('unverified_origin'));
  assert.ok(check({ ...original, blockReuse: ['svg_text'] }, info).includes('historical_exception_on_approval'));
});

test('new rows cannot inherit historical exemptions, even if the approved rows are reordered', () => {
  const source = new Map([[stock.name, stock]]);
  const original = baselineDigest(source, {});
  const next = new Map([[item.name, item], [stock.name, stock]]);
  assert.notEqual(original, baselineDigest(next, {}));
  assert.notEqual(original, baselineDigest(source, { [stock.name]: { blockReuse: ['blank'] } }));
  assert.equal(original, baselineDigest(next, { [item.name]: approved }));
  const replaced = new Map([[stock.name, { ...stock, sha256: different }]]);
  assert.notEqual(original, baselineDigest(replaced, {}));
  assert.equal(original, baselineDigest(replaced, { [stock.name]: { ...approved, previousStamp: historicalStamp(stock) } }));
  const config = { version: 1, base: 'dadcff7e6722f68537c784c7189b231b77a5dad1', records: {} };
  assert.throws(() => evaluateInventory(source, config, new Map()), /incomplete_inventory/);
  assert.throws(() => evaluateInventory(source, config, new Map([['different', {}]])), /missing_raster/);
  assert.throws(() => evaluateInventory(new Map(), config, new Map()), /incomplete_inventory/);
});

test('blind layout balances the sides, is reproducible and uses each position exactly once', () => {
  const pairs = Array.from({ length: 24 }, (_, i) => ({
    use: String(i), current: { kind: 'current', sha256: String(i) }, original: { kind: 'original', sha256: String(i + 24) }
  }));
  const result = randomize(pairs, 'fixture');
  assert.deepEqual(result, randomize(pairs, 'fixture'));
  assert.notDeepEqual(result, randomize(pairs, 'other'));
  assert.equal(result.filter(x => x.left.kind === 'current').length, 12);
  assert.equal(new Set(result.map(x => x.use)).size, 24);
  assert.equal(new Set(result.map(x => x.row + ',' + x.column)).size, 24);
  assert.ok(result.every(x => x.left.kind !== x.right.kind));
});

test('rejects each PNG text chunk, including compressed and international text', () => {
  const signature = Buffer.from('89504e470d0a1a0a', 'hex');
  function chunk(type) {
    const bytes = Buffer.alloc(12);
    bytes.write(type, 4);
    return bytes;
  }
  for (const type of ['iTXt', 'zTXt', 'tEXt']) {
    assert.throws(() => inspectPng(Buffer.concat([signature, chunk('IHDR'), chunk(type), chunk('IEND')])), /text block/);
  }
});
