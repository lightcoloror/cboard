import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import {
  PICTOGRAM_SUGGESTION_MODES,
  buildExpressionPictogramSuggestions
} from './pictogramSuggestions';
import { createBoardDTO } from './dto';
import { createDevicePrivatePictogramAttribution } from './pictogramAttribution';

function createTile(id, category, options = {}) {
  return {
    id,
    label: options.label || id,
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
const [water, tea, juice, rice] = foodBoard.tiles;
const folder = rootBoard.tiles[0];
const boards = [rootBoard, foodBoard];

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

  test('H26 pairs drink with water, tea and milk across categories and dedupes repeated concepts', () => {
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
      createTile('i-want-1', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      }),
      createTile('i-want-2', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      }),
      createTile('i-want-3', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      })
    ]);
    const extraBoard = createBoard('extra', [
      createTile('i-want-4', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
      }),
      createTile('i-want-5', 'drink', {
        label: '我想',
        labelKey: 'cboard.symbol.iWant',
        image: '/symbols/want.svg'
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
          'drinks:i-want-2': { count: 98, lastUsedAt: 998 },
          'drinks:i-want-3': { count: 97, lastUsedAt: 997 },
          'extra:i-want-4': { count: 96, lastUsedAt: 996 },
          'extra:i-want-5': { count: 95, lastUsedAt: 995 }
        }
      },
      { activeBoardId: 'drinks', limit: 6 }
    );

    expect(result.mode).toBe(PICTOGRAM_SUGGESTION_MODES.next);
    expect(result.tiles.slice(0, 4).map(tile => tile.label)).toEqual([
      '水',
      '茶',
      '牛奶',
      '不要'
    ]);
    expect(result.tiles.filter(tile => tile.label === '我想')).toHaveLength(1);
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
    const localizedBoards = boardsFixture.advanced.map(board =>
      createBoardDTO({
        ...board,
        name: board.name || board.id,
        tiles: (board.tiles || []).map(tile => ({
          ...tile,
          label:
            tile.label ||
            (tile.labelKey ? zhMessages[tile.labelKey] : '') ||
            ''
        }))
      })
    );
    const waterBoard = localizedBoards.find(board =>
      board.tiles.some(tile => tile.label === '水')
    );
    const waterTile = waterBoard.tiles.find(tile => tile.label === '水');

    const afterWater = buildExpressionPictogramSuggestions(
      localizedBoards,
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
      localizedBoards,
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
});
