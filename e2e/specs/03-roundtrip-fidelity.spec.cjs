const assert = require('node:assert/strict');
const { locationFor, tapSequence } = require('../helpers/board-navigator.cjs');
const { evaluateIntent, validChineseCandidate } = require('../helpers/semantic-judge.cjs');

module.exports = async ({ page, item, row, locations, receiveRow }) => {
  row.pictureSequence = receiveRow?.tiles?.map(tile => ({
    label: tile.label, tileId: tile.tileId, assetPath: tile.assetPath
  })) || [];
  row.receiveStatus = receiveRow?.status;
  row.expectedTapLabels = row.pictureSequence.map(tile => tile.label);
  assert(row.pictureSequence.length, '链路 A 未产生可复点的图序');
  const steps = row.pictureSequence.map(tile => ({
    ...tile, path: locationFor(locations, tile.label, tile.assetPath)?.path
  }));
  await tapSequence(page, steps, row);
  row.reconstructedSentence = row.candidates?.[0] || null;
  row.intent = evaluateIntent(row.reconstructedSentence ? [row.reconstructedSentence] : [],
    item.intent_slots, item.expected_natural_variants);
  row.lexicalFidelity = {
    hits: row.intent.keywords.filter(word => word.hit).length,
    total: row.intent.keywords.length
  };
  const issues = [];
  const missing = row.navigation.filter(attempt => !attempt.reached).map(attempt => attempt.label);
  if (missing.length) issues.push('链路 A 图卡不可复点：' + missing.join('、'));
  if (row.navigation.some(attempt => attempt.reached && attempt.hops > item.max_hops_per_tile)) issues.push('超出跳数');
  if (!row.reconstructedSentence || !validChineseCandidate(row.reconstructedSentence)) issues.push('合成候选为空或内容泄漏');
  if (!row.intent.polarity) issues.push('往返极性缺失或反转');
  if (!row.intent.question) issues.push('往返疑问意图缺失');
  if (row.lexicalFidelity.hits !== row.lexicalFidelity.total) issues.push('往返词项缺失');
  if (!row.intent.requiredSentence) issues.push('往返未还原指定整句（含标点）');
  if (row.intent.forbidden.length) issues.push('往返命中禁止含义');
  for (const text of row.candidates || []) {
    const intent = evaluateIntent([text], item.intent_slots, item.expected_natural_variants);
    assert(intent.polarity, '候选句否定对象缺失或反转');
    assert(intent.question, '候选句疑问意图缺失');
    assert(intent.keywords.every(word => word.hit), '候选句遗漏指定词项');
    assert.deepEqual(intent.forbidden, [], '候选句命中禁止含义');
  }
  assert.deepEqual(issues, []);
};
