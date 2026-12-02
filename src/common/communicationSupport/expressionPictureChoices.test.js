import { getCupTransferReview, getExpressionPictureChoices } from './expressionPictureChoices';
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

const speaker = water[0];
const phone = { id: 'phone', label: '手机', image: '/symbols/mulberry/iphone.svg' };

test('checks the action before using either cup direction and preserves source identities', () => {
  const mother = { id: 'mother', label: '妈妈', image: '/mother.png' };
  const father = { id: 'father', label: '爸爸', image: '/father.png' };
  const cup = { id: 'cup', label: '杯子', image: '/cup.png' };
  for (const input of [[mother, father, cup], [father, mother, cup], [cup, father, mother]]) {
    expect(getExpressionPictureChoices(input)).toEqual([]);
    const review = getCupTransferReview(input);
    expect(review.prompt.output).toEqual([cup, expect.objectContaining({ label: '递给' })]);
    expect(review.directions.map(choice => choice.output.map(item => item.id))).toEqual([
      ['mother', 'cup', 'expression-choice-receive', 'father'],
      ['father', 'cup', 'expression-choice-receive', 'mother']
    ]);
  }
  expect(getCupTransferReview([mother, { ...father, image: mother.image }, cup])).toBeNull();
  expect(getCupTransferReview([mother, { ...father, personId: 'synthetic' }, cup])).toBeNull();
  expect(getCupTransferReview([mother, father, { ...cup, textOnly: true }])).toBeNull();
  expect(getCupTransferReview([mother, father, cup, { label: '不', image: '/no.png' }])).toBeNull();
});

test.each([
  ['speaker first', [speaker, phone]],
  ['phone first', [phone, speaker]]
])('offers two phone actions with the exact original pictures (%s)', (_, input) => {
  const original = [...input];
  const choices = getExpressionPictureChoices(input);
  expect(choices.map(choice => choice.sentence)).toEqual(['我想拿手机。', '我想打电话。']);
  expect(choices.map(choice => choice.output[1].image)).toEqual([
    '/symbols/mulberry/pick_up_,_to.svg',
    '/symbols/mulberry/telephone_mobile_,_to.svg'
  ]);
  for (const choice of choices) {
    expect(choice.output).toHaveLength(3);
    expect(choice.output[0]).toBe(speaker);
    expect(choice.output[2]).toBe(phone);
    expect(choice.contrastAxis).toBe('pick_up_vs_call');
    expect(choice.clauseIr.clauses[0].recipient).toBeNull();
  }
  expect(choices[0].fingerprint).not.toBe(choices[1].fingerprint);
  expect(getExpressionPictureChoices(input, {
    rejectedAxes: ['pick_up_vs_call']
  })).toEqual([]);
  expect(input).toEqual(original);
});

test.each([
  ['another participant', [speaker, { ...speaker, label: '你' }, phone]],
  ['explicit refusal', [speaker, { ...speaker, label: '不要' }, phone]],
  ['an unknown object', [speaker, { ...phone, label: '手机壳' }]],
  ['missing picture', [speaker, { ...phone, image: '' }]],
  ['text-only tile', [speaker, { ...phone, textOnly: true }]],
  ['personal identity', [{ ...speaker, personId: 'device-only' }, phone]],
  ['local photo', [{ ...speaker, semanticDomain: 'people', localPersonPhoto: true }, phone]]
])('leaves the original meaning alone for %s', (_, input) => {
  expect(getExpressionPictureChoices(input)).toEqual([]);
});

test('keeps phone meanings behind the picture candidate flag', () => {
  process.env.REACT_APP_CARE_PICTURE_CANDIDATES = 'false';
  expect(getExpressionPictureChoices([speaker, phone])).toEqual([]);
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
