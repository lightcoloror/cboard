import fixture from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import { buildReceiverHistoryEntry, buildReceiverHistoryPlayback, buildReceiverLoopState } from './receiverPipeline';
import { getReceiverRetraction } from './receiverReading';
import { getReceiverChoiceGroups, normalizeReceiverAnswer } from './receiverChoice';
import { projectReceiverSource } from './receiverSource';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
function match(text) {
  const state = buildReceiverLoopState(text, fixture.advanced, { intl });
  return { state, ...buildReceiverHistoryEntry(text, state.reviewItems) };
}

test('H08 matches local Cantonese with recoverable source and protects whole names', () => {
  const cases = [
    ['你想饮水定茶？', '你想喝水还是茶？', ['水', '茶']],
    ['阿明唔要热水', '阿明不要热水', ['不要', '热水']],
    ['熱水，唔係，要凍水', '热水，不是，要冷水', ['熱水', '凍水']]
  ];
  for (const [text, expected, labels] of cases) {
    const { state, pictogramSequence, output } = match(text);
    expect(state.normalizedText).toBe(expected);
    expect(pictogramSequence.map(item => item.originalToken).join('')).toBe(text);
    for (const row of pictogramSequence) {
      expect(Array.from(text).slice(row.sourceSpan.start, row.sourceSpan.end).join('')).toBe(row.originalToken);
    }
    expect(output.filter(item => item.image).map(item => item.label))
      .toEqual(expect.arrayContaining(labels.map(label => label === '不要' ? '唔要' : label)));
  }
  expect(projectReceiverSource('我决定喝水').matchedText).toBe('我决定喝水');
  expect(projectReceiverSource('阿飲唔要热水', ['阿飲']).matchedText).toBe('阿飲不要热水');
  expect(projectReceiverSource(' 喝饮料 ').matchedText).toBe(' 喝饮料 ');
  expect(projectReceiverSource('飲水機').matchedText).toBe('饮水机');
  const noPictures = buildReceiverLoopState('唔舒服', [], { intl });
  expect(noPictures.missingTokens).toEqual(['唔舒服']);
});

test('H03 withdraws the matched occurrence and keeps ordinary negation through reopening', () => {
  const entry = match('热水，唔係，要冷水');
  const playback = buildReceiverHistoryPlayback(entry);
  for (const { inputText, sequence, items } of [
    { inputText: entry.inputText, sequence: entry.pictogramSequence, items: entry.output },
    playback
  ]) {
    const mark = getReceiverRetraction(inputText, sequence, items);
    expect(mark).not.toBeNull();
    expect(items[mark.previous].id).toBe('tuyujia-builtin-hot-water');
    expect(items[mark.next].id).toBe('tuyujia-builtin-cold-water');
  }
  for (const text of ['我要热水，不要冷水', '我不是要冷水', '热水，热水，不，要冷水']) {
    const result = match(text);
    expect(getReceiverRetraction(text, result.pictogramSequence, result.output)).toBe(null);
    expect(result.output.some(item => item.image && /^(?:不|不要|不是)$/.test(item.label))).toBe(true);
  }
  const repeated = match('热水，热水，唔係，要冷水');
  const repeatMark = getReceiverRetraction(repeated.inputText, repeated.pictogramSequence, repeated.output);
  expect(repeated.pictogramSequence[repeatMark.previous].sourceSpan.start).toBe(3);
});

test('H04 keeps visual time, quantity, scope and step order in reopened snapshots', () => {
  const groups = [
    ['今晚', '明晚'],
    ['喝两杯水', '只喝两杯水', '不只两杯水', '只想喝杯水']
  ];
  for (const texts of groups) {
    const visuals = texts.map(text => {
      const result = match(text);
      const visual = result.output.find(item => item.image.includes('tuyujia-b1-'));
      expect(visual).toBeDefined();
      expect(buildReceiverHistoryPlayback(result).items).toContainEqual(expect.objectContaining({ id: visual.id, image: visual.image }));
      return visual.image;
    });
    expect(new Set(visuals).size).toBe(texts.length);
  }
  for (const [text, expected] of [
    ['先吃饭再喝水', ['先', '吃饭', '再', '喝', '水']],
    ['先喝水再吃饭', ['先', '喝', '水', '再', '吃饭']]
  ]) {
    const result = match(text);
    expect(result.output.filter(item => item.image).map(item => item.label)).toEqual(expected);
  }
  expect(match('再喝水').output.some(item => item.image?.endsWith('/next.svg'))).toBe(false);
});

test('H19 asks for a pictured answer only when the toilet action is an explicit question', () => {
  for (const text of ['去厕所吗？', '系唔系去厕所']) {
    const result = match(text);
    expect(getReceiverChoiceGroups(text, result.output)[0].options.map(option => option.id))
      .toEqual(['go', 'stay', 'unsure']);
  }
  for (const text of ['去厕所', '不要去厕所', '去厕所？']) {
    const result = match(text);
    expect(result.output.some(item => item.image?.includes('go_to_the'))).toBe(true);
    expect(getReceiverChoiceGroups(text, result.output)).toEqual([]);
  }
});

test('H01 stores only an explicit available answer and keeps left and right independent', () => {
  const input = '你想喝水还是喝茶？';
  const groups = getReceiverChoiceGroups(input, match(input).output);
  for (const id of ['water', 'tea', 'neither', 'unsure']) {
    expect(normalizeReceiverAnswer({ answers: { drink: id } }, groups))
      .toEqual({ rejected: false, answers: { drink: id } });
  }
  expect(normalizeReceiverAnswer({ answers: {} }, groups).answers).toEqual({});
  expect(normalizeReceiverAnswer({ rejected: true, answers: { drink: 'tea' } }, groups))
    .toEqual({ rejected: true, answers: {} });
  const ambiguity = '你不想喝水还是喝茶？';
  expect(getReceiverChoiceGroups(ambiguity, match(ambiguity).output)).toEqual([]);
  const hands = '左手不痛还是右手痛？';
  const handGroups = getReceiverChoiceGroups(hands, match(hands).output);
  expect(handGroups.map(group => group.id)).toEqual(['left', 'right']);
  expect(normalizeReceiverAnswer({ answers: { left: 'no-pain' } }, handGroups).answers)
    .toEqual({ left: 'no-pain' });
  expect(getReceiverChoiceGroups('左手不痛還是右手痛？', match('左手不痛還是右手痛？').output)
    .map(group => group.id)).toEqual(['left', 'right']);
});
