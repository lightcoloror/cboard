import {
  MAX_TRANSITION_BIGRAMS,
  MAX_TRANSITION_TRIGRAMS,
  PICTOGRAM_ORDERING_SCHEMA_VERSION,
  TRANSITION_HALF_LIFE_MS,
  getManualPictogramOrder,
  getPictogramUsageCount,
  getTransitionCooccurrenceScore,
  movePictogramManualOrder,
  normalizePictogramOrderingState,
  recordConfirmedSequence,
  recordPictogramUsage,
  sortPictogramsForDisplay
} from './pictogramOrdering';
import { createDevicePrivatePictogramAttribution } from './pictogramAttribution';

const tiles = [
  { id: 'folder', label: '饮食', loadBoard: 'food' },
  { id: 'water', label: '水' },
  { id: 'rice', label: '米饭' },
  { id: 'apple', label: '苹果' }
];

describe('pictogram ordering', () => {
  test('uses fixed manual order by default and restores a saved override', () => {
    const state = {
      manualOrderByBoard: {
        home: ['folder', 'apple', 'water', 'rice']
      }
    };

    expect(
      sortPictogramsForDisplay(tiles, 'manual', state, 'home').map(
        tile => tile.id
      )
    ).toEqual(['folder', 'apple', 'water', 'rice']);
  });

  test('sorts by actual usage with manual order as the stable tiebreaker', () => {
    let state = normalizePictogramOrderingState({
      manualOrderByBoard: {
        home: ['folder', 'apple', 'water', 'rice']
      }
    });
    state = recordPictogramUsage(state, 'home', 'water', 100);
    state = recordPictogramUsage(state, 'home', 'rice', 200);
    state = recordPictogramUsage(state, 'home', 'rice', 300);

    expect(
      sortPictogramsForDisplay(tiles, 'popularity', state, 'home').map(
        tile => tile.id
      )
    ).toEqual(['folder', 'rice', 'water', 'apple']);
    expect(getPictogramUsageCount(state, 'home', 'rice')).toBe(2);
  });

  test('moves only expression tiles and keeps navigation positions stable', () => {
    const state = movePictogramManualOrder(tiles, {}, 'home', 'rice', 'up');

    expect(getManualPictogramOrder(tiles, state, 'home')).toEqual([
      'folder',
      'rice',
      'water',
      'apple'
    ]);
    expect(
      movePictogramManualOrder(tiles, state, 'home', 'folder', 'down')
    ).toEqual(state);
  });

  test('keeps manual order and usage counters independent', () => {
    const ordered = movePictogramManualOrder(tiles, {}, 'home', 'apple', 'up');
    const used = recordPictogramUsage(ordered, 'home', 'water', 456);

    expect(getManualPictogramOrder(tiles, used, 'home')).toEqual([
      'folder',
      'water',
      'apple',
      'rice'
    ]);
    expect(used.usageByTileKey['home:water']).toEqual({
      count: 1,
      lastUsedAt: 456
    });
  });

  test('upgrades v1 persisted state losslessly to schemaVersion 2 and sanitizes malformed values', () => {
    expect(
      normalizePictogramOrderingState({
        schemaVersion: 1,
        manualOrderByBoard: { home: ['water', '', 'water'] },
        usageByTileKey: {
          'home:water': { count: '2.8', lastUsedAt: '123' },
          broken: { count: -1 }
        },
        transitions: {
          bigrams: {
            'pos:label:喝->label:热水': { count: '3.9', lastUsedAt: '1000' },
            'pos:person:secret->label:水': { count: 9, lastUsedAt: 2000 },
            malformed_key: { count: 5, lastUsedAt: 1000 }
          }
        }
      })
    ).toEqual({
      schemaVersion: PICTOGRAM_ORDERING_SCHEMA_VERSION,
      manualOrderByBoard: { home: ['water'] },
      usageByTileKey: {
        'home:water': { count: 2, lastUsedAt: 123 }
      },
      transitions: {
        bigrams: {
          'pos:label:喝->label:热水': { count: 3, lastUsedAt: 1000 }
        },
        trigrams: {}
      }
    });
  });

  test('records commit-only 2/3-gram co-occurrences and isolates negation polarity', () => {
    const me = { id: 'me', label: '我' };
    const want = { id: 'want', label: '要' };
    const dontWant = { id: 'no', label: '不要' };
    const drink = {
      id: 'drink',
      label: '喝',
      keyPath: 'symbol.drinkType.drink'
    };
    const coldWater = { id: 'cold', label: '冷水' };
    const hotWater = { id: 'hot', label: '热水' };
    const now = 1766560000000;

    let state = normalizePictogramOrderingState(null);
    for (let i = 0; i < 4; i += 1) {
      state = recordConfirmedSequence(
        state,
        [me, dontWant, drink, coldWater],
        now + i
      );
    }

    // Negated sequence must NOT pollute affirmative "我 -> 要 -> 喝"
    expect(
      getTransitionCooccurrenceScore(state, [me, want, drink], coldWater, {
        now: now + 10
      })
    ).toBe(0);
    // Negated sequence MUST boost "冷水" under negated "我 -> 不要 -> 喝"
    expect(
      getTransitionCooccurrenceScore(state, [me, dontWant, drink], coldWater, {
        now: now + 10
      })
    ).toBeGreaterThan(0.6);

    // Affirmative confirmations record under pos: and apply cold-start damping at count=1
    const onceState = recordConfirmedSequence(state, [drink, hotWater], now);
    const onceScore = getTransitionCooccurrenceScore(
      onceState,
      [drink],
      hotWater,
      { now }
    );
    const twiceState = recordConfirmedSequence(
      onceState,
      [drink, hotWater],
      now + 100
    );
    const twiceScore = getTransitionCooccurrenceScore(
      twiceState,
      [drink],
      hotWater,
      { now: now + 100 }
    );
    expect(onceScore).toBeGreaterThan(0);
    expect(twiceScore).toBeGreaterThan(onceScore * 2);

    // 14-day half-life decay reduces stale co-occurrence scores
    const decayedScore = getTransitionCooccurrenceScore(
      twiceState,
      [drink],
      hotWater,
      { now: now + 100 + TRANSITION_HALF_LIFE_MS * 2 }
    );
    expect(decayedScore).toBeLessThan(twiceScore);
  });

  test('keeps the entire negated sequence out of affirmative learning', () => {
    const me = { id: 'me', label: '我' };
    const today = { id: 'today', label: '今天' };
    const no = { id: 'no', label: '不要', semanticRecord: { conceptId: 'custom-42' } };
    const drink = { id: 'drink', label: '喝' };
    const water = { id: 'water', label: '水' };
    const dirty = { count: 3, lastUsedAt: 1000 };
    const state = recordConfirmedSequence({
      schemaVersion: 2,
      transitions: {
        bigrams: {
          'pos:label:我->concept:custom-42': dirty,
          'pos:label:我->label:今天': dirty,
          'neg:label:喝->label:水': dirty
        },
        trigrams: { 'pos:label:我|label:今天->concept:custom-42': dirty }
      }
    }, [me, today, no, drink, water], 2000);

    expect(Object.keys(state.transitions.bigrams)).toEqual([
      'neg:label:喝->label:水',
      'neg:concept:custom-42->label:喝'
    ]);
    expect(Object.keys(state.transitions.trigrams)).toEqual([
      'neg:label:今天|concept:custom-42->label:喝',
      'neg:concept:custom-42|label:喝->label:水'
    ]);
    expect(getTransitionCooccurrenceScore(state, [me, today], no)).toBe(0);
    expect(getTransitionCooccurrenceScore(state, [me, today], drink)).toBe(0);
    expect(getTransitionCooccurrenceScore(state, [me, today, no, drink], water))
      .toBeGreaterThan(0);
  });

  test('never records private person tiles or contradictory cross-polarity edges and enforces capacity bounds', () => {
    const privatePerson = {
      id: 'p1',
      label: '老伴',
      personId: 'person-spouse',
      communication: { semanticDomain: 'people' }
    };
    const devicePrivate = {
      id: 'p2',
      label: '护工',
      pictogramAttribution: createDevicePrivatePictogramAttribution({
        boardId: 'root',
        tileId: 'p2',
        label: '护工'
      })
    };
    const water = { id: 'w', label: '水' };
    const dontWant = { id: 'no', label: '不要' };
    const want = { id: 'yes-want', label: '要' };

    let state = recordConfirmedSequence(
      {},
      [privatePerson, water, devicePrivate],
      1000
    );
    state = recordConfirmedSequence(state, [dontWant, want], 1000);
    expect(state.transitions.bigrams).toEqual({});
    expect(state.transitions.trigrams).toEqual({});

    // Capacity eviction: > 400 bigrams and > 200 trigrams evict oldest decayed items
    const bigrams = {};
    for (let i = 0; i < MAX_TRANSITION_BIGRAMS + 25; i += 1) {
      bigrams[`pos:label:a${i}->label:b${i}`] = {
        count: 2,
        lastUsedAt: 1000 + i * 1000
      };
    }
    const trigrams = {};
    for (let i = 0; i < MAX_TRANSITION_TRIGRAMS + 15; i += 1) {
      trigrams[`pos:label:a${i}|label:b${i}->label:c${i}`] = {
        count: 2,
        lastUsedAt: 1000 + i * 1000
      };
    }
    const capped = normalizePictogramOrderingState({
      transitions: { bigrams, trigrams }
    });
    expect(Object.keys(capped.transitions.bigrams)).toHaveLength(
      MAX_TRANSITION_BIGRAMS
    );
    expect(Object.keys(capped.transitions.trigrams)).toHaveLength(
      MAX_TRANSITION_TRIGRAMS
    );
    expect(
      capped.transitions.bigrams['pos:label:a0->label:b0']
    ).toBeUndefined();
    expect(
      capped.transitions.bigrams[
        `pos:label:a${MAX_TRANSITION_BIGRAMS + 24}->label:b${MAX_TRANSITION_BIGRAMS + 24}`
      ]
    ).toBeDefined();
  });
});
