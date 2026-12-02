import boards from '../../api/boards.json';
import zh from '../../translations/zh-CN.json';
import { buildReceiverLoopState, buildReceiverHistoryEntry, buildReceiverHistoryPlayback,
  prepareReceiverAssistedItems, protectReceiverDisplayItems } from './receiverPipeline';

const options = { intl: { messages: zh, formatMessage: ({ id }) => zh[id] || id } };
const inspect = text => {
  const {reviewItems} = buildReceiverLoopState(text, boards.advanced, options);
  const safe = prepareReceiverAssistedItems(reviewItems, text);
  const record = buildReceiverHistoryEntry(text, safe);
  expect(record.inputText).toBe(text);
  return buildReceiverHistoryPlayback(record).items;
};
const images = items => items.filter(i => i.image && !i.textOnly).map(i => i.image.split('/').pop());

test.each([
  ['我今晚不回家吃饭。', 'tuyujia-today-tonight.png'],
  ['我明晚不回家吃饭。', 'tuyujia-tomorrow-night.png'],
  ['我明夜回家。', 'tuyujia-tomorrow-night.png'],
  ['我只想喝两杯水。', 'tuyujia-water-no-extra.png'],
  ['我只喝一杯水。', 'tuyujia-water-no-extra.png']
])('qualifier survives confirmation and history: %s', (text, asset) => {
  expect(images(inspect(text))).toContain(asset);
});

test.each(['先喝水，再吃饭。', '先吃饭再喝水。'])('marks both steps in %s', text => {
  const items = inspect(text);
  expect(items.find(i => i.originalToken === '先')?.image).toBe('/symbols/mulberry/first.svg');
  expect(items.find(i => i.originalToken === '再')?.image).toBe('/symbols/mulberry/next.svg');
});

test.each(['我想喝两杯水。','我只想喝水。','我不只喝两杯水。','我只想喝两杯水和一杯茶。',
  '一只杯子','你只想喝两杯水吗？','我只想喝一两杯水。','我只想喝杯水。'])('unspecified or different scope: %s', text => {
  expect(images(inspect(text))).not.toContain('tuyujia-water-no-extra.png');
});
test.each(['再喝水。','不要再喝水。','先生喝水。','你先喝水还是先吃饭？','别先走，等家属。',
  '先别喝水，再吃饭。','再见。'])('does not impose two affirmative steps: %s', text => {
  expect(images(inspect(text))).not.toContain('next.svg');
});
test('old qualifier cannot silently carry onto a changed quantity or missing step', () => {
  const { reviewItems } = buildReceiverLoopState('先喝水，再吃饭。', boards.advanced, options);
  const safe = protectReceiverDisplayItems('再喝水。', reviewItems);
  expect(safe.filter(i => ['先', '再'].includes(i.token)).every(i => i.tile?.textOnly)).toBe(true);
  const text = '我明晚不回家吃饭。';
  const rows = buildReceiverLoopState(text, boards.advanced, options).reviewItems;
  const wrong = rows.map(i => i.token === '明晚'
    ? {...i, tile:{...i.tile, tile:{...i.tile.tile, image:'/symbols/mulberry/tuyujia-today-tonight.png'}}} : i);
  expect(protectReceiverDisplayItems(text, wrong).find(i => i.token === '明晚').tile.textOnly).toBe(true);
});
