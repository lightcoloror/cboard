// An explicit pair with two verified packaged pictures. Never infer a choice
// from the order, punctuation, a single matched picture, or an unrelated card.
const painWord = /^(?:[头頭][痛疼]|牙[痛疼])$/u;
const painQuestion = /^(?:你哪里不舒服[，,]\s*)?是?\s*([头頭][痛疼]|牙[痛疼])\s*还是\s*([头頭][痛疼]|牙[痛疼])\s*[?？]?$/u;
const headache = {
  id: 'rkn2EAqpQ5tW',
  image: '/symbols/mulberry/headache.svg'
};
const toothache = {
  id: 'Sk024C9aXctb',
  image: '/symbols/mulberry/toothache.svg'
};
const pictureFor = word => (word.startsWith('牙') ? toothache : headache);

function getPainChoiceOptions(inputText, output) {
  const match = painQuestion.exec(String(inputText || '').trim());
  if (!match || !Array.isArray(output)) return [];
  const options = match
    .slice(1)
    .map(label => ({ ...pictureFor(label), label }));
  if (options[0].id === options[1].id) return [];
  const hasVerifiedPictures = options.every(
    option =>
      output.filter(
        item =>
          item &&
          !item.textOnly &&
          item.id === option.id &&
          item.image === option.image &&
          painWord.test(item.label) &&
          pictureFor(item.label).id === option.id
      ).length === 1
  );
  return hasVerifiedPictures ? options : [];
}

const mulberryPicture = name => '/symbols/mulberry/' + name + '.svg';
const drink = mulberryPicture('drink_,_to');
const water = mulberryPicture('water');
const justWait = mulberryPicture('wait_,_to');
const now = mulberryPicture('now');
const tea = mulberryPicture('tea');
const give = mulberryPicture('give_,_to');
const me = '/symbols/arasaac/picinterpreter-care/6632.png';
const want = '/symbols/arasaac/picinterpreter-care/37160.png';

// An omitted drink remains unspecified on both sides. The different answer
// IDs also prevent a stored water-specific response from crossing meanings.
function timeChoice(withWater) {
  const object = withWater ? '水' : '';
  const images = withWater ? [drink, water] : [drink];
  const suffix = withWater ? '' : '-unspecified';
  return {
    prefix: /^(?:(?:你)?(?:想|要))?/u,
    options: [
      ['drink-now' + suffix, '现在喝' + object,
        new RegExp('^(?:现在|現在|而家|依家)[喝饮飲]' + object + '$', 'u'),
        [now, ...images]],
      ['drink-later' + suffix, '等一下再喝' + object,
        new RegExp('^(?:等一下|等一阵|等一陣|等阵|等陣)(?:再|先)[喝饮飲]' + object + '$', 'u'),
        [justWait, ...images]]
    ]
  };
}

// Each entry is a whole, reviewed option. No fuzzy recovery of a negation,
// time or participant from a partial transcription.
const alternatives = [
  {
    prefix: /^(?:(?:你)?(?:想|要))?/u,
    options: [
      ['drink-water', '喝水', /^(?:喝|饮|飲)水$/u, [drink, water]],
      ['drink-tea', '喝茶', /^(?:喝|饮|飲)茶$/u, [drink, tea]]
    ]
  },
  timeChoice(true),
  timeChoice(false),
  {
    prefix: /^/u,
    options: [
      [
        'want-water',
        '我想喝水',
        /^我想(?:喝|饮|飲)水$/u,
        [me, want, drink, water]
      ],
      [
        'pass-water-to-me',
        '请把水递给我',
        /^(?:[请請](?:把水[递遞][给給]我|你?[递遞]水[畀俾给給]我))$/u,
        [water, give, me]
      ]
    ]
  }
];

export const PICTURE_CHOICE_OTHER_RESPONSES = Object.freeze([
  Object.freeze({
    id: 'picture-choice-neither',
    label: '都不对',
    action: 'clear'
  }),
  Object.freeze({
    id: 'picture-choice-unsure',
    label: '我不确定',
    action: 'not-understood'
  })
]);

function getReviewedPair(inputText) {
  const parts = String(inputText || '')
    .trim()
    .replace(/[？?。.！!]$/u, '')
    .replace(/[呀啊呢]$/u, '')
    .split(/\s*[，,]?\s*(?:还是|還是|定[係系]?)\s*/u)
    .map(part => part.trim());
  if (parts.length !== 2) return [];
  for (const { prefix, options } of alternatives) {
    const first = parts[0].replace(prefix, '');
    // Share the verb only for the two named beverages, e.g. 飲茶定水.
    // A bare 水定茶 supplies no action, and negation has its own meaning.
    const second = /^[喝饮飲][水茶]$/u.test(first) && /^[水茶]$/u.test(parts[1])
      ? first[0] + parts[1]
      : parts[1];
    const pair = [first, second].map(part =>
      options.find(([, , pattern]) => pattern.test(part))
    );
    if (pair[0] && pair[1] && pair[0] !== pair[1]) {
      return pair.map(([id, label, , pictures]) => ({ id, label, pictures }));
    }
  }
  return [];
}

export function getReceiverChoiceOptions(inputText, output, originalInputText) {
  function readOptions(text) {
    const pair = getReviewedPair(text);
    return pair.length ? pair : getPainChoiceOptions(text, output);
  }
  const options = readOptions(inputText);
  if (options.length && originalInputText) {
    const original = readOptions(originalInputText);
    if (original.length !== options.length ||
        original.some((option, index) => option.id !== options[index].id)) return [];
  }
  return options;
}

export function isReceiverChoiceResponse(
  inputText,
  output,
  responseId,
  originalInputText
) {
  const options = getReceiverChoiceOptions(
    inputText,
    output,
    originalInputText
  );
  return Boolean(
    options.length &&
      [...options, ...PICTURE_CHOICE_OTHER_RESPONSES].some(
        option => option.id === responseId
      )
  );
}
