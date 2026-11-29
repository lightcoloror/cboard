import { findContextualLongPersonSpan } from './contextualPersonBoundary';
import { withContextualEvidence } from './contextualEvidenceProvider';

const inputText = '合成甲问合成乙。',
  names = ['合成', '合成乙'];
const rawWords = [
  ['合成甲', 'nh'],
  ['问', 'v'],
  ['合成乙', 'nh'],
  ['。', 'wp']
];
function record() {
  let end = 0;
  return {
    inputText,
    registeredNames: names,
    modelId: 'LTP/small',
    modelRevision: 'test-only',
    policy: 'pos',
    offsetUnit: 'utf16',
    rawAnalysis: {
      tokens: rawWords.map(([text, pos]) => {
        const start = end;
        end += text.length;
        return { text, pos, start, end };
      }),
      entities: [
        {
          type: 'Nh',
          text: '合成甲',
          start: 0,
          end: 3,
          firstToken: 0,
          lastToken: 0
        }
      ]
    }
  };
}
const context = {
  inputText,
  candidateName: names[0],
  candidateStart: 0,
  registeredNames: names
};
const run = r =>
  withContextualEvidence(r, () => findContextualLongPersonSpan(context));
test('independent native longer entity vetoes only the prefix, for POS and DEP', () => {
  for (const policy of ['pos', 'dep'])
    expect(run({ ...record(), policy })).toEqual({
      start: 0,
      end: 3,
      text: '合成甲'
    });
});
test('missing native evidence does not invent a longer person', () =>
  expect(run(null)).toBeNull());
test.each([
  'inputText',
  'registeredNames',
  'modelId',
  'modelRevision',
  'offsetUnit',
  'policy'
])('rejects mismatched binding %s', key => {
  const r = record();
  r[key] =
    key === 'registeredNames'
      ? ['other']
      : key === 'modelRevision'
      ? ''
      : 'wrong';
  expect(run(r)).toBeNull();
});
test('NER swallowing the actual verb is insufficient without a separate predicate', () => {
  const r = record();
  r.rawAnalysis.tokens = [
    { text: '合成甲问', pos: 'nh', start: 0, end: 4 },
    ...r.rawAnalysis.tokens.slice(2)
  ];
  r.rawAnalysis.entities = [
    {
      type: 'Nh',
      text: '合成甲问',
      start: 0,
      end: 4,
      firstToken: 0,
      lastToken: 0
    }
  ];
  expect(run(r)).toBeNull();
});
test('wrong raw offsets and missing source characters never authorize a veto', () => {
  const r = record();
  r.rawAnalysis.tokens[0].end = 2;
  expect(run(r)).toBeNull();
  r.rawAnalysis.tokens.shift();
  expect(run(r)).toBeNull();
});
test('an entity crossing another registered mention cannot swallow that person', () => {
  const r = record();
  r.registeredNames = ['合成', '甲', '合成乙'];
  expect(
    withContextualEvidence(r, () =>
      findContextualLongPersonSpan({
        ...context,
        registeredNames: r.registeredNames
      })
    )
  ).toBeNull();
});
test('a registered suffix inside an unknown longer native person entity is also blocked', () => {
  const r = record();
  r.registeredNames = ['成甲', '合成乙'];
  expect(
    withContextualEvidence(r, () =>
      findContextualLongPersonSpan({
        inputText,
        candidateName: '成甲',
        candidateStart: 1,
        registeredNames: r.registeredNames
      })
    )
  ).toEqual({ start: 0, end: 3, text: '合成甲' });
});
test('the exact complete registered entity is not vetoed', () => {
  const r = record();
  r.registeredNames = ['合成甲', '合成乙'];
  expect(
    withContextualEvidence(r, () =>
      findContextualLongPersonSpan({
        inputText,
        candidateName: '合成甲',
        candidateStart: 0,
        registeredNames: r.registeredNames
      })
    )
  ).toBeNull();
});
