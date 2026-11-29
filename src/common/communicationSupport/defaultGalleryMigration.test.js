import { createMigrate } from 'redux-persist';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import {
  migrateReviewedDefaultGallery,
  REVIEWED_GALLERY_BOARD_ID
} from './defaultGalleryMigration';
import { buildCommunicationTileCatalog } from './symbolMatching';
import boards from '../../api/boards.json';

const defaults = boards.advanced;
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

test('the root persistence migration uses version 2 and a repeat reload does not duplicate cards', async () => {
  const storage = {
    getItem: async () => null,
    setItem: async () => {},
    removeItem: async () => {}
  };
  const { rootConfig } = createPersistenceContext({ demoMode: true, storage });
  expect(rootConfig.version).toBe(2);
  const once = await rootConfig.migrate(legacy(), 2);
  once._persist = { version: 2, rehydrated: true };
  const twice = await rootConfig.migrate(once, 2);
  expect(twice).toBe(once);
  expect(
    twice.board.boards.filter(x => x.id === REVIEWED_GALLERY_BOARD_ID)
  ).toHaveLength(1);
});
