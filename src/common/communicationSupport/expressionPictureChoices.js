import { isPrivatePerson } from './personalPeople';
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
const receive = picture(
  'receive',
  '递给',
  '/symbols/cboard/hand_over_right.svg'
);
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
  const choices = getExpressionPictureChoices(state.outputSnapshot);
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
