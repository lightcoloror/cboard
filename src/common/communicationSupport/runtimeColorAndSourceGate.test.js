import React from 'react';
import { shallow } from 'enzyme';
import { createMigrate } from 'redux-persist';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import boardReducer from '../../components/Board/Board.reducer';
import { createTile, editTiles } from '../../components/Board/Board.actions';
import { BoardContainer } from '../../components/Board/Board.container';
import { TileEditor } from '../../components/Board/TileEditor/TileEditor.component';
import { SymbolSearch as SymbolSearchComponent } from '../../components/Board/SymbolSearch/SymbolSearch.component';
import {
  saveGuidePhoto,
  withGuidePhotos,
  photoScope
} from '../../components/Board/BoardTour/photoCard';
import { loadPersonalImageRuntime } from './localData';
import { createCareSync } from './careSync';
import {
  buildAiGeneratedRuntimePictogram,
  buildDevicePrivateRuntimePictogram,
  buildRuntimeCommunicationCatalogItem,
  normalizeRuntimePictogram
} from './runtimePictogram';
import {
  MULBERRY_COMPOSED_LICENSE,
  buildComposedRuntimePictogram
} from './composedPictogramClient';
import {
  isMissingOrWhiteBackgroundColor,
  ensureTilePastelBackgroundColor,
  PASTEL_FOLDER_CONTAINER_HEX
} from './pastelColorGate';
import {
  buildPictogramSemantics,
  rankPictogramCandidates
} from './pictogramSemantics';
import { getMissingTokenSuggestions } from './missingTokens';
import { REVIEWED_GALLERY_BOARD_ID } from './defaultGalleryMigration';
import API from '../../api';

jest.mock('ogv', () => ({ OGVLoader: { base: '' } }));
jest.mock('dom-to-image', () => ({}));
jest.mock('../../components/Board/Board.component', () => () => null);
jest.mock('../../components/Board/Board.messages', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_, id) => ({ id: String(id) }) })
}));
jest.mock('../../components/Board/TileEditor/TileEditor.messages', () => ({
  __esModule: true,
  default: new Proxy({}, { get: (_, id) => ({ id: String(id) }) })
}));
jest.mock('../../components/Board/SymbolSearch/SymbolSearch.messages', () => ({
  __esModule: true,
  default: {
    searchSymbolLibrary: {
      id: 'cboard.components.SymbolSearch.searchSymbolLibrary',
      defaultMessage: 'Search symbol library'
    },
    clearText: {
      id: 'cboard.components.SymbolSearch.clearText',
      defaultMessage: 'Clear'
    }
  }
}));
jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    globalsymbolsPictogramsSearch: jest.fn(),
    arasaacPictogramsSearch: jest.fn()
  }
}));
jest.mock('../../api/cboard-symbols', () => ({
  searchCboardSymbols: jest.fn(),
  mapArasaacToCboardSkinTone: jest.fn()
}));
jest.mock('../../api/mulberry-symbols.json', () => ({
  __esModule: true,
  default: []
}));

const WASH_FACE_PHOTO_DATA_URI =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';

describe('Fitzgerald pastelColorGate runtime enforcement', () => {
  test('detects missing, transparent, and pure-white backgrounds while preserving valid custom colors', () => {
    for (const invalid of [
      undefined,
      null,
      '',
      '   ',
      'transparent',
      'TRANSPARENT',
      'none',
      'white',
      '#fff',
      '#FFF',
      '#ffffff',
      '#FFFFFF',
      '#ffffffff',
      '#ffffff00',
      'rgb(255, 255, 255)',
      'rgba(255, 255, 255, 1)',
      'rgba(255, 255, 255, 0)',
      'rgba(0, 0, 0, 0)'
    ]) {
      expect(isMissingOrWhiteBackgroundColor(invalid)).toBe(true);
    }

    for (const valid of ['#DCF2E1', '#EDE4FA', '#FDE8D0', '#CFE8D5', 'rgb(220, 242, 225)']) {
      expect(isMissingOrWhiteBackgroundColor(valid)).toBe(false);
    }
  });

  test('assigns standard Fitzgerald pastel colors by word meaning and preserves valid non-white custom colors', () => {
    expect(
      ensureTilePastelBackgroundColor({ id: 't1', label: '洗脸', backgroundColor: '' })
        .backgroundColor
    ).toBe('#DCF2E1');
    expect(
      ensureTilePastelBackgroundColor({
        id: 't2',
        label: '洗脸',
        backgroundColor: '#ffffff'
      }).backgroundColor
    ).toBe('#DCF2E1');
    expect(
      ensureTilePastelBackgroundColor({
        id: 't3',
        label: '洗脸',
        backgroundColor: 'transparent'
      }).backgroundColor
    ).toBe('#DCF2E1');
    expect(
      ensureTilePastelBackgroundColor({ id: 't4', label: '保温杯', backgroundColor: '#fff' })
        .backgroundColor
    ).toBe('#FDE8D0');
    expect(
      ensureTilePastelBackgroundColor({ id: 't5', label: '妈妈' }).backgroundColor
    ).toBe('#FAF3C0');
    expect(
      ensureTilePastelBackgroundColor({ id: 't6', label: '神秘词条xyz' }).backgroundColor
    ).toBe('#F4F5F2');
    expect(
      ensureTilePastelBackgroundColor({
        id: 'f1',
        label: '新分类',
        loadBoard: 'sub-board',
        backgroundColor: '#ffffff'
      }).backgroundColor
    ).toBe(PASTEL_FOLDER_CONTAINER_HEX);

    const customTile = { id: 'c1', label: '洗脸', backgroundColor: '#EDE4FA' };
    expect(ensureTilePastelBackgroundColor(customTile)).toBe(customTile);
  });

  test('Board.reducer CREATE_TILE and EDIT_TILES force Fitzgerald pastel color on blank/white tiles', () => {
    const baseState = {
      boards: [{ id: 'SywlK6Phv6Z', name: '动作', tiles: [] }],
      syncMeta: {},
      output: [],
      activeBoardId: 'SywlK6Phv6Z',
      navHistory: ['SywlK6Phv6Z']
    };

    const created = boardReducer(
      baseState,
      createTile(
        {
          id: 'wash-face-new',
          label: '洗脸',
          image: '/symbols/mulberry/wash_face_,_to.svg',
          backgroundColor: '#ffffff'
        },
        'SywlK6Phv6Z'
      )
    );
    expect(created.boards[0].tiles[0].backgroundColor).toBe('#DCF2E1');

    const edited = boardReducer(
      created,
      editTiles(
        [
          {
            ...created.boards[0].tiles[0],
            backgroundColor: 'transparent'
          }
        ],
        'SywlK6Phv6Z'
      )
    );
    expect(edited.boards[0].tiles[0].backgroundColor).toBe('#DCF2E1');
  });

  test('Board.container handleAddTile and saveNativeChange enforce Fitzgerald pastel color', async () => {
    const createTileMock = jest.fn();
    const saveVerifiedBoards = jest.fn(async () => true);
    const board = { id: 'SywlK6Phv6Z', name: '动作', tiles: [] };
    const instance = new BoardContainer({
      intl: { formatMessage: ({ id }) => id },
      board,
      boards: [board],
      communicator: { id: 'c1', boards: ['SywlK6Phv6Z'] },
      userData: {},
      createTile: createTileMock,
      showNotification: jest.fn(),
      saveVerifiedBoards
    });
    instance.state.isLocked = false;

    instance.handleAddTile(
      {
        id: 'add-wash-1',
        label: '洗脸',
        image: '/symbols/mulberry/wash_face_,_to.svg',
        backgroundColor: ''
      },
      'SywlK6Phv6Z'
    );
    expect(createTileMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'add-wash-1', backgroundColor: '#DCF2E1' }),
      'SywlK6Phv6Z'
    );

    const saved = await instance.saveNativeChange('add', {
      id: 'add-wash-2',
      label: '洗脸',
      image: '/symbols/mulberry/wash_face_,_to.svg',
      backgroundColor: '#fff'
    });
    expect(saved).toBe(true);
    const savedBoard = saveVerifiedBoards.mock.calls[0][0][0].board;
    expect(savedBoard.tiles[0].backgroundColor).toBe('#DCF2E1');
  });

  test('runtimePictogram and composedPictogramClient reject #ffffff/transparent and assign #DCF2E1 to 洗脸', () => {
    const runtime = normalizeRuntimePictogram({
      id: 'runtime_arasaac_wash',
      label: '洗脸',
      imageUrl: '/pictograms/arasaac/999/image',
      backgroundColor: '#ffffff',
      source: {
        provider: 'arasaac',
        originalId: '999',
        name: 'ARASAAC',
        license: 'CC BY-NC-SA 4.0',
        sourceUrl: 'https://arasaac.org/pictograms/999',
        repoKey: 'arasaac'
      }
    });
    expect(runtime.backgroundColor).toBe('#DCF2E1');
    expect(buildRuntimeCommunicationCatalogItem(runtime).tile.backgroundColor).toBe(
      '#DCF2E1'
    );

    const privatePic = buildDevicePrivateRuntimePictogram({
      recordId: 'm-wash',
      label: '洗脸',
      image: WASH_FACE_PHOTO_DATA_URI,
      backgroundColor: 'transparent'
    });
    expect(privatePic.backgroundColor).toBe('#DCF2E1');

    const aiPic = buildAiGeneratedRuntimePictogram({
      recordId: 'm-wash',
      generationId: 'g-1',
      label: '洗脸',
      image: WASH_FACE_PHOTO_DATA_URI,
      backgroundColor: '#fff',
      provider: 'openai-compatible',
      model: 'gpt-image-1'
    });
    expect(aiPic.backgroundColor).toBe('#DCF2E1');

    const composed = buildComposedRuntimePictogram({
      recordId: 'm-wash',
      generationId: 'g-comp',
      response: {
        status: 'ready',
        tier: 'tier1_composed',
        label: '洗脸',
        mimeType: 'image/png',
        imageBase64: 'iVBORw0KGgo=',
        license: MULBERRY_COMPOSED_LICENSE
      }
    });
    expect(composed.backgroundColor).toBe('#DCF2E1');
  });

  test('PhotoStep / photoCard assigns Fitzgerald pastel color instead of hardcoded non-Fitzgerald blue', () => {
    localStorage.clear();
    const photo =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEHYAAAAASUVORK5CYII=';
    const entry = {
      boardId: 'root',
      tileId: 'device_private_guide_wash',
      image: photo
    };
    const draft = { scope: photoScope(), entry };
    expect(saveGuidePhoto(draft, 'root', '洗脸')).toBe(true);
    const { preferences, identity } = loadPersonalImageRuntime();
    const tiles = withGuidePhotos([], preferences, identity, 'root');
    expect(tiles).toHaveLength(1);
    expect(tiles[0].backgroundColor).toBe('#DCF2E1');
    localStorage.clear();
  });

  test('TileEditor submit fills Fitzgerald color when new tile backgroundColor is blank or white', async () => {
    const onAddSubmit = jest.fn(async () => true);
    const wrapper = shallow(
      <TileEditor
        open
        intl={{ formatMessage: ({ id }) => id }}
        boards={[{ id: 'root', name: '首页', tiles: [] }]}
        currentBoardId="root"
        userData={{}}
        onClose={jest.fn()}
        onEditSubmit={jest.fn(async () => true)}
        onAddSubmit={onAddSubmit}
      />
    );
    wrapper.setState({
      tile: {
        id: 'te-wash',
        label: '洗脸',
        vocalization: '洗脸',
        image: '/symbols/mulberry/wash_face_,_to.svg',
        type: 'button',
        backgroundColor: '#ffffff'
      }
    });
    await wrapper.instance().handleSubmit();
    expect(onAddSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'te-wash', backgroundColor: '#DCF2E1' }),
      expect.any(Object)
    );
  });

  test('careSync addBoardTile fills Fitzgerald pastel color on missing or white backgroundColor', async () => {
    const store = new Map();
    const storage = {
      get: async k => store.get(k) || null,
      set: async (k, v) => {
        store.set(k, v);
      }
    };
    let seq = 0;
    const sync = createCareSync({
      accountId: 'acc-1',
      familyId: 'fam-1',
      profileId: 'prof-1',
      storage,
      request: jest.fn(),
      newId: async () => `op-${++seq}`,
      currentAccount: () => 'acc-1'
    });
    store.set(
      'care-v1:acc-1:fam-1:prof-1',
      JSON.stringify({
        cursor: 1,
        resources: {
          'board:root': {
            id: 'root',
            kind: 'board',
            version: 1,
            value: { name: '首页', tileIds: [] }
          }
        },
        queue: [],
        conflicts: [],
        media: {},
        permissions: ['library.edit'],
        locked: false
      })
    );
    await sync.init();
    await sync.addBoardTile('root', 'tile-wash', {
      label: '洗脸',
      vocalization: '洗脸',
      backgroundColor: '#ffffff'
    });
    const view = sync.view();
    expect(view.resources['tile:tile-wash'].value.backgroundColor).toBe('#DCF2E1');
  });
});

describe('v21 lossless background-color backfill migration', () => {
  test('root persistence uses version 21 and backfills uncolored/white 洗脸 while preserving custom colors and photos', async () => {
    const { rootConfig } = createPersistenceContext({ demoMode: true });
    expect(rootConfig.version).toBe(21);

    const state = {
      _persist: { version: 20, rehydrated: true },
      board: {
        boards: [
          {
            id: REVIEWED_GALLERY_BOARD_ID,
            name: '通用补图',
            tiles: [
              {
                id: 'legacy-wash-no-bg',
                label: '洗脸',
                vocalization: '洗脸',
                image: WASH_FACE_PHOTO_DATA_URI
              },
              {
                id: 'legacy-wash-white',
                label: '洗脸',
                vocalization: '洗脸',
                image: '/symbols/mulberry/wash_face_,_to.svg',
                backgroundColor: '#ffffff'
              },
              {
                id: 'legacy-cup-transparent',
                label: '保温杯',
                image: '/symbols/mulberry/cup.svg',
                backgroundColor: 'transparent'
              },
              {
                id: 'legacy-mom-fff',
                label: '妈妈',
                image: 'data:image/png;base64,YQ==',
                backgroundColor: '#fff'
              },
              {
                id: 'legacy-unknown-blank',
                label: '未知词条xyz',
                image: 'data:image/png;base64,YQ==',
                backgroundColor: ''
              },
              {
                id: 'legacy-custom-color',
                label: '洗脸',
                image: WASH_FACE_PHOTO_DATA_URI,
                backgroundColor: '#CFE8D5'
              },
              {
                id: 'legacy-folder-white',
                label: '日常护理',
                loadBoard: 'custom-sub',
                backgroundColor: '#FFFFFF'
              }
            ]
          }
        ],
        output: [{ id: 'draft', label: '原草稿' }],
        syncMeta: {}
      }
    };

    const migrated = await createMigrate(boardMigrations)(state, 21);
    const tiles = migrated.board.boards[0].tiles;

    expect(tiles[0]).toMatchObject({
      id: 'legacy-wash-no-bg',
      image: WASH_FACE_PHOTO_DATA_URI,
      backgroundColor: '#DCF2E1'
    });
    expect(tiles[1].backgroundColor).toBe('#DCF2E1');
    expect(tiles[2].backgroundColor).toBe('#FDE8D0');
    expect(tiles[3].backgroundColor).toBe('#FAF3C0');
    expect(tiles[4].backgroundColor).toBe('#F4F5F2');
    // Valid custom non-white color and custom photo must be preserved untouched
    expect(tiles[5]).toBe(state.board.boards[0].tiles[5]);
    expect(tiles[5].backgroundColor).toBe('#CFE8D5');
    expect(tiles[6].backgroundColor).toBe(PASTEL_FOLDER_CONTAINER_HEX);
    expect(migrated.board.output).toBe(state.board.output);

    // Strictly idempotent on re-run
    expect(boardMigrations[21](migrated)).toBe(migrated);
  });
});

describe('AAC-first source prioritization & external non-AAC white-bg photo guard', () => {
  const makeOnlineCandidate = ({
    id,
    provider,
    originalId,
    name,
    repoKey,
    imageUrl,
    sourceUrl
  }) => ({
    id,
    label: '洗脸',
    image: imageUrl,
    imageUrl,
    semantics: buildPictogramSemantics({
      token: '洗脸',
      query: 'wash face',
      locale: 'en',
      provider,
      originalId,
      sourceLabels: ['wash face']
    }),
    source: {
      provider,
      originalId,
      name,
      license: 'CC BY-SA 4.0',
      sourceUrl,
      repoKey
    }
  });

  test('automatic search filters out external photorealistic/white-bg GlobalSymbols photos and prioritizes ARASAAC/Mulberry, while manual search preserves all candidates with AAC-first ordering', () => {
    const picomRealistic = makeOnlineCandidate({
      id: 'gs-realistic-59359',
      provider: 'globalsymbols',
      originalId: '59359',
      name: 'Global Symbols / PiCom AI Realistic Symbols',
      repoKey: 'ai-realistic-symbols-a-picom-collection',
      imageUrl: '/pictograms/globalsymbols/signed-realistic.0123456789abcdef0123456789abcdef/image',
      sourceUrl:
        'https://globalsymbols.com/uploads/production/image/imagefile/59358/129_59359.png'
    });
    const externalJpegPhoto = makeOnlineCandidate({
      id: 'gs-jpeg-photo',
      provider: 'globalsymbols',
      originalId: '77777',
      name: 'Global Symbols / PhotoSymbols',
      repoKey: 'photosymbols',
      imageUrl: '/pictograms/globalsymbols/signed-photo.0123456789abcdef0123456789abcdef/image',
      sourceUrl: 'https://globalsymbols.com/uploads/wash_face.jpg'
    });
    const gsCartoon = makeOnlineCandidate({
      id: 'gs-jellow-1',
      provider: 'globalsymbols',
      originalId: '1001',
      name: 'Global Symbols / Jellow',
      repoKey: 'jellow',
      imageUrl: '/pictograms/globalsymbols/signed-jellow.0123456789abcdef0123456789abcdef/image',
      sourceUrl: 'https://globalsymbols.com/uploads/jellow_wash.svg'
    });
    const arasaac = makeOnlineCandidate({
      id: 'arasaac-wash',
      provider: 'arasaac',
      originalId: '2439',
      name: 'ARASAAC',
      repoKey: 'arasaac',
      imageUrl: '/pictograms/arasaac/2439/image',
      sourceUrl: 'https://arasaac.org/pictograms/2439'
    });

    // Automatic补图 (default allowExternalPhotos: false): filters out external non-AAC photos
    const autoRanked = rankPictogramCandidates('洗脸', [
      picomRealistic,
      externalJpegPhoto,
      gsCartoon,
      arasaac
    ]);
    expect(autoRanked.map(item => item.id)).toEqual(['arasaac-wash', 'gs-jellow-1']);

    const autoSuggestions = getMissingTokenSuggestions({
      id: 'rec-wash-auto',
      normalizedToken: '洗脸',
      status: 'suggested',
      source: 'online',
      suggestedPictograms: [picomRealistic, externalJpegPhoto, gsCartoon, arasaac]
    });
    expect(autoSuggestions.map(item => item.id)).toEqual(['arasaac-wash', 'gs-jellow-1']);

    // Manual 补图 (allowExternalPhotos: true / source: 'online-manual'): keeps all candidates, AAC first
    const manualRanked = rankPictogramCandidates(
      '洗脸',
      [picomRealistic, externalJpegPhoto, gsCartoon, arasaac],
      { allowExternalPhotos: true }
    );
    expect(manualRanked.map(item => item.id)).toEqual([
      'arasaac-wash',
      'gs-jellow-1',
      'gs-realistic-59359',
      'gs-jpeg-photo'
    ]);

    const manualSuggestions = getMissingTokenSuggestions({
      id: 'rec-wash-manual',
      normalizedToken: '洗脸',
      status: 'suggested',
      source: 'online',
      allowExternalPhotos: true,
      suggestedPictograms: [picomRealistic, externalJpegPhoto, gsCartoon, arasaac]
    });
    expect(manualSuggestions.map(item => item.id)).toEqual([
      'arasaac-wash',
      'gs-jellow-1',
      'gs-realistic-59359',
      'gs-jpeg-photo'
    ]);
  });

  test('preserves device-private caregiver camera/album photos without filtering', () => {
    const privatePhoto = buildDevicePrivateRuntimePictogram({
      recordId: 'rec-family-wash',
      label: '洗脸',
      image: WASH_FACE_PHOTO_DATA_URI
    });
    const ranked = rankPictogramCandidates('洗脸', [privatePhoto]);
    expect(ranked).toHaveLength(1);
    expect(ranked[0].id).toBe(privatePhoto.id);
    expect(ranked[0].backgroundColor).toBe('#DCF2E1');
  });

  test('SymbolSearch (manual search) preserves GlobalSymbols candidates without hard filtering while putting Mulberry/ARASAAC ahead of GlobalSymbols', async () => {
    API.globalsymbolsPictogramsSearch.mockResolvedValue([
      {
        id: 1,
        text: '洗脸',
        picto: {
          id: 59359,
          image_url: 'https://api.example.test/pictograms/globalsymbols/realistic/image'
        },
        pictogramAttribution: {
          provider: 'globalsymbols',
          originalId: '59359',
          name: 'Global Symbols / PiCom AI Realistic Symbols',
          license: 'CC BY-SA 4.0',
          sourceUrl: 'https://globalsymbols.com/uploads/59359.png',
          repoKey: 'ai-realistic-symbols-a-picom-collection'
        }
      },
      {
        id: 2,
        text: '洗脸',
        picto: {
          id: 888,
          image_url: 'https://api.example.test/pictograms/globalsymbols/jellow/image'
        },
        pictogramAttribution: {
          provider: 'globalsymbols',
          originalId: '888',
          name: 'Global Symbols / Jellow',
          license: 'CC BY-NC-SA 4.0',
          sourceUrl: 'https://globalsymbols.com/uploads/888.svg',
          repoKey: 'jellow'
        }
      }
    ]);

    const wrapper = shallow(
      <SymbolSearchComponent
        intl={{ locale: 'zh-CN', formatMessage: ({ id }) => id }}
        open
        onChange={jest.fn()}
        onClose={jest.fn()}
      />
    );
    const instance = wrapper.instance();
    instance.symbols = [
      {
        id: 'symbol.healthcareGroomingActivities.toWashFace',
        src: '/symbols/mulberry/wash_face_,_to.svg',
        translatedId: '洗脸'
      }
    ];
    wrapper.setState({
      suggestions: [
        {
          id: 'arasaac-2439',
          src: 'https://api.arasaac.org/api/pictograms/2439',
          translatedId: '洗脸',
          fromArasaac: true
        },
        {
          id: 'symbol.healthcareGroomingActivities.toWashFace',
          src: '/symbols/mulberry/wash_face_,_to.svg',
          translatedId: '洗脸'
        }
      ]
    });

    await instance.fetchGlobalsymbolsSuggestions('洗脸');
    const suggestions = wrapper.state('suggestions');
    // Manual symbol search keeps all candidates, with Mulberry & ARASAAC first and realistic last
    expect(suggestions.map(item => item.src)).toEqual([
      '/symbols/mulberry/wash_face_,_to.svg',
      'https://api.arasaac.org/api/pictograms/2439',
      'https://api.example.test/pictograms/globalsymbols/jellow/image',
      'https://api.example.test/pictograms/globalsymbols/realistic/image'
    ]);
  });
});
