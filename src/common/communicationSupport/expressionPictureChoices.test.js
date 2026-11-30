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

const previousFlag = process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
beforeEach(() => {
  process.env.REACT_APP_CARE_PICTURE_CANDIDATES = 'true';
});
afterEach(() => {
  if (previousFlag === undefined)
    delete process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  else process.env.REACT_APP_CARE_PICTURE_CANDIDATES = previousFlag;
});

test('sends the accepted context enum without sending any of the caregiver text', () => {
  const request = buildCommunicationAiSentenceRequest({
    output: water,
    candidateMode: 'clarification',
    context: { turns: [{ direction: 'receive', text: '你想喝什么？' }] }
  });
  expect(request.context).toEqual({
    recentSentences: [],
    candidateFeedback: [],
    clarificationHint: 'use'
  });
  expect(JSON.stringify(request)).not.toContain('你想喝什么');
});

test('does not invent a hint if the latest turn contradicts an older caregiver question', () => {
  const request = buildCommunicationAiSentenceRequest({
    output: water,
    candidateMode: 'clarification',
    context: {
      turns: [
        { direction: 'receive', text: '你想喝什么？' },
        { direction: 'express', text: '我不想喝水。' }
      ]
    }
  });
  expect(request.context.clarificationHint).toBeUndefined();
});

test('renders two different documented image sequences without changing the source', () => {
  const choices = getExpressionPictureChoices(water);
  expect(choices).toHaveLength(2);
  expect(
    choices.map(choice => choice.output.map(item => item.image))[0]
  ).not.toEqual(choices[1].output.map(item => item.image));
  expect(water.map(item => item.label)).toEqual(['我', '水']);
  expect(
    getExpressionPictureChoices([
      { ...water[0], personId: 'device-only' },
      water[1]
    ])
  ).toEqual([]);
});

test('offers the same picture question when water is selected before the speaker', () => {
  const original = [water[1], water[0]];
  expect(getExpressionPictureChoices(original)).toEqual(
    getExpressionPictureChoices(water)
  );
  expect(original.map(item => item.label)).toEqual(['水', '我']);
});

test('offers a pictured reorder for an explicit action and leaves ambiguous roles alone', () => {
  const drink = { id: 'drink', label: '喝', image: '/drink.svg' };
  const raw = [water[1], water[0], drink];
  const [proposal] = getExpressionPictureChoices(raw);
  expect(proposal.sentence).toBe('我喝水。');
  expect(proposal.output).toEqual([water[0], drink, water[1]]);
  expect(raw).toEqual([water[1], water[0], drink]);
  expect(getExpressionPictureChoices(raw, { rejectedAxes: [proposal.contrastAxis] })).toEqual([]);
  expect(getExpressionPictureChoices([water[0], drink, water[1]])).toEqual([]);
  expect(getExpressionPictureChoices([water[0], { ...drink, label: '你' }, water[1]])).toEqual([]);
});

test('honors online ranking of both reviewed meanings without auto-confirming', () => {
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
});

test('switches to secondary contrastAxis when previous axis is rejected and validates Clause IR', () => {
  const axis1 = getExpressionPictureChoices(water);
  expect(axis1[0].contrastAxis).toBe('drink_vs_handover');
  expect(axis1[0].clauseIr.clauses).toHaveLength(1);
  expect(axis1[0].fingerprint).not.toBe(axis1[1].fingerprint);

  const axis2 = getExpressionPictureChoices(water, {
    rejectedAxes: ['drink_vs_handover']
  });
  expect(axis2).toHaveLength(2);
  expect(axis2[0].contrastAxis).toBe('water_temperature');
  expect(axis2.map(c => c.sentence)).toEqual(['我要喝冷水。', '我要喝热水。']);
  expect(axis2[0].fingerprint).not.toBe(axis2[1].fingerprint);

  const medicine = [
    {
      id: 'speaker',
      label: '我',
      image: '/symbols/arasaac/picinterpreter-care/6632.png'
    },
    { id: 'med', label: '药', image: '/symbols/mulberry/tablets.svg' }
  ];
  const medChoices = getExpressionPictureChoices(medicine);
  expect(medChoices[0].contrastAxis).toBe('take_vs_refuse');
  expect(medChoices[1].clauseIr.clauses[0].polarity).toBe('negated');
});
