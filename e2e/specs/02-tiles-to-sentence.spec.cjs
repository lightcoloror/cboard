const assert = require('node:assert/strict');
const { locationFor, tapSequence } = require('../helpers/board-navigator.cjs');
const { evaluateIntent, validChineseCandidate } = require('../helpers/semantic-judge.cjs');

module.exports = async ({ page, item, row, locations }) => {
  const steps = item.tap_sequence_labels.map((label, index) => ({
    label, path: item.tap_board_paths?.[index] ?? locationFor(locations, label)?.path
  }));
  await tapSequence(page, steps, row);
  row.intent = evaluateIntent(row.candidates?.slice(0, 1) || [], item.intent_slots, item.expected_natural_variants);
  const inaccessible = row.navigation.filter(tap => !tap.reached).map(tap => tap.label);
  assert.deepEqual(inaccessible, [], '词条不可达');
  assert(row.navigation.every(tap => tap.hops <= item.max_hops_per_tile), '超出进子板和返回合计跳数');
  assert.deepEqual(row.outputLabels, item.tap_sequence_labels, '输出栏顺序不一致');
  assert(row.candidates?.length && row.candidates.every(validChineseCandidate), '合成候选为空或出现英文、JSON');
  for (const text of row.candidates || []) {
    const intent = evaluateIntent([text], item.intent_slots, item.expected_natural_variants);
    assert(intent.polarity, '候选句否定对象缺失或反转');
    assert(intent.question, '候选句疑问意图缺失');
    assert(intent.keywords.every(word => word.hit), '候选句遗漏指定词项');
    assert.deepEqual(intent.forbidden, [], '候选句命中禁止含义');
  }
  assert(row.intent.keywords.every(word => word.hit), '首条合成候选缺少指定实词或句式词');
  assert(row.intent.requiredSentence, '首条合成候选未还原指定整句（含标点）');
};
