import fs from 'fs';
import path from 'path';
import boards from '../../api/boards.json';
import core from '../../api/corePicSeePal.json';
import zh from '../../translations/zh-CN.communication';
import { matchTextToCommunicationTiles, createCommunicationOutputFromMatches } from './symbolMatching';
import { buildPartnerExpressionChoices } from './phraseSuggestions';
import { preservesMedicationScope } from './medicationScope';

test.each(['hospital', 'window-open', 'only', 'change-state', 'degree'])('wordless icon %s', name => {
  const svg = fs.readFileSync(path.join(process.cwd(), 'public/symbols/tuyujia', name + '.svg'), 'utf8');
  expect(svg).not.toMatch(/<(?:text|tspan|foreignObject)\b/i);
  if (name === 'hospital') {
    expect(svg.match(/#[a-f0-9]{6}/gi).every(color =>
      parseInt(color.slice(1, 3), 16) < parseInt(color.slice(5), 16)
    )).toBe(true);
  }
});

function convert(text, board = [...boards.advanced, ...core]) {
  const { matches } = matchTextToCommunicationTiles(text, board, {
    intl: { messages: zh, formatMessage: ({ id }) => zh[id] || id }
  });
  const output = createCommunicationOutputFromMatches(matches);
  return { matches, ...buildPartnerExpressionChoices(output, () => null) };
}

test.each(['不许', '不必', '暂停', '冇', '停用', '禁止'])('standalone board preserves %s', word => {
  const source = word + (word === '停用' ? '降压药' : '吃药');
  const result = convert(source, boards.advanced);
  expect(result.localSentence).toContain(source);
});

test.each([
  ['不用吃药', '不用吃药。'],
  ['不要不要打针', '不要打针。'],
  ['我要水\n别加冰', '我要水，别加冰。'],
  ['你是不是不舒服？', '你是不是不舒服？'],
  ['你肚子不舒服吗？', '你肚子不舒服吗？'],
  ['我不舒服', '我不舒服。'],
  ['请解释一下', '请解释一下。'],
  ['是这个吗？', '是这个吗？'],
  ['痛是一点点还是很痛？', '痛是一点点还是很痛？'],
  ['是这个', '是这个。'],
  ['我很痛', '我很痛。'],
  ['有危险，先停下来。', '有危险，先停下来。'],
  ['可以吗', '可以吗？']
])('keeps the utterance and its polarity for %s', (text, expected) => {
  const result = convert(text);
  expect(result.localSentence).toBe(expected);
  expect(result.matches.every(m => m.tile?.textOnly || m.tile?.tile.image)).toBe(true);
  expect(result.matches.map(m => m.tile?.tile.image)).not.toContain('/symbols/arasaac/picinterpreter-care/9001.png');
});

test('marks a correction and requires partner review', () => {
  const result = convert('热水，热水，不，要冷水');
  expect(result.localSentence).toBe('热水，热水，改口：要冷水。');
  expect(result.needsPartnerChoice).toBe(true);
  expect(result.candidates).toEqual([]);
  expect(result.matches.find(m => m.token === '不').tile.tile.image).toContain('correction.svg');
});

test.each(['开灯', '关灯', '开窗', '关窗', '开空调', '关空调', '能不能', '行不行', '好不好',
  '或者', '还是', '稍等', '现在', '明晚', '别打针', '要不要听音乐？'])('has images for %s', text => {
  const { matches } = convert(text);
  expect(matches.map(m => m.token).join('')).toBe(text);
  expect(matches.every(m => m.tile?.textOnly || m.tile?.tile.image)).toBe(true);
});

test('missing pictures cannot erase medical details or count as matches', () => {
  const result = convert('水温是37.5℃');
  expect(result.localSentence).toBe('水温是37.5℃');
  expect(result.matches.some(m => !m.tile)).toBe(true);
  expect(result.candidates).toEqual([]);
});

test.each([
  ['不要吃两片降压药', '不要吃一片降压药'],
  ['药别吃', '吃药别喝水'],
  ['停药', '吃药'],
  ['吃药', '吃药两次'],
  ['每隔两小时吃药', '每隔三小时吃药'],
  ['饭前吃药', '饭后吃药']
])('rejects changed medication scope %s', (source, target) => {
  expect(preservesMedicationScope(source, target)).toBe(false);
});

test('repeat is distinct from sequence, even with the core board loaded', () => {
  expect(convert('再喝水').matches[0].tile.tile.image).toContain('repeat-action.svg');
  expect(convert('先吃饭再喝水').matches.find(m => m.token === '再').tile.tile.image).toContain('next.svg');
  expect(convert('不要不要打针').needsPartnerChoice).toBe(true);
});
