import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import { matchCommunicationConceptsToTiles } from './symbolMatching';

const boards = boardsFixture.advanced;
const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};

describe('matchCommunicationConceptsToTiles (omni concept fallback)', () => {
  test('preserves exact catalog concepts while splitting unmatched compound concepts', () => {
    const result = matchCommunicationConceptsToTiles(
      ['我不舒服', '不吃药', '喝茶', '喝水'],
      boards,
      { intl }
    );
    const matchedLabels = result.matches
      .filter(item => item.tile && !item.tile.textOnly)
      .map(item => item.tile.displayLabel);

    expect(matchedLabels).toEqual([
      '我不舒服',
      '不',
      '吃药',
      '喝',
      '茶',
      '喝',
      '水'
    ]);
    expect(result.matchRate).toBe(1);
  });

  test('keeps canonical whole-phrase cards intact without over-splitting', () => {
    const result = matchCommunicationConceptsToTiles(
      ['我想上厕所', '请叫医生', '不是这个', '说慢一点'],
      boards,
      { intl }
    );
    const matchedLabels = result.matches
      .filter(item => item.tile && !item.tile.textOnly)
      .map(item => item.tile.displayLabel);

    expect(matchedLabels).toEqual([
      '我想上厕所',
      '请叫医生',
      '不是这个',
      '说慢一点'
    ]);
  });
});
