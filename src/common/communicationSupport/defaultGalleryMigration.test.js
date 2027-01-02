import { createMigrate } from 'redux-persist';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import {
  defaultsBeforeClinicPack,
  defaultsBeforeGalleryV18,
  defaultsBeforeGalleryV19,
  defaultsBeforeWave27g,
  defaultsBeforeWave10Pictures,
  defaultsBeforeSpokenVocabulary,
  defaultsBeforeReviewedStaticPictures,
  defaultsBeforeBatch18Pictures,
  defaultsBeforeBatch2NinePictures,
  defaultsBeforeBatch3FivePictures,
  migrateReviewedDefaultGallery,
  migrateV10StockBoards,
  REVIEWED_GALLERY_BOARD_ID
} from './defaultGalleryMigration';
import { buildCommunicationTileCatalog } from './symbolMatching';
import boards from '../../api/boards.json';
import liveCore from '../../api/corePicSeePal.json';
import updates from './reviewedPictureUpdates.json';

const advancedV25 = defaultsBeforeBatch3FivePictures(boards.advanced);
const advancedV24 = defaultsBeforeBatch2NinePictures(advancedV25);
const advancedV22 = defaultsBeforeReviewedStaticPictures(
  defaultsBeforeBatch18Pictures(advancedV24)
);
const advancedV18 = defaultsBeforeGalleryV19(advancedV22);
const advancedV17 = defaultsBeforeGalleryV18(advancedV18);
const core = defaultsBeforeGalleryV18(defaultsBeforeGalleryV19(liveCore));
const preClinicDefaults = defaultsBeforeClinicPack(advancedV17);
const preWave10Defaults = defaultsBeforeWave10Pictures(preClinicDefaults);
const defaults = defaultsBeforeSpokenVocabulary(preWave10Defaults);
const supplement = defaults.find(
  board => board.id === REVIEWED_GALLERY_BOARD_ID
);

test('v23 replaces exact stock images while preserving custom and deleted cards', () => {
  const ids = ['Sk7zER5Tmqtb', 'pi-repair-cannot-speak'];
  const stockBoards = advancedV22.filter(board => board.tiles.some(tile => ids.includes(tile.id)));
  const state = { board: { boards: stockBoards } };
  const migrated = boardMigrations[23](state);
  const targetTiles = migrated.board.boards.flatMap(board => board.tiles.filter(tile => ids.includes(tile.id)));
  expect(targetTiles.map(tile => tile.image)).toEqual([
    '/symbols/tuyujia/fill-up-static.svg', '/symbols/tuyujia/cant-speak.svg'
  ]);
  expect(boardMigrations[23](migrated)).toBe(migrated);
  const custom = { ...stockBoards[0], tiles: stockBoards[0].tiles.map(tile =>
    tile.id === ids[0] ? { ...tile, image: 'device-private://personal-image/custom' } : tile) };
  const protectedState = { board: { boards: [custom, stockBoards[1]],
    syncMeta: { [stockBoards[1].id]: { isDeleted: true } } } };
  expect(boardMigrations[23](protectedState)).toBe(protectedState);
});

test('v25 mounts batch-2 high-freq assets while preserving custom and deleted cards', () => {
  const ids = ['pi-home-dont-want', 'S1QA7CcTQ9YW', 'Sk7zER5Tmqtb'];
  const stockBoards = advancedV24.filter(board =>
    board.tiles.some(tile => ids.includes(tile.id))
  );
  const state = { board: { boards: stockBoards } };
  const migrated = boardMigrations[25](state);
  const byId = new Map(
    migrated.board.boards.flatMap(board =>
      board.tiles
        .filter(tile => ids.includes(tile.id))
        .map(tile => [board.id + ':' + tile.id, tile.image])
    )
  );
  expect(byId.get('root:pi-home-dont-want')).toBe('/symbols/tuyujia/dont-want.svg');
  expect(byId.get('tyj-clinic-pack-v1:pi-home-dont-want')).toBe('/symbols/tuyujia/dont-want.svg');
  expect(byId.get('SywlK6Phv6Z:S1QA7CcTQ9YW')).toBe('/symbols/tuyujia/find.webp');
  expect(byId.get('HkclK6DnDTb:Sk7zER5Tmqtb')).toBe('/symbols/tuyujia/fill-up.webp');
  expect(boardMigrations[25](migrated)).toBe(migrated);
});
const legacy = () => ({
  _persist: { version: 1, rehydrated: true },
  app: { userData: { id: 'synthetic' } },
  communicator: {
    activeCommunicatorId: 'owner',
    communicators: [
      { id: 'owner', rootBoard: 'root', boards: ['root', 'private'] }
    ]
  },
  board: {
    boards: [
      {
        id: 'root',
        name: '我的首页',
        tiles: [
          {
            id: 'mine',
            label: '私有标记',
            image: 'data:image/png;base64,c3ludGhldGlj'
          }
        ]
      },
      {
        id: 'private',
        name: '个人图板',
        tiles: [
          {
            id: 'reviewed-action-30117',
            label: '自定图片',
            image: 'synthetic-private://picture',
            personId: 'synthetic-person'
          }
        ]
      }
    ],
    output: [{ id: 'draft', label: '尚未发送' }],
    activeBoardId: 'private',
    navHistory: ['root', 'private'],
    syncMeta: { private: { status: 'PENDING' } }
  },
  unrelated: {
    draft: '未发送',
    history: [{ id: 'old-confirmed', repairOfRecordId: 'original' }]
  }
});

test('existing persisted version 1 upgrades through redux-persist without replacing personal boards or drafts', async () => {
  const state = legacy(),
    before = JSON.stringify(state);
  const migrated = await createMigrate(boardMigrations)(state, 2);
  expect(JSON.stringify(state)).toBe(before);
  expect(migrated.board.boards.find(x => x.id === 'private')).toBe(
    state.board.boards[1]
  );
  expect(
    migrated.board.boards.find(x => x.id === 'root').tiles.slice(0, 1)
  ).toEqual(state.board.boards[0].tiles);
  expect(
    migrated.board.boards.find(x => x.id === REVIEWED_GALLERY_BOARD_ID)
  ).toEqual(supplement);
  for (const key of ['output', 'activeBoardId', 'navHistory', 'syncMeta'])
    expect(migrated.board[key]).toBe(state.board[key]);
  for (const key of ['app', 'communicator', 'unrelated'])
    expect(migrated[key]).toBe(state[key]);
  expect(migrateReviewedDefaultGallery(migrated, defaults)).toBe(migrated);
  // Same-ID user cards retain precedence, not just their persisted bytes.
  expect(
    buildCommunicationTileCatalog(migrated.board.boards).find(
      x => x.id === 'reviewed-action-30117'
    ).tile.image
  ).toBe('synthetic-private://picture');
});

test('fixed roots keep geometry and tile order while the supplemental catalogue remains searchable', () => {
  const state = legacy();
  state.board.boards[0].isFixed = true;
  state.board.boards[0].grid = { rows: 1, columns: 1, order: [['mine']] };
  const result = migrateReviewedDefaultGallery(state, defaults);
  expect(result.board.boards[0]).toBe(state.board.boards[0]);
  expect(
    buildCommunicationTileCatalog(result.board.boards).some(
      x => x.tile.pictogramOriginalId === '38057'
    )
  ).toBe(true);
});

test('a deleted or user-edited supplemental board is not resurrected or overwritten', () => {
  const deleted = legacy();
  deleted.board.syncMeta[REVIEWED_GALLERY_BOARD_ID] = { isDeleted: true };
  expect(migrateReviewedDefaultGallery(deleted, defaults)).toBe(deleted);
  const edited = legacy();
  edited.board.boards.push({
    id: REVIEWED_GALLERY_BOARD_ID,
    name: '自己改的',
    tiles: []
  });
  expect(migrateReviewedDefaultGallery(edited, defaults)).toBe(edited);
  expect(migrateReviewedDefaultGallery({}, defaults)).toEqual({});
});

test('version 13 updates stock speech and preserves edited or deleted tiles', () => {
  const root = boards.advanced.find(board => board.id === 'root');
  const newNo = root.tiles.find(tile => tile.id === 'SkBQMRqpX5t-');
  const { vocalization, standaloneVocalization, ...originalNo } = newNo;
  const state = legacy();
  state._persist.version = 12;
  state.board.boards = [{ ...root, tiles: [originalNo] }];
  expect(boardMigrations[13](state).board.boards[0].tiles[0]).toEqual(newNo);
  state.board.boards[0].tiles = [{ ...originalNo, vocalization: '我不同意' }];
  expect(boardMigrations[13](state)).toBe(state);
  state.board.boards[0].tiles = [];
  expect(boardMigrations[13](state)).toBe(state);
});

test('the root persistence migration uses version 26 and a repeat reload does not duplicate cards', async () => {
  const storage = {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {}
  };
  const { rootConfig } = createPersistenceContext({ demoMode: true, storage });
  expect(rootConfig.version).toBe(26);
  const once = await rootConfig.migrate(legacy(), rootConfig.version);
  once._persist = { version: rootConfig.version, rehydrated: true };
  const twice = await rootConfig.migrate(once, rootConfig.version);
  expect(twice).toBe(once);
  expect(
    twice.board.boards.filter(x => x.id === REVIEWED_GALLERY_BOARD_ID)
  ).toHaveLength(1);
});

test('v18 upgrades the stock templates to the shipped categories and fixed grid', async () => {
  const latestV18 = [...advancedV18, ...defaultsBeforeGalleryV19(liveCore)];
  const latest = [...advancedV22, ...liveCore];
  const original = { ...legacy(), _persist: { version: 17 },
    board: { boards: [...advancedV17, ...core] } };
  const snapshot = JSON.stringify(original);
  const { rootConfig } = createPersistenceContext({ demoMode: true });
  const result = await rootConfig.migrate(original, 18);
  expect(result.board.boards).toEqual(latestV18);
  expect(JSON.stringify(original)).toBe(snapshot);
  expect(boardMigrations[18](result)).toBe(result);
  const migratedToV19 = await rootConfig.migrate(original, 19);
  expect(migratedToV19.board.boards).toEqual(defaultsBeforeGalleryV19(latest, '/symbols/arasaac/family.png'));
  const migratedToV22 = await rootConfig.migrate(original, 22);
  const tileImages = snapshot => snapshot.board.boards.flatMap(board => board.tiles)
    .filter(tile => /pi-(?:home|quick)-call-family/.test(tile?.id))
    .map(tile => tile.image);
  expect(tileImages(migratedToV22)).toEqual(Array(2).fill('/symbols/tuyujia/call-family.svg'));
});

test('v18 preserves edited cards, personal photos, intentional duplicates and deletions', () => {
  const state = legacy();
  const all = JSON.parse(JSON.stringify([...advancedV17, ...core]));
  const gallery = all.find(board => board.id === REVIEWED_GALLERY_BOARD_ID);
  const actions = all.find(board => board.id === 'SywlK6Phv6Z');
  const food = all.find(board => board.id === 'r1-FTvnvaW');
  const edited = gallery.tiles.find(tile => tile.id === 'reviewed-common-12252');
  edited.vocalization = '家里请帮忙';
  edited.image = 'device-private://personal-image/synthetic';
  const personal = ['甲', '乙'].map(id => ({
    id, label: '小明', image: 'device-private://personal-image/synthetic/' + id,
    manualMultiEntity: true
  }));
  gallery.tiles = gallery.tiles.filter(tile => tile.id !== 'reviewed-common-2806');
  gallery.tiles.push(...personal);
  // This user has replaced the intended destination's food card with their own.
  const personalMeal = { id: 'personal-meal', label: '吃饭', image: 'data:image/png;base64,c3ludGhldGlj' };
  food.tiles.push(personalMeal);
  state.board.boards = all;
  state.board.syncMeta['HkBY6DhwTW'] = { isDeleted: true };
  const upgraded = boardMigrations[18](state);
  const updated = upgraded.board.boards.find(board => board.id === gallery.id);
  expect(updated.tiles.find(tile => tile.id === edited.id)).toBe(edited);
  expect(updated.tiles.filter(tile => tile.label === '小明')).toEqual(personal);
  expect(updated.tiles.map(tile => tile.id)).toEqual(expect.arrayContaining([
    'reviewed-common-3372', 'reviewed-common-38057'
  ]));
  expect(upgraded.board.boards.find(board => board.id === food.id)).toBe(food);
  const updatedActions = upgraded.board.boards.find(board => board.id === actions.id);
  expect(updatedActions.tiles.some(tile => tile.id === 'reviewed-common-2806')).toBe(false);
  expect(updatedActions.tiles.some(tile => tile.id === 'reviewed-common-4570')).toBe(true);
  expect(upgraded.board.syncMeta).toBe(state.board.syncMeta);
  expect(upgraded.board.output).toBe(state.board.output);
  expect(boardMigrations[18](upgraded)).toBe(upgraded);
});

test('version 3 replaces only the unmodified original nurse and preserves saved speech', async () => {
  const old = {
    id: 'S1SiXR9TXcFZ',
    labelKey: 'symbol.peopleProfession.nurse',
    image: '/symbols/mulberry/nurse_2a.svg',
    backgroundColor: 'rgb(255, 241, 118)'
  };
  const state = legacy();
  state._persist.version = 2;
  state.board.output = [old];
  state.board.boards.push(
    { id: 'SkUlYTw3wT-', tiles: [old] },
    { id: 'copy', tiles: [old] }
  );
  const result = await createMigrate(boardMigrations)(state, 3);
  expect(result.board.boards[2].tiles[0].pictogramOriginalId).toBe('6308');
  expect(result.board.boards[3].tiles[0]).toBe(old);
  expect(result.board.output[0]).toBe(old);
  expect(boardMigrations[3](result)).toBe(result);
  for (const change of [
    { image: 'custom.png' },
    { vocalization: '小张' },
    { label: '自定义' }
  ]) {
    state.board.boards[2].tiles = [{ ...old, ...change }];
    expect(boardMigrations[3](state)).toBe(state);
  }
});

test('version 4 upgrades the stock syringe only, retaining personal pictures and history', async () => {
  const tile = {
    id: 'S1SiXR9TXcFZ',
    labelKey: 'symbol.peopleProfession.nurse',
    image: '/symbols/arasaac/picinterpreter-care/35271.png',
    pictogramProvider: 'arasaac',
    pictogramOriginalId: '35271',
    backgroundColor: 'rgb(255, 241, 118)'
  };
  const state = legacy();
  state._persist.version = 3;
  state.board.output = [tile];
  const board = { id: 'SkUlYTw3wT-', tiles: [tile] };
  state.board.boards.push(board);
  const result = await createMigrate(boardMigrations)(state, 4);
  expect(result.board.boards[2].tiles[0]).toMatchObject({
    image: '/symbols/jellow/6308.png',
    pictogramProvider: 'jellow',
    pictogramOriginalId: '6308'
  });
  expect(result.board.output[0]).toBe(tile);
  expect(boardMigrations[4](result)).toBe(result);
  for (const change of [
    { image: 'custom.png' },
    { label: '小张' },
    { vocalization: '护士姐姐' }
  ]) {
    board.tiles = [{ ...tile, ...change }];
    expect(boardMigrations[4](state)).toBe(state);
  }
});

test.each(['SywlK6Phv6Z', 'HJmKTw2vT-'])(
  'v5 extends only stock %s once',
  id => {
    const current = defaults.find(board => board.id === id);
    const template = beforeReview(current);
    const stock = { ...template, tiles: template.tiles.slice(0, -1) };
    const state = legacy();
    state.board.boards = [stock];
    const result = boardMigrations[5](state);
    expect(result.board.boards).toEqual([template]);
    expect(result.board.output).toBe(state.board.output);
    expect(boardMigrations[5](result)).toBe(result);
    for (const changes of [
      { grid: {} },
      { isFixed: true },
      { tiles: stock.tiles.slice(1) },
      {
        tiles: [{ ...stock.tiles[0], image: 'custom' }, ...stock.tiles.slice(1)]
      }
    ]) {
      state.board.boards = [{ ...stock, ...changes }];
      expect(boardMigrations[5](state)).toBe(state);
    }
    state.board.boards = [stock];
    state.board.syncMeta[id] = { isDeleted: true };
    expect(boardMigrations[5](state)).toBe(state);
  }
);

function beforeReview(board, version = 6) {
  return {
    ...board,
    tiles: board.tiles.flatMap(tile => {
      const rule = updates[tile.id];
      if (!rule || (rule.version || 6) < version) return [tile];
      if (!rule.previous) return [];
      const old = { ...tile, image: rule.previous };
      delete old.pictogramProvider;
      delete old.pictogramOriginalId;
      return [{ ...old, ...rule.priorFields }];
    })
  };
}

test('v5 through v8 updates the two stock libraries once and respects saved choices', async () => {
  const state = legacy();
  state._persist.version = 5;
  const current = [...defaults, ...core]
    .filter(b =>
      b.tiles.some(t => updates[t.id] && (updates[t.id].version || 6) < 9)
    )
    .map(board => beforeReview(board, 9));
  state.board.boards = current.map(beforeReview);
  const result = await createMigrate(boardMigrations)(state, 8);
  expect(result.board.boards).toEqual(current);
  expect(result.board.output).toBe(state.board.output);
  expect(boardMigrations[6](result)).toBe(result);
  const board = state.board.boards.find(b => b.id === 'SywlK6Phv6Z');
  const personal = {
    ...board,
    tiles: board.tiles.map(t => ({ ...t, label: '我的图' }))
  };
  state.board.boards = [personal];
  expect(boardMigrations[6](state)).toBe(state);
  state.board.boards = [{ ...board, tiles: [] }];
  expect(boardMigrations[6](state)).toBe(state);
  state.board.boards = [board];
  state.board.syncMeta[board.id] = { isDeleted: true };
  expect(boardMigrations[6](state)).toBe(state);
});

test('v4 still receives downstairs before the light controls', async () => {
  const state = legacy();
  state._persist.version = 4;
  const template = defaults.find(b => b.id === 'SywlK6Phv6Z');
  const board = beforeReview(template);
  state.board.boards = [
    {
      ...board,
      tiles: board.tiles.filter(t => t.id !== 'tuyujia-builtin-downstairs')
    }
  ];
  const result = await createMigrate(boardMigrations)(state, 7);
  expect(result.board.boards).toEqual([template]);
});

test('v7 upgrades only exact stock images and leaves personal edits, deleted tiles and drafts alone', async () => {
  const state = legacy();
  state._persist.version = 6;
  const current = [...defaults, ...core]
    .filter(b => b.tiles.some(t => updates[t.id]?.version === 7))
    .map(board => beforeReview(board, 9));
  state.board.boards = current.map(board => ({
    ...board,
    tiles: board.tiles.map(tile => {
      const rule = updates[tile.id];
      if (rule?.version !== 7) return tile;
      const old = { ...tile };
      delete old.pictogramProvider;
      delete old.pictogramOriginalId;
      return { ...old, ...rule.priorFields };
    })
  }));
  const result = await createMigrate(boardMigrations)(state, 7);
  expect(result.board.boards).toEqual(current);
  expect(result.board.output).toBe(state.board.output);
  expect(boardMigrations[7](result)).toBe(result);
  const root = state.board.boards.find(b => b.id === 'root');
  const help = root.tiles.find(t => t.id === 'pi-home-help');
  for (const tiles of [
    [],
    [{ ...help, label: '自定义' }],
    [{ ...help, image: 'mine.png' }]
  ]) {
    state.board.boards = [{ ...root, tiles }];
    expect(boardMigrations[7](state)).toBe(state);
  }
  state.board.boards = [root];
  state.board.syncMeta.root = { isDeleted: true };
  expect(boardMigrations[7](state)).toBe(state);
});

test('v8 updates five stock tiles without restoring or overwriting user choices', async () => {
  const state = legacy();
  state._persist.version = 7;
  const boards = [...defaults, ...core]
    .filter(b => b.tiles.some(t => updates[t.id]?.version === 8))
    .map(board => beforeReview(board, 9));
  const prior = boards.map(board => ({
    ...board,
    tiles: board.tiles.map(tile => {
      const rule = updates[tile.id];
      if (rule?.version !== 8) return tile;
      const old = { ...tile };
      delete old.pictogramProvider;
      delete old.pictogramOriginalId;
      return { ...old, ...rule.priorFields };
    })
  }));
  expect(
    prior.flatMap(b => b.tiles.filter(t => updates[t.id]?.version === 8))
  ).toHaveLength(5);
  state.board.boards = prior;
  const result = await createMigrate(boardMigrations)(state, 8);
  expect(result.board.boards).toEqual(boards);
  expect(boardMigrations[8](result)).toBe(result);
  expect(result.board.output).toBe(state.board.output);
  for (const board of prior) {
    const tile = board.tiles.find(t => updates[t.id]?.version === 8);
    for (const tiles of [
      [],
      [{ ...tile, label: '保留' }],
      [{ ...tile, image: 'mine.png' }]
    ]) {
      state.board.boards = [{ ...board, tiles }];
      expect(boardMigrations[8](state)).toBe(state);
    }
  }
});

test('v9 migrates the stock pictures and adds the phone card only to the original action grid', async () => {
  const stock = [...defaults, ...core].filter(board =>
    board.tiles.some(tile => updates[tile.id]?.version === 9)
  );
  const state = legacy();
  state._persist.version = 8;
  const actionId = 'zxah1D5mr4';
  const phoneId = 'tuyujia-action-phone-someone';
  state.board.boards = stock.map(board => {
    const prior = beforeReview(board, 9);
    if (board.id !== actionId) return prior;
    const order = board.grid.order.map(row =>
      row.map(id => (id === phoneId ? null : id))
    );
    return { ...prior, grid: { ...board.grid, order } };
  });
  const result = await createMigrate(boardMigrations)(state, 9);
  expect(result.board.boards).toEqual(stock.map(board => beforeReview(board, 11)));
  expect(result.board.output).toBe(state.board.output);
  expect(boardMigrations[9](result)).toBe(result);

  const action = state.board.boards.find(board => board.id === actionId);
  const custom = { id: 'custom', label: '自定义' };
  const order = action.grid.order.map(row => row.slice());
  order[1][3] = custom.id;
  state.board.boards = [
    {
      ...action,
      grid: { ...action.grid, order },
      tiles: [...action.tiles, custom]
    }
  ];
  const customized = boardMigrations[9](state).board.boards[0];
  expect(customized.grid.order[1][3]).toBe(custom.id);
  expect(customized.tiles).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ id: phoneId })])
  );
  expect(customized.tiles.find(tile => tile.id === 'b9aD6gqYg').image).toBe(
    '/symbols/mulberry/call_out_,_to.svg'
  );

  state.board.boards = [action];
  state.board.syncMeta[actionId] = { isDeleted: true };
  expect(boardMigrations[9](state)).toBe(state);
});

test('version 12 adds the second body entry to unmodified medical defaults only', async () => {
  const medical = defaults.find(board => board.id === 'SkmWY6DhwpW');
  const body = defaults.find(board => board.id === 'rJ3FTw2D6b');
  const link = medical.tiles.find(tile => tile.loadBoard === body.id);
  const previous = { ...medical, tiles: medical.tiles.filter(tile => tile.id !== link.id) };
  const editedBody = { ...body, tiles: [{ ...body.tiles[0], label: '合成编辑' }] };
  const before = { _persist: { version: 11 }, board: { boards: [previous, editedBody] } };
  const after = await createMigrate(boardMigrations)(before, 12);

  expect(after.board.boards[0].tiles).toEqual(medical.tiles);
  expect(after.board.boards[1]).toBe(editedBody);
  expect(boardMigrations[12](after)).toBe(after);

  const customMedical = { ...previous, tiles: previous.tiles.slice(1) };
  const customized = { board: { boards: [customMedical, editedBody] } };
  expect(boardMigrations[12](customized)).toBe(customized);

  const deleted = {
    board: { ...before.board, syncMeta: { [body.id]: { isDeleted: true } } }
  };
  expect(boardMigrations[12](deleted)).toBe(deleted);
});

test('v14 -> v15, v13 -> v15, and v12 -> v15 upgrade all 13 Wave 10 tile IDs while preserving v14 pastel/pain-scale cards, v13 vocalizations, user edits, deletions and drafts', async () => {
  const wave10Ids = [
    'pi-home-want',
    'pi-core-want',
    'pi-home-dont-want',
    'H15lXC96m9Yb',
    'tyj-here-hurts',
    'pi-home-pain',
    'pi-quick-pain',
    'tuyujia-builtin-drop',
    'pi-home-call-doctor',
    'pi-quick-call-doctor',
    'SkeRzC96X9Y-',
    'S1QA7CcTQ9YW',
    'SJi2N0cT7ctb'
  ];
  const v13Boards = preWave10Defaults;
  const v12Boards = defaultsBeforeSpokenVocabulary(v13Boards);

  // 1. Direct v13 -> v15 (and -> v16) migration across all affected boards
  const stateV13 = legacy();
  stateV13._persist.version = 13;
  stateV13.board.boards = JSON.parse(JSON.stringify(v13Boards));
  const upgradedFromV13 = await createMigrate(boardMigrations)(stateV13, 15);
  expect(upgradedFromV13.board.boards).toEqual(preClinicDefaults);
  expect(upgradedFromV13.board.output).toBe(stateV13.board.output);
  expect(boardMigrations[15](upgradedFromV13)).toBe(upgradedFromV13);
  const upgradedFromV13To16 = await createMigrate(boardMigrations)(
    { ...upgradedFromV13, _persist: { version: 15, rehydrated: true } },
    16
  );
  expect(upgradedFromV13To16.board.boards).toEqual(defaultsBeforeWave27g(advancedV17));
  expect(boardMigrations[16](upgradedFromV13To16)).toBe(upgradedFromV13To16);

  for (const id of wave10Ids) {
    const matchingTiles = upgradedFromV13.board.boards
      .flatMap(b => b.tiles)
      .filter(t => t.id === id);
    expect(matchingTiles.length).toBeGreaterThan(0);
    for (const tile of matchingTiles) {
      expect(tile.image).toMatch(/^\/symbols\/tuyujia\/[\w-]+\.svg$/);
      expect(tile.pictogramProvider).toBe('tuyujia');
    }
  }

  // 1b. v14 -> v15 compatibility with 68314dd4 (stock pastel backgrounds + tyj-pain-level-* tiles)
  const pastelById = {
    'pi-home-want': '#DCF2E1',
    'pi-core-want': '#DCF2E1',
    'pi-home-dont-want': '#FADAD8',
    H15lXC96m9Yb: '#FADAD8',
    'tyj-here-hurts': '#FADAD8',
    'pi-home-pain': '#FADAD8',
    'pi-quick-pain': '#FADAD8',
    'tuyujia-builtin-drop': '#FADAD8',
    'pi-home-call-doctor': '#DCF2E1',
    'pi-quick-call-doctor': '#DCF2E1',
    'SkeRzC96X9Y-': '#E2EEFB',
    S1QA7CcTQ9YW: '#DCF2E1',
    SJi2N0cT7ctb: '#FADAD8'
  };
  const painScaleStubs = [
    { id: 'tyj-pain-level-1', label: '微痛（1级）', image: '/symbols/tuyujia/pain-level-1.svg', backgroundColor: '#FADAD8' },
    { id: 'tyj-pain-level-5', label: '剧痛（5级）', image: '/symbols/tuyujia/pain-level-5.svg', backgroundColor: '#FADAD8' },
    { id: 'tyj-pain-level-unsure', label: '说不清多痛', image: '/symbols/tuyujia/pain-level-unsure.svg', backgroundColor: '#FADAD8' }
  ];
  const stateV14Pastel = legacy();
  stateV14Pastel._persist.version = 14;
  stateV14Pastel.board.boards = JSON.parse(JSON.stringify(v13Boards)).map(board => {
    const pastelTiles = board.tiles.map(tile =>
      pastelById[tile.id]
        ? { ...tile, backgroundColor: pastelById[tile.id] }
        : tile
    );
    if (board.id !== 'rJ3FTw2D6b') {
      return { ...board, tiles: pastelTiles };
    }
    return {
      ...board,
      tiles: [pastelTiles[0], ...painScaleStubs, ...pastelTiles.slice(1)]
    };
  });
  const upgradedFromV14 = await createMigrate(boardMigrations)(stateV14Pastel, 15);
  for (const id of wave10Ids) {
    const matchingTiles = upgradedFromV14.board.boards
      .flatMap(b => b.tiles)
      .filter(t => t.id === id);
    expect(matchingTiles.length).toBeGreaterThan(0);
    for (const tile of matchingTiles) {
      expect(tile.image).toMatch(/^\/symbols\/tuyujia\/[\w-]+\.svg$/);
      expect(tile.pictogramProvider).toBe('tuyujia');
      expect(tile.backgroundColor).toBe(pastelById[id]);
    }
  }
  const upgradedBody = upgradedFromV14.board.boards.find(b => b.id === 'rJ3FTw2D6b');
  expect(upgradedBody.tiles.slice(1, 4)).toEqual(painScaleStubs);
  expect(boardMigrations[15](upgradedFromV14)).toBe(upgradedFromV14);

  // 2. Full v12 -> v13 -> v14 -> v15 -> v16 chain preserves v13 vocalization ('我这里疼') and appends tyj-here-hurts with pain-general.svg
  const stateV12 = legacy();
  stateV12._persist.version = 12;
  stateV12.board.boards = JSON.parse(JSON.stringify(v12Boards));
  const upgradedFromV12 = await createMigrate(boardMigrations)(stateV12, 16);
  expect(upgradedFromV12.board.boards).toEqual(defaultsBeforeWave27g(advancedV17));
  expect(boardMigrations[16](upgradedFromV12)).toBe(upgradedFromV12);
  const homePain = upgradedFromV12.board.boards
    .find(b => b.id === 'root')
    .tiles.find(t => t.id === 'pi-home-pain');
  expect(homePain).toMatchObject({
    image: '/symbols/tuyujia/pain-general.svg',
    vocalization: '我这里疼',
    standaloneVocalization: true
  });
  const hereHurts = upgradedFromV12.board.boards
    .find(b => b.id === 'SkmWY6DhwpW')
    .tiles.find(t => t.id === 'tyj-here-hurts');
  expect(hereHurts).toMatchObject({
    image: '/symbols/tuyujia/pain-general.svg',
    vocalization: '我这里疼',
    standaloneVocalization: true
  });

  // 3. User customizations (including custom non-stock background color), deleted tiles/boards and drafts remain untouched
  const customRoot = JSON.parse(
    JSON.stringify(v13Boards.find(b => b.id === 'root'))
  );
  const oldWant = customRoot.tiles.find(t => t.id === 'pi-home-want');
  for (const tiles of [
    [],
    [{ ...oldWant, image: 'local-private://my-want.png' }],
    [{ ...oldWant, label: '自定义要' }],
    [{ ...oldWant, backgroundColor: '#123456' }]
  ]) {
    const customState = {
      _persist: { version: 14 },
      board: {
        boards: [{ ...customRoot, tiles }],
        output: [oldWant]
      }
    };
    expect(boardMigrations[15](customState)).toBe(customState);
    expect(customState.board.output[0]).toBe(oldWant);
  }
  const deletedRootState = {
    _persist: { version: 14 },
    board: {
      boards: [customRoot],
      syncMeta: { root: { isDeleted: true } }
    }
  };
  expect(boardMigrations[15](deletedRootState)).toBe(deletedRootState);
});

test('U3-T03 version 14 inserts the 6 pain-scale cards into unmodified legacy body boards only and never mutates custom or deleted body boards', () => {
  const {
    PAIN_SCALE_TILE_IDS,
    migrateDefaultBodyPainScale
  } = require('./defaultGalleryMigration');
  const stockBody = boards.advanced.find(
    board => board.id === 'rJ3FTw2D6b'
  );
  const preU3LegacyTiles = (() => {
    const nonPain = stockBody.tiles
      .filter(tile => !PAIN_SCALE_TILE_IDS.includes(tile.id))
      .map(tile => ({
        ...tile,
        backgroundColor: tile.loadBoard
          ? 'rgb(187, 222, 251)'
          : 'rgb(255, 241, 118)'
      }));
    // Simulate pre-v14 layout where secondary folder SJaeQA9aQ9K- sat near the end
    const faceFolder = nonPain.find(tile => tile.id === 'SJaeQA9aQ9K-');
    const withoutFolder = nonPain.filter(tile => tile.id !== 'SJaeQA9aQ9K-');
    return [...withoutFolder.slice(0, 25), faceFolder, ...withoutFolder.slice(25)];
  })();

  const legacyBodyBoard = {
    ...stockBody,
    tiles: preU3LegacyTiles
  };
  const before = {
    _persist: { version: 13 },
    board: { boards: [legacyBodyBoard], syncMeta: {} }
  };

  const migrated = migrateDefaultBodyPainScale(before, boards.advanced);
  const updatedTiles = migrated.board.boards[0].tiles;
  const anchorIndex = updatedTiles.findIndex(tile => tile.id === 'H15lXC96m9Yb');
  expect(
    updatedTiles
      .slice(anchorIndex + 1, anchorIndex + 1 + PAIN_SCALE_TILE_IDS.length)
      .map(tile => tile.id)
  ).toEqual([...PAIN_SCALE_TILE_IDS]);
  // Idempotent on second invocation
  expect(migrateDefaultBodyPainScale(migrated, boards.advanced)).toBe(migrated);

  // Custom grid / fixed / edited / deleted body boards remain strictly untouched
  for (const customBody of [
    { ...legacyBodyBoard, isFixed: true },
    { ...legacyBodyBoard, grid: { rows: 4, columns: 7, order: [] } },
    { ...legacyBodyBoard, tiles: preU3LegacyTiles.slice(1) },
    {
      ...legacyBodyBoard,
      tiles: [
        { ...preU3LegacyTiles[0], label: '我的自定义部位' },
        ...preU3LegacyTiles.slice(1)
      ]
    }
  ]) {
    const customState = { board: { boards: [customBody], syncMeta: {} } };
    expect(migrateDefaultBodyPainScale(customState, boards.advanced)).toBe(
      customState
    );
  }

  const deletedState = {
    board: {
      boards: [legacyBodyBoard],
      syncMeta: { rJ3FTw2D6b: { isDeleted: true } }
    }
  };
  expect(migrateDefaultBodyPainScale(deletedState, boards.advanced)).toBe(
    deletedState
  );
});

test('U6-T06 version 14 upgrades legacy stock colors to pastel + #E3ECE9 folders while preserving custom user colors and personal boards', () => {
  const stockRoot = preWave10Defaults.find(
    board => board.id === 'root'
  );
  const legacyRootTiles = stockRoot.tiles.map(tile => {
    if (tile.id === 'HJVQMR9pX5F-') {
      // Simulate user explicitly assigning a custom purple color to "是"
      return { ...tile, backgroundColor: '#123456' };
    }
    if (tile.id === 'tuyujia-reviewed-common-link') {
      return {
        ...tile,
        image: '/symbols/arasaac/reviewed-common/38057.png',
        backgroundColor: '#bbdefb'
      };
    }
    return {
      ...tile,
      backgroundColor: tile.loadBoard
        ? 'rgb(187, 222, 251)'
        : 'rgb(255, 241, 118)'
    };
  });
  const personalTile = {
    id: 'my-family-photo',
    label: '老伴',
    image: 'data:image/png;base64,cHJpdmF0ZQ==',
    backgroundColor: '#abcdef'
  };
  const state = {
    _persist: { version: 13 },
    board: {
      boards: [
        { ...stockRoot, tiles: [...legacyRootTiles, personalTile] },
        {
          id: 'personal-board',
          name: '家里的图板',
          tiles: [{ id: 'p1', label: '家门口', backgroundColor: '#fff176' }]
        }
      ],
      syncMeta: {}
    }
  };

  const after = boardMigrations[14](state);
  const migratedRoot = after.board.boards[0];
  // User custom-colored stock tile preserved untouched
  expect(
    migratedRoot.tiles.find(t => t.id === 'HJVQMR9pX5F-').backgroundColor
  ).toBe('#123456');
  // Unmodified stock tiles upgraded to U6 pastel & #E3ECE9 + dedicated supplement SVG
  expect(
    migratedRoot.tiles.find(t => t.id === 'SkBQMRqpX5t-').backgroundColor
  ).toBe('#FADAD8');
  expect(
    migratedRoot.tiles.find(t => t.id === 'tuyujia-reviewed-common-link')
  ).toMatchObject({
    image: '/symbols/tuyujia/folder-supplement.svg',
    backgroundColor: '#E3ECE9'
  });
  // Personal tile and personal board preserved untouched
  expect(migratedRoot.tiles.find(t => t.id === 'my-family-photo')).toBe(
    personalTile
  );
  expect(after.board.boards[1]).toBe(state.board.boards[1]);
  expect(boardMigrations[14](after)).toBe(after);
});

test('P1-2 cross-version jump (v4 and v11 legacy-color installations -> v14) completes v5..v14 migrations without skipping medical/body links, reviewed pictures, or pain-scale insertion', async () => {
  const { PAIN_SCALE_TILE_IDS } = require('./defaultGalleryMigration');
  const toLegacyColors = tiles =>
    tiles.map(tile => ({
      ...tile,
      ...(tile.id === 'tuyujia-reviewed-common-link'
        ? { image: '/symbols/arasaac/reviewed-common/38057.png' }
        : {}),
      backgroundColor: tile.loadBoard
        ? 'rgb(187, 222, 251)'
        : 'rgb(255, 241, 118)'
    }));

  // 1. Legacy v11 device (yellow/blue stock colors) jumping directly to v14
  const stockRoot = defaults.find(board => board.id === 'root');
  const stockMedical = defaults.find(board => board.id === 'SkmWY6DhwpW');
  const stockFeelings = defaults.find(board => board.id === 'HkYF6DnP6-');
  const stockBody = preWave10Defaults.find(
    board => board.id === 'rJ3FTw2D6b'
  );
  const bodyEntryLink = stockMedical.tiles.find(
    tile => tile.id === 'tyj-medical-body-entry-v1'
  );

  const v11Medical = {
    ...stockMedical,
    tiles: toLegacyColors(
      stockMedical.tiles.filter(tile => tile.id !== bodyEntryLink.id)
    )
  };
  const v11Feelings = {
    ...stockFeelings,
    tiles: toLegacyColors(stockFeelings.tiles)
  };
  const v11Root = {
    ...stockRoot,
    tiles: toLegacyColors(stockRoot.tiles)
  };
  const v11BodyBase = toLegacyColors(
    stockBody.tiles.filter(tile => !PAIN_SCALE_TILE_IDS.includes(tile.id))
  );
  const faceFolder = v11BodyBase.find(tile => tile.id === 'SJaeQA9aQ9K-');
  const v11Body = {
    ...stockBody,
    tiles: [
      ...v11BodyBase.filter(tile => tile.id !== 'SJaeQA9aQ9K-'),
      faceFolder
    ]
  };
  const personalBoard = {
    id: 'user-private-board',
    name: '自建图板',
    tiles: [{ id: 'u1', label: '老家', backgroundColor: '#fff176' }]
  };

  const v11State = {
    _persist: { version: 11, rehydrated: true },
    board: {
      boards: [v11Root, v11Medical, v11Feelings, v11Body, personalBoard],
      syncMeta: {}
    }
  };

  const fromV11 = await createMigrate(boardMigrations)(v11State, 14);
  const migratedMedical11 = fromV11.board.boards.find(
    b => b.id === 'SkmWY6DhwpW'
  );
  const migratedFeelings11 = fromV11.board.boards.find(
    b => b.id === 'HkYF6DnP6-'
  );
  const migratedRoot11 = fromV11.board.boards.find(b => b.id === 'root');
  const migratedBody11 = fromV11.board.boards.find(b => b.id === 'rJ3FTw2D6b');

  // v12 added body link, v13 added tyj-here-hurts & tyj-feel-cold + standalone speech, v14 added pain scale & pastel scheme
  expect(migratedMedical11.tiles[0]).toMatchObject({
    id: 'tyj-medical-body-entry-v1',
    loadBoard: 'rJ3FTw2D6b',
    backgroundColor: '#E3ECE9'
  });
  expect(
    migratedMedical11.tiles.some(t => t.id === 'tyj-here-hurts')
  ).toBe(true);
  expect(
    migratedFeelings11.tiles.some(t => t.id === 'tyj-feel-cold')
  ).toBe(true);
  expect(
    migratedRoot11.tiles.find(t => t.id === 'SkBQMRqpX5t-')
  ).toMatchObject({
    standaloneVocalization: true,
    backgroundColor: '#FADAD8'
  });
  expect(
    migratedRoot11.tiles.find(t => t.id === 'tuyujia-reviewed-common-link')
  ).toMatchObject({
    image: '/symbols/tuyujia/folder-supplement.svg',
    backgroundColor: '#E3ECE9'
  });
  expect(
    PAIN_SCALE_TILE_IDS.every(id =>
      migratedBody11.tiles.some(tile => tile.id === id)
    )
  ).toBe(true);
  expect(fromV11.board.boards.find(b => b.id === 'user-private-board')).toBe(
    personalBoard
  );

  // 2. Legacy v4 device (yellow/blue stock colors) jumping all the way through v5..v14
  const stockHomePreV10 = beforeReview(stockRoot, 6);
  const v4Root = {
    ...stockHomePreV10,
    tiles: toLegacyColors(
      stockHomePreV10.tiles.filter(tile => tile.id !== 'tuyujia-home-medical')
    )
  };
  const stockHousePreV6 = beforeReview(
    defaults.find(board => board.id === 'SywlK6Phv6Z'),
    6
  );
  const v4House = {
    ...stockHousePreV6,
    tiles: toLegacyColors(
      stockHousePreV6.tiles.filter(
        tile => tile.id !== 'tuyujia-builtin-downstairs'
      )
    )
  };
  const stockMedicalPreV6 = beforeReview(stockMedical, 6);
  const v4Medical = {
    ...stockMedicalPreV6,
    tiles: toLegacyColors(
      stockMedicalPreV6.tiles.filter(tile => tile.id !== bodyEntryLink.id)
    )
  };

  const v4State = {
    _persist: { version: 4, rehydrated: true },
    board: {
      boards: [v4Root, v4House, v4Medical, v11Body],
      syncMeta: {}
    }
  };

  const fromV4 = await createMigrate(boardMigrations)(v4State, 14);
  const migratedRoot4 = fromV4.board.boards.find(b => b.id === 'root');
  const migratedHouse4 = fromV4.board.boards.find(b => b.id === 'SywlK6Phv6Z');
  const migratedMedical4 = fromV4.board.boards.find(
    b => b.id === 'SkmWY6DhwpW'
  );
  const migratedBody4 = fromV4.board.boards.find(b => b.id === 'rJ3FTw2D6b');

  // v5 downstairs + v6 light controls, v10 home medical link, v11 reviewed pictures, v12 medical body link, v13/v14 updates
  expect(migratedHouse4.tiles.map(t => t.id)).toEqual(
    expect.arrayContaining([
      'tuyujia-builtin-downstairs',
      'tuyujia-builtin-light-on',
      'tuyujia-builtin-light-off'
    ])
  );
  expect(
    migratedRoot4.tiles.some(t => t.id === 'tuyujia-home-medical')
  ).toBe(true);
  expect(migratedMedical4.tiles[0].id).toBe('tyj-medical-body-entry-v1');
  expect(
    PAIN_SCALE_TILE_IDS.every(id =>
      migratedBody4.tiles.some(tile => tile.id === id)
    )
  ).toBe(true);
});

test('v17 changes Wave 27G stock images while preserving edited tiles and the draft', () => {
  const state = legacy();
  const stock = defaultsBeforeWave27g(advancedV17);
  const root = stock.find(board => board.id === 'root');
  const clinic = stock.find(board => board.id === 'tyj-clinic-pack-v1');
  const medical = stock.find(board => board.id === 'SkmWY6DhwpW');
  const edited = { ...root.tiles.find(tile => tile.id === 'pi-home-dont-want'), label: '我的拒绝' };
  state.board.boards = [
    { ...root, tiles: root.tiles.map(tile => tile.id === edited.id ? edited : tile) },
    clinic,
    medical
  ];
  const migrated = boardMigrations[17](state);
  const [newRoot, newClinic, newMedical] = migrated.board.boards;
  expect(newRoot.tiles.find(tile => tile.id === edited.id)).toBe(edited);
  expect(newClinic.tiles.find(tile => tile.id === 'pi-home-dont-want').image)
    .toBe('/symbols/tuyujia/decline.svg');
  expect(newClinic.tiles.find(tile => tile.id === 'tyj-clinic-dont-understand').image)
    .toBe('/symbols/arasaac/picinterpreter-care/27363.png');
  expect(newMedical.tiles.find(tile => tile.id === 'SJcnE0cTmqF-').image)
    .toBe('/symbols/tuyujia/want.svg');
  expect(migrated.board.output).toBe(state.board.output);
  expect(boardMigrations[17](migrated)).toBe(migrated);
});

// Counts at the end of step 15 when upgrading the shipped v10 data.
// Use the original cutoffs instead of importing the migration's ID lists.
const v10BoardsAtStep15 = () => {
  const counts = {
    root: 44,
    'BJgYav2vp-': 18,
    'pi-core-words-v1': 16,
    'pi-repair-v1': 9,
    'tuyujia-reviewed-common-v1': 81
  };
  return Object.entries(counts).map(([id, count]) => {
    const stock = preClinicDefaults.find(board => board.id === id);
    const tiles = stock.tiles.slice(0, count).map(tile => {
      if (!/^pi-(home|quick|repair)-repeat$/.test(tile.id)) return { ...tile };
      return {
        ...tile,
        image: '/symbols/arasaac/picinterpreter-care/27363.png',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '27363',
        backgroundColor: 'rgb(255, 241, 118)'
      };
    });
    return { ...stock, tiles };
  });
};

test('live v10 stock receives the clinic link, six additions and reviewed repeat pictures before v17', () => {
  const state = legacy();
  state._persist.version = 10;
  const personal = state.board.boards[1];
  const prior = v10BoardsAtStep15();
  state.board.boards = [...prior, personal];
  const snapshot = JSON.stringify(state);
  const upgraded = boardMigrations[17](boardMigrations[16](state));
  expect(JSON.stringify(state)).toBe(snapshot);
  for (const { id } of prior) {
    expect(upgraded.board.boards.find(board => board.id === id)).toEqual(
      advancedV17.find(board => board.id === id)
    );
  }
  expect(upgraded.board.boards[0].tiles.map(tile => tile.id)).toContain(
    'tyj-clinic-pack-entry'
  );
  expect(
    upgraded.board.boards.filter(b => b.id === 'tyj-clinic-pack-v1')
  ).toHaveLength(1);
  expect(upgraded.board.boards.find(b => b.id === 'private')).toBe(personal);
  for (const key of ['output', 'activeBoardId', 'navHistory', 'syncMeta'])
    expect(upgraded.board[key]).toBe(state.board[key]);
  expect(upgraded.unrelated).toBe(state.unrelated);
  expect(migrateV10StockBoards(upgraded, preClinicDefaults)).toBe(upgraded);
});

test.each([
  ['removed a card', board => board.tiles.pop()],
  ['reordered cards', board => board.tiles.reverse()],
  [
    'renamed the board',
    board => {
      board.name = '个人快捷页';
    }
  ],
  [
    'changed owner',
    board => {
      board.email = 'different-owner';
    }
  ],
  [
    'recorded speech',
    board => {
      board.tiles[0].vocalization = '个人录音';
    }
  ],
  [
    'selected a color',
    board => {
      board.tiles[0].backgroundColor = '#987654';
    }
  ],
  [
    'replaced the repeat picture',
    board => {
      board.tiles.find(tile => tile.id === 'pi-quick-repeat').image =
        'synthetic-private://picture';
    }
  ],
  [
    'fixed the layout',
    board => {
      board.isFixed = true;
    }
  ],
  [
    'used a grid',
    board => {
      board.grid = { order: [] };
    }
  ],
  [
    'deleted the board',
    (board, state) => {
      state.board.syncMeta[board.id] = { isDeleted: true };
    }
  ],
  [
    'started after v10',
    (board, state) => {
      state._persist.version = 11;
    }
  ]
])('the v10 repair leaves the quick board alone when a user %s', (_, edit) => {
  const state = legacy();
  state._persist.version = 10;
  const quick = v10BoardsAtStep15().find(board => board.id === 'BJgYav2vp-');
  state.board.boards = [quick];
  edit(quick, state);
  const before = JSON.stringify(state);
  expect(migrateV10StockBoards(state, preClinicDefaults)).toBe(state);
  expect(JSON.stringify(state)).toBe(before);
});

test('v19 replaces stock 39610.png call-family tiles losslessly while preserving custom photos, edits and drafts', async () => {
  const state = legacy();
  state._persist.version = 18;
  const v18Boards = defaultsBeforeGalleryV19(boards.advanced);
  const root = v18Boards.find(board => board.id === 'root');
  const quick = v18Boards.find(board => board.id === 'BJgYav2vp-');
  expect(root.tiles.find(t => t.id === 'pi-home-call-family').image).toBe(
    '/symbols/arasaac/picinterpreter-care/39610.png'
  );
  expect(quick.tiles.find(t => t.id === 'pi-quick-call-family').image).toBe(
    '/symbols/arasaac/picinterpreter-care/39610.png'
  );

  const personal = state.board.boards[1];
  state.board.boards = [root, quick, personal];
  const migrated = await createMigrate(boardMigrations)(state, 19);
  const [newRoot, newQuick, newPersonal] = migrated.board.boards;

  expect(newRoot.tiles.find(t => t.id === 'pi-home-call-family')).toMatchObject({
    image: '/symbols/arasaac/family.png',
    pictogramProvider: 'arasaac',
    pictogramOriginalId: 'family.png'
  });
  expect(newQuick.tiles.find(t => t.id === 'pi-quick-call-family')).toMatchObject({
    image: '/symbols/arasaac/family.png',
    pictogramProvider: 'arasaac',
    pictogramOriginalId: 'family.png'
  });
  expect(newPersonal).toBe(personal);
  expect(migrated.board.output).toBe(state.board.output);
  expect(boardMigrations[19](migrated)).toBe(migrated);

  // Never overwrite user-customized photo, label, vocalization, or deleted board
  const stockTile = root.tiles.find(t => t.id === 'pi-home-call-family');
  for (const variant of [
    { ...stockTile, image: 'data:image/png;base64,customPhoto' },
    { ...stockTile, image: 'device-private://personal-image/root/pi-home-call-family' },
    { ...stockTile, label: '叫爸爸妈妈' },
    { ...stockTile, vocalization: '叫我家里人来' }
  ]) {
    const customRoot = {
      ...root,
      tiles: root.tiles.map(t => (t.id === stockTile.id ? variant : t))
    };
    const customState = { ...legacy(), _persist: { version: 18 }, board: { boards: [customRoot], syncMeta: {} } };
    const result = boardMigrations[19](customState);
    expect(result).toBe(customState);
    expect(result.board.boards[0].tiles.find(t => t.id === stockTile.id)).toBe(variant);
  }
});
