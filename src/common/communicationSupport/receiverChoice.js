import { classifyImageReference } from './imageAvailability';
import { HANDOVER_IMAGE } from './resolvers';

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
const give = HANDOVER_IMAGE;
const me = '/symbols/arasaac/picinterpreter-care/6632.png';
const want = '/symbols/arasaac/picinterpreter-care/37160.png';

// Ask the speaker to point out the recipient. Never turn 佢 into a person's ID.
export const POINTED_RECIPIENT = {
  id: 'pass-water-to-pointed-person',
  label: '递水给指的那个人',
  pictures: [water, give, mulberryPicture('point_,_to'), mulberryPicture('who')]
};
const passToPointedPerson = /^(?:[请請]你?)?(?:把水[递遞][给給]佢|[递遞]水[畀俾给給]佢)$/u;

export function isStandaloneRecipientPrompt(text, originalText) {
  const matches = value =>
    passToPointedPerson.test(
      String(value || '')
        .trim()
        .replace(/[呀啊呢]?[?？。.!！]?$/u, '')
    );
  return matches(text) && (!originalText || matches(originalText));
}

// An omitted drink remains unspecified on both sides. The different answer
// IDs also prevent a stored water-specific response from crossing meanings.
function timeChoice(withWater) {
  const object = withWater ? '水' : '';
  const images = withWater ? [drink, water] : [drink];
  const suffix = withWater ? '' : '-unspecified';
  return {
    prefix: /^(?:(?:你)?(?:想|要))?/u,
    options: [
      [
        'drink-now' + suffix,
        '现在喝' + object,
        new RegExp('^(?:现在|現在|而家|依家)[喝饮飲]' + object + '$', 'u'),
        [now, ...images]
      ],
      [
        'drink-later' + suffix,
        '等一下再喝' + object,
        new RegExp(
          '^(?:等一下|等一阵|等一陣|等阵|等陣)(?:再|先)[喝饮飲]' + object + '$',
          'u'
        ),
        [justWait, ...images]
      ]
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
    ],
    declineBoth: {
      id: 'drink-water-and-tea-neither',
      label: '水和茶都不要',
      declinesBoth: true
    }
  },
  {
    prefix: /^(?:你(?:想|要))?/u,
    options: [
      [
        'use-toilet',
        '上厕所',
        /^(?:去)?上厕所$/u,
        [mulberryPicture('need_toilet')]
      ],
      [
        'return-room',
        '回房间',
        /^回房间$/u,
        [mulberryPicture('return_,_to'), mulberryPicture('room')]
      ]
    ],
    declineBoth: {
      id: 'toilet-room-neither',
      label: '都不是',
      shortLabel: '都不是',
      declinesBoth: true
    }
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
      ],
      [
        POINTED_RECIPIENT.id,
        POINTED_RECIPIENT.label,
        passToPointedPerson,
        POINTED_RECIPIENT.pictures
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
    .split(/\s*[，,]?\s*(?:还是|還是|定[係系]?)\s*[，,]?\s*/u)
    .map(part => part.trim());
  if (parts.length !== 2) return [];
  for (const { prefix, options, declineBoth } of alternatives) {
    const first = parts[0].replace(prefix, '');
    // Share the verb only for the two named beverages, e.g. 飲茶定水.
    // A bare 水定茶 supplies no action, and negation has its own meaning.
    const second =
      /^[喝饮飲][水茶]$/u.test(first) && /^[水茶]$/u.test(parts[1])
        ? first[0] + parts[1]
        : parts[1];
    const pair = [first, second].map(part =>
      options.find(([, , pattern]) => pattern.test(part))
    );
    if (pair[0] && pair[1] && pair[0] !== pair[1]) {
      const answers = pair.map(([id, label, , pictures]) => ({
        id,
        label,
        pictures
      }));
      if (declineBoth) answers.push(declineBoth);
      return answers;
    }
  }
  return [];
}

const hurt = '/symbols/arasaac/i_am_pain.png';
const parents = { 妈妈: mulberryPicture('mum'), 爸爸: mulberryPicture('dad') };

// Only turn a reviewed question into answers when the actual source pictures
// still support it. A missing, substituted or reordered picture keeps the
// existing partner-assisted view available.
function readSnapshotAlternative(text) {
  const hand = /^(左|右)手(?:痛|疼)$/u.exec(text);
  if (hand) {
    const left = hand[1] === '左';
    const pictures = [mulberryPicture(left ? 'left_hand' : 'right_hand'), hurt];
    return {
      family: 'pain',
      id: left ? 'left-hand-pain' : 'right-hand-pain',
      label: text,
      pictures,
      expected: pictures
    };
  }
  const transfer = /^(妈妈|爸爸)把(杯子|水)递给(妈妈|爸爸)$/u.exec(text);
  if (transfer && transfer[1] !== transfer[3]) {
    const pictures = [
      parents[transfer[1]],
      transfer[2] === '杯子' ? mulberryPicture('mug_2') : water,
      give,
      parents[transfer[3]]
    ];
    return {
      family: 'handover',
      id:
        (transfer[2] === '杯子' ? 'cup' : 'water') +
        (transfer[1] === '妈妈' ? '-mum-to-dad' : '-dad-to-mum'),
      label: text,
      words: [transfer[1], transfer[2], '递给', transfer[3]],
      pictures,
      expected: pictures
    };
  }
  return null;
}

const choiceSeparator = /^(?:还是|還是|定[係系]?)$/u;
const visibleImages = items =>
  items
    .filter(item => item && !item.textOnly && item.image)
    .map(item => item.image);
const equalImages = (actual, expected) =>
  actual.length === expected.length &&
  actual.every((image, index) => image === expected[index]);

function getSnapshotPair(input, output) {
  if (!Array.isArray(output) || output.some(item => !item || item.personId))
    return [];
  const text = String(input || '')
    .trim()
    .replace(/[？?。.]$/u, '')
    .replace(/[呀啊呢]$/u, '');
  const parts = text.split(/\s*[，,]?\s*(?:还是|還是|定[係系]?)\s*[，,]?\s*/u);
  const separators = output
    .map((item, index) => (choiceSeparator.test(item.label) ? index : -1))
    .filter(index => index >= 0);
  if (parts.length !== 2 || separators.length !== 1) return [];
  const pair = parts.map(readSnapshotAlternative);
  if (
    pair.some(option => !option) ||
    pair[0].id === pair[1].id ||
    pair[0].family !== pair[1].family
  )
    return [];
  const sides = [
    output.slice(0, separators[0]),
    output.slice(separators[0] + 1)
  ];
  if (pair[0].family === 'handover') {
    // Keep the exact approved local cards, including repeated custom board
    // images. Both alternatives must identify each word with the same tile.
    const identities = new Map();
    for (const [i, option] of pair.entries()) {
      const cards = sides[i].filter(item => !item.textOnly && item.image);
      if (cards.length !== option.words.length) return [];
      for (const [index, card] of cards.entries()) {
        const word = option.words[index];
        if (
          card.label !== word ||
          !card.id ||
          (card.image !== option.expected[index] &&
            // Confirmed older snapshots retain their original action.
            !(word === '递给' && card.image === mulberryPicture('give_,_to')) &&
            classifyImageReference(card.image) !== 'embedded')
        )
          return [];
        const previous = identities.get(word);
        if (
          previous &&
          (card.image !== previous.image || card.id !== previous.id)
        )
          return [];
        identities.set(word, card);
      }
      option.pictures = cards.map(card => card.image);
    }
    if (
      new Set([...identities.values()].map(item => item.image)).size !==
      identities.size
    )
      return [];
  }
  if (
    !pair.every((option, i) => {
      const images = visibleImages(sides[i]);
      return (
        equalImages(images, option.expected) ||
        equalImages(images, option.pictures)
      );
    })
  )
    return [];
  return pair.map(({ id, label, pictures }) => ({ id, label, pictures }));
}

export function getReceiverChoiceOptions(inputText, output, originalInputText) {
  function readOptions(text) {
    const pair = getReviewedPair(text);
    if (pair.length) return pair;
    const pain = getPainChoiceOptions(text, output);
    if (pain.length) return pain;
    return getSnapshotPair(text, output);
  }
  const options = readOptions(inputText);
  if (options.length && originalInputText) {
    const original = readOptions(originalInputText);
    if (
      original.length !== options.length ||
      original.some((option, index) => option.id !== options[index].id)
    )
      return [];
  }
  return options;
}

const sideName = { left: '左手', right: '右手' };
const handQuestion = /^(左|右)手(不?)[痛疼]\s*(?:还是|還是)\s*(左|右)手(不?)[痛疼][？?。.]?$/u;
const noPainImage = mulberryPicture('no');

// These clauses can both be true. Offer independent answers only after checking
// each clause's hand, action, polarity and original wording against its snapshot.
export function getSplitHandQuestions(inputText, output, originalInputText) {
  const match = handQuestion.exec(String(inputText || '').trim());
  if (
    !match ||
    match[1] === match[3] ||
    !(match[2] || match[4]) ||
    !Array.isArray(output) ||
    output.some(card => !card || card.personId)
  )
    return [];
  if (originalInputText) {
    const original = handQuestion.exec(String(originalInputText).trim());
    if (
      !original ||
      !match.slice(1).every((part, i) => original[i + 1] === part)
    )
      return [];
  }
  const separator = output.filter(card => choiceSeparator.test(card.label));
  if (separator.length !== 1) return [];
  const splitAt = output.indexOf(separator[0]);
  const halves = [output.slice(0, splitAt), output.slice(splitAt + 1)];
  const questions = [];
  for (let i = 0; i < 2; i++) {
    const side = match[1 + 2 * i] === '左' ? 'left' : 'right';
    const hand = mulberryPicture(side + '_hand');
    const pain = [hand, hurt],
      noPain = [hand, noPainImage, hurt];
    const negated = Boolean(match[2 + 2 * i]);
    if (!equalImages(visibleImages(halves[i]), negated ? noPain : pain))
      return [];
    questions.push({
      side,
      label: sideName[side],
      options: [
        { id: 'pain', label: sideName[side] + '痛', pictures: pain },
        { id: 'no-pain', label: sideName[side] + '不痛', pictures: noPain }
      ]
    });
  }
  return questions;
}

const handAnswerId = /^hands\/(pain|no-pain|unsure|open)\/(pain|no-pain|unsure|open)$/u;
export function readHandAnswers(id) {
  const match = handAnswerId.exec(id || '');
  if (!match || (match[1] === 'open' && match[2] === 'open')) return null;
  return { left: match[1], right: match[2] };
}

export function withHandAnswer(savedId, side, answer) {
  if (
    !['left', 'right'].includes(side) ||
    !['pain', 'no-pain', 'unsure'].includes(answer)
  )
    return null;
  const previous = readHandAnswers(savedId);
  if (savedId && !previous) return null;
  const answers = { left: 'open', right: 'open', ...previous, [side]: answer };
  return 'hands/' + answers.left + '/' + answers.right;
}

export function isReceiverChoiceResponse(
  inputText,
  output,
  responseId,
  originalInputText
) {
  if (readHandAnswers(responseId))
    return (
      getSplitHandQuestions(inputText, output, originalInputText).length === 2
    );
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
