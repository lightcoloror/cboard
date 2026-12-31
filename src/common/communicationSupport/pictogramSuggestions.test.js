import React from 'react';
import { shallow } from 'enzyme';
import * as suggestionEngine from './pictogramSuggestions';
import * as localData from './localData';
import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import {
  PICTOGRAM_SUGGESTION_MODES,
  buildExpressionPictogramSuggestions
} from './pictogramSuggestions';
import { PREDICTION_ROLES, inferPictogramRole } from './predictionSlots';
import { RECEIVER_CONTEXT_TTL_MS } from './receiverContextReranker';
import { recordConfirmedSequence } from './pictogramOrdering';
import { createBoardDTO } from './dto';
import { createDevicePrivatePictogramAttribution } from './pictogramAttribution';
import {
  appendCommunicationHistory,
  loadPictogramOrdering,
  resetConversationSession
} from './localData';
import { Board } from '../../components/Board/Board.component';
import QuickSuggestionTrack from '../../components/Board/CommunicationSupport/QuickSuggestionTrack';

jest.mock('../../components/Board/CommunicationSupport', () => 'CommunicationSupportFeature');
jest.mock('../../components/Board/Board.messages', () => ({
  editTitle: { id: 'cboard.components.Board.editTitle', defaultMessage: 'Edit Board Title' },
  boardTitle: { id: 'cboard.components.Board.boardTitle', defaultMessage: 'Board Title' },
  boardEditTitleCancel: { id: 'cboard.components.Board.boardEditTitleCancel', defaultMessage: 'Cancel' },
  boardEditTitleAccept: { id: 'cboard.components.Board.boardEditTitleAccept', defaultMessage: 'Accept' }
}));

function createTile(id, category, options = {}) {
  return {
    id,
    label: options.label || id,
    labelKey: options.labelKey || '',
    image: options.image || '',
    loadBoard: options.loadBoardId || '',
    tuyujiaCategory: category
  };
}

function createBoard(id, tiles) {
  return createBoardDTO({
    id,
    name: id,
    layout: {
      columns: Math.max(1, tiles.length),
      rows: 1,
      tileIds: tiles.map(tile => tile.id)
    },
    tiles
  });
}

function buildBundledLocalizedBoards() {
  return boardsFixture.advanced.map(board =>
    createBoardDTO({
      ...board,
      name:
        board.name ||
        (board.nameKey && zhMessages[board.nameKey]) ||
        board.id,
      tiles: (board.tiles || []).map(tile => ({
        ...tile,
        label:
          tile.label ||
          (tile.labelKey ? zhMessages[tile.labelKey] : '') ||
          ''
      }))
    })
  );
}

function findBundledTile(localizedBoards, label, preferredBoardId = '') {
  if (preferredBoardId) {
    const preferredBoard = localizedBoards.find(b => b.id === preferredBoardId);
    const hit =
      preferredBoard &&
      preferredBoard.tiles.find(t => !t.loadBoardId && t.label === label);
    if (hit) return hit;
  }
  for (let i = 0; i < localizedBoards.length; i += 1) {
    const hit = localizedBoards[i].tiles.find(
      t => !t.loadBoardId && t.label === label
    );
    if (hit) return hit;
  }
  throw new Error(`Bundled tile not found: ${label}`);
}

const rootBoard = createBoard('root', [
  createTile('folder', 'navigation', {
    label: '饮食',
    loadBoardId: 'food'
  })
]);
const foodBoard = createBoard('food', [
  createTile('water', 'drink', { label: '水' }),
  createTile('tea', 'drink', { label: '茶' }),
  createTile('juice', 'drink', { label: '果汁' }),
  createTile('rice', 'food', { label: '米饭' })
]);
const [water, tea, juice] = foodBoard.tiles;
const boards = [rootBoard, foodBoard];
const bundledBoards = buildBundledLocalizedBoards();

describe('expression pictogram suggestions', () => {
  test('shows recently used expression tiles when the sequence is empty', () => {
    const result = buildExpressionPictogramSuggestions(boards, [], {
      usageByTileKey: {
        'food:water': { count: 2, lastUsedAt: 200 },
        'food:tea': { count: 5, lastUsedAt: 100 },
        'root:folder': { count: 99, lastUsedAt: 999 }
      }
    });

    expect(result.mode).toBe(PICTOGRAM_SUGGESTION_MODES.recent);
    expect(result.contextActive).toBe(false);
    expect(result.tiles.map(tile => tile.id)).toEqual(['water', 'tea']);
  });

  test('suggests popular tiles from the last selected category', () => {
    const result = buildExpressionPictogramSuggestions(boards, [water], {
      usageByTileKey: {
        'food:tea': { count: 2, lastUsedAt: 100 },
        'food:juice': { count: 4, lastUsedAt: 50 },
        'food:rice': { count: 20, lastUsedAt: 500 }
      }
    });

    expect(result).toEqual({
      mode: PICTOGRAM_SUGGESTION_MODES.next,
      category: 'drink',
      contextActive: false,
      tiles: [juice, tea]
    });
  });

  test('excludes every already selected tile and respects the limit', () => {
    const result = buildExpressionPictogramSuggestions(
      boards,
      [water, tea],
      {},
      { limit: 1 }
    );

    expect(result.tiles).toEqual([juice]);
  });

  test('resolves legacy output without boardId through the active board', () => {
    const result = buildExpressionPictogramSuggestions(
      boards,
      [{ id: 'water', label: '水' }],
      {},
      { activeBoardId: 'food' }
    );

    expect(result.category).toBe('drink');
    expect(result.tiles.map(tile => tile.id)).toEqual(['tea', 'juice']);
  });

  test('does not invent recent suggestions before any tile was used', () => {
    expect(buildExpressionPictogramSuggestions(boards, [], {}).tiles).toEqual(
      []
    );
  });

  test('H26 pairs drink with water, tea and milk across categories, blocks modal/negation pollution, and dedupes repeated concepts', () => {
    const coreBoard = createBoard('core', [
      createTile('dont-want', 'core', {
        label: '不要',
        image: '/symbols/no.png'
      }),
      createTile('i-want-core', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      })
    ]);
    const drinkBoard = createBoard('drinks', [
      createTile('drink', 'drink', { label: '喝' }),
      createTile('water-d', 'drink', { label: '水' }),
      createTile('tea-d', 'drink', { label: '茶' }),
      createTile('milk-d', 'drink', { label: '牛奶' }),
      createTile('cup-1', 'drink', {
        label: '杯子',
        labelKey: 'symbol.drinkContainersAndMeasures.cup',
        image: '/symbols/cup.svg'
      }),
      createTile('cup-2', 'drink', {
        label: '杯子',
        labelKey: 'symbol.drinkContainersAndMeasures.cup',
        image: '/symbols/cup.svg'
      }),
      createTile('i-want-1', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      })
    ]);
    const extraBoard = createBoard('extra', [
      createTile('cup-3', 'drink', {
        label: '杯子',
        labelKey: 'symbol.drinkContainersAndMeasures.cup',
        image: '/symbols/cup.svg'
      })
    ]);
    const drinkTile = drinkBoard.tiles[0];
    const originalDrinkIds = drinkBoard.layout.tileIds.slice();

    const result = buildExpressionPictogramSuggestions(
      [coreBoard, drinkBoard, extraBoard],
      [drinkTile],
      {
        usageByTileKey: {
          'drinks:i-want-1': { count: 99, lastUsedAt: 999 },
          'drinks:cup-1': { count: 98, lastUsedAt: 998 },
          'drinks:cup-2': { count: 97, lastUsedAt: 997 },
          'extra:cup-3': { count: 96, lastUsedAt: 996 }
        }
      },
      { activeBoardId: 'drinks', limit: 6 }
    );

    expect(result.mode).toBe(PICTOGRAM_SUGGESTION_MODES.next);
    expect(result.tiles.slice(0, 3).map(tile => tile.label)).toEqual([
      '水',
      '茶',
      '牛奶'
    ]);
    expect(result.tiles.map(tile => tile.label)).not.toContain('不要');
    expect(result.tiles.map(tile => tile.label)).not.toContain('我想');
    expect(result.tiles.filter(tile => tile.label === '杯子')).toHaveLength(1);
    expect(drinkBoard.layout.tileIds).toEqual(originalDrinkIds);
  });

  test('H26 pairs water with drink, give-to-me (or give fallback) and dont-want without duplicating synonyms', () => {
    const withHandToMe = [
      createBoard('b1', [
        createTile('water', 'drink', { label: '水' }),
        createTile('drink', 'action', { label: '喝' }),
        createTile('hand-me', 'action', { label: '递给我' }),
        createTile('give', 'action', { label: '给' }),
        createTile('dont-want', 'core', { label: '不要' })
      ])
    ];
    const result1 = buildExpressionPictogramSuggestions(
      withHandToMe,
      [withHandToMe[0].tiles[0]],
      {}
    );
    expect(result1.tiles.map(tile => tile.label)).toEqual([
      '喝',
      '递给我',
      '不要'
    ]);

    const withGiveFallback = [
      createBoard('b2', [
        createTile('water', 'drink', { label: '水' }),
        createTile('drink', 'action', { label: '喝' }),
        createTile('give', 'action', { label: '给' }),
        createTile('give-me', 'action', { label: '给我' }),
        createTile('dont-want', 'core', { label: '不要' })
      ])
    ];
    const result2 = buildExpressionPictogramSuggestions(
      withGiveFallback,
      [withGiveFallback[0].tiles[0]],
      {}
    );
    expect(result2.tiles.map(tile => tile.label)).toEqual([
      '喝',
      '给我',
      '不要'
    ]);
  });

  test('H26 never auto-suggests personal people tiles and keeps distinct semantic concepts', () => {
    const boardWithDrink = createBoard('d', [
      createTile('drink', 'drink', { label: '喝' }),
      createTile('water-dup-1', 'drink', { label: '杯子' }),
      createTile('water-dup-2', 'drink', { label: '杯子' }),
      createTile('person-1', 'drink', { label: '水' }),
      createTile('private-1', 'drink', { label: '茶' })
    ]);
    boardWithDrink.tiles[1].semanticRecord = { conceptId: 'cup-glass' };
    boardWithDrink.tiles[2].semanticRecord = { conceptId: 'cup-mug' };
    boardWithDrink.tiles[3].personId = 'person-a';
    boardWithDrink.tiles[3].communication.semanticDomain = 'people';
    boardWithDrink.tiles[4].pictogramAttribution = createDevicePrivatePictogramAttribution({
      boardId: 'd',
      tileId: 'private-1',
      label: '茶'
    });

    const resultWithDrink = buildExpressionPictogramSuggestions(
      [boardWithDrink],
      [boardWithDrink.tiles[0]],
      {
        usageByTileKey: {
          'd:person-1': { count: 100, lastUsedAt: 1000 },
          'd:private-1': { count: 99, lastUsedAt: 999 }
        }
      },
      { activeBoardId: 'd' }
    );
    expect(resultWithDrink.tiles.map(tile => tile.id)).toEqual([
      'water-dup-1',
      'water-dup-2'
    ]);
    expect(
      resultWithDrink.tiles.some(tile =>
        ['person-1', 'private-1'].includes(tile.id)
      )
    ).toBe(false);
  });

  test('H26 returns empty when no curated collocation or same-category match exists', () => {
    const soloBoard = createBoard('solo', [
      createTile('alone', 'unique-cat', { label: '未知词卡' }),
      createTile('other', 'other-cat', { label: '别的' })
    ]);
    expect(
      buildExpressionPictogramSuggestions(
        [soloBoard],
        [soloBoard.tiles[0]],
        {}
      ).tiles
    ).toEqual([]);
  });

  test('H26 hits the independent hand-to-me vector card from bundled boards after selecting water', () => {
    const waterBoard = bundledBoards.find(board =>
      board.tiles.some(tile => tile.label === '水')
    );
    const waterTile = waterBoard.tiles.find(tile => tile.label === '水');

    const afterWater = buildExpressionPictogramSuggestions(
      bundledBoards,
      [waterTile],
      {},
      { activeBoardId: waterBoard.id, limit: 6 }
    );
    const handToMeTile = afterWater.tiles.find(
      tile => tile.id === 'tuyujia-hand-to-me'
    );
    expect(handToMeTile).toMatchObject({
      id: 'tuyujia-hand-to-me',
      label: '递给我',
      image: '/symbols/tuyujia/hand-to-me.svg'
    });
    expect(afterWater.tiles.map(tile => tile.label)).toContain('递给我');
    expect(afterWater.tiles.map(tile => tile.label)).not.toContain('给');

    const afterHandToMe = buildExpressionPictogramSuggestions(
      bundledBoards,
      [handToMeTile],
      {},
      { activeBoardId: 'tuyujia-reviewed-common-v1', limit: 6 }
    );
    expect(afterHandToMe.tiles.slice(0, 4).map(tile => tile.label)).toEqual([
      '水',
      '茶',
      '手机',
      '药'
    ]);
  });

  describe('Batch 13.1C Four-Layer Offline Prediction Engine (5 Core Scenarios)', () => {
    test('Layer 1 assigns roles to all bundled cards, including cards without a category', () => {
      let totalNonNav = 0;
      let uncategorizedCount = 0;
      let unknownRoleCount = 0;

      bundledBoards.forEach(board => {
        board.tiles.forEach(tile => {
          if (tile.loadBoardId) return;
          totalNonNav += 1;
          if (!tile.communication.category) {
            uncategorizedCount += 1;
          }
          if (inferPictogramRole(tile, board.id) === PREDICTION_ROLES.unknown) {
            unknownRoleCount += 1;
          }
        });
      });

      expect(totalNonNav).toBeGreaterThanOrEqual(890);
      expect(uncategorizedCount).toBeGreaterThanOrEqual(700);
      expect(unknownRoleCount).toBe(0);
    });

    test('Scenario 1 ("我 -> 要 -> ?"): suggests high-frequency care actions without "不要" or pronouns "你/他"', () => {
      const meTile = findBundledTile(bundledBoards, '我', 'pi-core-words-v1');
      const wantTile = findBundledTile(bundledBoards, '要', 'root');

      const result = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, wantTile],
        {},
        { activeBoardId: 'root', limit: 8 }
      );
      const labels = result.tiles.map(t => t.label);

      expect(labels).toEqual([
        '喝',
        '水',
        '吃',
        '我想上厕所',
        '吃药',
        '帮帮我',
        '休息',
        '递给我'
      ]);
      expect(labels).not.toContain('不要');
      expect(labels).not.toContain('不');
      expect(labels).not.toContain('你');
      expect(labels).not.toContain('他');

      // Personal confirmed co-occurrence adapts habitual demand to #1
      const takeMedTile = findBundledTile(bundledBoards, '吃药');
      let learnedState = {};
      for (let i = 0; i < 4; i += 1) {
        learnedState = recordConfirmedSequence(
          learnedState,
          [meTile, wantTile, takeMedTile],
          1766560000000 + i
        );
      }
      const personalized = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, wantTile],
        learnedState,
        { activeBoardId: 'root', limit: 8, now: 1766560001000 }
      );
      expect(personalized.tiles[0].label).toBe('吃药');
    });

    test('Scenario 2 ("喝 -> ?" & "我 -> 要 -> 喝 -> ?" & "我 -> 喝 -> 水 -> ?"): keeps pure drink/utensil slot, learns temperature habit, and converges at clause end', () => {
      const meTile = findBundledTile(bundledBoards, '我', 'pi-core-words-v1');
      const wantTile = findBundledTile(bundledBoards, '要', 'root');
      const drinkTile = findBundledTile(bundledBoards, '喝', 'HJmKTw2vT-');
      const waterTile = findBundledTile(bundledBoards, '水', 'HJmKTw2vT-');
      const hotWaterTile = findBundledTile(bundledBoards, '热水', 'HJmKTw2vT-');

      const afterDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [drinkTile],
        {},
        { activeBoardId: 'HJmKTw2vT-', limit: 8 }
      );
      expect(afterDrink.tiles.map(t => t.label)).toEqual([
        '水',
        '热水',
        '冷水',
        '茶',
        '牛奶',
        '吸管',
        '橙汁',
        '苹果汁'
      ]);

      const afterMeWantDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, wantTile, drinkTile],
        {},
        { activeBoardId: 'HJmKTw2vT-', limit: 8 }
      );
      const meWantDrinkLabels = afterMeWantDrink.tiles.map(t => t.label);
      expect(meWantDrinkLabels).toEqual([
        '水',
        '热水',
        '冷水',
        '茶',
        '牛奶',
        '吸管',
        '橙汁',
        '苹果汁'
      ]);
      expect(meWantDrinkLabels).not.toContain('不要');
      expect(meWantDrinkLabels).not.toContain('我想');
      expect(meWantDrinkLabels).not.toContain('吃');

      // Personal temperature learning ("喝 -> 热水" confirmed 4 times moves "热水" to #1)
      let learnedHot = {};
      for (let i = 0; i < 4; i += 1) {
        learnedHot = recordConfirmedSequence(
          learnedHot,
          [drinkTile, hotWaterTile],
          1766560000000 + i
        );
      }
      const adaptedAfterDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [drinkTile],
        learnedHot,
        { activeBoardId: 'HJmKTw2vT-', limit: 8, now: 1766560001000 }
      );
      expect(adaptedAfterDrink.tiles[0].label).toBe('热水');

      // Complete-clause convergence ("我 -> 喝 -> 水 -> ?"): modifiers/utensils/politeness only
      const afterCompleteDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, drinkTile, waterTile],
        {},
        { activeBoardId: 'HJmKTw2vT-', limit: 8 }
      );
      const convergedLabels = afterCompleteDrink.tiles.map(t => t.label);
      expect(convergedLabels.slice(0, 5)).toEqual([
        '热水',
        '冷水',
        '吸管',
        '递给我',
        '谢谢'
      ]);
      expect(convergedLabels).not.toContain('鸡蛋');
      expect(convergedLabels).not.toContain('橙汁');
      expect(convergedLabels).not.toContain('不要');
    });

    test('Scenario 3 ("不要 -> ?" & "我 -> 不要 -> 喝 -> ?" & "不 -> ?"): enforces negation polarity guardrail and isolates negated habits', () => {
      const meTile = findBundledTile(bundledBoards, '我', 'pi-core-words-v1');
      const wantTile = findBundledTile(bundledBoards, '要', 'root');
      const dontWantTile = findBundledTile(bundledBoards, '不要', 'root');
      const noTile = findBundledTile(bundledBoards, '不', 'root');
      const drinkTile = findBundledTile(bundledBoards, '喝', 'HJmKTw2vT-');
      const coldWaterTile = findBundledTile(bundledBoards, '冷水', 'HJmKTw2vT-');

      const afterDontWant = buildExpressionPictogramSuggestions(
        bundledBoards,
        [dontWantTile],
        {},
        { activeBoardId: 'root', limit: 8 }
      );
      const dontWantLabels = afterDontWant.tiles.map(t => t.label);
      expect(dontWantLabels).toEqual([
        '水',
        '药',
        '吃药',
        '喝',
        '吃',
        '茶',
        '牛奶',
        '停止'
      ]);
      expect(dontWantLabels).not.toContain('要');
      expect(dontWantLabels).not.toContain('我想');
      expect(dontWantLabels).not.toContain('是');
      expect(dontWantLabels).not.toContain('我');
      expect(dontWantLabels).not.toContain('你');

      const afterNegatedDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, dontWantTile, drinkTile],
        {},
        { activeBoardId: 'HJmKTw2vT-', limit: 8 }
      );
      const negDrinkLabels = afterNegatedDrink.tiles.map(t => t.label);
      expect(negDrinkLabels.slice(0, 5)).toEqual([
        '冷水',
        '茶',
        '咖啡',
        '牛奶',
        '水'
      ]);
      expect(negDrinkLabels).not.toContain('我想');
      expect(negDrinkLabels).not.toContain('要');

      const afterBareNo = buildExpressionPictogramSuggestions(
        bundledBoards,
        [noTile],
        {},
        { activeBoardId: 'root', limit: 8 }
      );
      const bareNoLabels = afterBareNo.tiles.map(t => t.label);
      expect(bareNoLabels.length).toBeGreaterThan(0);
      expect(bareNoLabels).not.toContain('是');
      expect(bareNoLabels).not.toContain('不');
      expect(bareNoLabels).not.toContain('要');
      expect(bareNoLabels).not.toContain('不要');

      // Negation memory isolation: confirming "我 -> 不要 -> 喝 -> 冷水" 6 times never pushes 冷水 to #1 for "我 -> 要 -> 喝"
      let negMemory = {};
      for (let i = 0; i < 6; i += 1) {
        negMemory = recordConfirmedSequence(
          negMemory,
          [meTile, dontWantTile, drinkTile, coldWaterTile],
          1766560000000 + i
        );
      }
      const posQuery = buildExpressionPictogramSuggestions(
        bundledBoards,
        [meTile, wantTile, drinkTile],
        negMemory,
        { activeBoardId: 'HJmKTw2vT-', limit: 8, now: 1766560001000 }
      );
      expect(posQuery.tiles[0].label).toBe('水');
    });

    test('Scenario 4 ("肚子 -> ?" & uncurated body parts / medical / hunger): suggests symptoms and care actions instead of sibling body parts', () => {
      const stomachTile = findBundledTile(bundledBoards, '肚子', 'rJ3FTw2D6b');
      const shoulderTile = findBundledTile(bundledBoards, '肩膀', 'rJ3FTw2D6b');
      const takeMedTile = findBundledTile(bundledBoards, '吃药');
      const hungryTile = findBundledTile(bundledBoards, '我饿了', 'r1-FTvnvaW');

      const afterStomach = buildExpressionPictogramSuggestions(
        bundledBoards,
        [stomachTile],
        {},
        { activeBoardId: 'rJ3FTw2D6b', limit: 8 }
      );
      const stomachLabels = afterStomach.tiles.map(t => t.label);
      expect(stomachLabels).toEqual([
        '肚子疼',
        '我这里疼',
        '我不舒服',
        '想吐',
        '痒',
        '我饿了',
        '我想上厕所',
        '请叫医生'
      ]);
      ['头', '脖子', '肩膀', '双臂', '腿', '脚'].forEach(otherPart => {
        expect(stomachLabels).not.toContain(otherPart);
      });

      // Uncurated body part ("肩膀") also activates symptom & care slots with 0 sibling body parts
      const afterShoulder = buildExpressionPictogramSuggestions(
        bundledBoards,
        [shoulderTile],
        {},
        { activeBoardId: 'rJ3FTw2D6b', limit: 8 }
      );
      const shoulderLabels = afterShoulder.tiles.map(t => t.label);
      expect(shoulderLabels.slice(0, 4)).toEqual([
        '我这里疼',
        '我不舒服',
        '痒',
        '药'
      ]);
      expect(shoulderLabels).not.toContain('头');
      expect(shoulderLabels).not.toContain('肚子');

      // "吃药" suggests water/assistance instead of watching TV or cooking
      const afterTakeMed = buildExpressionPictogramSuggestions(
        bundledBoards,
        [takeMedTile],
        {},
        { limit: 6 }
      );
      expect(afterTakeMed.tiles.map(t => t.label)).toEqual([
        '水',
        '热水',
        '递给我',
        '等一下',
        '帮帮我',
        '谢谢'
      ]);

      // "我饿了" suggests eating & foods instead of "伤心"
      const afterHungry = buildExpressionPictogramSuggestions(
        bundledBoards,
        [hungryTile],
        {},
        { limit: 8 }
      );
      const hungryLabels = afterHungry.tiles.map(t => t.label);
      expect(hungryLabels.slice(0, 5)).toEqual([
        '吃',
        '吃饭',
        '粥',
        '面条',
        '米饭'
      ]);
      expect(hungryLabels).not.toContain('伤心');
    });

    test('Scenario 5 (Partner asks "要吃药还是喝水？"): reranks matching options offline, converges on follow-up, and honors TTL / answered / topic-switch retirement', () => {
      const baseNow = 1766560000000;
      const choiceContext = {
        contractVersion: 1,
        sessionId: 'sess-1',
        turns: [
          {
            id: 'rx-1',
            direction: 'receive',
            text: '要吃药还是喝水？',
            labels: ['吃药', '喝水'],
            createdAt: baseNow - 30 * 1000
          }
        ]
      };

      const emptyReply = buildExpressionPictogramSuggestions(
        bundledBoards,
        [],
        {},
        {
          activeBoardId: 'root',
          limit: 8,
          conversationContext: choiceContext,
          now: baseNow
        }
      );
      expect(emptyReply.contextActive).toBe(true);
      expect(emptyReply.tiles.map(t => t.label)).toEqual([
        '吃药',
        '我要喝水',
        '水',
        '药',
        '喝',
        '热水',
        '不要',
        '等一下'
      ]);

      // Follow-up branch convergence: patient taps "喝", converging onto drink complements and dropping "吃药"
      const drinkTile = findBundledTile(bundledBoards, '喝', 'HJmKTw2vT-');
      const followupDrink = buildExpressionPictogramSuggestions(
        bundledBoards,
        [drinkTile],
        {},
        {
          activeBoardId: 'HJmKTw2vT-',
          limit: 8,
          conversationContext: choiceContext,
          now: baseNow
        }
      );
      const followupLabels = followupDrink.tiles.map(t => t.label);
      expect(followupLabels.slice(0, 4)).toEqual([
        '水',
        '热水',
        '冷水',
        '吸管'
      ]);
      expect(followupLabels).not.toContain('吃药');

      // Polar question ("肚子疼吗？") & Wh-slot question ("哪里疼？")
      const polarReply = buildExpressionPictogramSuggestions(
        bundledBoards,
        [],
        {},
        {
          activeBoardId: 'root',
          limit: 6,
          now: baseNow,
          conversationContext: {
            sessionId: 'sess-1',
            turns: [
              {
                id: 'rx-2',
                direction: 'receive',
                text: '肚子疼吗？',
                createdAt: baseNow - 10 * 1000
              }
            ]
          }
        }
      );
      expect(polarReply.contextActive).toBe(true);
      expect(polarReply.tiles.slice(0, 4).map(t => t.label)).toEqual([
        '是',
        '不',
        '不要',
        '肚子疼'
      ]);

      const whReply = buildExpressionPictogramSuggestions(
        bundledBoards,
        [],
        {},
        {
          activeBoardId: 'root',
          limit: 6,
          now: baseNow,
          conversationContext: {
            sessionId: 'sess-1',
            turns: [
              {
                id: 'rx-3',
                direction: 'receive',
                text: '哪里不舒服？',
                createdAt: baseNow - 10 * 1000
              }
            ]
          }
        }
      );
      expect(whReply.contextActive).toBe(true);
      expect(whReply.tiles.slice(0, 6).map(t => t.label)).toEqual([
        '头',
        '肚子',
        '喉咙',
        '后背',
        '我这里疼',
        '我不舒服'
      ]);

      // 1) Expired (> 5 min TTL) -> retires receiver context
      const expiredReply = buildExpressionPictogramSuggestions(
        bundledBoards,
        [],
        {},
        {
          activeBoardId: 'root',
          limit: 8,
          conversationContext: choiceContext,
          now: baseNow + RECEIVER_CONTEXT_TTL_MS + 1000
        }
      );
      expect(expiredReply.contextActive).toBe(false);
      expect(expiredReply.tiles).toEqual([]);

      // 2) Answered (subsequent express turn exists) -> retires receiver context
      const answeredReply = buildExpressionPictogramSuggestions(
        bundledBoards,
        [],
        {},
        {
          activeBoardId: 'root',
          limit: 8,
          now: baseNow,
          conversationContext: {
            sessionId: 'sess-1',
            turns: [
              ...choiceContext.turns,
              {
                id: 'ex-1',
                direction: 'express',
                text: '我要喝水。',
                createdAt: baseNow - 5 * 1000
              }
            ]
          }
        }
      );
      expect(answeredReply.contextActive).toBe(false);

      // 3) Topic switch (>= 2 unrelated content cards) -> decays W_ctx to 0
      const stomachTile = findBundledTile(bundledBoards, '肚子', 'rJ3FTw2D6b');
      const stomachAcheTile = findBundledTile(bundledBoards, '肚子疼', 'SkmWY6DhwpW');
      const topicSwitched = buildExpressionPictogramSuggestions(
        bundledBoards,
        [stomachTile, stomachAcheTile],
        {},
        {
          activeBoardId: 'rJ3FTw2D6b',
          limit: 8,
          conversationContext: choiceContext,
          now: baseNow
        }
      );
      expect(topicSwitched.contextActive).toBe(false);
    });

    test('ranks the bundled catalog in < 2ms average with learned transitions and an active question', () => {
      const me = findBundledTile(bundledBoards, '我', 'pi-core-words-v1');
      const want = findBundledTile(bundledBoards, '要', 'root');
      const drink = findBundledTile(bundledBoards, '喝', 'HJmKTw2vT-');
      const water = findBundledTile(bundledBoards, '水');
      const now = 1766560000000;
      const context = {
        sessionId: 'perf',
        turns: [{
          id: 'rx-perf',
          direction: 'receive',
          text: '要吃药还是喝水？',
          createdAt: now - 5000
        }]
      };
      const prefix = [me, want, drink];
      const learned = recordConfirmedSequence({}, [...prefix, water], now);
      expect(Object.keys(learned.transitions.trigrams)).toHaveLength(2);
      const rank = () => buildExpressionPictogramSuggestions(
        bundledBoards, prefix, learned,
        { activeBoardId: 'root', limit: 8, conversationContext: context, now }
      );

      const coldBoards = JSON.parse(JSON.stringify(bundledBoards));
      const coldStart = performance.now();
      buildExpressionPictogramSuggestions(coldBoards, prefix, learned, {
        activeBoardId: 'root', limit: 8, conversationContext: context, now
      });
      const coldMs = performance.now() - coldStart;
      for (let i = 0; i < 50; i += 1) rank();
      expect(rank().contextActive).toBe(true);
      const elapsed = [];
      for (let i = 0; i < 150; i += 1) {
        const start = performance.now();
        rank();
        elapsed.push(performance.now() - start);
      }
      const average = elapsed.reduce((sum, ms) => sum + ms, 0) / elapsed.length;
      const p95 = elapsed.slice().sort((left, right) => left - right)[142];
      console.info(`Learned ranking: mean ${average.toFixed(3)} ms, p95 ${p95.toFixed(3)} ms, cold catalog ${coldMs.toFixed(3)} ms`);
      expect(average).toBeLessThan(2);
    });

    test('reuses learned suggestions during Board renders without ranking or history reads', async () => {
      window.localStorage.clear();
      const wrapper = mountSuggestionBoard();
      const read = jest.spyOn(localData, 'loadConversationContext');
      const rank = jest.spyOn(suggestionEngine, 'buildExpressionPictogramSuggestions');
      try {
        appendCommunicationHistory({
          direction: 'receive', recordStatus: 'confirmed',
          inputText: '要吃药还是喝水？', labels: ['吃药', '喝水']
        });
        await Promise.resolve();
        const prefix = [
          findBundledTile(bundledBoards, '我', 'pi-core-words-v1'),
          findBundledTile(bundledBoards, '要', 'root'),
          findBundledTile(bundledBoards, '喝', 'HJmKTw2vT-')
        ];
        const water = findBundledTile(bundledBoards, '水');
        wrapper.instance().commitConfirmedOutputSequence([...prefix, water]);
        wrapper.setProps({ output: prefix });
        expect(wrapper.instance().buildZoneCSuggestionState([]).contextActive).toBe(true);
        expect(read).toHaveBeenCalled();
        expect(rank).toHaveBeenCalled();
        read.mockClear();
        rank.mockClear();
        const start = performance.now();
        for (let i = 0; i < 20; i += 1) wrapper.instance().forceUpdate();
        const average = (performance.now() - start) / 20;
        console.info(`React shallow Board rerender: ${average.toFixed(3)} ms average`);
        expect(read).not.toHaveBeenCalled();
        expect(rank).not.toHaveBeenCalled();
      } finally {
        wrapper.unmount();
        read.mockRestore();
        rank.mockRestore();
        window.localStorage.clear();
      }
    });

    function mountSuggestionBoard(board = boardsFixture.advanced.find(item => item.id === 'root'), output = []) {
      return shallow(
        <Board
          intl={{ messages: zhMessages, formatMessage: ({ id }) => zhMessages[id] || id }}
          initialCoreMode="express"
          board={board}
          boards={boardsFixture.advanced}
          output={output}
          onTileClick={jest.fn()}
          onAddRemoveColumn={() => {}}
          onAddRemoveRow={() => {}}
          disableTour={() => {}}
        />
      );
    }

    test('keeps a hard-filtered empty result and applies identical guardrails if ranking throws', () => {
      const no = createTile('custom-no', 'core', { label: '不要' });
      const yes = createTile('custom-yes', 'core', { label: '要' });
      const drink = createTile('custom-drink', 'actions', { label: '喝' });
      const board = { ...boardsFixture.advanced.find(item => item.id === 'root'),
        id: 'custom', tiles: [no, yes] };
      const wrapper = mountSuggestionBoard(board, [no]);
      wrapper.setProps({ boards: [board] });
      expect(wrapper.find('.Board__zoneCItem')).toHaveLength(0);
      expect(wrapper.instance().buildZoneCSuggestions([no, yes])).toEqual([]);

      const engine = jest.spyOn(suggestionEngine, 'buildExpressionPictogramSuggestions')
        .mockImplementation(() => { throw new Error('test ranking failure'); });
      try {
        wrapper.setProps({ output: [{ ...no, boardId: 'custom' }] });
        expect(wrapper.instance().buildZoneCSuggestions([no, yes, drink])
          .map(tile => tile.id)).toEqual(['custom-drink']);
      } finally {
        engine.mockRestore();
        wrapper.unmount();
      }
    });

    test('retires shared partner context on clear, board switch, answer, reset and idle TTL', async () => {
      window.localStorage.clear();
      jest.useFakeTimers('modern');
      const read = jest.spyOn(localData, 'loadConversationContext');
      const ask = () => appendCommunicationHistory({
        direction: 'receive',
        recordStatus: 'confirmed',
        inputText: '要吃药还是喝水？',
        labels: ['吃药', '喝水']
      });
      const wrapper = mountSuggestionBoard();
      const tag = () => wrapper.find('.Board__zoneCTag').text();
      const sharedContext = () => wrapper.find('CommunicationSupportFeature')
        .prop('predictionConversationContext');
      const pick = { id: 'pi-home-want', boardId: 'root', label: '要' };
      try {
        ask();
        await Promise.resolve();
        expect(tag()).toContain('回应');
        expect(sharedContext().turns).toHaveLength(1);
        read.mockClear();
        wrapper.instance().forceUpdate();
        expect(read).not.toHaveBeenCalled();

        wrapper.setProps({ output: [pick] });
        wrapper.setProps({ output: [] });
        expect(tag()).toContain('高频');
        expect(sharedContext()).toBeNull();
        window.dispatchEvent(new Event('storage'));
        expect(tag()).toContain('高频');

        jest.advanceTimersByTime(1);
        ask();
        await Promise.resolve();
        expect(tag()).toContain('回应');
        wrapper.setProps({ board: boardsFixture.advanced.find(item => item.id === 'rJ3FTw2D6b') });
        expect(sharedContext()).toBeNull();
        wrapper.setProps({ board: boardsFixture.advanced.find(item => item.id === 'root') });
        expect(tag()).toContain('高频');

        jest.advanceTimersByTime(1);
        wrapper.setProps({ output: [pick] });
        ask();
        wrapper.setProps({ output: [] });
        await Promise.resolve();
        expect(tag()).toContain('高频');

        jest.advanceTimersByTime(1);
        ask();
        await Promise.resolve();
        expect(tag()).toContain('回应');
        appendCommunicationHistory({
          direction: 'express', recordStatus: 'confirmed', sentence: '我要喝水。', labels: ['喝水']
        });
        await Promise.resolve();
        expect(sharedContext()).toBeNull();

        jest.advanceTimersByTime(1);
        ask();
        await Promise.resolve();
        expect(tag()).toContain('回应');
        wrapper.setProps({ output: [pick] });
        wrapper.setProps({ output: [{ type: 'live', id: 'live-input', label: '' }] });
        expect(sharedContext()).toBeNull();
        wrapper.setProps({ output: [] });

        jest.advanceTimersByTime(1);
        ask();
        await Promise.resolve();
        resetConversationSession();
        await Promise.resolve();
        expect(sharedContext()).toBeNull();

        jest.advanceTimersByTime(1);
        ask();
        await Promise.resolve();
        expect(tag()).toContain('回应');
        jest.advanceTimersByTime(RECEIVER_CONTEXT_TTL_MS + 1);
        expect(tag()).toContain('高频');
        expect(sharedContext()).toBeNull();
      } finally {
        wrapper.unmount();
        read.mockRestore();
        jest.useRealTimers();
        window.localStorage.clear();
      }
    });

    test('Board Zone C shows "回应" on active partner question and records transitions only on commit (not tap, backspace, or reject)', () => {
      window.localStorage.clear();
      const intlMock = {
        messages: zhMessages,
        formatMessage: ({ id }) => zhMessages[id] || id
      };

      // Write a confirmed receiver question into local repository
      appendCommunicationHistory({
        contractVersion: 1,
        direction: 'receive',
        recordStatus: 'confirmed',
        inputText: '要吃药还是喝水？',
        labels: ['吃药', '喝水']
      });

      const rootRawBoard = boardsFixture.advanced.find(b => b.id === 'root');
      const wrapper = shallow(
        <Board
          intl={intlMock}
          initialCoreMode="express"
          board={rootRawBoard}
          boards={boardsFixture.advanced}
          output={[]}
          onTileClick={jest.fn()}
          onAddRemoveColumn={() => {}}
          onAddRemoveRow={() => {}}
          disableTour={() => {}}
        />
      );

      // Zone C tag switches from "高频" to "回应" and surfaces "吃药" & "我要喝水"
      expect(wrapper.find('.Board__zoneCTag').text()).toContain('回应');
      const zoneCLabels = wrapper
        .find(QuickSuggestionTrack)
        .dive()
        .find('.Board__zoneCItem span')
        .map(node => node.text());
      expect(zoneCLabels.slice(0, 4)).toEqual([
        '吃药',
        '我要喝水',
        '水',
        '药'
      ]);

      // Tapping tiles only increments unigram usage, NEVER writes transitions; backspace reverts unigram
      const instance = wrapper.instance();
      const wantTile = { id: 'pi-home-want', boardId: 'root', label: '要' };
      const waterTile = { id: 'pi-home-drink-water', boardId: 'root', label: '我要喝水' };
      instance.handlePictogramUsed('root', 'pi-home-want');
      instance.handlePictogramUsed('root', 'pi-home-drink-water');
      expect(loadPictogramOrdering().transitions.bigrams).toEqual({});

      instance.handlePictogramReverted('root', 'pi-home-drink-water');
      expect(
        loadPictogramOrdering().usageByTileKey['root:pi-home-drink-water']
      ).toBeUndefined();

      // Rejecting candidates ("都不对") writes ZERO transitions
      wrapper.setProps({ output: [wantTile, waterTile] });
      instance.handleOpenCandidates();
      instance.handleRejectAllCandidates();
      expect(loadPictogramOrdering().transitions.bigrams).toEqual({});

      // Confirming candidate commits transition once (and deduplicates repeated replay in same round)
      instance.handleUndoRejectCandidates();
      const firstCandidateId = wrapper.state('candidateItems')[0].id;
      instance.handleConfirmCandidateByPatient(firstCandidateId);
      const afterConfirm = loadPictogramOrdering();
      expect(
        afterConfirm.transitions.bigrams['pos:label:要->label:我要喝水'].count
      ).toBe(1);

      // Duplicate broadcast in same round does NOT inflate transition count
      instance.commitConfirmedOutputSequence([wantTile, waterTile]);
      expect(
        loadPictogramOrdering().transitions.bigrams[
          'pos:label:要->label:我要喝水'
        ].count
      ).toBe(1);

      // After patient confirmed reply, clearing output retires the answered question back to "高频"
      wrapper.setProps({ output: [] });
      expect(wrapper.find('.Board__zoneCTag').text()).toContain('高频');
      wrapper.unmount();
      window.localStorage.clear();
    });
  });
});
