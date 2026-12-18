const assert = require('node:assert/strict');
const { textToTiles } = require('../helpers/board-navigator.cjs');
const { evaluateIntent, thresholds } = require('../helpers/semantic-judge.cjs');

module.exports = async ({ page, item, row, profiles }) => {
  await textToTiles(page, item.source_sentence, row, profiles.resolveTileId);
  const labels = row.tiles.map(tile => tile.label || '');
  row.intent = evaluateIntent(labels, item.intent_slots, item.expected_natural_variants, 'tiles');
  if (item.expected_picture_labels) assert.deepEqual(labels, item.expected_picture_labels);
  const issues = [];
  if (!row.tiles.length) issues.push('没有真实图卡');
  if (row.tiles.some(tile => !tile.label)) issues.push('图卡标签为空');
  if (row.tiles.some(tile => tile.naturalWidth <= 0)) issues.push('存在裂图或图片未加载');
  if (!row.intent.polarity) issues.push('图卡序列极性缺失或反转');
  if (row.intent.keywords.some(word => !word.hit)) issues.push('图卡序列缺少实词');
  if (row.intent.forbidden.length) issues.push('命中禁止含义');
  if (row.durationMs > thresholds.receiverMs) issues.push('出图耗时超过 ' + thresholds.receiverMs + ' ms');
  assert.deepEqual(issues, []);
};
