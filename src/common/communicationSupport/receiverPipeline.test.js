import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState,
  buildReceiverMatchQuality,
  buildReceiverOutputPreview,
  deleteReceiverReviewItem,
  insertReceiverReviewItem,
  moveReceiverReviewItem,
  replaceReceiverReviewItem,
  restoreReceiverReviewOrder,
  restoreReceiverLoopState
} from './receiverPipeline';

test('unresolved negation retains its own preview position without resolving the review', () => {
  const history = buildReceiverHistoryEntry('没吃药', [
    { id: 'neg', token: '没', tile: null, matchType: 'none' },
    { id: 'med', token: '吃药', tile: { id: 'take', displayLabel: '吃药', tile: { label: '吃药' } } }
  ]);
  expect(history.labels).toEqual(['没', '吃药']);
  expect(history.pictogramSequence[0]).toMatchObject({ source: 'unresolved', preparedOutputIndex: 0 });
  expect(history.pictogramSequence[1].preparedOutputIndex).toBe(1);
});

const boards = [
  {
    id: 'home',
    name: '首页',
    tiles: [
      {
        id: 'want',
        label: '想',
        image: '/want.png'
      },
      {
        id: 'water',
        label: '水',
        image: '/water.png'
      },
      {
        id: 'drink',
        label: '饮料',
        image: '/drink.png',
        communicationSynonyms: '喝的'
      }
    ]
  }
];

test('restoration keeps ordered snapshots and text identities despite duplicate tile IDs or library changes', () => {
  const output = [
    { id: 'same', label: '合成林安', personId: 'synthetic-a', image: 'wxfile://synthetic-a.png' },
    { id: 'same', label: '合成林安', personId: 'synthetic-b', image: 'wxfile://synthetic-b.png' },
    { id: 'retained-original', label: '今晚', vocalization: '今晚', image: '', textOnly: true }
  ];
  const entry = { direction: 'receive', recordStatus: 'draft', inputText: '合成林安合成林安今晚', output,
    pictogramSequence: output.map((tile, index) => ({ pictogramId: tile.textOnly ? null : tile.id,
      label: tile.label, originalToken: tile.label, source: 'manual', matchType: 'manual',
      preparedOutputIndex: index, ...(tile.textOnly ? { textOnly: true } : {}) })) };
  const changedLibrary = [{ id: 'changed', name: 'changed', tiles: [{ id: 'same', label: '另一人', image: '/wrong.png' }] }];
  const restored = restoreReceiverLoopState(entry, changedLibrary);
  expect(restored.outputPreview).toEqual(output);
  expect(buildReceiverHistoryEntry(entry.inputText, restored.reviewItems).output).toEqual(output);
});

describe('receiverPipeline', () => {
  test('restores a complete permutation by source span and keeps the manually chosen picture', () => {
    const row = (token, start, end) => ({ token, sourceSpan: { start, end, offsetUnit: 'unicode-code-point' } });
    const prefix = row('喝', 0, 1);
    const pictogram = { ...row('喝', 1, 2), tile: { id: 'manual-drink' } };
    const water = row('水', 2, 3);
    const emoji = row('💧', 3, 4);
    const dot = row('。', 4, 5);
    const originalOrder = [prefix, pictogram, water, emoji, dot];
    const scrambled = [pictogram, prefix, water, emoji, dot];
    expect(restoreReceiverReviewOrder('喝喝水💧。', scrambled)).toEqual(originalOrder);
    expect(restoreReceiverReviewOrder('喝喝水💧。', scrambled)[1]).toBe(pictogram);
    expect(restoreReceiverReviewOrder('喝喝水💧。', originalOrder)).toBeNull();
    expect(restoreReceiverReviewOrder('喝喝水💧。', scrambled.filter(item => item !== water))).toBeNull();
    expect(restoreReceiverReviewOrder('喝喝水💧。', [pictogram, { ...prefix, sourceSpan: null }, water, emoji, dot])).toBeNull();
  });

  test.each([
    'exact',
    'synonym',
    'lexicon',
    'lexicon-synonym',
    'partial',
    'ai'
  ])(
    'revalidates obsolete %s draft matches without rewriting confirmed history',
    matchType => {
      const entry = {
        direction: 'receive',
        recordStatus: 'draft',
        inputText: '分叉',
        output: [{ id: 'fork', label: '叉子', image: '/fork.svg' }],
        pictogramSequence: [
          {
            pictogramId: 'fork',
            label: '叉子',
            originalToken: '分叉',
            matchType
          }
        ]
      };
      expect(restoreReceiverLoopState(entry, []).missingTokens).toEqual([
        '分叉'
      ]);
      expect(
        restoreReceiverLoopState({ ...entry, recordStatus: 'confirmed' }, [])
          .missingTokens
      ).toEqual([]);
      // Old AI records may still carry explicit human-choice provenance.
      const explicit = {
        ...entry,
        pictogramSequence: [
          { ...entry.pictogramSequence[0], source: 'corrected' }
        ]
      };
      expect(restoreReceiverLoopState(explicit, []).missingTokens).toEqual([]);
    }
  );

  test.each([
    ['分叉', '叉子', '/fork.svg'],
    ['可以', '可以', '/6544.png'],
    ['吃药', '药', '/medicine.svg']
  ])(
    'rechecks obsolete automatic draft picture for %s without discarding manual choices',
    (token, label, image) => {
      const entry = {
        direction: 'receive',
        recordStatus: 'draft',
        inputText: token,
        output: [{ id: 'old-picture', label, image }],
        pictogramSequence: [
          {
            pictogramId: 'old-picture',
            label,
            originalToken: token,
            matchType: 'synonym'
          }
        ]
      };
      expect(restoreReceiverLoopState(entry, []).missingTokens).toEqual([
        token
      ]);
      const manual = {
        ...entry,
        pictogramSequence: [
          { ...entry.pictogramSequence[0], matchType: 'manual' }
        ]
      };
      expect(
        restoreReceiverLoopState(manual, []).reviewItems[0].tile
      ).not.toBeNull();
      expect(
        restoreReceiverLoopState({ ...entry, recordStatus: 'confirmed' }, [])
          .reviewItems[0].tile
      ).not.toBeNull();
    }
  );

  test('builds a pure text-token-image review state', () => {
    const result = buildReceiverLoopState('我想喝水', boards, {
      preSegmented: ['想', '水'],
      createId: () => 'review-fixed'
    });

    expect(result.segmentation.segments).toEqual(['想', '水']);
    expect(result.reviewItems).toEqual([
      expect.objectContaining({
        id: 'review-fixed',
        token: '想',
        matchType: 'exact'
      }),
      expect.objectContaining({
        id: 'review-fixed',
        token: '水',
        matchType: 'exact'
      })
    ]);
    expect(result.outputPreview).toEqual([
      expect.objectContaining({ id: 'want', label: '想' }),
      expect.objectContaining({ id: 'water', label: '水' })
    ]);
  });

  test('supports review item move, replace, delete, and history output', () => {
    const state = buildReceiverLoopState('我想喝水', boards, {
      preSegmented: ['想', '水'],
      createId: (() => {
        let index = 0;
        return () => 'review-' + index++;
      })()
    });

    const moved = moveReceiverReviewItem(state.reviewItems, 'review-0', 1);
    expect(moved.map(item => item.token)).toEqual(['水', '想']);

    const replaced = replaceReceiverReviewItem(moved, 'review-1', {
      id: 'drink',
      boardId: 'home',
      boardName: '首页',
      labels: ['饮料'],
      synonyms: ['喝的'],
      tile: {
        id: 'drink',
        label: '饮料',
        image: '/drink.png'
      }
    });
    expect(replaced[0]).toEqual(
      expect.objectContaining({
        matchType: 'manual',
        source: 'corrected',
        tile: expect.objectContaining({
          tile: expect.objectContaining({ label: '饮料' })
        })
      })
    );

    const trimmed = deleteReceiverReviewItem(replaced, 'review-0');
    expect(trimmed.map(item => item.token)).toEqual(['水']);

    const historyEntry = buildReceiverHistoryEntry('我想喝水', replaced);
    expect(historyEntry).toEqual(
      expect.objectContaining({
        contractVersion: 2,
        direction: 'receive',
        inputText: '我想喝水',
        labels: ['饮料', '想'],
        output: expect.any(Array),
        pictogramSequence: [
          expect.objectContaining({
            pictogramId: 'drink',
            label: '饮料',
            source: 'corrected',
            matchType: 'manual',
            confidence: 1,
            originalToken: '水'
          }),
          expect.objectContaining({
            pictogramId: 'want',
            label: '想',
            matchType: 'exact',
            confidence: 1,
            originalToken: '想'
          })
        ]
      })
    );
  });

  test('restores manual order, missing tokens, and saved runtime images', () => {
    let id = 0;
    const restored = restoreReceiverLoopState(
      {
        direction: 'receive',
        recordStatus: 'draft',
        inputText: '水头晕妈妈',
        output: [
          {
            id: 'water',
            image: '/water.png',
            label: '水',
            vocalization: '水'
          },
          {
            id: 'family-photo',
            image: 'wxfile://family-photo.png',
            label: '妈妈',
            vocalization: '妈妈'
          }
        ],
        pictogramSequence: [
          {
            pictogramId: 'water',
            label: '水',
            source: 'corrected',
            matchType: 'manual',
            originalToken: '水'
          },
          {
            pictogramId: null,
            label: '头晕',
            source: 'unresolved',
            matchType: 'none',
            originalToken: '头晕'
          },
          {
            pictogramId: 'family-photo',
            label: '妈妈',
            source: 'online',
            matchType: 'online',
            originalToken: '妈妈'
          }
        ]
      },
      boards,
      { createId: () => `restored-${id++}` }
    );

    expect(restored).toEqual(
      expect.objectContaining({
        inputText: '水头晕妈妈',
        missingTokens: ['头晕'],
        matchRate: 2 / 3
      })
    );
    expect(restored.reviewItems.map(item => item.token)).toEqual([
      '水',
      '头晕',
      '妈妈'
    ]);
    expect(restored.reviewItems[0]).toEqual(
      expect.objectContaining({
        id: 'restored-0',
        source: 'corrected',
        tile: expect.objectContaining({ id: 'water' })
      })
    );
    expect(restored.reviewItems[1].tile).toBeNull();
    expect(restored.reviewItems[2]).toEqual(
      expect.objectContaining({
        id: 'restored-2',
        source: 'online',
        tile: expect.objectContaining({
          tile: expect.objectContaining({
            image: 'wxfile://family-photo.png'
          })
        })
      })
    );
    expect(restored.outputPreview).toHaveLength(2);
  });

  test('inserts a manually selected pictogram after the chosen item', () => {
    const state = buildReceiverLoopState('想水', boards, {
      preSegmented: ['想', '水'],
      createId: (() => {
        let index = 0;
        return () => 'review-' + index++;
      })()
    });
    const candidate = {
      id: 'drink',
      boardId: 'home',
      boardName: '首页',
      displayLabel: '饮料',
      labels: ['饮料'],
      synonyms: ['喝的'],
      tile: {
        id: 'drink',
        label: '饮料',
        image: '/drink.png'
      }
    };

    const inserted = insertReceiverReviewItem(
      state.reviewItems,
      'review-0',
      candidate,
      { itemId: 'review-inserted' }
    );
    const historyEntry = buildReceiverHistoryEntry('想水', inserted);

    expect(inserted.map(item => item.token)).toEqual(['想', '饮料', '水']);
    expect(inserted[1]).toEqual(
      expect.objectContaining({
        id: 'review-inserted',
        matchType: 'manual',
        source: 'manual'
      })
    );
    expect(historyEntry.pictogramSequence[1]).toEqual(
      expect.objectContaining({
        pictogramId: 'drink',
        label: '饮料',
        source: 'manual'
      })
    );
  });

  test('reports unresolved and partial matches as needing caregiver review', () => {
    const quality = buildReceiverMatchQuality([
      { tile: { id: 'exact' }, matchType: 'exact' },
      { tile: { id: 'partial' }, matchType: 'partial' },
      { tile: null, matchType: 'none' }
    ]);

    expect(quality).toMatchObject({
      totalCount: 3,
      matchedCount: 2,
      imageCount: 2,
      textOnlyCount: 0,
      missingCount: 1,
      partialCount: 1,
      matchRate: 2 / 3,
      needsReview: true
    });

    expect(
      buildReceiverMatchQuality([{ tile: { id: 'exact' }, matchType: 'exact' }])
        .needsReview
    ).toBe(false);
  });

  test('text fallback enables output without increasing pictogram coverage', () => {
    const image = { tile: { id: 'image' }, matchType: 'exact' };
    const text = { tile: { id: 'text', textOnly: true }, matchType: 'manual' };
    expect(
      buildReceiverMatchQuality([image, image, image, text, text])
    ).toMatchObject({
      totalCount: 5,
      matchedCount: 5,
      imageCount: 3,
      textOnlyCount: 2,
      missingCount: 0,
      needsReview: false
    });
    expect(buildReceiverMatchQuality([text, { tile: null }])).toMatchObject({
      imageCount: 0,
      textOnlyCount: 1,
      missingCount: 1,
      needsReview: true
    });
    expect(buildReceiverMatchQuality([])).toMatchObject({
      imageCount: 0,
      textOnlyCount: 0,
      totalCount: 0,
      needsReview: false
    });
  });

  test('ignores invalid review items when building confirmed history', () => {
    expect(buildReceiverHistoryEntry('空值保护', [null, undefined])).toEqual(
      expect.objectContaining({
        labels: [],
        output: [],
        pictogramSequence: []
      })
    );
  });

  test('uses a caregiver-resolved pictogram for a previously missing token', () => {
    const result = buildReceiverLoopState('头晕', boards, {
      preSegmented: ['头晕'],
      createId: () => 'review-dizzy',
      missingTokenRecords: [
        {
          normalizedToken: '头晕',
          status: 'resolved',
          resolvedPictogramId: 'water'
        }
      ]
    });

    expect(result.reviewItems).toEqual([
      expect.objectContaining({
        token: '头晕',
        matchType: 'manual',
        tile: expect.objectContaining({
          tile: expect.objectContaining({ id: 'water', label: '水' })
        })
      })
    ]);
    expect(result.missingTokens).toEqual([]);
    expect(result.outputPreview).toEqual([
      expect.objectContaining({ id: 'water', label: '水' })
    ]);
    expect(result.matchRate).toBe(1);
  });

  test('preserves OpenSymbols attribution in output and confirmed history', () => {
    const attribution = {
      provider: 'opensymbols',
      originalId: 'mulberry:rehab',
      name: 'OpenSymbols / mulberry',
      license: 'CC BY-SA 2.0 UK',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/uk/',
      author: 'Mulberry Symbols',
      authorUrl: 'https://mulberrysymbols.org/',
      sourceUrl: 'https://www.opensymbols.org/symbols/mulberry/rehab',
      repoKey: 'mulberry'
    };
    const reviewItems = [
      {
        id: 'review-online',
        token: '康复训练图',
        matchType: 'online',
        tile: {
          id: 'runtime:opensymbols:rehab',
          displayLabel: '康复训练',
          pictogramAttribution: attribution,
          tile: {
            id: 'runtime:opensymbols:rehab',
            label: '康复训练',
            vocalization: '康复训练',
            image: '/cached/rehab.png',
            pictogramAttribution: attribution
          }
        }
      }
    ];

    expect(buildReceiverOutputPreview(reviewItems)[0].attribution).toEqual(
      attribution
    );
    expect(
      buildReceiverHistoryEntry('康复训练图', reviewItems).pictogramSequence[0]
    ).toEqual(
      expect.objectContaining({
        source: 'opensymbols',
        attribution
      })
    );
  });

  test('preserves short-video media in preview and confirmed history', () => {
    const reviewItems = [
      {
        id: 'review-video',
        token: '喝水',
        matchType: 'manual',
        tile: {
          id: 'drink-video',
          displayLabel: '喝水动作',
          tile: {
            id: 'drink-video',
            label: '喝水动作',
            vocalization: '喝水',
            image: '/saved/drink-poster.jpg',
            mediaType: 'video',
            video: '/saved/drink.mp4'
          }
        }
      }
    ];

    expect(buildReceiverOutputPreview(reviewItems)[0]).toEqual(
      expect.objectContaining({
        mediaType: 'video',
        video: '/saved/drink.mp4'
      })
    );
    expect(buildReceiverHistoryEntry('喝水', reviewItems).output[0]).toEqual(
      expect.objectContaining({
        image: '/saved/drink-poster.jpg',
        mediaType: 'video',
        video: '/saved/drink.mp4'
      })
    );
  });

  test('excludes grammatical function words from missingTokens queue', () => {
    const words = ['把', '水', '递给', '星纹盒', '了', '一点', '吗'];
    const state = buildReceiverLoopState(words.join(''), boards, { preSegmented: words });
    expect(state.reviewItems.map(item => item.token)).toEqual(words);
    expect(state.reviewItems.find(item => item.token === '水').tile.tile.id).toBe('water');
    expect(state.missingTokens).toContain('星纹盒');
    for (const word of ['把', '了', '一点', '吗']) expect(state.missingTokens).not.toContain(word);
  });
});
