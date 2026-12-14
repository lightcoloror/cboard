import { isPrivatePerson } from './personalPeople';
import { HANDOVER_IMAGE } from './resolvers';
import {
  getClauseVisualFingerprint,
  parseLocalClauseIr,
  validateClauseIr
} from './clauseIr';

const picture = (id, label, image) => ({
  id: 'expression-choice-' + id,
  label,
  image
});
const drink = picture('drink', '喝', '/symbols/mulberry/drink_,_to.svg');
const receive = picture('receive', '递给', HANDOVER_IMAGE);
const nowhere = picture(
  'not-found',
  '找不到',
  '/symbols/cboard/cannot_find.svg'
);
const where = picture('where', '在哪里', '/symbols/mulberry/where.svg');
const coldDrink = picture(
  'cold-drink',
  '冷水',
  '/symbols/mulberry/cold_drink.svg'
);
const hotDrink = picture(
  'hot-drink',
  '热水',
  '/symbols/mulberry/hot_drink_2.svg'
);
const refuse = picture('refuse', '不想', '/symbols/mulberry/no.svg');
const pickUp = picture('pick-up', '拿', '/symbols/mulberry/pick_up_,_to.svg');
const call = picture(
  'call',
  '打电话',
  '/symbols/mulberry/telephone_mobile_,_to.svg'
);

function annotateChoices(contrastAxis, rawChoices) {
  const enriched = rawChoices
    .map(choice => {
      const ir = parseLocalClauseIr(choice.sentence, choice.output);
      const valid = validateClauseIr(choice.sentence, ir).ok;
      return valid
        ? {
            ...choice,
            contrastAxis,
            clauseIr: ir,
            fingerprint: getClauseVisualFingerprint(ir)
          }
        : null;
    })
    .filter(Boolean);

  if (
    enriched.length !== rawChoices.length ||
    enriched.some(choice => !choice.fingerprint) ||
    new Set(enriched.map(choice => choice.fingerprint)).size !== enriched.length
  ) {
    return [];
  }
  return enriched;
}

// The two people and the cup establish possible participants, not an action.
// Directions become selectable only after the speaker points to the action.
export function getCupTransferReview(output = []) {
  if (
    process.env.REACT_APP_CARE_PICTURE_CANDIDATES !== 'true' ||
    output.length !== 3 ||
    output.some(
      item =>
        !item?.image || item.textOnly || item.personId || isPrivatePerson(item)
    )
  )
    return null;
  const mother = output.find(item => item.label === '妈妈');
  const father = output.find(item => item.label === '爸爸');
  const cup = output.find(item => item.label === '杯子');
  if (!mother || !father || !cup || mother.image === father.image) return null;
  const directions = annotateChoices('cup_handover_direction', [
    {
      sentence: '妈妈把杯子递给爸爸。',
      output: [mother, cup, receive, father]
    },
    { sentence: '爸爸把杯子递给妈妈。', output: [father, cup, receive, mother] }
  ]);
  return assessTransferVisualDistinction(directions).distinguishable
    ? {
        prompt: { sentence: '想表示「递给」吗？', output: [cup, receive] },
        directions
      }
    : null;
}

export function getWaterTransferReview(output = []) {
  if (
    process.env.REACT_APP_CARE_PICTURE_CANDIDATES !== 'true' ||
    !Array.isArray(output) ||
    output.length !== 3 ||
    output.some(
      item =>
        !item?.image || item.textOnly || item.personId || isPrivatePerson(item)
    )
  )
    return null;
  const mother = output.find(item => item.label === '妈妈');
  const father = output.find(item => item.label === '爸爸');
  const water = output.find(item => item.label === '水');
  if (!mother || !father || !water || mother.image === father.image)
    return null;
  const directions = annotateChoices('water_handover_direction', [
    {
      sentence: '妈妈把水递给爸爸。',
      output: [mother, water, receive, father]
    },
    { sentence: '爸爸把水递给妈妈。', output: [father, water, receive, mother] }
  ]);
  return assessTransferVisualDistinction(directions).distinguishable
    ? {
        prompt: { sentence: '想表示「递给」吗？', output: [water, receive] },
        directions
      }
    : null;
}

export function assessTransferVisualDistinction(choices = []) {
  const fail = reason => ({
    distinguishable: false,
    requiresConfirmation: true,
    reason
  });
  if (!Array.isArray(choices) || choices.length !== 2) {
    return fail('two-choices-required');
  }
  const evaluated = [];
  for (const choice of choices) {
    const output = choice && choice.output;
    if (
      !choice ||
      !choice.sentence ||
      !Array.isArray(output) ||
      output.some(
        item => !item || item.textOnly || !String(item.image || '').trim()
      )
    ) {
      return fail('missing-picture');
    }
    if (output.length !== 4) {
      return fail('incomplete-transfer-sequence');
    }
    const ir = parseLocalClauseIr(choice.sentence, output);
    const valid = validateClauseIr(choice.sentence, ir);
    const clause = ir && ir.clauses && ir.clauses[0];
    const fingerprint = valid.ok ? getClauseVisualFingerprint(ir) : '';
    if (
      !valid.ok ||
      ir.clauses.length !== 1 ||
      !clause ||
      !clause.agent ||
      !clause.recipient ||
      clause.action?.lemma !== '递给' ||
      clause.polarity !== 'affirmed' ||
      !clause.object?.lemma ||
      !fingerprint
    ) {
      return fail('invalid-transfer-clause');
    }
    if (
      output[0].label !== clause.agent.label ||
      output[output.length - 1].label !== clause.recipient.label
    ) {
      return fail('unrecognized-roles');
    }
    const [, objectCard, actionCard] = output;
    const sender = String(output[0].image).trim();
    const recipient = String(output[output.length - 1].image).trim();
    if (sender === recipient) return fail('same-role-image');
    if (
      objectCard.label !== clause.object.lemma ||
      !['递给', '给'].includes(actionCard.label) ||
      new Set(output.map(item => String(item.image).trim())).size !==
        output.length
    ) {
      return fail('missing-transfer-object-or-action');
    }
    evaluated.push({
      sender,
      recipient,
      fingerprint,
      object: objectCard,
      action: actionCard,
      from: clause.agent.localRef,
      to: clause.recipient.localRef
    });
  }
  if (evaluated[0].fingerprint === evaluated[1].fingerprint) {
    return fail('same-or-missing-fingerprint');
  }
  if (
    evaluated[0].from !== evaluated[1].to ||
    evaluated[0].to !== evaluated[1].from ||
    evaluated[0].object.label !== evaluated[1].object.label ||
    evaluated[0].object.image !== evaluated[1].object.image ||
    evaluated[0].action.image !== evaluated[1].action.image ||
    evaluated[0].sender !== evaluated[1].recipient ||
    evaluated[0].recipient !== evaluated[1].sender
  ) {
    return fail('roles-not-reversed');
  }
  return {
    distinguishable: true,
    requiresConfirmation: false,
    reason: 'distinct-role-direction'
  };
}

export function getExpressionPictureChoices(output = [], context = {}) {
  if (
    process.env.REACT_APP_CARE_PICTURE_CANDIDATES !== 'true' ||
    (output.length !== 2 && output.length !== 3) ||
    output.some(
      item =>
        !item?.image || item.personId || item.textOnly || isPrivatePerson(item)
    )
  ) {
    return [];
  }

  const rejectedAxes = new Set(
    Array.isArray(context && context.rejectedAxes) ? context.rejectedAxes : []
  );
  const [first, second] = output;

  if (output.length === 3) {
    // Only reorder a reviewed expression with exactly one speaker, action
    // and object. Keep the original selection for edit, refusal and undo.
    const reordered = ['我', '喝', '水'].map(label =>
      output.find(item => item.label === label)
    );
    if (
      reordered.every(Boolean) &&
      reordered.some((item, index) => item !== output[index]) &&
      !rejectedAxes.has('drink_order_review')
    )
      return annotateChoices('drink_order_review', [
        { sentence: '我喝水。', output: reordered }
      ]);
    return [];
  }

  const [a, b] =
    second.label === '我' ||
    (second.label === '勺子' && ['哪里', '在哪里'].includes(first.label))
      ? [second, first]
      : [first, second];

  if (
    a.label === '我' &&
    b.label === '手机' &&
    !rejectedAxes.has('pick_up_vs_call')
  ) {
    return annotateChoices('pick_up_vs_call', [
      { sentence: '我想拿手机。', output: [a, pickUp, b] },
      { sentence: '我想打电话。', output: [a, call, b] }
    ]);
  }

  if (a.label === '我' && b.label === '水') {
    if (!rejectedAxes.has('drink_vs_handover')) {
      return annotateChoices('drink_vs_handover', [
        { sentence: '我想喝水。', output: [a, drink, b] },
        { sentence: '请把水递给我。', output: [b, receive, a] }
      ]);
    }
    if (!rejectedAxes.has('water_temperature')) {
      return annotateChoices('water_temperature', [
        { sentence: '我要喝冷水。', output: [a, drink, coldDrink] },
        { sentence: '我要喝热水。', output: [a, drink, hotDrink] }
      ]);
    }
    return [];
  }

  if (a.label === '我' && ['药', '药片'].includes(b.label)) {
    if (!rejectedAxes.has('take_vs_refuse')) {
      return annotateChoices('take_vs_refuse', [
        { sentence: '我想吃药。', output: [a, b] },
        { sentence: '我不想吃药。', output: [a, refuse, b] }
      ]);
    }
    return [];
  }

  if (a.label === '勺子' && ['哪里', '在哪里'].includes(b.label)) {
    if (!rejectedAxes.has('where_vs_not_found')) {
      return annotateChoices('where_vs_not_found', [
        { sentence: '我的勺子在哪里？', output: [a, where] },
        { sentence: '我找不到勺子。', output: [a, nowhere] }
      ]);
    }
    return [];
  }

  return [];
}

// Return the same reviewed choices in the order shown to the user. A partial
// match can include text-only alternatives and is not a picture choice group.
export function getOrderedExpressionPictureChoices(state) {
  const review =
    state.candidateSentences.length === 2 && state.needsPartnerChoice
      ? getCupTransferReview(state.outputSnapshot) ||
        getWaterTransferReview(state.outputSnapshot)
      : null;
  const choices = review
    ? review.directions
    : getExpressionPictureChoices(state.outputSnapshot);
  if (!choices.length || choices.length !== state.candidateSentences.length)
    return [];
  const bySentence = new Map(choices.map(choice => [choice.sentence, choice]));
  const ordered = state.candidateSentences.map(sentence =>
    bySentence.get(sentence)
  );
  return ordered.every(Boolean) && new Set(ordered).size === choices.length
    ? ordered
    : [];
}
