import {
  DIALECT_LEXICON_LAYERS,
  findProtectedDialectSpans,
  recallLayeredDialectCandidates
} from './layeredDialectLexicon';

const entry = (source, text, extra) => ({ source, text, ...extra });
const fromFamily = (source, text, extra) =>
  entry(source, text, { authorized: true, risk: 'low', ...extra });

test('ranks the five recall layers and suppresses all rewrites at the sixth layer', () => {
  const options = {
    public_exact: [entry('惯用词', '公共')],
    public_variant_bridge: [
      entry('惯用词', '桥接', { reviewed: true }),
      entry('惯用词', '待审核')
    ],
    regionalFuzzy: {
      enabled: true,
      rules: [{ from: '惯', to: '官', type: 'derive' }],
      entries: [entry('官用词', '地区')]
    },
    family_private: [
      fromFamily('惯用词', '家用'),
      fromFamily('惯用词', '未授权', { authorized: false }),
      fromFamily('惯用词', '换药'),
      fromFamily('惯用词', '风险项', { risk: 'high' })
    ],
    session_context: [entry('惯用词', '本轮')]
  };
  const recalled = recallLayeredDialectCandidates('惯用词', options);
  expect(recalled.map(row => row.layer)).toEqual(
    DIALECT_LEXICON_LAYERS.slice(0, 5)
  );
  expect(recalled.map(row => row.text)).toEqual([
    '公共',
    '桥接',
    '地区',
    '家用',
    '本轮'
  ]);

  const locked = recallLayeredDialectCandidates('唔好用惯用词', options);
  expect(locked).toEqual([
    expect.objectContaining({
      text: '唔好用惯用词',
      start: 0,
      end: 6,
      layer: 'protected_spans',
      semanticSignature: 'negation',
      boost: 0
    })
  ]);
});

test('separates derive and penalized fuzz, defaults off and does not chain rules', () => {
  const regionalFuzzy = {
    rules: [
      { from: '蓝', to: '南', type: 'fuzz' },
      { from: '蓝', to: '兰', type: 'derive' },
      { from: '兰', to: '栏', type: 'derive' }
    ],
    entries: [entry('南', '近音'), entry('兰', '派生'), entry('栏', '不得连跳')]
  };
  expect(recallLayeredDialectCandidates('蓝', { regionalFuzzy })).toEqual([]);
  expect(
    recallLayeredDialectCandidates('蓝', {
      regionalFuzzy: { ...regionalFuzzy, enabled: true }
    })
  ).toEqual([
    expect.objectContaining({
      text: '派生',
      evidenceType: 'derive',
      penalty: 0
    }),
    expect.objectContaining({
      text: '近音',
      evidenceType: 'fuzz',
      penalty: 0.25
    })
  ]);
});

test('retains homophones with distinct graph sequences or scope signatures', () => {
  const shared = {
    pictogramIds: ['drink', 'water'],
    semanticSignature: 'action:drink'
  };
  const exact = entry('飲', '喝', shared);
  const recalled = recallLayeredDialectCandidates('飲', {
    public_exact: [exact, { ...exact }],
    public_variant_bridge: [{ ...exact, reviewed: true }],
    family_private: [
      fromFamily('飲', '喝', { ...shared, pictogramIds: ['water', 'drink'] }),
      fromFamily('飲', '喝', {
        ...shared,
        semanticSignature: 'action:drink:other_scope'
      }),
      fromFamily('飲', '饮品')
    ]
  });
  expect(
    recalled.map(({ text, pictogramIds, semanticSignature }) => [
      text,
      pictogramIds,
      semanticSignature
    ])
  ).toEqual([
    ['喝', ['drink', 'water'], 'action:drink'],
    ['喝', ['water', 'drink'], 'action:drink'],
    ['喝', ['drink', 'water'], 'action:drink:other_scope'],
    ['饮品', [], '饮品']
  ]);
});

test('caps and decays the family bonus while retaining multiple targets', () => {
  const now = 60 * 24 * 60 * 60 * 1000;
  const options = {
    now,
    family_private: [
      fromFamily('蓝', '旧目标', { updatedAt: 0, boost: 5 }),
      fromFamily('蓝', '新目标', { updatedAt: now, boost: 5 })
    ]
  };
  expect(recallLayeredDialectCandidates('蓝', options)).toEqual([
    expect.objectContaining({ text: '新目标', boost: 0.25 }),
    expect.objectContaining({ text: '旧目标', boost: 0.0625 })
  ]);
});

test('locks all arguments of negation, medication and quantity clauses', () => {
  const source = '唔好飲凍水。食藥之後休息。飲兩杯水。再食飯';
  const spans = findProtectedDialectSpans(source);
  expect(
    spans.map(({ start, end, kinds }) => [source.slice(start, end), kinds])
  ).toEqual([
    ['唔好飲凍水', ['negation']],
    ['食藥之後休息', ['medication']],
    ['飲兩杯水', ['quantity']]
  ]);
  const options = {
    public_exact: [
      entry('飲凍水', '喝冰水'),
      entry('休息', '睡觉'),
      entry('食飯', '吃饭')
    ],
    family_private: [fromFamily('水', '茶')],
    session_context: [entry('杯水', '杯茶')]
  };
  expect(
    recallLayeredDialectCandidates(source, options).map(row => row.text)
  ).toEqual(['吃饭', '唔好飲凍水', '食藥之後休息', '飲兩杯水']);
});

test.each([
  ['忌口', 'negation'], ['停服二甲雙胍', 'medication'], ['阿莫西林', 'medication'],
  ['布洛芬', 'medication'], ['hold metformin', 'negation'], ['penicillin', 'medication']
])('locks the full clause for %s', (text, kind) => {
  expect(findProtectedDialectSpans(text)).toEqual([{ start: 0, end: text.length, kinds: expect.arrayContaining([kind]) }]);
});
