import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import {
  getClauseVisualFingerprint,
  parseLocalClauseIr,
  validateClauseIr
} from './clauseIr';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  buildReceiverMeaningAssessment,
  prepareReceiverAssistedItems
} from './receiverPipeline';
import { getReceiverChoiceOptions } from './receiverChoice';
import { assessTransferVisualDistinction } from './expressionPictureChoices';
import { applyCommunicationContextGuards } from './symbolMatching';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const rows = tokens =>
  tokens.map((token, index) => ({
    id: 'row-' + index,
    token,
    tile: { tile: { id: token, label: token, image: '/' + token + '.svg' } }
  }));
const gaps = items =>
  buildReceiverMeaningAssessment(items.map(i => i.token).join(''), items)
    .unresolvedMeaningItems;
const direction = expect.objectContaining({
  reason: 'transfer-direction-needs-confirmation'
});
const handover = '/symbols/cboard/hand_over_right.svg';

test.each([
  ['妈妈递给爸爸一杯水', '妈妈', '一杯水', '爸爸'],
  ['爸爸递水给妈妈', '爸爸', '水', '妈妈'],
  ['妈妈将杯子交给爸爸', '妈妈', '杯子', '爸爸'],
  ['妈妈别把水递给爸爸', '妈妈', '水', '爸爸'],
  ['爸爸告诉妈妈我递给护士眼镜盒', 'SELF', '眼镜盒', '护士'],
  ['请把水递给我。', 'CAREGIVER', '水', 'SELF']
])('preserves the transfer slots of %s', (text, from, object, to) => {
  const [c] = parseLocalClauseIr(text).clauses;
  expect([
    c.agent?.localRef,
    c.action?.lemma,
    c.object?.lemma,
    c.recipient?.localRef
  ]).toEqual([from, '递给', object, to]);
});

test.each(['妈妈给我水', '爸爸把水给妈妈'])(
  'keeps a physical 给 with a named object in %s',
  text => {
    const { reviewItems } = buildReceiverLoopState(text, boards.advanced, {
      intl
    });
    expect(reviewItems.find(i => i.token === '给')?.tile?.tile.image).toBe(
      handover
    );
  }
);

test.each(['爸爸给我打电话', '请给我讲故事', '妈妈给你倒水'])(
  'does not turn a beneficiary into a physical transfer in %s',
  text => {
    const [clause] = parseLocalClauseIr(text).clauses;
    expect(clause.action?.lemma).not.toBe('递给');
    expect(clause.recipient).toBeNull();
    const state = buildReceiverLoopState(text, boards.advanced, { intl });
    expect(state.reviewItems.find(i => i.token === '给')?.tile).toBeFalsy();
  }
);

test.each([
  ['妈妈', '把', '水', '递给', '爸爸'],
  ['爸爸', '将', '杯子', '交给', '妈妈'],
  ['护士', '递给', '妈妈', '药'],
  ['爸爸', '递', '水', '给', '妈妈']
])('requires four separate pictures for %s', (...tokens) => {
  const items = rows(tokens);
  expect(gaps(items)).not.toContainEqual(direction);
  const obj = items.find(i => ['水', '杯子', '药'].includes(i.token));
  obj.tile.tile.image = items[0].tile.tile.image;
  expect(gaps(items)).toContainEqual(direction);
  obj.tile.tile.image = '';
  expect(gaps(items)).toContainEqual(direction);
});

test.each([
  ['妈妈', '把', '水', '递给', '她'],
  ['他', '把', '水', '递给', '爸爸'],
  ['妈妈', '把', '水', '递给', '自己'],
  ['爸爸', '递给', '佢', '药'],
  ['我', '把', '它', '递给', '爸爸'],
  ['妈妈', '把', '那个', '递给', '爸爸']
])('pictures alone cannot disambiguate %s', (...tokens) => {
  const text = tokens.join('');
  const ir = parseLocalClauseIr(text, [], {
    matchedLocalPeople: [{ name: '她', placeholder: 'PERSON_GUESSED' }]
  });
  expect(validateClauseIr(text, ir).ok).toBe(false);
  expect(ir.clauses[0].recipient?.localRef).not.toBe('SELF');
  expect(ir.clauses[0].recipient?.localRef).not.toBe('PERSON_GUESSED');
  expect(gaps(rows(tokens))).toContainEqual(direction);
});

test('same-name contacts do not resolve by array order', () => {
  const people = ['PERSON_A', 'PERSON_B'].map(placeholder => ({
    name: '小林',
    placeholder
  }));
  for (const matchedLocalPeople of [people, [...people].reverse()]) {
    const text = '爸爸把水递给小林';
    const ir = parseLocalClauseIr(text, [], { matchedLocalPeople });
    expect(ir.clauses[0].recipient).toBeNull();
    expect(validateClauseIr(text, ir, { matchedLocalPeople }).ok).toBe(false);
  }
});

test('does not borrow a repeated participant, object or verb from another clause', () => {
  const items = rows([
    '妈妈',
    '把',
    '水',
    '递给',
    '爸爸',
    '，',
    '爸爸',
    '把',
    '水',
    '递给',
    '妈妈'
  ]);
  const text = items.map(i => i.token).join('');
  const ir = parseLocalClauseIr(text, items.map(i => i.tile.tile));
  expect(ir.clauses.map(c => c.tokens.join(''))).toEqual(text.split('，'));
  items[8].tile = null;
  expect(
    gaps(items).filter(
      g => g.reason === 'transfer-direction-needs-confirmation'
    )
  ).toEqual([expect.objectContaining({ itemId: 'row-9' })]);
});

test('reversing the parents does not also allow changing the object, polarity or card order', () => {
  const choice = (from, object, to) => ({
    sentence: from + '把' + object + '递给' + to,
    output: rows([from, object, '递给', to]).map(i => i.tile.tile)
  });
  const forward = choice('爸爸', '水', '妈妈');
  const reverse = choice('妈妈', '水', '爸爸');
  expect(
    assessTransferVisualDistinction([forward, reverse]).distinguishable
  ).toBe(true);
  for (const bad of [
    choice('妈妈', '药', '爸爸'),
    { ...reverse, sentence: '不要妈妈把水递给爸爸' },
    {
      ...reverse,
      output: [
        reverse.output[0],
        reverse.output[2],
        reverse.output[1],
        reverse.output[3]
      ]
    }
  ])
    expect(
      assessTransferVisualDistinction([forward, bad]).requiresConfirmation
    ).toBe(true);
});

test('new automatic pictures, playback and both receiver choices use the packaged object-neutral action', () => {
  const text = '妈妈把水递给爸爸';
  const { reviewItems } = buildReceiverLoopState(text, boards.advanced, {
    intl
  });
  const safe = prepareReceiverAssistedItems(reviewItems, text);
  const record = buildReceiverHistoryEntry(text, safe);
  expect(record.inputText).toBe(text);
  const playback = buildReceiverHistoryPlayback(record);
  expect(playback.items.find(i => i.originalToken === '递给').image).toBe(
    handover
  );
  expect(
    getReceiverChoiceOptions('我想喝水还是请把水递给我？', [])[1].pictures
  ).toContain(handover);
  const [mum, water, give, dad] = playback.items.filter(i => !i.textOnly);
  const pair = getReceiverChoiceOptions(
    '妈妈把水递给爸爸，还是爸爸把水递给妈妈？',
    [
      mum,
      water,
      give,
      dad,
      { label: '还是', textOnly: true },
      dad,
      water,
      give,
      mum
    ]
  );
  expect(pair.map(p => p.pictures[2])).toEqual([handover, handover]);
});

test('an explicit handover picture stays untouched and a missing object stays missing', () => {
  const items = rows(['妈妈', '把', '水', '递给', '爸爸']);
  items[2].tile = null;
  items[3].source = 'manual';
  items[3].tile.tile.image = '/symbols/mulberry/give_,_to.svg';
  const guarded = applyCommunicationContextGuards(items, [], {
    preserveExplicitChoices: true
  });
  expect(guarded[3].tile.tile.image).toBe('/symbols/mulberry/give_,_to.svg');
  expect(guarded[2].tile).toBeNull();
  expect(gaps(guarded)).toContainEqual(direction);
});

test.each([
  ['不是热水，是冷水', ['negated', 'affirmed']],
  ['热水，唔係，要冷水。', ['affirmed', 'negated', 'affirmed']],
  ['我不喝水，但妈妈喝水', ['negated', 'affirmed']],
  ['唔好饮水，先休息', ['negated', 'affirmed']],
  ['先不要再吃药，然后喝水', ['negated', 'affirmed']],
  ['先别再喝水', ['negated']],
  ['现在别吃药饭后再吃', ['negated', 'affirmed']],
  ['你先喝水再吃药', ['affirmed', 'affirmed']],
  ['先喝水再吃药再休息', ['affirmed', 'affirmed', 'affirmed']],
  ['先喝水再见', ['affirmed']],
  ['没问题，特别好', ['affirmed', 'affirmed']]
])('keeps the polarity and original spans of %s', (text, expected) => {
  const ir = parseLocalClauseIr(text);
  expect(ir.clauses.map(c => c.polarity)).toEqual(expected);
  expect(ir.clauses.every(c => text.slice(...c.sourceSpan) === c.text)).toBe(
    true
  );
  expect(validateClauseIr(text, ir).errors).toEqual([]);
});

test.each(['你要不要吃药？', '能不能喝水？', '你是不是要冷水？', '你冷不冷？'])(
  'does not turn a question into a prohibition: %s',
  text => {
    expect(parseLocalClauseIr(text).clauses[0].negationMarkers).toEqual([]);
  }
);

test('a correction marker has no action and a later subject cannot inherit 我', () => {
  const [first, marker, last] = parseLocalClauseIr(
    '我想喝水，不是，妈妈喝水',
    rows(['我', '想', '喝水', '，', '不是', '，', '妈妈', '喝水']).map(
      i => i.tile.tile
    )
  ).clauses;
  expect(first.tokens).toEqual(['我', '想', '喝水']);
  expect(marker.action).toBeNull();
  expect(last.agent?.localRef).not.toBe('SELF');
  expect(last.tokens).toEqual(['妈妈', '喝水']);
});

test('different times and different clauses cannot silently share meaning', () => {
  const fingerprint = text =>
    getClauseVisualFingerprint(parseLocalClauseIr(text));
  expect(fingerprint('现在喝水')).not.toBe(fingerprint('明早喝水'));
  expect(
    parseLocalClauseIr('现在别吃药。饭后再吃').clauses[1].action.inheritedFrom
  ).toBeUndefined();
});

test.each([
  '现在别吃药，饭后再吃',
  '现在别吃药饭后再吃',
  '我现在别吃药，饭后再吃'
])(
  'binds the time to the second action without showing unrelated food: %s',
  text => {
    const { reviewItems } = buildReceiverLoopState(text, boards.advanced, {
      intl
    });
    const safe = prepareReceiverAssistedItems(reviewItems, text);
    const ir = parseLocalClauseIr(text, safe.map(i => ({ label: i.token })));
    expect(ir.clauses[0].tokens).not.toContain('吃');
    expect(ir.clauses[1]).toMatchObject({
      temporal: { text: '饭后' },
      action: { lemma: '吃药', inheritedFrom: 'c1.action' },
      object: { lemma: '药' }
    });
    expect(safe.map(i => i.token).join('')).toBe(text);
    expect(safe.find(i => i.token === '吃').tile.textOnly).toBe(true);
    expect(gaps(reviewItems)).toContainEqual(
      expect.objectContaining({ token: '饭后' })
    );
  }
);

test.each([
  '如果下雨就别出门',
  '如果下雨，妈妈把水递给爸爸',
  '除非有人陪同，否则不要出门',
  '等妈妈回来再出门'
])(
  'keeps conditional text for confirmation instead of unconditional steps: %s',
  text => {
    const ir = parseLocalClauseIr(text);
    expect(ir.sourceText).toBe(text);
    expect(validateClauseIr(text, ir).ok).toBe(false);
    expect(gaps(rows(Array.from(text)))).toContainEqual(
      expect.objectContaining({ reason: 'condition-needs-confirmation' })
    );
  }
);
