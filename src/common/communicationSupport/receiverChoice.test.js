import {
  getReceiverChoiceOptions,
  getSplitHandQuestions,
  readHandAnswers,
  withHandAnswer,
  isStandaloneRecipientPrompt,
  isReceiverChoiceResponse
} from './receiverChoice';

test.each([
  ['上厕所还是回房间？', '上厕所', '回房间'],
  ['去上厕所还是回房间？', '上厕所', '回房间'],
  ['回房间还是上厕所？', '回房间', '上厕所']
])(
  'offers the named activities in source order for %s',
  (text, first, second) => {
    const choices = getReceiverChoiceOptions(text, []);
    expect(choices.map(item => item.label)).toEqual([first, second, '都不是']);
    expect(choices[0].pictures).not.toEqual(choices[1].pictures);
  }
);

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

test('mixed hand polarity offers independent questions only for the original verified hand pictures', () => {
  const left = { label: '左手', image: '/symbols/mulberry/left_hand.svg' };
  const right = { label: '右手', image: '/symbols/mulberry/right_hand.svg' };
  const no = { label: '不', image: '/symbols/mulberry/no.svg' };
  const hurt = { label: '痛', image: '/symbols/arasaac/i_am_pain.png' };
  const or = { label: '还是', textOnly: true };
  const text = '左手不痛还是右手痛？';
  const cards = [left, no, hurt, or, right, hurt];
  expect(getReceiverChoiceOptions(text, cards)).toEqual([]);
  const [a, b] = getSplitHandQuestions(text, cards, text);
  expect(a.options.map(option => option.pictures)).toEqual([
    [left.image, hurt.image],
    [left.image, no.image, hurt.image]
  ]);
  expect(b.options.map(option => option.label)).toEqual(['右手痛', '右手不痛']);
  for (const other of [
    '左手痛还是右手痛？',
    '左手不痛还是左手痛？',
    '左手不痛还是右脚痛？',
    '右手痛还是左手不痛？'
  ])
    expect(getSplitHandQuestions(text, cards, other)).toEqual([]);
  for (const damaged of [
    [left, hurt, or, right, hurt],
    [right, no, hurt, or, left, hurt],
    [left, no, hurt, or, right, { ...hurt, personId: 'fixture' }]
  ])
    expect(getSplitHandQuestions(text, damaged)).toEqual([]);
  expect(
    getSplitHandQuestions('右手痛还是左手不痛？', [
      right,
      hurt,
      or,
      left,
      no,
      hurt
    ]).map(q => q.side)
  ).toEqual(['right', 'left']);
  for (const first of ['pain', 'no-pain', 'unsure']) {
    const partial = withHandAnswer(undefined, 'left', first);
    expect(readHandAnswers(partial)).toEqual({ left: first, right: 'open' });
    for (const second of ['pain', 'no-pain', 'unsure']) {
      const id = withHandAnswer(partial, 'right', second);
      expect(isReceiverChoiceResponse(text, cards, id, text)).toBe(true);
      expect(readHandAnswers(id)).toEqual({ left: first, right: second });
      expect(readHandAnswers(withHandAnswer(id, 'left', 'unsure'))).toEqual({
        left: 'unsure',
        right: second
      });
    }
  }
  for (const id of [
    'hands/open/open',
    'hands/understood/pain',
    'right-hand-pain',
    'picture-choice-neither'
  ])
    expect(isReceiverChoiceResponse(text, cards, id)).toBe(false);
});

test('a choice between left and right needs both original pain pictures in order', () => {
  const question = '左手痛还是右手痛？';
  const pain = { label: '痛', image: '/symbols/arasaac/i_am_pain.png' };
  const left = { label: '左手', image: '/symbols/mulberry/left_hand.svg' };
  const right = { label: '右手', image: '/symbols/mulberry/right_hand.svg' };
  const divider = { label: '还是', textOnly: true };
  const pictures = [left, pain, divider, right, pain];
  expect(
    getReceiverChoiceOptions(question, pictures).map(option => option.id)
  ).toEqual(['left-hand-pain', 'right-hand-pain']);
  for (const changed of [
    [left, pain, divider, left, pain],
    [left, pain, divider, pain, right],
    [left, pain, divider, right],
    [{ ...left, personId: 'local' }, pain, divider, right, pain]
  ])
    expect(getReceiverChoiceOptions(question, changed)).toEqual([]);
  for (const original of ['右手痛还是左手痛？', '左手不痛还是右手痛？']) {
    expect(
      isReceiverChoiceResponse(question, pictures, 'right-hand-pain', original)
    ).toBe(false);
  }
});

test('the same family board identities are required for both directions of a handover', () => {
  const question = '妈妈把杯子递给爸爸，还是爸爸把杯子递给妈妈？';
  const tile = (label, id) => ({
    label,
    id,
    image: 'data:image/png;base64,' + id
  });
  const mum = tile('妈妈', 'aaaa'),
    dad = tile('爸爸', 'bbbb'),
    cup = tile('杯子', 'cccc');
  const give = {
    label: '递给',
    id: 'give',
    image: '/symbols/mulberry/give_,_to.svg'
  };
  const left = [mum, cup, give, dad],
    right = [dad, cup, give, mum];
  const options = (a, b) =>
    getReceiverChoiceOptions(question, [
      ...a,
      { label: '还是', textOnly: true },
      ...b
    ]);
  expect(options(left, right).map(o => o.pictures)).toEqual(
    [left, right].map(group => group.map(t => t.image))
  );
  expect(options(left, [dad, cup, give, { ...mum, id: 'other' }])).toEqual([]);
  expect(options(left, [dad, cup, give, { ...mum, image: dad.image }])).toEqual(
    []
  );
  const remote = { ...mum, image: 'https://example.invalid/mum.png' };
  expect(options([remote, cup, give, dad], [dad, cup, give, remote])).toEqual(
    []
  );
});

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
  [
    '你想喝水还是喝茶？',
    ['drink-water', 'drink-tea', 'drink-water-and-tea-neither']
  ],
  [
    '想飲茶定係飲水？',
    ['drink-tea', 'drink-water', 'drink-water-and-tea-neither']
  ],
  ['现在喝水还是等一下再喝水？', ['drink-now', 'drink-later']],
  ['等陣再飲水定係而家飲水？', ['drink-later', 'drink-now']],
  ['我想喝水还是请把水递给我？', ['want-water', 'pass-water-to-me']],
  ['請遞水畀我定係我想飲水？', ['pass-water-to-me', 'want-water']]
])('keeps the reviewed options and source order for %s', (question, ids) => {
  const options = getReceiverChoiceOptions(question, []);
  expect(options.map(option => option.id)).toEqual(ids);
  expect(options.slice(0, 2).every(option => option.pictures.length >= 2)).toBe(
    true
  );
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
    '你想飲水定茶呀？',
    ['drink-water', 'drink-tea', 'drink-water-and-tea-neither']
  ],
  ['飲茶定水？', ['drink-tea', 'drink-water', 'drink-water-and-tea-neither']],
  [
    '而家饮，定等阵先饮？',
    ['drink-now-unspecified', 'drink-later-unspecified']
  ],
  [
    '等陣先飲定而家飲呀？',
    ['drink-later-unspecified', 'drink-now-unspecified']
  ],
  ['而家飲水定等陣先飲水？', ['drink-now', 'drink-later']],
  ['我想飲水，定請你遞水畀我？', ['want-water', 'pass-water-to-me']],
  ['請你遞水畀我定我想飲水呢？', ['pass-water-to-me', 'want-water']],
  ['你唔想飲水定茶呀？', []],
  ['我想飲水定請你遞水畀佢？', ['want-water', 'pass-water-to-pointed-person']],
  ['而家飲定等陣先食？', []],
  ['而家飲兩杯定等陣先飲？', []],
  ['水定茶？', []],
  ['飲茶定水定奶？', []],
  ['我决定饮水。', []],
  ['而家飲藥定等陣先飲？', []],
  ['你想自己飲，定要我遞畀你？', []]
];
test.each(colloquialQuestions)(
  'preserves the spoken alternatives in %s',
  (question, ids) => {
    expect(
      getReceiverChoiceOptions(question, []).map(option => option.id)
    ).toEqual(ids);
  }
);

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
  expect(
    getReceiverChoiceOptions(
      '头痛还是牙痛？',
      [head, tooth],
      '不是头痛还是牙痛？'
    )
  ).toEqual([]);
  expect(
    getReceiverChoiceOptions('头痛还是牙痛？', [head, tooth], '牙痛还是头痛？')
  ).toEqual([]);
});

test.each([
  [
    '你想飲水定茶呀。',
    ['drink-water', 'drink-tea', 'drink-water-and-tea-neither']
  ],
  [
    '而家饮，定等阵先饮。',
    ['drink-now-unspecified', 'drink-later-unspecified']
  ],
  [
    '我想飲水，定請你遞水畀佢。',
    ['want-water', 'pass-water-to-pointed-person']
  ],
  ['你想飲水。飲茶呀。', []]
])(
  'respects explicit alternatives regardless of ASR sentence punctuation: %s',
  (text, ids) => {
    expect(getReceiverChoiceOptions(text, []).map(option => option.id)).toEqual(
      ids
    );
  }
);

test('shows and records a separate refusal for both offered drinks', () => {
  const question = '你想飲水定茶呀？';
  const refusal = getReceiverChoiceOptions(question, [])[2];
  expect(refusal).toMatchObject({
    label: '水和茶都不要',
    declinesBoth: true
  });
  expect(refusal.pictures).toBeUndefined();
  expect(
    isReceiverChoiceResponse(question, [], refusal.id, '你想喝水还是喝茶？')
  ).toBe(true);
  expect(
    isReceiverChoiceResponse(question, [], refusal.id, '你唔想飲水定茶呀？')
  ).toBe(false);
  expect(isReceiverChoiceResponse('而家飲定等陣先飲？', [], refusal.id)).toBe(
    false
  );
});

test.each([
  [
    '而家饮定，等阵先饮。',
    ['drink-now-unspecified', 'drink-later-unspecified']
  ],
  [
    '等陣先飲定係, 而家飲。',
    ['drink-later-unspecified', 'drink-now-unspecified']
  ],
  ['現在任定，等一下先飲。', []],
  ['唔飲水定，飲茶？', []],
  ['我想飲水定。請你遞水畀佢。', []],
  ['我想飲水定，唔好遞水畀佢。', []],
  ['我想飲水定請你遞水畀佢哋。', []],
  ['我想飲水定，請你遞水畀佢定飲茶。', []]
])('honours the local pause and the complete meaning of %s', (text, ids) => {
  expect(getReceiverChoiceOptions(text, []).map(o => o.id)).toEqual(ids);
});

test('pointing is specific to the third-person recipient in both versions', () => {
  const text = '我想飲水，定請你遞水畀佢？';
  const me = text.replace('佢', '我');
  const [want, recipient] = getReceiverChoiceOptions(text, []);
  expect(recipient.pictures).toEqual([
    '/symbols/mulberry/water.svg',
    '/symbols/cboard/hand_over_right.svg',
    '/symbols/mulberry/point_,_to.svg',
    '/symbols/mulberry/who.svg'
  ]);
  expect(isReceiverChoiceResponse(text, [], recipient.id, me)).toBe(false);
  expect(isReceiverChoiceResponse(me, [], recipient.id)).toBe(false);
  expect(isReceiverChoiceResponse(text, [], 'pass-water-to-me')).toBe(false);
  expect(
    getReceiverChoiceOptions('請你遞水俾佢定我想飲水？', []).map(o => o.id)
  ).toEqual([recipient.id, want.id]);
  expect(isStandaloneRecipientPrompt('递水畀佢。', '遞水畀佢')).toBe(true);
  expect(isStandaloneRecipientPrompt('递水畀佢。', '递水畀我。')).toBe(false);
  expect(isStandaloneRecipientPrompt('唔好递水畀佢。')).toBe(false);
});
