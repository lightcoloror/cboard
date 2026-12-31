import React from 'react';
import { createMigrate } from 'redux-persist';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import { REVIEWED_GALLERY_BOARD_ID } from './defaultGalleryMigration';
import {
  areTilesDuplicate,
  deduplicateLocalPictures,
  findDuplicateTileInBoards,
  isManualMultiEntityTile,
  isUserCustomPhotoTile
} from './tileDeduplication.cjs';
import {
  GENERAL_PICTURE_BOARD_ID,
  resolvePictureInsertionTarget
} from './pictureDestination';
import boardReducer from '../../components/Board/Board.reducer';
import { createTile } from '../../components/Board/Board.actions';
import { BoardContainer } from '../../components/Board/Board.container';
import { createCareSync } from './careSync';
import {
  appendPersonalPictogramToBoard,
  buildPersonalPictogramTileDTO
} from './pictogramMetadataSuggestion';
import { createBoardDTO } from './dto';
import boards from '../../api/boards.json';

jest.mock('ogv', () => ({ OGVLoader: { base: '' } }));
jest.mock('dom-to-image', () => ({}));
jest.mock('../../components/Board/Board.component', () => () => null);
jest.mock('../../components/Board/Board.messages', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_, id) => ({ id: String(id) }) })
}));

const clone = value => JSON.parse(JSON.stringify(value));

const makeScreenshotGalleryTiles = () => [
  {
    id: 'pi-home-want',
    label: '要',
    vocalization: '要',
    image: '/symbols/tuyujia/want.svg',
    backgroundColor: '#DCF2E1',
    communicationSynonyms: '想,想要,需要',
    communicationCategory: 'core',
    pictogramProvider: 'tuyujia',
    pictogramOriginalId: 'want'
  },
  {
    id: 'pi-core-want',
    label: '要',
    vocalization: '要',
    image: '/symbols/tuyujia/want.svg',
    backgroundColor: '#DCF2E1',
    communicationSynonyms: '想,想要,需要',
    communicationCategory: 'core',
    pictogramProvider: 'tuyujia',
    pictogramOriginalId: 'want'
  },
  {
    id: 'pi-home-repeat',
    label: '再说一次',
    vocalization: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg',
    backgroundColor: '#FCE4F0',
    communicationSynonyms: '重复一遍,再说一遍',
    communicationCategory: 'repair',
    pictogramProvider: 'tuyujia',
    pictogramOriginalId: 'say-it-again'
  },
  {
    id: 'pi-quick-repeat',
    label: '再说一次',
    vocalization: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg',
    backgroundColor: '#FCE4F0',
    communicationSynonyms: '重复一遍,再说一遍',
    communicationCategory: 'repair',
    pictogramProvider: 'tuyujia',
    pictogramOriginalId: 'say-it-again'
  },
  {
    id: 'pi-repair-repeat',
    label: '再说一次',
    vocalization: '再说一次',
    image: '/symbols/tuyujia/say-it-again.svg',
    backgroundColor: '#FCE4F0',
    communicationSynonyms: '重复一遍,再说一遍',
    communicationCategory: 'repair',
    pictogramProvider: 'tuyujia',
    pictogramOriginalId: 'say-it-again'
  },
  {
    id: 'user-photo-wash-face',
    label: '洗脸',
    vocalization: '洗脸',
    image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==',
    backgroundColor: '#DCF2E1'
  }
];

describe('v20 lossless deduplication migration (real-device screenshot regression)', () => {
  test('reproduces screenshot gallery (要x2, 再说一次x3, custom 洗脸x1) and removes all duplicates while preserving 洗脸', async () => {
    const shippedBoards = clone(boards.advanced);
    const gallery = shippedBoards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );
    gallery.tiles = makeScreenshotGalleryTiles();

    const state = {
      _persist: { version: 19, rehydrated: true },
      board: {
        boards: shippedBoards,
        output: [{ id: 'draft', label: '原草稿' }],
        activeBoardId: REVIEWED_GALLERY_BOARD_ID,
        navHistory: ['root', REVIEWED_GALLERY_BOARD_ID],
        syncMeta: {}
      }
    };

    const migrated = await createMigrate(boardMigrations)(state, 20);
    const nextGallery = migrated.board.boards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );

    // Main/semantic boards (root, pi-core-words-v1, BJgYav2vp-, pi-repair-v1) already have 要 & 再说一次,
    // so all 5 redundant system cards are cleaned and the user's custom photo card 洗脸 stays intact.
    expect(nextGallery.tiles).toHaveLength(1);
    expect(nextGallery.tiles[0]).toEqual(
      expect.objectContaining({
        id: 'user-photo-wash-face',
        label: '洗脸',
        image: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA=='
      })
    );
    expect(migrated.board.output).toBe(state.board.output);
    // Strict idempotence on re-run
    expect(boardMigrations[20](migrated)).toBe(migrated);
  });

  test('deduplicates same-board duplicates (要x2->1, 再说一次x3->1) even when semantic boards are absent or deleted', async () => {
    const state = {
      _persist: { version: 19, rehydrated: true },
      board: {
        boards: [
          {
            id: REVIEWED_GALLERY_BOARD_ID,
            name: '通用补图',
            tiles: makeScreenshotGalleryTiles()
          }
        ],
        syncMeta: {}
      }
    };

    const migrated = await createMigrate(boardMigrations)(state, 20);
    const nextGallery = migrated.board.boards[0];
    expect(nextGallery.tiles.filter(t => t.label === '要')).toHaveLength(1);
    expect(
      nextGallery.tiles.filter(t => t.label === '再说一次')
    ).toHaveLength(1);
    expect(nextGallery.tiles.filter(t => t.label === '洗脸')).toHaveLength(1);
    expect(nextGallery.tiles).toHaveLength(3);
    expect(boardMigrations[20](migrated)).toBe(migrated);
  });

  test('cleans legacy pre-v18 stock residue (old synonyms/images 37160.png & 27363.png) alongside custom 洗脸 photo', async () => {
    const shippedBoards = clone(boards.advanced);
    const gallery = shippedBoards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );
    gallery.tiles = [
      {
        id: 'pi-home-want',
        label: '要',
        vocalization: '要',
        image: '/symbols/arasaac/picinterpreter-care/37160.png',
        backgroundColor: 'rgb(255, 241, 118)',
        communicationSynonyms: '想要,需要',
        communicationCategory: 'core',
        communicationExcludeTokens: '要不要',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '37160'
      },
      {
        id: 'pi-core-want',
        label: '要',
        vocalization: '要',
        image: '/symbols/arasaac/picinterpreter-care/37160.png',
        backgroundColor: 'rgb(255, 241, 118)',
        communicationSynonyms: '想要,需要',
        communicationCategory: 'core',
        communicationExcludeTokens: '要不要',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '37160'
      },
      {
        id: 'pi-home-repeat',
        label: '再说一次',
        vocalization: '再说一次',
        image: '/symbols/arasaac/picinterpreter-care/27363.png',
        backgroundColor: 'rgb(255, 241, 118)',
        communicationSynonyms: '重复一遍,再说一遍',
        communicationCategory: 'repair',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '27363'
      },
      {
        id: 'pi-quick-repeat',
        label: '再说一次',
        vocalization: '再说一次',
        image: '/symbols/arasaac/picinterpreter-care/27363.png',
        backgroundColor: 'rgb(255, 241, 118)',
        communicationSynonyms: '重复一遍,再说一遍',
        communicationCategory: 'repair',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '27363'
      },
      {
        id: 'pi-repair-repeat',
        label: '再说一次',
        vocalization: '再说一次',
        image: '/symbols/arasaac/picinterpreter-care/27363.png',
        backgroundColor: 'rgb(255, 241, 118)',
        communicationSynonyms: '重复一遍,再说一遍',
        communicationCategory: 'repair',
        pictogramProvider: 'arasaac',
        pictogramOriginalId: '27363'
      },
      {
        id: 'user-photo-wash-face',
        label: '洗脸',
        vocalization: '洗脸',
        image: 'device-private://personal-image/tuyujia-reviewed-common-v1/wash-face'
      }
    ];

    const state = {
      _persist: { version: 19, rehydrated: true },
      board: { boards: shippedBoards, syncMeta: {} }
    };
    const migrated = await createMigrate(boardMigrations)(state, 20);
    const nextGallery = migrated.board.boards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );
    expect(nextGallery.tiles.map(t => t.id)).toEqual(['user-photo-wash-face']);
  });

  test('preserves manualMultiEntity cards, distinct user photos with same label, and custom vocalization edits', async () => {
    const shippedBoards = clone(boards.advanced);
    const gallery = shippedBoards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );
    const multiEntity1 = {
      id: 'me-1',
      label: '小明',
      image: 'data:image/jpeg;base64,AAAA',
      manualMultiEntity: true
    };
    const multiEntity2 = {
      id: 'me-2',
      label: '小明',
      image: 'data:image/jpeg;base64,BBBB',
      manualMultiEntity: true
    };
    const multiEntitySameImg = {
      id: 'me-3',
      label: '小明',
      image: 'data:image/jpeg;base64,AAAA',
      manualMultiEntity: true
    };
    const customEditedStock = {
      id: 'pi-home-want',
      label: '要',
      vocalization: '我要这个东西',
      image: '/symbols/tuyujia/want.svg'
    };
    const customPhoto1 = {
      id: 'photo-1',
      label: '洗脸',
      image: 'data:image/jpeg;base64,WASH1'
    };
    const customPhoto2 = {
      id: 'photo-2',
      label: '洗脸',
      image: 'data:image/jpeg;base64,WASH2'
    };
    gallery.tiles = [
      multiEntity1,
      multiEntity2,
      multiEntitySameImg,
      customEditedStock,
      customPhoto1,
      customPhoto2
    ];

    const state = {
      _persist: { version: 19, rehydrated: true },
      board: { boards: shippedBoards, syncMeta: {} }
    };
    const migrated = await createMigrate(boardMigrations)(state, 20);
    const nextGallery = migrated.board.boards.find(
      board => board.id === REVIEWED_GALLERY_BOARD_ID
    );
    expect(nextGallery.tiles).toEqual([
      multiEntity1,
      multiEntity2,
      multiEntitySameImg,
      customEditedStock,
      customPhoto1,
      customPhoto2
    ]);
  });

  test('cleans same-board duplicates on system boards and nulls removed fixed-grid slots without shifting', async () => {
    const shippedBoards = clone(boards.advanced);
    const core = shippedBoards.find(board => board.id === 'pi-core-words-v1');
    const wantTile = core.tiles.find(t => t.id === 'pi-core-want');
    core.tiles.push({ ...wantTile, id: 'pi-core-want-dup' });

    const fixedBoard = {
      id: 'twTE1_zkPv',
      name: 'PicSeePal',
      isFixed: true,
      grid: {
        rows: 1,
        columns: 3,
        order: [['keep-1', 'dup-2', 'other-3']]
      },
      tiles: [
        { id: 'keep-1', label: '要', image: '/symbols/tuyujia/want.svg' },
        { id: 'dup-2', label: '要', image: '/symbols/tuyujia/want.svg' },
        { id: 'other-3', label: '不', image: '/symbols/mulberry/no.svg' }
      ]
    };
    shippedBoards.push(fixedBoard);

    const state = {
      _persist: { version: 19, rehydrated: true },
      board: { boards: shippedBoards, syncMeta: {} }
    };
    const migrated = await createMigrate(boardMigrations)(state, 20);
    const nextCore = migrated.board.boards.find(
      b => b.id === 'pi-core-words-v1'
    );
    expect(
      nextCore.tiles.filter(
        t => t.label === '要' && t.image === '/symbols/tuyujia/want.svg'
      )
    ).toHaveLength(1);
    const nextFixed = migrated.board.boards.find(b => b.id === 'twTE1_zkPv');
    expect(nextFixed.tiles.map(t => t.id)).toEqual(['keep-1', 'other-3']);
    expect(nextFixed.grid.order).toEqual([['keep-1', null, 'other-3']]);
  });

  test('root persistence context uses version 21', () => {
    const { rootConfig } = createPersistenceContext({ demoMode: true });
    expect(rootConfig.version).toBe(21);
  });
});

describe('runtime idempotent deduplication across board, reducer, destination, and careSync', () => {
  test('pure helpers distinguish duplicates from manualMultiEntity and distinct custom photos', () => {
    const wantA = {
      id: 'want-a',
      label: '要',
      image: '/symbols/tuyujia/want.svg',
      pictogramProvider: 'tuyujia',
      pictogramOriginalId: 'want'
    };
    const wantB = {
      id: 'want-b',
      label: ' 要 ',
      image: '/symbols/tuyujia/want.svg'
    };
    const washStock = {
      id: 'wash-stock',
      label: '洗脸',
      image: '/symbols/picom/59359.png'
    };
    const washCustom = {
      id: 'wash-custom',
      label: '洗脸',
      image: 'data:image/jpeg;base64,SELFIE1'
    };
    const multiEntity = {
      id: 'want-me',
      label: '要',
      image: '/symbols/tuyujia/want.svg',
      manualMultiEntity: true
    };

    expect(areTilesDuplicate(wantA, wantB)).toBe(true);
    expect(areTilesDuplicate(washStock, washCustom)).toBe(false);
    expect(areTilesDuplicate(wantA, multiEntity)).toBe(false);
    expect(isManualMultiEntityTile(multiEntity)).toBe(true);
    expect(isUserCustomPhotoTile(washCustom)).toBe(true);
    expect(isUserCustomPhotoTile(wantA)).toBe(false);
  });

  test('BoardContainer.handleAddTileEditorSubmit reuses existing card and refuses duplicate writes to 通用补图', async () => {
    const shippedBoards = clone(boards.advanced);
    const gallery = shippedBoards.find(
      board => board.id === GENERAL_PICTURE_BOARD_ID
    );
    const saveVerifiedBoards = jest.fn().mockResolvedValue(true);
    const props = {
      userData: {},
      board: gallery,
      boards: shippedBoards,
      playbackScope: 'scope-dedup',
      navHistory: ['root', gallery.id],
      communicator: {
        id: 'comm',
        boards: shippedBoards.map(b => b.id)
      },
      intl: { formatMessage: jest.fn(m => m.id) },
      saveVerifiedBoards,
      createBoard: jest.fn(),
      updateBoard: jest.fn(),
      createTile: jest.fn(),
      editTiles: jest.fn(),
      deleteTiles: jest.fn(),
      switchBoard: jest.fn(),
      verifyAndAddBoardCommunicator: jest.fn(),
      showNotification: jest.fn(),
      history: { replace: jest.fn() },
      setIsSaving: jest.fn()
    };
    const instance = new BoardContainer(props);
    instance.setState = jest.fn(change =>
      Object.assign(
        instance.state,
        typeof change === 'function'
          ? change(instance.state, instance.props)
          : change
      )
    );
    instance.state = { ...instance.state, isLocked: false };

    // Repeating system tiles 再说一次 / 要 into 通用补图 is strictly idempotent: 0 writes!
    await expect(
      instance.handleAddTileEditorSubmit(
        {
          id: 'dup-repeat-1',
          label: '再说一次',
          image: '/symbols/tuyujia/say-it-again.svg'
        },
        { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
      )
    ).resolves.toBe(true);
    await expect(
      instance.handleAddTileEditorSubmit(
        {
          id: 'dup-want-1',
          label: '要',
          image: '/symbols/tuyujia/want.svg'
        },
        { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
      )
    ).resolves.toBe(true);
    expect(saveVerifiedBoards).not.toHaveBeenCalled();

    // Custom selfie photo card 洗脸 into 通用补图 IS allowed!
    await expect(
      instance.handleAddTileEditorSubmit(
        {
          id: 'custom-wash-1',
          label: '洗脸',
          image: 'data:image/jpeg;base64,CUSTOM_WASH_FACE'
        },
        { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
      )
    ).resolves.toBe(true);
    expect(saveVerifiedBoards).toHaveBeenCalledTimes(1);

    // Explicit manualMultiEntity card IS allowed even if same label + image!
    await expect(
      instance.handleAddTileEditorSubmit(
        {
          id: 'manual-multi-want',
          label: '要',
          image: '/symbols/tuyujia/want.svg',
          manualMultiEntity: true
        },
        { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
      )
    ).resolves.toBe(true);
    expect(saveVerifiedBoards).toHaveBeenCalledTimes(2);
  });

  test('boardReducer CREATE_TILE is idempotent for repeated 再说一次 / 要 and allows custom photos', () => {
    const initial = boardReducer(undefined, { type: '@@INIT' });
    const afterRepeat = boardReducer(
      initial,
      createTile(
        {
          id: 'runtime-repeat-2',
          label: '再说一次',
          image: '/symbols/tuyujia/say-it-again.svg'
        },
        GENERAL_PICTURE_BOARD_ID
      )
    );
    expect(afterRepeat).toBe(initial);

    const afterWant = boardReducer(
      initial,
      createTile(
        {
          id: 'runtime-want-2',
          label: '要',
          image: '/symbols/tuyujia/want.svg'
        },
        'pi-core-words-v1'
      )
    );
    expect(afterWant).toBe(initial);

    const afterCustomWash = boardReducer(
      initial,
      createTile(
        {
          id: 'custom-wash-selfie',
          label: '洗脸',
          image: 'data:image/jpeg;base64,SELFIE'
        },
        GENERAL_PICTURE_BOARD_ID
      )
    );
    const gallery = afterCustomWash.boards.find(
      b => b.id === GENERAL_PICTURE_BOARD_ID
    );
    expect(gallery.tiles.map(t => t.id)).toContain('custom-wash-selfie');
  });

  test('resolvePictureInsertionTarget & deduplicateLocalPictures reuse existing semantic/main board cards', () => {
    const shippedBoards = clone(boards.advanced);
    const repeatResolution = resolvePictureInsertionTarget(
      {
        label: '再说一次',
        image: '/symbols/tuyujia/say-it-again.svg'
      },
      shippedBoards,
      { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
    );
    expect(repeatResolution.reused).toBe(true);
    expect(repeatResolution.boardId).not.toBe(GENERAL_PICTURE_BOARD_ID);

    const wantResolution = resolvePictureInsertionTarget(
      {
        label: '要',
        image: '/symbols/tuyujia/want.svg'
      },
      shippedBoards,
      { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
    );
    expect(wantResolution.reused).toBe(true);
    expect(wantResolution.boardId).not.toBe(GENERAL_PICTURE_BOARD_ID);

    const customWashResolution = resolvePictureInsertionTarget(
      {
        label: '洗脸',
        image: 'data:image/jpeg;base64,CUSTOM_WASH'
      },
      shippedBoards,
      { destinationBoardId: GENERAL_PICTURE_BOARD_ID }
    );
    expect(customWashResolution.reused).toBe(false);
    expect(customWashResolution.boardId).toBe(GENERAL_PICTURE_BOARD_ID);

    const records = [
      {
        id: 'rec-repeat-1',
        normalizedToken: '再说一次',
        resolvedPictogram: {
          id: 'p-repeat-1',
          label: '再说一次',
          image: '/symbols/tuyujia/say-it-again.svg'
        }
      },
      {
        id: 'rec-wash-1',
        normalizedToken: '洗脸',
        resolvedPictogram: {
          id: 'p-wash-1',
          label: '洗脸',
          image: 'data:image/jpeg;base64,WASH_SELFIE'
        }
      },
      {
        id: 'rec-wash-dup',
        normalizedToken: '洗脸',
        resolvedPictogram: {
          id: 'p-wash-2',
          label: '洗脸',
          image: 'data:image/jpeg;base64,WASH_SELFIE'
        }
      }
    ];
    const filtered = deduplicateLocalPictures(
      records,
      shippedBoards,
      GENERAL_PICTURE_BOARD_ID
    );
    expect(filtered.map(r => r.id)).toEqual(['rec-wash-1']);
  });

  test('careSync.addBoardTile prevents duplicate same-label same-image cards while preserving multi-photo cards', async () => {
    const store = new Map();
    let seq = 0;
    const engine = createCareSync({
      accountId: 'acc-1',
      familyId: 'fam-1',
      profileId: 'prof-1',
      storage: {
        get: async k => store.get(k) || null,
        set: async (k, v) => {
          store.set(k, v);
        }
      },
      request: async () => ({
        id: 'prof-1',
        familyId: 'fam-1',
        cursor: 1,
        permissions: ['read', 'library.edit'],
        resources: [
          {
            kind: 'board',
            id: GENERAL_PICTURE_BOARD_ID,
            version: 1,
            value: { name: '通用补图', tileIds: [] }
          }
        ]
      }),
      newId: async () => `op-${++seq}`,
      currentAccount: () => 'acc-1'
    });
    await engine.sync();

    // Insert 再说一次 once
    await engine.addBoardTile(GENERAL_PICTURE_BOARD_ID, 'rep-1', {
      label: '再说一次',
      builtinImage: '/symbols/tuyujia/say-it-again.svg'
    });
    // Repeat with new tileId -> strictly idempotent, no 2nd card inserted!
    await engine.addBoardTile(GENERAL_PICTURE_BOARD_ID, 'rep-2', {
      label: '再说一次',
      builtinImage: '/symbols/tuyujia/say-it-again.svg'
    });
    await engine.addBoardTile(GENERAL_PICTURE_BOARD_ID, 'rep-3', {
      label: '再说一次',
      builtinImage: '/symbols/tuyujia/say-it-again.svg'
    });

    // Two distinct selfie photos for 洗脸 -> BOTH preserved!
    const photo1 = {
      mediaId: 'm1',
      sha256: '1'.repeat(64),
      type: 'image/jpeg',
      data: 'photo-one'
    };
    const photo2 = {
      mediaId: 'm2',
      sha256: '2'.repeat(64),
      type: 'image/jpeg',
      data: 'photo-two'
    };
    await engine.addBoardTile(
      GENERAL_PICTURE_BOARD_ID,
      'wash-1',
      { label: '洗脸', mediaId: 'm1' },
      photo1
    );
    await engine.addBoardTile(
      GENERAL_PICTURE_BOARD_ID,
      'wash-2',
      { label: '洗脸', mediaId: 'm2' },
      photo2
    );
    // Repeat of exact same photo1 for 洗脸 with new tileId -> deduplicated!
    await engine.addBoardTile(
      GENERAL_PICTURE_BOARD_ID,
      'wash-3',
      { label: '洗脸', mediaId: 'm3' },
      { ...photo1, mediaId: 'm3' }
    );

    const tileIds =
      engine.view().resources['board:' + GENERAL_PICTURE_BOARD_ID].value.tileIds;
    expect(tileIds).toEqual(['rep-1', 'wash-1', 'wash-2']);
  });

  test('appendPersonalPictogramToBoard is idempotent for same label + same image while keeping distinct photos', () => {
    const board = createBoardDTO({
      id: 'device_private_board_1',
      name: '个人板',
      tiles: []
    });
    const first = buildPersonalPictogramTileDTO({
      id: 'device_private_custom_1',
      boardId: board.id,
      label: '洗脸',
      image: 'data:image/jpeg;base64,SAME'
    });
    const duplicate = buildPersonalPictogramTileDTO({
      id: 'device_private_custom_2',
      boardId: board.id,
      label: '洗脸',
      image: 'data:image/jpeg;base64,SAME'
    });
    const distinctPhoto = buildPersonalPictogramTileDTO({
      id: 'device_private_custom_3',
      boardId: board.id,
      label: '洗脸',
      image: 'data:image/jpeg;base64,DIFFERENT'
    });

    const step1 = appendPersonalPictogramToBoard([board], board.id, first);
    const step2 = appendPersonalPictogramToBoard(step1, board.id, duplicate);
    expect(step2[0].tiles).toHaveLength(1);
    const step3 = appendPersonalPictogramToBoard(step2, board.id, distinctPhoto);
    expect(step3[0].tiles).toHaveLength(2);
  });

  test('findDuplicateTileInBoards detects semantic board match for 要 and 再说一次', () => {
    const shippedBoards = clone(boards.advanced);
    const gallery = shippedBoards.find(
      b => b.id === GENERAL_PICTURE_BOARD_ID
    );
    const match = findDuplicateTileInBoards(
      {
        id: 'new-want',
        label: '要',
        image: '/symbols/tuyujia/want.svg'
      },
      gallery,
      shippedBoards,
      { checkSemanticBoards: true }
    );
    expect(match).toBeTruthy();
    expect(['root', 'pi-core-words-v1']).toContain(match.boardId);
  });
});
