import {
  getWaterTransferReview,
  getOrderedExpressionPictureChoices,
  assessTransferVisualDistinction
} from './expressionPictureChoices';
import { getReceiverChoiceOptions } from './receiverChoice';
import { buildReceiverMeaningAssessment } from './receiverContract';
import { parseLocalClauseIr, getClauseVisualFingerprint } from './clauseIr';

const mother = { id: 'mum', label: '妈妈', image: '/symbols/mulberry/mum.svg' };
const father = { id: 'dad', label: '爸爸', image: '/symbols/mulberry/dad.svg' };
const water = {
  id: 'water',
  label: '水',
  image: '/symbols/mulberry/water.svg'
};
const give = {
  id: 'give',
  label: '递给',
  image: '/symbols/mulberry/give_,_to.svg'
};
const separator = { id: 'or', label: '还是', textOnly: true };
const oldFlag = process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
beforeEach(() => {
  process.env.REACT_APP_CARE_PICTURE_CANDIDATES = 'true';
});
afterEach(() => {
  if (oldFlag === undefined)
    delete process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  else process.env.REACT_APP_CARE_PICTURE_CANDIDATES = oldFlag;
});
const rows = (sender = mother, recipient = father, action = give) =>
  [
    sender,
    { id: 'ba', label: '把', image: '/ba.svg' },
    water,
    action,
    recipient
  ].map(card => ({ id: card.id, token: card.label, tile: { tile: card } }));

test('water directions preserve cards and reverse the clause participants', () => {
  const review = getWaterTransferReview([mother, father, water]);
  expect(review.prompt.output[0]).toBe(water);
  expect(review.directions.map(c => [c.output[0], c.output[3]])).toEqual([
    [mother, father],
    [father, mother]
  ]);
  const clauses = review.directions.map(c =>
    parseLocalClauseIr(c.sentence, c.output)
  );
  expect(
    clauses.map(ir => [
      ir.clauses[0].agent.label,
      ir.clauses[0].recipient.label
    ])
  ).toEqual([['妈妈', '爸爸'], ['爸爸', '妈妈']]);
  expect(getClauseVisualFingerprint(clauses[0])).not.toBe(
    getClauseVisualFingerprint(clauses[1])
  );
  expect(assessTransferVisualDistinction(review.directions)).toEqual({
    distinguishable: true,
    requiresConfirmation: false,
    reason: 'distinct-role-direction'
  });
  expect(
    getOrderedExpressionPictureChoices({
      needsPartnerChoice: true,
      outputSnapshot: [mother, father, water],
      candidateSentences: review.directions.map(c => c.sentence)
    })
  ).toEqual(review.directions);
});

test('receiver choices retain both original picture sequences', () => {
  const output = [
    mother,
    water,
    give,
    father,
    separator,
    father,
    water,
    give,
    mother
  ];
  const options = getReceiverChoiceOptions(
    '妈妈把水递给爸爸，还是爸爸把水递给妈妈？',
    output
  );
  expect(options.map(x => x.id)).toEqual([
    'water-mum-to-dad',
    'water-dad-to-mum'
  ]);
  expect(options.map(x => x.pictures)).toEqual([
    [mother.image, water.image, give.image, father.image],
    [father.image, water.image, give.image, mother.image]
  ]);
});

test('missing or identical images require confirmation', () => {
  expect(
    getWaterTransferReview([mother, father, { ...water, image: mother.image }])
  ).toBeNull();
  expect(
    getWaterTransferReview([mother, father, { ...water, image: ' ' }])
  ).toBeNull();
  expect(
    getWaterTransferReview([mother, { ...father, image: mother.image }, water])
  ).toBeNull();
  expect(
    getWaterTransferReview([mother, { ...father, image: '' }, water])
  ).toBeNull();
  const choices = getWaterTransferReview([mother, father, water]).directions;
  for (const altered of [
    [choices[0], choices[0]],
    choices.map(c => ({
      ...c,
      output: c.output.map(x =>
        x.label === '爸爸' ? { ...x, image: mother.image } : x
      )
    })),
    choices.map(c => ({
      ...c,
      output: c.output.map(x => (x.label === '递给' ? { ...x, image: '' } : x))
    }))
  ]) {
    expect(assessTransferVisualDistinction(altered).requiresConfirmation).toBe(
      true
    );
  }
  for (const items of [
    rows(mother, { ...father, image: mother.image }),
    rows(mother, { ...father, image: '' }),
    rows(mother, father, { ...give, image: '' })
  ]) {
    const result = buildReceiverMeaningAssessment('妈妈把水递给爸爸', items);
    expect(result.requiresAssistance).toBe(true);
    expect(result.unresolvedMeaningItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          reason: 'transfer-direction-needs-confirmation'
        })
      ])
    );
  }
  expect(
    buildReceiverMeaningAssessment('爸爸把水递给妈妈', rows(father, mother))
      .unresolvedMeaningItems
  ).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'transfer-direction-needs-confirmation'
      })
    ])
  );
});

test('pending correction is retained as a confirmation gap', () => {
  const items = rows();
  items[2].correctionDecision = { status: 'pending-confirmation' };
  expect(
    buildReceiverMeaningAssessment('妈妈把水递给爸爸', items)
      .unresolvedMeaningItems
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        token: '水',
        reason: 'correction-needs-confirmation'
      })
    ])
  );
});

test('flags shared-image participants after prefixes or quotes without false positives on distinct photos', () => {
  const sameFather = { ...father, image: '/shared-person.svg' };
  const sameMother = { ...mother, image: '/shared-person.svg' };
  const makeItems = tokens =>
    tokens.map(([label, tile], i) => ({
      id: 'tok-' + i,
      token: label,
      tile: {
        tile: tile || { id: 'card-' + i, label, image: '/' + i + '.svg' }
      }
    }));

  const prefixedSame = makeItems([
    ['请', null],
    ['妈妈', sameMother],
    ['把', null],
    ['水', water],
    ['递给', give],
    ['爸爸', sameFather],
    ['。', { id: 'dot', label: '。', image: '', textOnly: true }]
  ]);
  expect(
    buildReceiverMeaningAssessment('请妈妈把水递给爸爸。', prefixedSame)
      .unresolvedMeaningItems
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'transfer-direction-needs-confirmation'
      })
    ])
  );

  const quotedSame = makeItems([
    ['妈妈', sameMother],
    ['说', null],
    ['爸爸', sameFather],
    ['把', null],
    ['水', water],
    ['递给', give],
    ['妈妈', sameMother]
  ]);
  expect(
    buildReceiverMeaningAssessment('妈妈说爸爸把水递给妈妈', quotedSame)
      .unresolvedMeaningItems
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'transfer-direction-needs-confirmation'
      })
    ])
  );

  const prefixedDistinct = makeItems([
    ['请', null],
    ['妈妈', mother],
    ['把', null],
    ['水', water],
    ['递给', give],
    ['爸爸', father],
    ['。', { id: 'dot', label: '。', image: '', textOnly: true }]
  ]);
  expect(
    buildReceiverMeaningAssessment('请妈妈把水递给爸爸。', prefixedDistinct)
      .unresolvedMeaningItems
  ).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'transfer-direction-needs-confirmation'
      })
    ])
  );

  const quotedDistinct = makeItems([
    ['妈妈', mother],
    ['说', null],
    ['爸爸', father],
    ['把', null],
    ['水', water],
    ['递给', give],
    ['妈妈', mother]
  ]);
  expect(
    buildReceiverMeaningAssessment('妈妈说爸爸把水递给妈妈', quotedDistinct)
      .unresolvedMeaningItems
  ).not.toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        reason: 'transfer-direction-needs-confirmation'
      })
    ])
  );
});

test('assessTransferVisualDistinction rejects deleted object/action cards and forged fingerprints', () => {
  const choices = getWaterTransferReview([mother, father, water]).directions;
  const twoCardsOnly = choices.map(c => ({
    ...c,
    output: [c.output[0], c.output[3]]
  }));
  const missingAction = choices.map(c => ({
    ...c,
    output: [c.output[0], c.output[1], c.output[3]]
  }));
  const missingObject = choices.map(c => ({
    ...c,
    output: [c.output[0], c.output[2], c.output[3]]
  }));
  const forgedIdentical = [
    { ...choices[0], fingerprint: 'forged-1' },
    { ...choices[0], fingerprint: 'forged-2' }
  ];
  for (const invalid of [
    twoCardsOnly,
    missingAction,
    missingObject,
    forgedIdentical
  ]) {
    expect(assessTransferVisualDistinction(invalid)).toMatchObject({
      distinguishable: false,
      requiresConfirmation: true
    });
  }
});
