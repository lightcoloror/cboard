import {
  buildWaterClarificationRequest,
  readWaterClarification
} from './waterClarification';

const output = [
  { label: '我', image: '/local/one.svg' },
  { label: '水', image: '/local/two.svg' }
];

test('sends only reviewed meanings and removes the explicitly denied meaning', () => {
  const initial = buildWaterClarificationRequest(output);
  const denied = buildWaterClarificationRequest(output, ['水洒了']);
  expect(initial.meaningOptions).toContain('水洒了');
  expect(denied).toEqual({
    pictogramLabels: ['我', '水'],
    candidateMode: 'compose-question',
    meaningOptions: ['不想喝水', '你要冷水', '想喝热水'],
    context: { recentSentences: [], candidateFeedback: [] }
  });
  expect(
    buildWaterClarificationRequest([
      { ...output[0], personId: 'private' },
      output[1]
    ])
  ).toBeNull();
});

test('uses the approved patient perspective and temperature pictures, rejecting replay and invalid text', () => {
  const request = buildWaterClarificationRequest(output, ['水洒了']);
  const response = {
    isOfflineFallback: false,
    composedMeaningIndexes: [2, 3],
    candidates: ['你要冷水，还是想喝热水？']
  };
  const result = readWaterClarification(response, request);
  expect(result.options.map(option => option.sentence)).toEqual([
    '我要冷水。',
    '我想喝热水。'
  ]);
  expect(result.options.map(option => option.output.at(-1).image)).toEqual([
    '/symbols/cboard/cold_water.svg',
    '/symbols/cboard/hot_water.svg'
  ]);
  expect(
    readWaterClarification(response, request, [result.signature])
  ).toBeNull();
  expect(
    buildWaterClarificationRequest(
      output,
      ['水洒了', '不想喝水'],
      [result.signature]
    )
  ).toBeNull();
  expect(
    readWaterClarification({ ...response, candidates: ['水洒了？'] }, request)
  ).toBeNull();
});
