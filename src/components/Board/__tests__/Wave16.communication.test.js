import boards from '../../../api/boards.json';
import picSeePal from '../../../api/corePicSeePal.json';
import messages from '../../../translations/zh-CN.communication';
import { matchTextToCommunicationTiles } from '../../../common/communicationSupport/symbolMatching';
import { buildCandidateSentenceBatch } from '../CandidateSentencesDialog';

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
