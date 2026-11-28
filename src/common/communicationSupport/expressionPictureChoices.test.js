import { getExpressionPictureChoices } from './expressionPictureChoices';
import {
  applyOnlineExpressionClarifications,
  buildCommunicationAiSentenceRequest
} from './communicationAi';

const water = [
  {
    id: 'speaker',
    label: '我',
    image: '/symbols/arasaac/picinterpreter-care/6632.png'
  },
  { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
];
const spoon = [
  { id: 'spoon', label: '勺子', image: '/symbols/mulberry/spoon.svg' },
  { id: 'where', label: '哪里', image: '/symbols/mulberry/where.svg' }
];

const previousFlag = process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
beforeEach(() => {
  process.env.REACT_APP_CARE_PICTURE_CANDIDATES = 'true';
});
afterEach(() => {
  if (previousFlag === undefined)
    delete process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  else process.env.REACT_APP_CARE_PICTURE_CANDIDATES = previousFlag;
});

test('renders two distinct picture sequences for water and spoon without mutating input', () => {
  const waterChoices = getExpressionPictureChoices(water);
  expect(waterChoices).toHaveLength(2);
  expect(waterChoices[0].sentence).toBe('我想喝水。');
  expect(waterChoices[1].sentence).toBe('请把水递给我。');
  expect(waterChoices[1].output[1].image).toBe(
    '/symbols/cboard/hand_over_right.svg'
  );
  expect(waterChoices.map(c => c.output.map(i => i.image))[0]).not.toEqual(
    waterChoices[1].output.map(i => i.image)
  );
  expect(water.map(i => i.label)).toEqual(['我', '水']);

  const spoonChoices = getExpressionPictureChoices(spoon);
  expect(spoonChoices).toHaveLength(2);
  expect(spoonChoices[0].sentence).toBe('我的勺子在哪里？');
  expect(spoonChoices[0].output[1].image).toBe('/symbols/mulberry/where.svg');
  expect(spoonChoices[1].sentence).toBe('我找不到勺子。');
  expect(spoonChoices[1].output[1].image).toBe(
    '/symbols/cboard/cannot_find.svg'
  );

  expect(
    getExpressionPictureChoices([
      { ...water[0], personId: 'device-only' },
      water[1]
    ])
  ).toEqual([]);
  delete process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  expect(getExpressionPictureChoices(water)).toEqual([]);
});

test('honors online ranking of both reviewed picture meanings without auto-confirming and preserves master context privacy', () => {
  const sentences = getExpressionPictureChoices(water).map(
    choice => choice.sentence
  );
  const local = {
    outputSnapshot: water,
    candidateSentences: sentences,
    needsPartnerChoice: true
  };
  const ranked = applyOnlineExpressionClarifications(local, {
    candidates: sentences.slice().reverse()
  });
  expect(ranked.candidateSentences).toEqual(sentences.slice().reverse());
  expect(ranked.partnerSelected).toBe(false);
  expect(
    applyOnlineExpressionClarifications(local, { candidates: ['水洒了。'] })
  ).toBe(local);
  expect(
    applyOnlineExpressionClarifications(local, { candidates: ['我想喝水。'] })
  ).toBe(local);

  const req = buildCommunicationAiSentenceRequest({
    output: water,
    candidateMode: 'clarification',
    context: { scene: 'home' }
  });
  expect(req.candidateMode).toBe('clarification');
});
