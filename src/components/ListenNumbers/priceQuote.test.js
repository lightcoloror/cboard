import { appendPriceReply } from './priceQuote';

const reply = (...texts) =>
  texts.reduce((cards, text) => appendPriceReply(cards, text).cards, []);

test('only an explicit total becomes the total card', () => {
  expect(reply('苹果十八，香蕉十，合计二十八')).toEqual([
    { value: '28', unit: '元', label: '听到总价' }
  ]);
  expect(reply('二十八元')).toEqual([{ value: '28', unit: '元' }]);
  expect(reply('十五块', '十八块')).toHaveLength(2);
});

test('a corrected amount replaces the withdrawn one across final transcripts', () => {
  expect(reply('十五块', '不对', '十四块')).toEqual([
    { value: '14', unit: '元' }
  ]);
  expect(reply('不是十五，是十四')).toEqual([{ value: '14', unit: '' }]);
  expect(reply('不是十五块而是十四块')).toEqual([{ value: '14', unit: '元' }]);
});

test.each(['两个半西瓜', '两个半钟头', '我的电话号码是13800138000'])(
  '%s produces no price card',
  text => expect(reply(text)).toEqual([])
);

test.each(['八块五一斤', '每斤八块五'])('%s keeps its price basis', text => {
  expect(reply(text)).toEqual([
    { value: '8.5', unit: '元', label: '按单位报价', per: '斤' }
  ]);
});

test('keeps the bounds of an explicit range together', () => {
  expect(reply('十三到十五块')).toEqual([
    { value: '13–15', unit: '元', label: '报价范围' }
  ]);
});

test.each(['一共不是十五块', '一共不到十五块', '一共二十八吗？'])(
  'does not promote an excluded, approximate or queried amount: %s',
  text => expect(reply(text)).toEqual([])
);
