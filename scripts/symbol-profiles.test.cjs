const assert = require('node:assert/strict');
const { test } = require('node:test');
const { buildProfiles, attachModelReview } = require('./symbol-profiles.cjs');
const supplementalVectorSymbols = require('../src/common/communicationSupport/supplementalVectorSymbols.cjs');
const data = buildProfiles();
const lookup = image => data.assets.find(a => a.image === '/symbols/' + image);

test('every bundled asset has attributed bilingual records, separate from private cards', () => {
  assert.equal(new Set(data.assets.map(a => a.image)).size, data.assets.length);
  for (const asset of data.assets) {
    assert.match(asset.sha256, /^[a-f0-9]{64}$/);
    assert.ok(asset.senses.length);
    for (const record of asset.senses) {
      assert.ok(record.labels.en && record.labels.zh && record.category);
      assert.ok(record.source.originalId && record.source.license);
      assert.notEqual(record.source.provider, 'device-private');
      assert.notEqual(record.labels.zh, record.labels.en);
      assert.equal(record.review.missing.includes('visualDescription'), !record.visualDescription);
    }
  }
});

test('catalogs each supplemental binding with its own attribution and keeps retired vectors', () => {
  for (const [id, { zh, en, image, retained }] of Object.entries(supplementalVectorSymbols)) {
    const vector = lookup(`tuyujia/${id}.svg`);
    const asset = image ? lookup(image.slice('/symbols/'.length)) : vector;
    if (image || retained) assert.ok(vector.senses.every(sense => sense.usage === 'retained'));
    if (retained) continue;
    const supplemental = asset.senses.filter(sense => sense.usage === 'supplemental' && sense.tileId === id);
    assert.equal(supplemental.length, 1);
    const [sense] = supplemental;
    assert.equal(sense.usage, 'supplemental');
    assert.deepEqual(sense.labels, { zh, en });
    if (image) {
      assert.equal(sense.source.provider, image.split('/')[2]);
      if (sense.source.provider === 'tuyujia' && image.endsWith('.webp')) {
        assert.equal(sense.source.originalId, id);
        assert.equal(sense.source.sourceUrl, asset.image);
      } else {
        assert.notEqual(sense.source.originalId, id);
      }
    } else {
      assert.equal(sense.source.provider, 'tuyujia');
      assert.equal(sense.source.originalId, id);
      assert.equal(sense.source.sourceUrl, asset.image);
    }
    assert.equal(sense.review.visual, 'unchecked');
  }
});

test('keeps index, navigation, use and test target separate', () => {
  const asset = lookup('arasaac/picinterpreter-care/6632.png');
  assert.ok(asset.multipleLabels);
  assert.ok(asset.senses.some(s => s.usage === 'navigation' && s.labels.zh === '核心词'));
  assert.ok(asset.senses.some(s => s.usage === 'card' && s.labels.zh === '我'));
  const boxing = lookup('mulberry/box_,_to.svg').senses[0];
  assert.equal(boxing.labels.zh, '拳击');
  assert.ok(boxing.excludeTokens.includes('盒子'));
  assert.equal(lookup('tuyujia/fill-up.png').senses[0].labels.en, 'fill up');
  assert.equal(lookup('tuyujia/fill-up.svg').senses[0].review.blindTest, null);
  assert.equal(lookup('arasaac/toOpen.png').targetTest.target, '打开');
});

test('model-only observations stay separate from previous target tests', () => {
  const reviewed = data.assets.filter(a => a.modelReview);
  assert.equal(reviewed.length, Object.values(require('./symbol-model-reviews.json')).filter(review => !review.supersededBy).length);
  assert.equal(new Set(reviewed.map(a => a.modelReview.id)).size, reviewed.length);
  assert.equal(data.summary.withDescription, data.summary.files);
  for (const asset of reviewed) {
    const m = asset.modelReview;
    assert.equal(m.kind, 'model-only');
    assert.match(m.id, /^G\d{2}-\d{3}$/);
    assert.match(m.sheetSha256, /^[a-f0-9]{64}$/);
    assert.ok(m.firstMeaning && m.size === 72 && !asset.targetTest);
    assert.ok(asset.senses.every(s => s.visualDescription && !s.review.blindTest));
  }
  const pressure = reviewed.find(a => a.modelReview.id === 'G01-023');
  assert.deepEqual(new Set(pressure.senses.map(s => s.labels.zh)), new Set(['测血压', '血压']));
  assert.equal(reviewed.find(a => a.modelReview.id === 'G04-076').senses[0].labels.zh, '悬挂');
  assert.equal(reviewed.find(a => a.modelReview.id === 'G26-062').senses[0].labels.zh, '四分之三');
});

test('the medical shortcut adds a navigation use while preserving the body image review', () => {
  const body = lookup('mulberry/body_outline.svg');
  const navigation = body.senses.filter(sense => sense.usage === 'navigation');
  assert.equal(body.modelReview.id, 'G01-005');
  assert.deepEqual(navigation.map(sense => sense.boardId), ['root', 'SkmWY6DhwpW']);
  assert.deepEqual(navigation.map(sense => sense.labels.zh), ['身体', '身体']);
  assert.equal(navigation[1].finalReview.id, 'B12-R010-medical-navigation');
});

test('changed image or meanings invalidate the model review', () => {
  const asset = data.assets.find(a => a.modelReview);
  const review = require('./symbol-model-reviews.json')[asset.image];
  assert.throws(() => attachModelReview(asset, { ...review, sha256: 'changed' }), /Stale/);
  assert.throws(() => attachModelReview(asset, { ...review, labels: [] }), /Stale/);
});

test('transparent derivatives retain the source digest without counting its blind test', () => {
  const image = '/symbols/tuyujia/help-me.png';
  const source = require('../src/common/communicationSupport/reviewedCardEvidence.json')[image];
  const help = lookup('tuyujia/help-me.png');
  assert.equal(help.backgroundEdit.sourceSha256, source.sha256);
  assert.equal(help.backgroundEdit.sha256, help.sha256);
  assert.notEqual(help.sha256, source.sha256);
  assert.ok(source.sourceBlindTest.matched > 0);
  assert.ok(help.senses.every(sense => !sense.review.blindTest));
});

test('uses the existing room picture for the indoors card and finds it by its aliases', () => {
  const room = lookup('mulberry/inside_room.svg');
  const card = room.senses.find(sense => sense.tileId === 'X8bk5E5Oe');
  const index = room.senses.find(sense => sense.usage === 'index');

  assert.equal(card.boardId, '1R4sFwAYCC');
  assert.deepEqual(card.labels, { zh: '室内', en: 'indoors' });
  assert.ok(card.synonyms.zh.includes('里面'));
  assert.equal(card.review.imageMismatch, undefined);
  assert.deepEqual(index.labels, { zh: '室内房间', en: 'inside room' });
  assert.deepEqual(index.synonyms.zh, ['室内', '里面']);
});

test('records the confirmed replacements without transferring earlier image judgments', () => {
  const repeat = lookup('tuyujia/say-it-again.svg');
  assert.deepEqual(repeat.senses.map(sense => sense.boardId), ['retained']);
  assert.equal(repeat.finalReview.priorUses.length, 6);
  assert.equal(repeat.modelReview, undefined);
  assert.equal(repeat.senses[0].source.provider, 'tuyujia');
  assert.equal(repeat.senses[0].source.originalId, 'say-it-again');
  const repeatAnimated = lookup('tuyujia/say-again.webp');
  assert.deepEqual(repeatAnimated.senses.map(sense => sense.boardId), ['root', 'BJgYav2vp-', 'pi-repair-v1']);
  for (const sense of repeatAnimated.senses) {
    assert.equal(sense.vocalization, '再说一次');
    assert.deepEqual(sense.synonyms.zh, ['重复一遍', '再说一遍']);
    assert.equal(sense.source.provider, 'tuyujia');
    assert.equal(sense.source.originalId, 'say-again');
  }
  const box = lookup('tuyujia/takeaway-box-commons-70059284.png').senses[0];
  assert.equal(box.tileId, 'Uro7Rm9Mo');
  assert.equal(box.source.author, 'SIUkcjdkhvi');
  assert.equal(box.source.license, 'CC BY-SA 4.0');
  assert.match(box.source.modifications, /透明 PNG/);
  const shout = lookup('mulberry/call_out_,_to.svg');
  assert.equal(shout.senses[0].usage, 'index');
  assert.equal(shout.senses[1].tileId, 'quick-call-action');
  assert.equal(shout.senses[1].labels.zh, '请叫');
  assert.notEqual(shout.senses[1].review.visual, 'clear');
  assert.equal(shout.senses[2].tileId, 'b9aD6gqYg');
  assert.equal(shout.senses[2].review.visual, 'clear');
  const phone = lookup('arasaac/toCallOut.png').senses[0];
  assert.deepEqual(phone.labels, { zh: '打电话', en: 'phone someone' });
  assert.equal(phone.source.originalId, '36306');
  for (const image of ['arasaac/picinterpreter-care/11752.png', 'arasaac/picinterpreter-care/27363.png', 'arasaac/takeawayContainer.png']) {
    const previous = lookup(image);
    assert.equal(previous.senses[0].usage, 'retained');
    assert.ok(previous.finalReview.priorUses.length);
  }
  const mismatches = data.assets.flatMap(asset =>
    asset.senses.filter(sense => sense.review.imageMismatch));
  assert.equal(mismatches.length, 3);
  assert.ok(mismatches.every(sense => sense.usage === 'index'));

  const handToMe = lookup('tuyujia/hand-to-me.svg');
  assert.equal(handToMe.senses.length, 1);
  assert.deepEqual(handToMe.senses[0].labels, { zh: '递给我', en: 'hand it to me' });
  assert.equal(handToMe.senses[0].source.provider, 'tuyujia');
  assert.equal(handToMe.senses[0].source.originalId, 'hand-to-me');
  assert.equal(handToMe.senses[0].review.visual, 'clear');
});
