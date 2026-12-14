import { buildReceiverReading, getReceiverRetractedPictureIndices } from './receiverReading';
import { buildReceiverLoopState, buildReceiverHistoryEntry, retainReceiverReviewItemAsText } from './receiverPipeline';

function fixture(tokens) {
  let start = 0;
  const sequence = tokens.map(originalToken => {
    const end = start + Array.from(originalToken).length;
    const item = { originalToken, sourceSpan: { start, end, offsetUnit: 'unicode-code-point' } };
    start = end;
    return item;
  });
  const items = tokens.map((label, index) => ({ id: `synthetic-${index}`, label }));
  return { text: tokens.join(''), sequence, items };
}
test.each([
  [['我', '今晚', '不', '回家', '吃饭', '，', '明早', '七点半', '回家'], ['我今晚不回家吃饭，', '明早七点半回家']],
  [['林小明', '不', '喝水', '。', '林小明', '喝水'], ['林小明不喝水。', '林小明喝水']],
  [['水温', '37.5', '℃', '，', '只', '喝', '两口'], ['水温37.5℃，', '只喝两口']],
  [['😀', '不', '去', '！', '。', '我', '去'], ['😀不去！。', '我去']],
  [['我', '喝水'], ['我喝水']]
])('segments confirmed positions without changing meaning: %j', (tokens, expected) => {
  const f = fixture(tokens), result = buildReceiverReading(f.text, f.sequence, f.items);
  expect(result.segments.map(s => s.text)).toEqual(expected);
  expect(result.segments.flatMap(s => s.itemIndices)).toEqual(tokens.map((_, i) => i));
  expect(result.canSegment).toBe(expected.length > 1);
});
test('a compound card spanning punctuation remains whole', () => {
  const f = fixture(['不，不去', '。', '回家']);
  expect(buildReceiverReading(f.text, f.sequence, f.items).segments.map(s => s.text)).toEqual(['不，不去。', '回家']);
});
test('exposes an exact share withdrawal range including text-only quantity but not a question', () => {
  const tokens = ['我', '要', '一', '杯', '热水', '，', '不', '是', '，', '要', '一', '杯', '热水'];
  for (const punctuation of ['。', '？']) {
    const f = fixture([...tokens, punctuation]);
    f.items[3].textOnly = true;
    f.items[4].image = '/hot.svg';
    f.items[12].image = '/hot.svg';
    const reading = buildReceiverReading(f.text, f.sequence, f.items);
    expect(reading.retractedSourceSpans).toEqual(
      punctuation === '。' ? [{ start: 2, end: 6 }] : []
    );
    expect([...getReceiverRetractedPictureIndices(reading)]).toEqual(
      punctuation === '。' ? [4] : []
    );
  }
});
test.each(['唔係', '唔系', '不是'])('marks the earlier pictured choice when %s stands alone', marker => {
  const f = fixture(['热水', '，', ...Array.from(marker), '，', '要', '冷水', '。']);
  f.items[0].image = '/hot.svg';
  f.items[6].image = '/cold.svg';
  const reading = buildReceiverReading(f.text, f.sequence, f.items);
  expect([...getReceiverRetractedPictureIndices(reading, f.sequence, f.items)]).toEqual([0]);
  expect(f.text).toBe('热水，' + marker + '，要冷水。');
  expect(f.items[0].image).toBe('/hot.svg');
});

test.each([
  [['热水', '，', '唔係', '冷水', '。']],
  [['热水', '。', '唔係', '，', '要冷水', '。']],
  [['热水', '，', '唔係', '，', '要冷水', '？']],
  [['热水', '，', '唔係', '，', '要唔要冷水', '。']],
  [['热水', '，', '唔係', '，', '唔要冷水', '。']]
])('does not infer retraction without a linked affirmative replacement: %j', tokens => {
  const f = fixture(tokens);
  f.items[0].image = '/hot.svg';
  expect([...getReceiverRetractedPictureIndices(
    buildReceiverReading(f.text, f.sequence, f.items), f.sequence, f.items
  )]).toEqual([]);
});
test.each([
  ['我要热水，不是，要冷水。', [2]],
  ['我要热水，唔係，我要冷水。', [2]],
  ['我要热水，不是，你要冷水。', []],
  ['不要热水，不是，要冷水。', []],
  ['热水，不是，要冷水吗', []],
  ['热水，不是，要不要冷水', []],
  ['热水，不是，要冷水还是温水', []]
])('withdraws only the previous speaker’s exact choice in %s', (text, expected) => {
  const tokens = text.match(/热水|冷水|温水|不是|唔係|不要|./gu);
  const { sequence, items } = fixture(tokens);
  items.forEach(item => { item.image = '/' + item.id + '.svg'; });
  const reading = buildReceiverReading(text, sequence, items);
  expect([...getReceiverRetractedPictureIndices(reading, sequence, items)]).toEqual(expected);
});

test.each(['missing', 'reorder', 'insert', 'wrong-token', 'utf16', 'delete'])('fails closed for %s', failure => {
  const f = fixture(['林小明', '，', '喝水']);
  if (failure === 'missing') delete f.sequence[0].sourceSpan;
  if (failure === 'reorder') f.sequence.reverse();
  if (failure === 'insert') f.items.push({ label: '合成新增' });
  if (failure === 'wrong-token') f.sequence[0].originalToken = '另一个人';
  if (failure === 'utf16') f.sequence[0].sourceSpan.offsetUnit = 'utf-16';
  if (failure === 'delete') { f.sequence.shift(); f.items.shift(); }
  const result = buildReceiverReading(f.text, f.sequence, f.items);
  expect(result.canSegment).toBe(false);
  expect(result.segments).toEqual([]);
});
test('real local matcher and text fallback preserve negation, whole actions, time and repeated names', () => {
  const text = '我今晚不回家吃饭，明早七点半回家';
  const matched = buildReceiverLoopState(text, []);
  let review = matched.reviewItems;
  review.filter(item => !item.tile).forEach(item => { review = retainReceiverReviewItemAsText(review, item.id); });
  const record = buildReceiverHistoryEntry(text, review);
  const result = buildReceiverReading(text, record.pictogramSequence, record.output);
  expect(result.segments.map(s => s.text)).toEqual(['我今晚不回家吃饭，', '明早七点半回家']);
  expect(record.output.map(item => item.label)).toContain('吃饭');
});
