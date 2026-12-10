import { generateCandidateSentences } from '../templateNlg';

describe('template NLG', () => {
  test('returns fallback prompt when no labels are selected', () => {
    expect(generateCandidateSentences([])).toEqual(['（请先选择图片）']);
  });

  test('builds multiple candidate sentences from labels', () => {
    expect(generateCandidateSentences(['想', '喝', '水'])).toEqual([
      '想喝水。',
      '我的意思是：想喝水。',
      '我想表达的是：想喝水。'
    ]);
  });

  test('supplies a drinking verb for a first-person beverage selection', () => {
    expect(generateCandidateSentences(['我', '冷水'])).toEqual([
      '我想喝冷水。',
      '我要喝冷水。'
    ]);
  });

  test('avoids duplicating subject when base already starts with one', () => {
    expect(generateCandidateSentences(['我', '想', '回家'])).toEqual([
      '我想回家。',
      '我的意思是：我想回家。',
      '我想表达的是：我想回家。'
    ]);
  });
});
