import { drinkChoice, handQuestion, receiverQuestionKind } from './receiverSource';

const mulberry = name => '/symbols/mulberry/' + name + '.svg';
const unclear = { id: 'unsure', label: '不确定', pictures: [mulberry('confused_lady')] };
const beverage = {
  水: { id: 'water', label: '水', pictures: [mulberry('water')] },
  茶: { id: 'tea', label: '茶', pictures: [mulberry('tea')] }
};
const toilet = mulberry('toilet_,_go_to_the');
const pain = '/symbols/tuyujia/pain-general.svg';
const legacyPain = '/symbols/arasaac/i_am_pain.png';

export function getReceiverChoiceGroups(inputText, output = []) {
  const kind = receiverQuestionKind(inputText);
  if (output.some(item => item?.personId)) return [];
  const pictures = output.filter(item => item && !item.textOnly).map(item => item.image);
  if (kind === 'drink') {
    const [, first, second] = drinkChoice.exec(inputText.trim());
    const pair = [beverage[first], beverage[second]];
    const actual = pictures.filter(image => pair.some(option => option.pictures[0] === image));
    if (actual.length !== 2 || actual.some((image, index) => image !== pair[index].pictures[0]))
      return [];
    return [{ id: 'drink', label: '选饮品', options: [
      ...pair, { id: 'neither', label: '两样都不要', pictures: pair.flatMap(option => option.pictures), crossed: true }, unclear
    ] }];
  }
  if (kind === 'toilet' && pictures.filter(image => image === toilet).length === 1) {
    return [{ id: 'toilet', label: '去不去厕所', options: [
      { id: 'go', label: '去厕所', pictures: [toilet] },
      { id: 'stay', label: '不去厕所', pictures: [toilet], crossed: true }, unclear
    ] }];
  }
  if (kind === 'hands') {
    const [, first, leftNegation, second, rightNegation] = handQuestion.exec(inputText.trim());
    const negative = mulberry('no');
    const activePain = pictures.includes(pain) ? pain : legacyPain;
    const hands = [first, second].map((side, index) => {
      const id = side === '左' ? 'left' : 'right';
      const image = mulberry(id + '_hand');
      const negated = Boolean(index === 0 ? leftNegation : rightNegation);
      return { id, image, side, expected: [image, ...(negated ? [negative] : []), activePain] };
    });
    const expected = hands.flatMap(hand => hand.expected);
    if (pictures.length !== expected.length || pictures.some((image, index) => image !== expected[index])) return [];
    return hands.map(({ id, image, side }) => ({ id, label: side + '手', options: [
      { id: 'pain', label: side + '手痛', pictures: [image, activePain] },
      { id: 'no-pain', label: side + '手不痛', pictures: [image, activePain], crossed: true },
      unclear
    ] }));
  }
  return [];
}

export function normalizeReceiverAnswer(value, groups) {
  if (!value || !groups.length) return null;
  if (value.rejected === true) return { rejected: true, answers: {} };
  const answers = {};
  groups.forEach(group => {
    const selected = value.answers?.[group.id];
    if (group.options.some(option => option.id === selected)) answers[group.id] = selected;
  });
  return { rejected: false, answers };
}
