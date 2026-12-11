import { createBoardDTO } from './dto';
import {
  hasDosageOrQuantityMismatch,
  searchCatalogWithMiniSearch
} from './offlineFuzzyPictogramSearch';
import {
  EXPRESSION_PICTOGRAM_MATCH_TYPES,
  filterReceiverSwapCatalog,
  searchExpressionPictograms
} from './expressionPictogramSearch';

function createBoard(id, name, tiles) {
  return createBoardDTO({
    id,
    name,
    layout: {
      columns: Math.max(1, tiles.length),
      rows: 1,
      tileIds: tiles.map(tile => tile.id)
    },
    tiles
  });
}

const boards = [
  createBoard('medical', '医疗护理', [
    {
      id: 'painkiller',
      label: '止痛药',
      communication: { synonyms: ['止疼片'] }
    },
    { id: 'glucose', label: '测血糖' },
    { id: 'suction', label: '吸痰' },
    { id: 'glasses-case', label: '眼镜盒' },
    { id: 'medicine', label: '吃药' }
  ]),
  createBoard('daily', '日常与冷热', [
    { id: 'water', label: 'water' },
    { id: 'cold-water', label: '冷水' },
    { id: 'hot-water', label: '热水' },
    { id: 'before-meal', label: '饭前' },
    { id: 'after-meal', label: '饭后' },
    { id: 'open-action', label: '打开' },
    { id: 'close-action', label: '关闭' },
    { id: 'dad', label: '爸爸' },
    { id: 'mom', label: '妈妈' },
    {
      id: 'blocked-pill',
      label: '止痛水',
      communication: { excludeTokens: ['止疼药'] }
    },
    {
      id: 'synonym-only',
      label: '护眼盒',
      communication: { synonyms: ['眼镜盒'] }
    }
  ])
];

describe('offline fuzzy pictogram search with MiniSearch', () => {
  test.each([
    ['止疼药', 'painkiller', '止痛药'],
    ['测雪糖', 'glucose', '测血糖'],
    ['吸淡', 'suction', '吸痰'],
    ['眼境盒', 'glasses-case', '眼镜盒']
  ])(
    'recovers common typo %s -> %s (%s)',
    (typoQuery, expectedId, expectedText) => {
      const result = searchExpressionPictograms(boards, typoQuery);
      expect(result.matches.length).toBeGreaterThan(0);
      expect(result.matches[0].tile.id).toBe(expectedId);
      expect(result.matches[0].matchedText).toBe(expectedText);
      expect(result.matches[0].matchType).toBe(
        EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzyLabel
      );
    }
  );

  test('supports CJK prefix and Latin prefix/typo matching while ranking deterministic matches first', () => {
    const cjkPrefix = searchExpressionPictograms(boards, '止痛');
    expect(cjkPrefix.matches[0].tile.id).toBe('painkiller');
    expect(cjkPrefix.matches[0].matchType).toBe(
      EXPRESSION_PICTOGRAM_MATCH_TYPES.labelPrefix
    );

    const latinPrefix = searchExpressionPictograms(boards, 'wat');
    expect(latinPrefix.matches[0].tile.id).toBe('water');
    expect(latinPrefix.matches[0].matchType).toBe(
      EXPRESSION_PICTOGRAM_MATCH_TYPES.labelPrefix
    );

    const latinTypo = searchExpressionPictograms(boards, 'watr');
    expect(latinTypo.matches[0].tile.id).toBe('water');
    expect(latinTypo.matches[0].matchType).toBe(
      EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzyLabel
    );

    const mixedBoards = [
      createBoard('ranking', '排序', [
        { id: 'fuzzy-hit', label: '止痛药' },
        { id: 'contains-hit', label: '买止疼药' },
        {
          id: 'exact-syn',
          label: '药片',
          communication: { synonyms: ['止疼药'] }
        }
      ])
    ];
    const ranked = searchExpressionPictograms(mixedBoards, '止疼药');
    expect(ranked.matches.map(m => m.tile.id)).toEqual([
      'exact-syn',
      'contains-hit',
      'fuzzy-hit'
    ]);
    expect(ranked.matches.map(m => m.matchType)).toEqual([
      EXPRESSION_PICTOGRAM_MATCH_TYPES.exactSynonym,
      EXPRESSION_PICTOGRAM_MATCH_TYPES.labelContains,
      EXPRESSION_PICTOGRAM_MATCH_TYPES.fuzzyLabel
    ]);
  });

  test.each([
    ['半片', '两片'],
    ['一片', '两片'],
    ['1片', '2片'],
    ['1片', '11片'],
    ['半片', '每天两片'],
    ['冰水', '温水'],
    ['热水', '温水'],
    ['冷水', '温水'],
    ['降压药', '升压药'],
    ['止痛药', '止吐药'],
    ['降糖', '升糖'],
    ['内服', '外用'],
    ['吃药', '不吃药'],
    ['吃', '不吃'],
    ['吃药', '禁止吃药'],
    ['吃药', '严禁吃药'],
    ['吃药', '拒绝吃药']
  ])('blocks %s and %s in both directions', (left, right) => {
    const contrastBoards = [
      createBoard('contrast', '对照', [
        { id: 'left', label: left },
        { id: 'right', label: right }
      ])
    ];
    for (const [query, expectedId] of [[left, 'left'], [right, 'right']]) {
      const { matches } = searchExpressionPictograms(contrastBoards, query);
      expect(matches.map(match => match.tile.id)).toEqual([expectedId]);
      expect(matches[0].matchType).toBe(
        EXPRESSION_PICTOGRAM_MATCH_TYPES.exactLabel
      );
    }
  });

  test.each([
    ['止痛药', '止吐药'],
    ['1片', '11片'],
    ['吃药', '禁止吃药'],
    ['吃药', '严禁吃药'],
    ['吃药', '拒绝吃药']
  ])(
    'filters unsafe alternatives for %s and %s in fuzzy and swap search',
    (left, right) => {
      const catalog = [{ labels: [left] }, { labels: [right] }];
      for (const [index, item] of catalog.entries()) {
        const [query] = item.labels;
        expect(
          searchCatalogWithMiniSearch(catalog, query).map(hit => hit.index)
        ).toEqual([index]);
        expect(filterReceiverSwapCatalog(catalog, query)).toEqual([item]);
      }
    }
  );

  test('accepts the verified medication typo in swap search', () => {
    const painkiller = { labels: ['止痛药'] };
    expect(filterReceiverSwapCatalog([painkiller], '止疼药')).toEqual([
      painkiller
    ]);
  });

  test.each(
    [
      Array.from({ length: 25 }, (_, index) => ({ labels: [`吃药${index}`] })),
      Array.from({ length: 25 }, (_, index) => ({
        labels: ['记得吃药'],
        id: index
      }))
    ].map(catalog => [catalog])
  )('ranks exact swap labels ahead of earlier partial matches', catalog => {
    const exact = { labels: ['吃药'] };
    const synonym = { labels: ['药'], synonyms: ['吃药'] };
    const results = filterReceiverSwapCatalog(
      [...catalog, synonym, exact],
      '吃药'
    );
    expect(results.slice(0, 2)).toEqual([exact, synonym]);
    expect(results.filter(item => item === exact)).toHaveLength(1);
  });

  test('allows a manual exact swap label override of excludeTokens', () => {
    const exact = { labels: ['吃药'], excludeTokens: ['吃药'] };
    const synonym = {
      labels: ['药'],
      synonyms: ['吃药'],
      excludeTokens: ['吃药']
    };
    const contains = { labels: ['记得吃药'], excludeTokens: ['吃药'] };
    expect(
      filterReceiverSwapCatalog([synonym, contains, exact], '吃药')
    ).toEqual([exact]);
  });

  test('blocks polarity changes through synonyms and label prefixes', () => {
    const negativeBoards = [
      createBoard('negation', '否定', [
        {
          id: 'negative-synonym',
          label: '拒绝',
          communication: { synonyms: ['不吃药'] }
        },
        { id: 'negative-prefix', label: '吃药不舒服' }
      ])
    ];
    expect(searchExpressionPictograms(negativeBoards, '吃药').matches).toEqual(
      []
    );
  });

  test('compares all numerals in order and canonicalizes equal quantities and units', () => {
    expect(hasDosageOrQuantityMismatch('一次两片', '两次一片')).toBe(true);
    expect(hasDosageOrQuantityMismatch('两片', '药片')).toBe(true);
    expect(hasDosageOrQuantityMismatch('2mg', '2g')).toBe(true);
    expect(hasDosageOrQuantityMismatch('二片', '两片')).toBe(false);
    expect(hasDosageOrQuantityMismatch('一片', '1片')).toBe(false);
    expect(hasDosageOrQuantityMismatch('半片', '0.5片')).toBe(false);
    expect(hasDosageOrQuantityMismatch('２ ml', '两毫升')).toBe(false);
  });

  test('requires a shared stem and restricts short CJK window matches', () => {
    expect(searchCatalogWithMiniSearch([{ labels: ['胃药'] }], '感药')).toEqual(
      []
    );
    const catalog = [{ labels: ['容易吸痰'] }, { labels: ['吸淡说明'] }];
    expect(
      searchCatalogWithMiniSearch(catalog, '吸淡').map(hit => hit.index)
    ).toEqual([1]);
  });

  test('enforces fail-closed excludeTokens, 1-char guard, and antonym/negation safety boundaries', () => {
    // excludeTokens must block even if fuzzy edit distance <= 2
    const excluded = searchExpressionPictograms(boards, '止疼药');
    expect(excluded.matches.map(m => m.tile.id)).not.toContain('blocked-pill');

    // 1-char query must never trigger fuzzy expansion
    const singleChar = searchExpressionPictograms(boards, '吸');
    expect(singleChar.matches.every(m => m.matchType !== 'fuzzy-label')).toBe(
      true
    );

    // Antonyms must never cross-match
    expect(
      searchExpressionPictograms(boards, '冷水').matches.map(m => m.tile.id)
    ).not.toContain('hot-water');
    expect(
      searchExpressionPictograms(boards, '饭前').matches.map(m => m.tile.id)
    ).not.toContain('after-meal');
    expect(
      searchExpressionPictograms(boards, '打开').matches.map(m => m.tile.id)
    ).not.toContain('close-action');
    expect(
      searchExpressionPictograms(boards, '爸爸').matches.map(m => m.tile.id)
    ).not.toContain('mom');

    // Negation flip must never fuzzy-match affirmative action
    expect(
      searchExpressionPictograms(boards, '别吃药').matches.map(m => m.tile.id)
    ).not.toContain('medicine');
  });
});
