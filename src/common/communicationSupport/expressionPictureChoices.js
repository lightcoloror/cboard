import { isPrivatePerson } from './personalPeople';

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

export function getExpressionPictureChoices(output = []) {
  if (
    process.env.REACT_APP_CARE_PICTURE_CANDIDATES !== 'true' ||
    output.length !== 2 ||
    output.some(
      item =>
        !item?.image || item.personId || item.textOnly || isPrivatePerson(item)
    )
  )
    return [];
  const [a, b] = output;
  if (a.label === '我' && b.label === '水')
    return [
      { sentence: '我想喝水。', output: [a, drink, b] },
      { sentence: '请把水递给我。', output: [b, receive, a] }
    ];
  if (a.label === '勺子' && ['哪里', '在哪里'].includes(b.label))
    return [
      { sentence: '我的勺子在哪里？', output: [a, where] },
      { sentence: '我找不到勺子。', output: [a, nowhere] }
    ];
  return [];
}
