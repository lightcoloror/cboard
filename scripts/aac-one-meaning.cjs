'use strict';

const { createHash } = require('node:crypto');
const legacy = require('./aac-one-meaning-legacy.json');
const { compactLabel } = require('../src/common/communicationSupport/aacPictogramPolicy');
const supplementalImages = require('../src/common/communicationSupport/supplementalImageBindings.cjs');
const { cardLabel } = require('../src/common/communicationSupport/defaultGalleryV18.cjs');

const aliases = new Map([
  ['請指給我看', '指给我看'], ['请指给我看', '指给我看'], ['指給我看', '指给我看'],
  ['我听不懂', '听不懂'], ['我聽不懂', '听不懂'], ['聽不懂', '听不懂'],
  ['我不明白你说的话', '听不懂'],
  ['裝滿', '装满'], ['加满', '装满'], ['倒满', '装满'],
  ['一點', '一点'], ['一点点', '一点'], ['有点', '一点'],
  ['夜晚', '晚上']
]);

function canonicalMeaning(label) {
  const key = compactLabel(label);
  return aliases.get(key) || key;
}

function isManualMultiEntity(entry) {
  const attribution = entry.pictogramAttribution ?? entry.attribution ?? entry.source;
  return entry.manualMultiEntity === true || entry.source === 'user' ||
    (attribution?.provider === 'device-private' &&
      typeof attribution.sourceUrl === 'string' &&
      attribution.sourceUrl.startsWith('device-private://personal-image/'));
}

function meaningImages(items, boards) {
  const meanings = new Map();
  const manualBindings = new Set();
  function bind(label, name) {
    const meaning = canonicalMeaning(label);
    if (!meaning) return;
    if (!meanings.has(meaning)) meanings.set(meaning, new Set());
    meanings.get(meaning).add(name);
  }

  // Read explicit board labels too. Reviewed profile text may override them.
  for (const { id, tiles } of boards) {
    for (const tile of tiles) {
      if (!tile.image?.startsWith('/symbols/') || tile.loadBoard) continue;
      const file = 'public' + tile.image;
      if (isManualMultiEntity(tile)) {
        manualBindings.add(JSON.stringify([id, tile.id, file]));
        continue;
      }
      bind(tile.label, file);
    }
  }
  for (const item of items.values()) {
    if (item.asset) {
      for (const sense of item.asset.senses) {
        if (sense.usage === 'retained' || sense.usage === 'navigation') continue;
        // Exempt this card's binding, including its catalog copy. A separate
        // stock use of the same file still contributes to the standard meaning.
        if (sense.usage === 'card' && (isManualMultiEntity(sense) ||
            manualBindings.has(JSON.stringify([sense.boardId, sense.tileId, item.name])))) continue;
        bind(sense.labels.zh, item.name);
      }
    } else {
      for (const label of item.labels || []) bind(label, item.name);
    }
  }
  for (const [label, image] of supplementalImages) bind(label, 'public' + image);
  return meanings;
}

function boardMeaningIssues(boards, items = new Map()) {
  const failures = [];
  const bindings = new Map();
  for (const { id, tiles } of boards) {
    const seen = new Map();
    for (const tile of tiles) {
      if (!tile?.image || tile.loadBoard || isManualMultiEntity(tile)) continue;
      const label = canonicalMeaning(cardLabel(tile));
      if (!label) continue;
      const previous = seen.get(label);
      if (previous) failures.push('duplicate_board_meaning ' + id + ' ' + label +
        ' ' + previous.id + ' | ' + tile.id);
      else seen.set(label, tile);
      const file = tile.image.startsWith('/symbols/') ? 'public' + tile.image : tile.image;
      // Reviewed uses disambiguate shared translation keys (e.g. 满 vs. 装满).
      const sense = items.get(file)?.asset?.senses.find(use =>
        use.usage === 'card' && use.boardId === id && use.tileId === tile.id);
      const meaning = canonicalMeaning(tile.label || sense?.labels.zh) || label;
      if (!bindings.has(meaning)) bindings.set(meaning, { boards: new Set(), files: new Set() });
      const group = bindings.get(meaning);
      group.boards.add(id);
      group.files.add(file);
    }
  }
  for (const [meaning, { boards: boardIds, files }] of bindings) {
    if (boardIds.size < 2 || files.size < 2) continue;
    const allowed = Object.hasOwn(legacy, meaning) ? legacy[meaning] : [];
    if ([...files].some(file => !allowed.includes(file))) {
      failures.push('cross_board_multiple_icons ' + meaning + ' ' + [...files].sort().join(' | '));
    }
  }
  return failures;
}

// Pin the exact legacy memberships. An existing label cannot grandfather a
// different path, even when the number of paths stays the same.
const frozenDigest = '796df1449c419cff8a99614cf45cb6d5f4598769e8415a0a36871b8260e56581';

function oneMeaningIssues(meanings) {
  const digest = createHash('sha256').update(JSON.stringify(legacy)).digest('hex');
  if (digest !== frozenDigest) return ['modified_one_meaning_legacy_snapshot'];
  const failures = [];
  for (const [meaning, files] of meanings) {
    if (files.size < 2) continue;
    const allowed = Object.hasOwn(legacy, meaning) ? legacy[meaning] : [];
    if ([...files].some(file => !allowed.includes(file))) {
      failures.push('one_meaning_multiple_icons ' + meaning + ' ' + [...files].sort().join(' | '));
    }
  }
  return failures;
}

module.exports = { boardMeaningIssues, meaningImages, oneMeaningIssues };
