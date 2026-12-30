import { appendPriceReply, detectPromoBroadcast } from './priceQuote';

const reply = (...texts) =>
  texts.reduce((cards, text) => appendPriceReply(cards, text).cards, []);

test('H06 keeps consecutive identical quotes without deduplication (28, 15.5, 15.5)', () => {
  expect(reply('28', '15.5', '15.5')).toEqual([
    { value: '28', unit: '' },
    { value: '15.5', unit: '' },
    { value: '15.5', unit: '' }
  ]);
  expect(reply('28元', '15.5元', '15.5元')).toEqual([
    { value: '28', unit: '元' },
    { value: '15.5', unit: '元' },
    { value: '15.5', unit: '元' }
  ]);
  expect(reply('七蚊半。', '七蚊半。')).toEqual([
    { value: '7.5', unit: '元' },
    { value: '7.5', unit: '元' }
  ]);
});

test('H06 allows explicit deduplication opt-in when requested', () => {
  const first = appendPriceReply([], '七蚊半。', { deduplicate: true }).cards;
  const second = appendPriceReply(first, '七蚊半。', { deduplicate: true })
    .cards;
  expect(second).toEqual([{ value: '7.5', unit: '元' }]);
});

test('H06 does not turn stall/queue numbers like 六号 into six yuan', () => {
  expect(reply('六号')).toEqual([]);
  expect(reply('6号')).toEqual([]);
  expect(reply('六号卖十五')).toEqual([{ value: '15', unit: '元' }]);
  expect(reply('六号十五块')).toEqual([{ value: '15', unit: '元' }]);
  const conflict = appendPriceReply([], '15元六号');
  expect(conflict.hasConflict).toBe(true);
  expect(conflict.cards).toEqual([]);
});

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

test('normalizes Cantonese wan-half and keeps non-currency wan intact', () => {
  expect(reply('七万半。')).toEqual([{ value: '7.5', unit: '元' }]);
  expect(reply('七弯半。')).toEqual([{ value: '7.5', unit: '元' }]);
  expect(reply('十个半。')).toEqual([{ value: '10.5', unit: '元' }]);
  expect(reply('七万五')).toEqual([{ value: '75000', unit: '' }]);
});

test('suppresses non-currency bare quantities and fuzzy phrases in price mode', () => {
  expect(reply('还有儿子我拿我还有两个过了。')).toEqual([]);
  expect(reply('啲滴啲走走走呢两三个年嗰度。')).toEqual([]);
});

test('recalls colloquial unit-prices, verb-led bare prices, rising-tone questions, comma negations, and skips change', () => {
  expect(reply('8.5一斤')).toEqual([
    { value: '8.5', unit: '元', label: '按单位报价', per: '斤' }
  ]);
  expect(reply('每斤8.5')).toEqual([
    { value: '8.5', unit: '元', label: '按单位报价', per: '斤' }
  ]);
  expect(reply('一斤8块5')).toEqual([
    { value: '8.5', unit: '元', label: '按单位报价', per: '斤' }
  ]);
  expect(reply('卖十五')).toEqual([{ value: '15', unit: '元' }]);
  expect(reply('这个18')).toEqual([{ value: '18', unit: '元' }]);
  expect(reply('十五块？')).toEqual([{ value: '15', unit: '元' }]);
  expect(reply('十五块', '不是，十四块')).toEqual([
    { value: '14', unit: '元' }
  ]);
  expect(reply('一共二十八块，找你两块')).toEqual([
    { value: '28', unit: '元', label: '听到总价' }
  ]);
});

test('detects and ignores looping promo broadcasts and cross-segment fragments', () => {
  const promoSamples = [
    '花姐，云南七彩花生12蚊8一斤，冬菇28蚊一斤，牦牛肉粥13蚊一斤。',
    '花姐云南七彩花生12蚊8一斤冬菇28蚊一斤牦牛肉粥13蚊一斤',
    '大王一品仓100多种商品1元抢购，全场服装5折起，欢迎新老朋友前来选购。',
    '温州企业正常再次降价，全场29元，最后两桌。'
  ];

  for (const sample of promoSamples) {
    expect(detectPromoBroadcast(sample).isPromo).toBe(true);
    const res = appendPriceReply([{ value: '7.5', unit: '元' }], sample);
    expect(res.ignoredPromo).toBe(true);
    expect(res.cards).toEqual([{ value: '7.5', unit: '元' }]);
  }

  const first = appendPriceReply(
    [],
    '厂家直销云南七彩花生12蚊8一斤，冬菇28蚊一斤，牦牛肉粥13蚊一斤。',
    { now: 1000 }
  );
  expect(first.ignoredPromo).toBe(true);
  expect(first.cards).toEqual([]);

  const promoMemory = first.promoSignatures.map(signature => ({
    signature,
    expiresAt: 1000 + 25000
  }));

  const fragment = appendPriceReply([], '云南七彩花生12蚊8一斤', {
    promoSignatures: promoMemory,
    now: 15000
  });
  expect(fragment.ignoredPromo).toBe(true);
  expect(fragment.cards).toEqual([]);

  const expired = appendPriceReply([], '冬菇28蚊一斤', {
    promoSignatures: promoMemory,
    now: 27000
  });
  expect(expired.ignoredPromo).toBe(false);
  expect(expired.cards).toEqual([
    { value: '28', unit: '元', label: '按单位报价', per: '斤' }
  ]);
});
