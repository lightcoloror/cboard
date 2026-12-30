import boards from '../../../api/boards.json';
import picSeePal from '../../../api/corePicSeePal.json';
import messages from '../../../translations/zh-CN.communication';
import { matchTextToCommunicationTiles } from '../../../common/communicationSupport/symbolMatching';
import {
  buildCandidateSentenceBatch,
  synthesizeNaturalBaseSentence
} from '../CandidateSentencesDialog';
import {
  buildPartnerExpressionChoices,
  splitRefusalAndRequest
} from '../../../common/communicationSupport/phraseSuggestions';

const cards = labels => labels.map((label, id) => ({ label, id }));

test.each([
  [['我想上厕所'], '我想上厕所。'],
  [['我', '要', '我想上厕所'], '我要上厕所。'],
  [['我', '头痛'], '我头痛。'],
  [['我', '肚子疼'], '我肚子疼。'],
  [['我', '肚子疼', '请叫医生'], '我肚子疼请叫医生。'],
  [['我', '肚子疼', '请叫', '医生'], '我肚子疼请叫医生。'],
  [['他', '外面'], '他在外面。'],
  [['医生', '哪里'], '医生在哪里？'],
  [['她', '楼下'], '她在楼下。']
])('keeps selected meaning in the first candidate for %j', (labels, text) => {
  expect(buildCandidateSentenceBatch(cards(labels))[0].text).toBe(text);
});

test('keeps the second request positive across batches and candidate limits', () => {
  const seq = cards(['我', '不要', '牛奶', '我', '要', '冷水']);
  for (const fewerCandidates of [true, false]) {
    for (const batch of [0, 1, 2]) {
      const choices = buildCandidateSentenceBatch(seq, batch, { fewerCandidates });
      expect(choices.length).toBeGreaterThan(0);
      choices.forEach(choice => {
        expect(choice.text).toMatch(/我不要牛奶[，。]我要冷水。/);
        expect(choice.tokens).toEqual(seq);
      });
    }
  }
});

test.each(['医生', '家人'])('provides a one-folder return path for 请叫%s', person => {
  const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
  const { matches } = matchTextToCommunicationTiles(
    '请叫' + person, [...boards.advanced, ...picSeePal], { intl }
  );
  expect(matches.map(m => m.token)).toEqual(['请叫', person]);
  expect(matches[0].tile.id).toBe('quick-call-action');
  const root = boards.advanced.find(board => board.id === 'root');
  const reachable = boards.advanced.filter(board =>
    root.tiles.some(folder => folder.loadBoard === board.id)
  ).flatMap(board => board.tiles);
  matches.forEach(({ tile, token }) => {
    expect(reachable.some(t => !t.loadBoard && t.image === tile.tile.image &&
      (t.label || messages[t.labelKey]) === token)).toBe(true);
  });
});

test.each([
  [['我', '不要', '牛奶', '要', '冷水'], '我不要牛奶，我要冷水。'],
  [['我', '不', '要', '牛奶', '要', '冷水'], '我不要牛奶，我要冷水。'],
  [['不要', '咖啡', '需要', '温水'], '不要咖啡，需要温水。'],
  [['她', '不想', '吃', '面包', '想', '喝', '牛奶'], '她不想吃面包，她想喝牛奶。'],
  [['我', '不要', '牛奶', '他', '要', '茶'], '我不要牛奶，他要茶。']
])('separates refusal and request without changing the selected cards %j', (labels, expected) => {
  const seq = cards(labels);
  const snapshot = JSON.stringify(seq);
  expect(synthesizeNaturalBaseSentence(seq)).toBe(expected);
  expect(buildPartnerExpressionChoices(seq).localSentence).toBe(expected);
  for (const fewerCandidates of [true, false]) {
    for (const batch of [0, 1, 2]) {
      const choices = buildCandidateSentenceBatch(seq, batch, { fewerCandidates });
      expect(choices.length).toBeGreaterThan(0);
      for (const choice of choices) {
        expect(choice.text.replace(/。/g, '，')).toContain(expected.replace(/。/g, '，'));
        expect(choice.tokens).toEqual(seq);
      }
    }
  }
  expect(JSON.stringify(seq)).toBe(snapshot);
});

test.each([
  ['我', '不', '要', '牛奶'],
  ['我', '不要', '牛奶', '要'],
  ['我', '不要', '牛奶', '不', '要', '冷水'],
  ['不要', '不要', '牛奶'],
  ['我', '不舒服', '要', '水'],
  ['我', '没问题', '要', '茶']
].map(labels => [labels]))('does not invent a positive second clause in %j', labels => {
  expect(splitRefusalAndRequest(labels)).toBeNull();
});

test.each([
  [['我', '不要', '牛奶'], '我不要牛奶。'],
  [['我', '不', '要', '牛奶'], '我不要牛奶。'],
  [['我', '不要', '牛奶', '要'], '我不要牛奶要。'],
  [['我', '不要', '喝', '水'], '我不要喝水。'],
  [['我', '肚子疼', '请叫医生'], '我肚子疼请叫医生。'],
  [['我不舒服'], '我不舒服。']
])('keeps refusal, symptoms and requested help intact on every page %j', (labels, expected) => {
  const seq = cards(labels);
  for (const batch of [0, 1]) {
    const options = buildCandidateSentenceBatch(seq, batch);
    expect(options.length).toBeGreaterThan(0);
    for (const choice of options) {
      expect(choice.text.endsWith(expected)).toBe(true);
      expect(choice.tokens).toEqual(seq);
    }
  }
});

test.each([
  [['我想上厕所'], '我想上厕所。'],
  [['我', '要', '我想上厕所'], '我要上厕所。'],
  [['现在', '我想上厕所', '帮帮我'], '现在我想上厕所帮帮我。'],
  [['我', '现在', '要', '我想上厕所', '帮帮我'], '我现在要上厕所帮帮我。'],
  [['我', '要', '喝', '水', '也', '要', '吃', '面包'], '我要喝水也要吃面包。'],
  [['我要喝水'], '我要喝水。'],
  [['我', '要', '喝', '冷水'], '我要喝冷水。'],
  [['我', '喝', '水'], '我喝水。']
])('retains every request across candidate pages for %j', (labels, expected) => {
  const seq = labels.map((label, id) => ({ label, id, image: '/' + id + '.svg' }));
  const original = JSON.stringify(seq);
  for (const fewerCandidates of [false, true]) {
    for (const batch of [0, 1, 2]) {
      const choices = buildCandidateSentenceBatch(seq, batch, { fewerCandidates });
      expect(choices.length).toBeGreaterThan(0);
      for (const choice of choices) {
        expect(choice.text.endsWith(expected)).toBe(true);
        expect(choice.text).not.toMatch(/加急|急着|请扶|等我|吸管|温水|半杯/);
        expect(choice.tokens).toEqual(seq);
      }
    }
  }
  expect(JSON.stringify(seq)).toBe(original);
});

test('a drink noun without a verb still offers clarification first', () => {
  const choices = buildCandidateSentenceBatch(cards(['我', '水']));
  expect(choices[0].tag).toContain('待澄清');
  expect(new Set(choices.map(c => c.text)).size).toBeGreaterThan(1);
});
