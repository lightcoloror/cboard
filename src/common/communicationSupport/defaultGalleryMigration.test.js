import { createMigrate } from 'redux-persist';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import {
  defaultsBeforeWave10Pictures,
  defaultsBeforeSpokenVocabulary,
  migrateReviewedDefaultGallery,
  REVIEWED_GALLERY_BOARD_ID
} from './defaultGalleryMigration';
import { buildCommunicationTileCatalog } from './symbolMatching';
import boards from '../../api/boards.json';
import core from '../../api/corePicSeePal.json';
import updates from './reviewedPictureUpdates.json';

const defaults = defaultsBeforeSpokenVocabulary(
  defaultsBeforeWave10Pictures(boards.advanced)
);
const supplement = defaults.find(
  board => board.id === REVIEWED_GALLERY_BOARD_ID
);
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

test('the root persistence migration uses version 15 and a repeat reload does not duplicate cards', async () => {
  const storage = {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {}
  };
  const { rootConfig } = createPersistenceContext({ demoMode: true, storage });
  expect(rootConfig.version).toBe(15);
  const once = await rootConfig.migrate(legacy(), rootConfig.version);
  once._persist = { version: rootConfig.version, rehydrated: true };
  const twice = await rootConfig.migrate(once, rootConfig.version);
  expect(twice).toBe(once);
  expect(
    twice.board.boards.filter(x => x.id === REVIEWED_GALLERY_BOARD_ID)
  ).toHaveLength(1);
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
  const v13Boards = defaultsBeforeWave10Pictures(boards.advanced);
  const v12Boards = defaultsBeforeSpokenVocabulary(v13Boards);

  // 1. Direct v13 -> v15 and v14 -> v15 migration across all affected boards
  const stateV13 = legacy();
  stateV13._persist.version = 13;
  stateV13.board.boards = JSON.parse(JSON.stringify(v13Boards));
  const upgradedFromV13 = await createMigrate(boardMigrations)(stateV13, 15);
  expect(upgradedFromV13.board.boards).toEqual(boards.advanced);
  expect(upgradedFromV13.board.output).toBe(stateV13.board.output);
  expect(boardMigrations[15](upgradedFromV13)).toBe(upgradedFromV13);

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

  // 2. Full v12 -> v13 -> v14 -> v15 chain preserves v13 vocalization ('我这里疼') and appends tyj-here-hurts with pain-general.svg
  const stateV12 = legacy();
  stateV12._persist.version = 12;
  stateV12.board.boards = JSON.parse(JSON.stringify(v12Boards));
  const upgradedFromV12 = await createMigrate(boardMigrations)(stateV12, 15);
  expect(upgradedFromV12.board.boards).toEqual(boards.advanced);
  expect(boardMigrations[15](upgradedFromV12)).toBe(upgradedFromV12);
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
