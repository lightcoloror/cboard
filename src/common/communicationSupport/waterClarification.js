import { isPrivatePerson } from './personalPeople';

const card = (id, label, image) => ({
  id: `water-clarification-${id}`,
  label,
  vocalization: label,
  image
});
const speaker = card(
  'i',
  '我',
  '/symbols/arasaac/picinterpreter-care/6632.png'
);
const want = card(
  'want',
  '要',
  '/symbols/arasaac/picinterpreter-care/37160.png'
);
const drink = card('drink', '喝', '/symbols/mulberry/drink_,_to.svg');
const water = card('water', '水', '/symbols/mulberry/water.svg');
const no = card('no', '不', '/symbols/mulberry/no.svg');
const spill = card('spill', '洒了', '/symbols/mulberry/spill_,_to.svg');
const cold = card('cold', '冷水', '/symbols/cboard/cold_water.svg');
const hot = card('hot', '热水', '/symbols/cboard/hot_water.svg');

const choices = [
  { meaning: '水洒了', sentence: '水洒了。', output: [water, spill] },
  {
    meaning: '不想喝水',
    sentence: '我不想喝水。',
    output: [speaker, no, drink, water]
  },
  {
    meaning: '你要冷水',
    sentence: '我要冷水。',
    output: [speaker, want, cold]
  },
  {
    meaning: '想喝热水',
    sentence: '我想喝热水。',
    output: [speaker, drink, hot]
  }
];

export function waterClarificationDenials(sentences = []) {
  const normalized = new Set(
    sentences.map(sentence =>
      String(sentence)
        .trim()
        .replace(/[。！？.!?]$/u, '')
    )
  );
  return choices
    .filter(choice => normalized.has(choice.sentence.slice(0, -1)))
    .map(choice => choice.meaning);
}

// Use the reviewed public meanings from the already accepted water contrast.
// Keep the actual selected pictures, raw context and personal aliases on-device.
export function buildWaterClarificationRequest(
  output,
  rejected = [],
  previousQuestions = []
) {
  if (
    output?.length !== 2 ||
    output[0]?.label !== '我' ||
    output[1]?.label !== '水' ||
    output.some(item => isPrivatePerson(item) || item.personId || item.textOnly)
  )
    return null;
  const meaningOptions = choices
    .map(choice => choice.meaning)
    .filter(meaning => !rejected.includes(meaning));
  if (
    meaningOptions.length < 2 ||
    (meaningOptions.length === 2 &&
      previousQuestions.includes(
        meaningOptions
          .slice()
          .sort()
          .join('|')
      ))
  )
    return null;
  return {
    pictogramLabels: ['我', '水'],
    candidateMode: 'compose-question',
    meaningOptions,
    context: { recentSentences: [], candidateFeedback: [] }
  };
}

export function readWaterClarification(
  response,
  request,
  previousQuestions = []
) {
  const indexes = response?.composedMeaningIndexes;
  if (
    response?.isOfflineFallback !== false ||
    !Array.isArray(indexes) ||
    indexes.length < 2 ||
    indexes.length > 3 ||
    new Set(indexes).size !== indexes.length ||
    indexes.some(
      index =>
        !Number.isInteger(index) ||
        index < 1 ||
        index > request.meaningOptions.length
    )
  )
    return null;
  const meanings = indexes.map(index => request.meaningOptions[index - 1]);
  const question = `${meanings.join('，还是')}？`;
  const signature = meanings
    .slice()
    .sort()
    .join('|');
  if (
    response.candidates?.[0] !== question ||
    previousQuestions.includes(signature)
  )
    return null;
  const options = meanings.map(meaning =>
    choices.find(choice => choice.meaning === meaning)
  );
  return options.every(Boolean) ? { question, signature, options } : null;
}
