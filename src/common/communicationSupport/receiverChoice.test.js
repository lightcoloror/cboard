import {
  getReceiverChoiceOptions,
  isReceiverChoiceResponse
} from './receiverChoice';

const head = {
  id: 'rkn2EAqpQ5tW',
  label: '头疼',
  image: '/symbols/mulberry/headache.svg'
};
const tooth = {
  id: 'Sk024C9aXctb',
  label: '牙痛',
  image: '/symbols/mulberry/toothache.svg'
};

test('keeps two verified options in the speaker’s order', () => {
  expect(
    getReceiverChoiceOptions('你哪里不舒服，是头痛还是牙痛？', [head, tooth])
  ).toEqual([{ ...head, label: '头痛' }, tooth]);
  expect(getReceiverChoiceOptions('牙痛还是头疼？', [head, tooth])).toEqual([
    tooth,
    head
  ]);
});

test.each([
  '头痛和牙痛',
  '不确定是头痛还是牙痛',
  '是头痛还是牙痛。还不确定。',
  '头痛还是头疼？'
])('does not offer an unrelated or unconfirmed choice in %s', text => {
  expect(getReceiverChoiceOptions(text, [head, tooth])).toEqual([]);
});

test('does not offer a single, duplicate or substituted picture', () => {
  for (const pictures of [
    [head],
    [head, head, tooth],
    [head, { ...tooth, image: head.image }]
  ]) {
    expect(getReceiverChoiceOptions('头痛还是牙痛？', pictures)).toEqual([]);
  }
});

test.each([
  ['你想喝水还是喝茶？', ['drink-water', 'drink-tea']],
  ['想飲茶定係飲水？', ['drink-tea', 'drink-water']],
  ['现在喝水还是等一下再喝水？', ['drink-now', 'drink-later']],
  ['等陣再飲水定係而家飲水？', ['drink-later', 'drink-now']],
  ['我想喝水还是请把水递给我？', ['want-water', 'pass-water-to-me']],
  ['請遞水畀我定係我想飲水？', ['pass-water-to-me', 'want-water']]
])('keeps the reviewed options and source order for %s', (question, ids) => {
  const options = getReceiverChoiceOptions(question, []);
  expect(options.map(option => option.id)).toEqual(ids);
  expect(options.every(option => option.pictures.length >= 2)).toBe(true);
  expect(options[0].pictures).not.toEqual(options[1].pictures);
});

test.each([
  '我不想喝水还是喝茶？',
  '你想喝水还要喝茶',
  '喝水还是喝水？',
  '我想喝水还是请把水递给你？',
  '现在喝水还是不用喝水？',
  '喝水还是喝茶还是喝咖啡？'
])('does not guess a question from %s', question => {
  expect(getReceiverChoiceOptions(question, [])).toEqual([]);
});

test('checks the original source order and verifies a non-affirmative response', () => {
  const question = '现在喝水还是等一下再喝水？';
  expect(
    isReceiverChoiceResponse(
      question,
      [],
      'picture-choice-unsure',
      '而家飲水定係等陣再飲水？'
    )
  ).toBe(true);
  expect(
    isReceiverChoiceResponse(
      question,
      [],
      'picture-choice-neither',
      '而家飲水定係唔飲水？'
    )
  ).toBe(false);
  expect(
    isReceiverChoiceResponse(
      question,
      [],
      'picture-choice-unsure',
      '等陣再飲水定係而家飲水？'
    )
  ).toBe(false);
  expect(isReceiverChoiceResponse(question, [], 'drink-tea')).toBe(false);
  expect(isReceiverChoiceResponse(question, [], 'understood')).toBe(false);
  expect(
    isReceiverChoiceResponse('现在喝水', [], 'picture-choice-neither')
  ).toBe(false);
});

const colloquialQuestions = [
  [
    "你想飲水定茶呀？",
    [
      "drink-water",
      "drink-tea"
    ]
  ],
  [
    "飲茶定水？",
    [
      "drink-tea",
      "drink-water"
    ]
  ],
  [
    "而家饮，定等阵先饮？",
    [
      "drink-now-unspecified",
      "drink-later-unspecified"
    ]
  ],
  [
    "等陣先飲定而家飲呀？",
    [
      "drink-later-unspecified",
      "drink-now-unspecified"
    ]
  ],
  [
    "而家飲水定等陣先飲水？",
    [
      "drink-now",
      "drink-later"
    ]
  ],
  [
    "我想飲水，定請你遞水畀我？",
    [
      "want-water",
      "pass-water-to-me"
    ]
  ],
  [
    "請你遞水畀我定我想飲水呢？",
    [
      "pass-water-to-me",
      "want-water"
    ]
  ],
  [
    "你唔想飲水定茶呀？",
    []
  ],
  [
    "我想飲水定請你遞水畀佢？",
    []
  ],
  [
    "而家飲定等陣先食？",
    []
  ],
  [
    "而家飲兩杯定等陣先飲？",
    []
  ],
  [
    "水定茶？",
    []
  ],
  [
    "飲茶定水定奶？",
    []
  ],
  [
    "我决定饮水。",
    []
  ],
  [
    "而家飲藥定等陣先飲？",
    []
  ],
  [
    "你想自己飲，定要我遞畀你？",
    []
  ]
];
test.each(colloquialQuestions)('preserves the spoken alternatives in %s', (question, ids) => {
  expect(getReceiverChoiceOptions(question, []).map(option => option.id)).toEqual(ids);
});

test('an unspecified drink cannot acquire a water image or inherit a water-specific answer', () => {
  const text = '而家饮，定等阵先饮？';
  const options = getReceiverChoiceOptions(text, []);
  expect(options.map(option => option.pictures)).toEqual([
    ['/symbols/mulberry/now.svg', '/symbols/mulberry/drink_,_to.svg'],
    ['/symbols/mulberry/wait_,_to.svg', '/symbols/mulberry/drink_,_to.svg']
  ]);
  expect(isReceiverChoiceResponse(text, [], 'drink-now')).toBe(false);
});

test('the original pain question must agree with both verified pictures and their order', () => {
  expect(getReceiverChoiceOptions('头痛还是牙痛？', [head, tooth], '不是头痛还是牙痛？')).toEqual([]);
  expect(getReceiverChoiceOptions('头痛还是牙痛？', [head, tooth], '牙痛还是头痛？')).toEqual([]);
});

test.each([
  ['你想飲水定茶呀。', ['drink-water', 'drink-tea']],
  ['而家饮，定等阵先饮。', ['drink-now-unspecified', 'drink-later-unspecified']],
  ['我想飲水，定請你遞水畀佢。', []],
  ['你想飲水。飲茶呀。', []]
])('respects explicit alternatives regardless of ASR sentence punctuation: %s', (text, ids) => {
  expect(getReceiverChoiceOptions(text, []).map(option => option.id)).toEqual(ids);
});
