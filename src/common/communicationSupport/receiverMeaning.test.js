import {
  buildReceiverMeaningAssessment,
  isReceiverPunctuation
} from './receiverContract';
import {
  buildReceiverLoopState,
  prepareReceiverAssistedItems,
  protectReceiverDisplayItems,
  retainReceiverReviewItemAsText,
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  restoreReceiverLoopState,
  replaceReceiverReviewItem
} from './receiverPipeline';
import { buildCommunicationTileCatalog } from './symbolMatching';
import {
  buildArasaacSemanticFields,
  getLocalPictogramCandidates
} from './pictogramSemantics';
import {
  buildReceiverCorrectionFromEdit,
  createReceiverDraftEntry
} from './receiverLifecycle';
import { buildRuntimeCommunicationCatalogItem } from './runtimePictogram';
import { normalizeCommunicationHistory } from './storage';
import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import zhMessages from '../../translations/zh-CN.json';

const receiverIntl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};

function picturedIds(items) {
  return items
    .filter(item => item.tile && !item.tile.textOnly)
    .map(item => item.tile.id);
}

test.each([
  ['要吃药', ['B1AEEA5pm5tb', 'reviewed-action-30117']],
  ['不用吃药', ['tuyujia-receiver-no-need-medicine']],
  ['你不需要吃药', ['pi-core-you', 'tuyujia-receiver-no-need-medicine']],
  ['不必吃药', ['tuyujia-receiver-no-need-medicine']],
  ['无需吃药', ['tuyujia-receiver-no-need-medicine']],
  ['不用再吃药', ['tuyujia-receiver-no-need-repeat-medicine']],
  ['不需要再吃药。', ['tuyujia-receiver-no-need-repeat-medicine']],
  ['不用再吃药？', []],
  ['不用再吃药吗', []],
  ['如果不用再吃药', []],
  ['不用吃药？', []],
  ['不用吃药吗', []],
  ['不用吃药……？', []],
  ['如果不用吃药', []],
  ['不要吃药', ['pi-home-dont-want', 'reviewed-action-30117']],
  ['不能再吃药', []],
  ['要不要吃药？', ['tuyujia-receiver-medicine-question']],
  ['要不要吃药', ['tuyujia-receiver-medicine-question']],
  ['不确定要不要吃药。', ['SkBQMRqpX5t-']],
  ['要不要再吃药？', ['tuyujia-receiver-repeat-medicine-question']],
  ['要不要再吃药', ['tuyujia-receiver-repeat-medicine-question']],
  ['不用再吃药呀？', []],
  [
    '你要不要再吃药？不用再吃药。',
    [
      'pi-core-you',
      'tuyujia-receiver-repeat-medicine-question',
      'tuyujia-receiver-no-need-repeat-medicine'
    ]
  ],
  ['不吃药', ['SkBQMRqpX5t-', 'reviewed-action-30117']],
  ['不得不吃药', ['reviewed-action-30117']],
  [
    '不用吃药。要吃药。',
    [
      'tuyujia-receiver-no-need-medicine',
      'B1AEEA5pm5tb',
      'reviewed-action-30117'
    ]
  ]
])(
  'keeps medication intent intact in the displayed and saved sequence for %s',
  (text, expected) => {
    const state = buildReceiverLoopState(text, boards.advanced, {
      intl: receiverIntl
    });
    const safe = protectReceiverDisplayItems(text, state.reviewItems);
    const afterAssistance = prepareReceiverAssistedItems(
      state.reviewItems,
      text
    );
    expect(picturedIds(safe)).toEqual(expected);
    expect(picturedIds(afterAssistance)).toEqual(expected);
    const entry = buildReceiverHistoryEntry(text, afterAssistance);
    expect(entry.inputText).toBe(text);
    expect(
      entry.output.filter(item => !item.textOnly).map(item => item.id)
    ).toEqual(expected);
  }
);

test.each([
  [
    '不用再吃药',
    '唔使再食藥',
    'tuyujia-receiver-no-need-repeat-medicine',
    'tuyujia-no-need-to-retake-medicine.png'
  ],
  [
    '要不要吃药？',
    '要唔要食藥？',
    'tuyujia-receiver-medicine-question',
    'tuyujia-whether-to-take-medicine.png'
  ],
  [
    '要不要再吃药？',
    '要唔要再食藥？',
    'tuyujia-receiver-repeat-medicine-question',
    'tuyujia-whether-to-retake-medicine.png'
  ]
])('reopens the exact qualifier card for %s', (text, original, id, image) => {
  const state = buildReceiverLoopState(text, boards.advanced, {
    intl: receiverIntl
  });
  const safe = protectReceiverDisplayItems(text, state.reviewItems);
  const entry = buildReceiverHistoryEntry(text, safe, original);
  const saved = normalizeCommunicationHistory([
    { ...entry, id: 'synthetic-medication-qualifier', createdAt: 1 }
  ])[0];
  const reopened = buildReceiverHistoryPlayback(saved);
  expect(saved.originalInputText).toBe(original);
  expect(reopened.items.filter(item => !item.textOnly)).toEqual([
    expect.objectContaining({ id, image: '/symbols/mulberry/' + image })
  ]);
  expect(reopened.sequence.find(item => item.pictogramId === id)).toMatchObject(
    {
      originalToken: text.replace('？', '')
    }
  );
});

test('an optional card or an affirmative action is withheld if used for the wrong qualifier', () => {
  const noNeed = buildReceiverLoopState('不用吃药', boards.advanced, {
    intl: receiverIntl
  }).reviewItems[0];
  const question = buildReceiverLoopState('要不要吃药？', boards.advanced, {
    intl: receiverIntl
  }).reviewItems;
  const repeat = buildReceiverLoopState('不用再吃药', boards.advanced, {
    intl: receiverIntl
  }).reviewItems;
  const affirmative = buildReceiverLoopState('要吃药', boards.advanced, {
    intl: receiverIntl
  }).reviewItems.find(item => item.token === '吃药');
  const staleOptionalImage = repeat.map(item => ({
    ...item,
    tile: {
      ...item.tile,
      tile: { ...item.tile.tile, image: noNeed.tile.tile.image }
    }
  }));
  expect(
    picturedIds(protectReceiverDisplayItems('不用再吃药', staleOptionalImage))
  ).toEqual([]);
  const replacedQuestion = question.map(item =>
    item.token === '要不要吃药' ? { ...item, tile: affirmative.tile } : item
  );
  expect(
    picturedIds(protectReceiverDisplayItems('要不要吃药？', replacedQuestion))
  ).toEqual([]);
});

test('the full no-need clause keeps its own picture after confirming and reopening', () => {
  const text = '我不用吃药。';
  const entry = buildReceiverHistoryEntry(
    text,
    buildReceiverLoopState(text, boards.advanced, { intl: receiverIntl })
      .reviewItems,
    '我唔使食藥。'
  );
  const saved = normalizeCommunicationHistory([
    { ...entry, id: 'synthetic-no-need', createdAt: 1 }
  ])[0];
  const replay = buildReceiverHistoryPlayback(saved);
  const card = replay.items.find(
    item => item.id === 'tuyujia-receiver-no-need-medicine'
  );
  expect(card.image).toMatch(/no-need-to-take-medicine\.png$/);
  expect(card.attribution).toMatchObject({
    originalId: 'no-need-to-take-medicine',
    sourceUrl:
      'https://github.com/mulberrysymbols/mulberry-symbols/blob/master/docs/README.md#licence'
  });
  expect(saved.originalInputText).toBe('我唔使食藥。');
  expect(
    replay.sequence.find(item => item.pictogramId === card.id)
  ).toMatchObject({
    originalToken: '不用吃药',
    sourceSpan: { start: 1, end: 5, offsetUnit: 'unicode-code-point' }
  });
});

test('the optional medicine pictogram respects an explicit split in review', () => {
  const text = '不用吃药';
  const exact = buildReceiverLoopState(text, boards.advanced, {
    intl: receiverIntl,
    preSegmented: [text],
    preserveSegments: true
  });
  const split = buildReceiverLoopState(text, boards.advanced, {
    intl: receiverIntl,
    preSegmented: ['不用', '吃药'],
    preserveSegments: true
  });
  expect(
    picturedIds(protectReceiverDisplayItems(text, exact.reviewItems))
  ).toEqual(['tuyujia-receiver-no-need-medicine']);
  expect(
    picturedIds(protectReceiverDisplayItems(text, split.reviewItems))
  ).toEqual([]);
});

test('removing the prohibition picture also withholds the scoped medication picture', () => {
  const text = '不要吃药。要吃药。';
  const state = buildReceiverLoopState(text, boards.advanced, {
    intl: receiverIntl
  });
  const modifier = state.reviewItems.find(item => item.token === '不要');
  const edited = retainReceiverReviewItemAsText(state.reviewItems, modifier.id);
  expect(picturedIds(prepareReceiverAssistedItems(edited, text))).toEqual([
    'B1AEEA5pm5tb',
    'reviewed-action-30117'
  ]);
});

test('wait context withholds a walking picture only for the departure occurrence', () => {
  const text = '别先走，等家属。我要步行。';
  const state = buildReceiverLoopState(text, boards.advanced, {
    intl: receiverIntl
  });
  const walk = buildCommunicationTileCatalog(
    boards.advanced,
    receiverIntl
  ).find(item => item.id === 'tuyujia-builtin-walk');
  const items = state.reviewItems.map(item =>
    item.token === '走' ? { ...item, tile: walk, matchType: 'synonym' } : item
  );
  const assisted = prepareReceiverAssistedItems(items, text);
  expect(assisted.find(item => item.token === '走').tile.textOnly).toBe(true);
  expect(assisted.find(item => item.token === '步行').tile.id).toBe(walk.id);
});

test('text retention never resolves a question; punctuation is not an image task', () => {
  const state = buildReceiverLoopState('你要不要喝水？', []);
  const assisted = prepareReceiverAssistedItems(state.reviewItems);
  const result = buildReceiverMeaningAssessment(state.inputText, assisted);
  expect(result.requiresAssistance).toBe(true);
  expect(
    result.unresolvedMeaningItems.find(item => item.token === '要不要').role
  ).toBe('疑问或选择');
  expect(result.unresolvedMeaningItems.some(item => item.token === '？')).toBe(
    false
  );
  expect(result.pictureCount).toBe(0);
  expect(result.meaningfulCount).toBe(3);
  expect(isReceiverPunctuation('？')).toBe(true);
});

test('assisted output preserves each occurrence, original text and unconfirmed feedback after restore', () => {
  const state = buildReceiverLoopState('水，水，不要再热了。', []);
  const items = prepareReceiverAssistedItems(state.reviewItems);
  const entry = buildReceiverHistoryEntry(state.inputText, items);
  expect(entry.output.map(item => item.label).join('')).toBe(state.inputText);
  expect(entry.patientFeedback).toBeUndefined();
  const restored = restoreReceiverLoopState(
    { ...entry, recordStatus: 'draft' },
    []
  );
  expect(restored.outputPreview).toEqual(entry.output);
  expect(
    buildReceiverMeaningAssessment(state.inputText, restored.reviewItems)
      .requiresAssistance
  ).toBe(true);
  expect(state.reviewItems.some(item => !item.tile)).toBe(true);
});

test('question punctuation cannot silently turn a fully pictured statement into a resolved question', () => {
  const items = [
    { id: 'water', token: '水', tile: { tile: { image: '/water.svg' } } },
    { id: 'q', token: '？', tile: { textOnly: true } }
  ];
  expect(
    buildReceiverMeaningAssessment('水？', items).unresolvedMeaningItems[0]
      .reason
  ).toBe('question-context');
  expect(buildReceiverMeaningAssessment('水。', items).requiresAssistance).toBe(
    false
  );
});

test('choosing a partial picture never hides its missing meaning, including after restart', () => {
  const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
  const state = buildReceiverLoopState('今晚', boards.advanced, { intl });
  const candidate = getLocalPictogramCandidates(
    '今晚',
    buildCommunicationTileCatalog(boards.advanced, intl)
  )[0];
  const items = replaceReceiverReviewItem(
    state.reviewItems,
    state.reviewItems[0].id,
    candidate.item
  );
  const entry = buildReceiverHistoryEntry('今晚', items);
  for (const reviewed of [
    items,
    restoreReceiverLoopState({ ...entry, recordStatus: 'draft' }, [], { intl })
      .reviewItems
  ]) {
    expect(
      buildReceiverMeaningAssessment('今晚', reviewed).unresolvedMeaningItems
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          token: '今晚',
          reason: 'candidate-partial-meaning',
          explanation: expect.stringContaining('今天')
        })
      ])
    );
  }
});

test('an unverified replacement survives draft review but cannot become the assisted picture or a learned match', () => {
  const source = buildReceiverLoopState('书', []);
  const row = source.reviewItems[0];
  const picture = {
    id: 'shelf',
    displayLabel: '书架',
    labels: ['书架'],
    tile: { id: 'shelf', label: '书架', image: '/shelf.svg' }
  };
  const selected = replaceReceiverReviewItem(
    source.reviewItems,
    row.id,
    picture
  );
  const entry = buildReceiverHistoryEntry(source.inputText, selected);
  const draft = createReceiverDraftEntry(entry);
  const restored = restoreReceiverLoopState(draft, []).reviewItems;
  expect(restored[0].tile.id).toBe('shelf');
  expect(
    buildReceiverMeaningAssessment(source.inputText, restored)
      .unresolvedMeaningItems
  ).toContainEqual(
    expect.objectContaining({
      token: '书',
      reason: 'manual-picture-unverified'
    })
  );
  expect(
    buildReceiverHistoryEntry(
      source.inputText,
      prepareReceiverAssistedItems(restored)
    ).pictogramSequence[0]
  ).toMatchObject({ pictogramId: null, originalToken: '书', textOnly: true });
  expect(
    buildReceiverCorrectionFromEdit(
      draft,
      'replace_pictogram',
      source.reviewItems,
      selected,
      row.id
    )
  ).toMatchObject({ pictogramIdAfter: 'shelf', isUsedForLearning: false });
});

test('an existing reviewed lexicon alias still allows a manually selected picture', () => {
  const source = buildReceiverLoopState('蛋', []);
  const tile = { id: 'egg', label: '鸡蛋', image: '/egg.svg' };
  const selected = replaceReceiverReviewItem(
    source.reviewItems,
    source.reviewItems[0].id,
    { id: tile.id, displayLabel: tile.label, labels: [tile.label], tile }
  );
  expect(
    buildReceiverMeaningAssessment('蛋', selected).requiresAssistance
  ).toBe(false);
  expect(prepareReceiverAssistedItems(selected)[0].tile.id).toBe('egg');
});

test('physical handoff uses the reviewed source and keeps the participants in the original order', () => {
  const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
  const text = '爸爸把钥匙递给妈妈';
  const state = buildReceiverLoopState(text, boards.advanced, { intl });
  const item = state.reviewItems.find(row => row.token === '递给');
  expect(state.reviewItems.map(row => row.token).join('')).toBe(text);
  expect(item.tile.tile.image).toBe('/symbols/cboard/hand_over_right.svg');
  const wrong = {
    id: 'not-handoff',
    displayLabel: '给',
    labels: ['给'],
    tile: { id: 'not-handoff', label: '给', image: '/different.svg' }
  };
  const edited = replaceReceiverReviewItem(state.reviewItems, item.id, wrong);
  expect(
    buildReceiverMeaningAssessment(text, edited).unresolvedMeaningItems
  ).toContainEqual(
    expect.objectContaining({
      token: '递给',
      reason: 'manual-picture-unverified'
    })
  );
  expect(
    prepareReceiverAssistedItems(edited).find(row => row.token === '递给').tile
      .textOnly
  ).toBe(true);
});

test('history playback keeps the original word when saved evidence is missing or conflicts', () => {
  const source = {
    direction: 'receive',
    recordStatus: 'confirmed',
    inputText: '蛋',
    output: [{ id: 'wrong', label: '书架', image: '/shelf.svg' }],
    pictogramSequence: [
      {
        pictogramId: 'wrong',
        label: '书架',
        originalToken: '蛋',
        matchType: 'manual'
      }
    ]
  };
  const before = JSON.stringify(source);
  const playback = buildReceiverHistoryPlayback(source);
  expect(playback.needsReview).toBe(true);
  expect(playback.items).toEqual([
    expect.objectContaining({ textOnly: true, label: '蛋' })
  ]);
  expect(playback.snapshotItems).toEqual(source.output);
  expect(JSON.stringify(source)).toBe(before);
  const equivalent = {
    ...source,
    output: [{ id: 'egg', label: '鸡蛋', image: '/egg.svg' }],
    pictogramSequence: [
      {
        pictogramId: 'egg',
        label: '鸡蛋',
        originalToken: '蛋',
        matchType: 'manual'
      }
    ]
  };
  const revised = buildReceiverHistoryPlayback(equivalent, source);
  expect(revised.needsReview).toBe(false);
  expect(revised.items[0]).toMatchObject({ id: 'egg', originalToken: '蛋' });
  expect(revised.snapshotItems).toEqual(source.output);
  expect(
    buildReceiverHistoryPlayback({ ...source, pictogramSequence: [] }).items[0]
  ).toMatchObject({ textOnly: true, label: '蛋' });
  expect(
    buildReceiverHistoryPlayback({
      ...source,
      output: [{ ...source.output[0], label: '蛋' }]
    }).items[0]
  ).toMatchObject({ textOnly: true, label: '蛋' });
  expect(
    buildReceiverHistoryPlayback({
      ...equivalent,
      output: [{ ...equivalent.output[0], label: '蛋' }]
    }).needsReview
  ).toBe(false);
});

test('confirmed public pictures retain source evidence for ordinary history without trusting a relabelled image', () => {
  const token = '吃饭';
  const originalId = '38057';
  const source = {
    provider: 'arasaac',
    originalId,
    name: 'ARASAAC',
    license: 'CC BY-NC-SA 4.0',
    sourceUrl: 'https://arasaac.org/pictograms/38057'
  };
  const fields = buildArasaacSemanticFields(token, 'dine', 'en', originalId, {
    keywords: ['lunch', 'dinner', 'dine'].map(keyword => ({ keyword }))
  });
  const tile = buildRuntimeCommunicationCatalogItem({
    ...fields,
    id: 'runtime_meal',
    image: '/meal.png',
    source
  });
  const entry = buildReceiverHistoryEntry(token, [
    { id: 'review', token, tile, matchType: 'online' }
  ]);
  const [record] = normalizeCommunicationHistory([
    { ...entry, recordStatus: 'confirmed' }
  ]);
  expect(buildReceiverHistoryPlayback(record).items[0]).toMatchObject({
    id: 'runtime_meal',
    originalToken: token
  });

  const old = {
    ...record,
    pictogramSequence: record.pictogramSequence.map(item => ({
      ...item,
      pictogramSemantics: undefined
    }))
  };
  expect(buildReceiverHistoryPlayback(old).items[0]).toMatchObject({
    label: token,
    textOnly: true
  });
  const different = {
    ...record,
    output: record.output.map(item => ({
      ...item,
      attribution: { ...item.attribution, originalId: '9999' }
    }))
  };
  expect(buildReceiverHistoryPlayback(different).items[0]).toMatchObject({
    label: token,
    textOnly: true
  });
});

test('saved boards without the default 喝水 card still receive the neutral 喝水 picture instead of 我要喝水', () => {
  const legacySavedBoards = [
    {
      id: 'root',
      name: '首页',
      tiles: [
        {
          id: 'pi-home-drink-water',
          label: '我要喝水',
          vocalization: '我要喝水',
          image: '/symbols/arasaac/picinterpreter-care/37207.png',
          communicationSynonyms: '喝水,想喝水'
        }
      ]
    }
  ];
  const state = buildReceiverLoopState('你要不要喝水？', legacySavedBoards);
  const drinkItem = state.reviewItems.find(item => item.token === '喝水');
  expect(drinkItem).toBeDefined();
  expect(drinkItem.tile).toMatchObject({
    id: 'tuyujia-builtin-drink-water',
    displayLabel: '喝水',
    tile: {
      label: '喝水',
      image: '/symbols/arasaac/picinterpreter-care/37207.png'
    }
  });
});
