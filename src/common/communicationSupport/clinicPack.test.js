import fs from 'fs';
import path from 'path';
import React from 'react';
import { shallow } from 'enzyme';
import { createMigrate } from 'redux-persist';
import boardsFixture from '../../api/boards.json';
import { boardMigrations, createPersistenceContext } from '../../reducers';
import {
  CLINIC_PACK_BOARD_ID,
  CLINIC_PACK_MEDICAL_LINK_ID,
  CLINIC_PACK_ROOT_LINK_ID,
  PAIN_SCALE_TILE_IDS,
  defaultsBeforeClinicPack,
  defaultsBeforeGalleryV18,
  defaultsBeforeGalleryV19,
  defaultsBeforeReviewedStaticPictures,
  defaultsBeforeBatch18Pictures,
  defaultsBeforeBatch2NinePictures,
  defaultsBeforeWave10Pictures,
  defaultsBeforeSpokenVocabulary,
  migrateDefaultClinicPack
} from './defaultGalleryMigration';
import {
  ALLOWED_PASTEL_CARD_HEX_SET,
  PASTEL_FOLDER_CONTAINER_HEX,
  normalizeHexColor
} from './pastelColorGate';
import { getPictogramAttribution } from './pictogramAttribution';
import { getTileSpeechText } from './expressionPlayback';
import {
  buildCandidateSentenceBatch,
  synthesizeNaturalBaseSentence
} from '../../components/Board/CandidateSentencesDialog';
import { inferPictogramRole, PREDICTION_ROLES } from './predictionSlots';
import Board from '../../components/Board/Board.component';

jest.mock('../../components/Board/CommunicationSupport', () =>
  function MockCommunicationSupport() {
    return null;
  }
);
jest.mock('../../components/Board/Output', () =>
  function MockOutputContainer() {
    return <div className="MockOutputContainer" />;
  }
);
jest.mock('../../components/Board/Board.messages', () => ({
  editTitle: { id: 'editTitle', defaultMessage: 'Edit Board Title' },
  boardTitle: { id: 'boardTitle', defaultMessage: 'Board Title' },
  boardEditTitleCancel: { id: 'cancel', defaultMessage: 'Cancel' },
  boardEditTitleAccept: { id: 'accept', defaultMessage: 'Accept' }
}));

const PUBLIC_DIR = path.resolve(__dirname, '../../../public');
const INTERNAL_CODE_RE = /\b(?:E[1-6]|U[1-6]|G\d{2}|R-\d{3}|Batch\s*\d+)\b/i;

const REUSED_IDS = [
  'tyj-here-hurts',
  'pi-home-dont-want',
  'pi-repair-wait',
  'pi-home-help',
  'pi-home-call-doctor',
  'pi-home-drink-water',
  'pi-home-toilet',
  'reviewed-action-30117'
];

const NEW_IDS = [
  'tyj-clinic-pause',
  'tyj-clinic-dont-understand',
  'tyj-clinic-explain',
  'tyj-clinic-turn-over',
  'tyj-clinic-suction',
  'tyj-clinic-register',
  'tyj-clinic-blood-draw',
  'tyj-clinic-iv-drip'
];

const NEW_SVG_FILES = [
  'clinic-pause.svg',
  'clinic-explain.svg',
  'clinic-turn-over.svg',
  'clinic-suction.svg',
  'clinic-register.svg',
  'clinic-blood-draw.svg',
  'clinic-iv-drip.svg'
];

const intlMock = {
  messages: {},
  formatMessage: msg => msg.defaultMessage || msg.id || ''
};

describe('E3 clinic & inpatient quick-scenario pack', () => {
  const advanced = boardsFixture.advanced;
  const clinicBoard = advanced.find(b => b.id === CLINIC_PACK_BOARD_ID);
  const rootBoard = advanced.find(b => b.id === 'root');
  const medicalBoard = advanced.find(b => b.id === 'SkmWY6DhwpW');
  const bodyBoard = advanced.find(b => b.id === 'rJ3FTw2D6b');

  test('E3-T01 defines 16 complete cards (8 reused + 8 new) with 7 transparent SVGs and 1 ARASAAC PNG, U6 pastel colors, valid attribution, and zero external URLs/internal codes', () => {
    expect(clinicBoard).toBeDefined();
    expect(clinicBoard.name).toBe('复诊与住院');
    expect(clinicBoard.isPublic).toBe(false);
    expect(clinicBoard.tiles).toHaveLength(16);

    const tileIds = clinicBoard.tiles.map(t => t.id);
    expect(new Set(tileIds).size).toBe(16);
    expect(REUSED_IDS.every(id => tileIds.includes(id))).toBe(true);
    expect(NEW_IDS.every(id => tileIds.includes(id))).toBe(true);

    // Root and medical entries use #E3ECE9 folder container color and preserve root first 44 tiles
    expect(rootBoard.tiles).toHaveLength(45);
    const rootEntry = rootBoard.tiles[44];
    expect(rootEntry).toMatchObject({
      id: CLINIC_PACK_ROOT_LINK_ID,
      label: '复诊与住院',
      loadBoard: CLINIC_PACK_BOARD_ID,
      backgroundColor: PASTEL_FOLDER_CONTAINER_HEX
    });
    const medicalEntry = medicalBoard.tiles.find(
      t => t.id === CLINIC_PACK_MEDICAL_LINK_ID
    );
    expect(medicalEntry).toMatchObject({
      label: '复诊与住院',
      loadBoard: CLINIC_PACK_BOARD_ID,
      backgroundColor: PASTEL_FOLDER_CONTAINER_HEX
    });

    // Verify all 7 active SVG assets live under public/symbols/tuyujia/clinic/
    for (const file of NEW_SVG_FILES) {
      const fullPath = path.join(PUBLIC_DIR, 'symbols', 'tuyujia', 'clinic', file);
      expect(fs.existsSync(fullPath)).toBe(true);
      const svg = fs.readFileSync(fullPath, 'utf8');
      expect(svg).toMatch(/<svg[\s>]/);
      expect(svg).not.toMatch(/<script/i);
      expect(svg).not.toMatch(/<rect[^>]+fill\s*=\s*"(#fff|#ffffff|white)"/i);
      expect(INTERNAL_CODE_RE.test(svg)).toBe(false);
    }

    // Validate every tile on the 16-card board
    for (const tile of clinicBoard.tiles) {
      expect(tile.image).toMatch(/^\/symbols\//);
      expect(tile.image).not.toMatch(/^https?:\/\//i);
      expect(fs.existsSync(path.join(PUBLIC_DIR, tile.image.replace(/^\//, '')))).toBe(true);

      const hex = normalizeHexColor(tile.backgroundColor);
      expect(ALLOWED_PASTEL_CARD_HEX_SET.has(hex)).toBe(true);
      expect(hex).not.toBe(PASTEL_FOLDER_CONTAINER_HEX);

      const attribution = getPictogramAttribution(tile);
      expect(attribution).not.toBeNull();
      expect(attribution.provider).not.toBe('device-private');

      expect(INTERNAL_CODE_RE.test(tile.label || '')).toBe(false);
      expect(INTERNAL_CODE_RE.test(tile.vocalization || '')).toBe(false);
    }

    // Verify the clinic card assets and spoken text.
    for (const id of NEW_IDS) {
      const tile = clinicBoard.tiles.find(t => t.id === id);
      if (id === 'tyj-clinic-dont-understand') {
        expect(tile).toMatchObject({
          image: '/symbols/tuyujia/dont-understand.svg',
          pictogramProvider: 'tuyujia',
          pictogramOriginalId: 'dont-understand'
        });
      } else if (id === 'tyj-clinic-turn-over') {
        expect(tile).toMatchObject({
          image: '/symbols/tuyujia/turn-over.webp',
          pictogramProvider: 'tuyujia',
          pictogramOriginalId: 'turn-over'
        });
      } else {
        expect(tile.image).toMatch(/^\/symbols\/tuyujia\/clinic\/clinic-.*\.svg$/);
      }
      expect(tile.standaloneVocalization).toBe(true);
      expect(tile.vocalization).not.toBe(tile.label);
    }

    // Wave 10B aligned reused cards strictly use accepted transparent SVGs and retain U6 pastel colors
    const alignedReused = [
      ['tyj-here-hurts', 'pain-general', '#FADAD8'],
      ['pi-home-dont-want', 'dont-want', '#FADAD8'],
      ['pi-home-call-doctor', 'call-doctor', '#DCF2E1']
    ];
    for (const [tileId, assetId, expectedHex] of alignedReused) {
      const tile = clinicBoard.tiles.find(t => t.id === tileId);
      const expectedImage = `/symbols/tuyujia/${assetId}.svg`;
      expect(tile).toMatchObject({
        image: expectedImage,
        pictogramProvider: 'tuyujia',
        pictogramOriginalId: assetId,
        backgroundColor: expectedHex
      });
      const svgPath = path.join(PUBLIC_DIR, 'symbols', 'tuyujia', `${assetId}.svg`);
      expect(fs.existsSync(svgPath)).toBe(true);
      const svg = fs.readFileSync(svgPath, 'utf8');
      expect(svg).toMatch(assetId === 'pain-general' ? /viewBox="0 0 512 512"/ : /viewBox="0 0 300 300"/);
      expect(svg).not.toMatch(/<script/i);
      expect(svg).not.toMatch(/<text[\s>]/i);
      expect(svg).not.toMatch(/<rect[^>]+fill\s*=\s*"(#fff|#ffffff|white)"/i);
      expect(INTERNAL_CODE_RE.test(svg)).toBe(false);
      expect(getPictogramAttribution(tile)).toMatchObject({
        provider: 'tuyujia',
        originalId: assetId,
        sourceUrl: expectedImage
      });
    }

    // Body board pain scale remains untouched
    expect(
      bodyBoard.tiles.filter(t => String(t.id || '').startsWith('tyj-pain-level-'))
    ).toHaveLength(6);
  });

  test('E3-T02 preserves standalone vs in-sequence speech, prediction roles, and negation safety without polarity reversal', () => {
    const byId = id => clinicBoard.tiles.find(t => t.id === id);

    // standaloneVocalization distinguishes single-card vs sequence token
    expect(getTileSpeechText(byId('tyj-here-hurts'), false)).toBe('我这里疼');
    expect(getTileSpeechText(byId('tyj-here-hurts'), true)).toBe('疼');
    expect(getTileSpeechText(byId('tyj-clinic-pause'), false)).toBe('请停一下');
    expect(getTileSpeechText(byId('tyj-clinic-pause'), true)).toBe('停一下');
    expect(getTileSpeechText(byId('tyj-clinic-dont-understand'), false)).toBe('我听不懂');
    expect(getTileSpeechText(byId('tyj-clinic-dont-understand'), true)).toBe('听不懂');
    expect(getTileSpeechText(byId('tyj-clinic-explain'), false)).toBe('请解释一下');
    expect(getTileSpeechText(byId('tyj-clinic-explain'), true)).toBe('请解释');
    expect(getTileSpeechText(byId('tyj-clinic-turn-over'), false)).toBe('帮我翻身');
    expect(getTileSpeechText(byId('tyj-clinic-turn-over'), true)).toBe('翻身');
    expect(getTileSpeechText(byId('tyj-clinic-suction'), false)).toBe('帮我吸痰');
    expect(getTileSpeechText(byId('tyj-clinic-suction'), true)).toBe('吸痰');
    expect(getTileSpeechText(byId('tyj-clinic-register'), false)).toBe('我要挂号');
    expect(getTileSpeechText(byId('tyj-clinic-register'), true)).toBe('挂号');
    expect(getTileSpeechText(byId('tyj-clinic-blood-draw'), false)).toBe('我要抽血');
    expect(getTileSpeechText(byId('tyj-clinic-blood-draw'), true)).toBe('抽血');
    expect(getTileSpeechText(byId('tyj-clinic-iv-drip'), false)).toBe('我要输液');
    expect(getTileSpeechText(byId('tyj-clinic-iv-drip'), true)).toBe('输液');

    // Prediction slot roles
    expect(inferPictogramRole(byId('tyj-clinic-pause'))).toBe(PREDICTION_ROLES.negation);
    expect(inferPictogramRole(byId('tyj-clinic-dont-understand'))).toBe(PREDICTION_ROLES.negation);
    expect(inferPictogramRole(byId('tyj-clinic-explain'))).toBe(PREDICTION_ROLES.pragmatic);
    for (const id of [
      'tyj-clinic-turn-over',
      'tyj-clinic-suction',
      'tyj-clinic-register',
      'tyj-clinic-blood-draw',
      'tyj-clinic-iv-drip'
    ]) {
      expect(inferPictogramRole(byId(id))).toBe(PREDICTION_ROLES.verb_care);
    }

    // Negation safety on CandidateSentencesDialog prefix stripping & base synthesis
    const negCases = [
      [['pi-home-dont-want', 'pi-home-drink-water'], '不要喝水'],
      [['pi-home-dont-want', 'pi-home-toilet'], '不要上厕所'],
      [['pi-home-dont-want', 'pi-home-call-doctor'], '不要叫医生'],
      [['pi-home-dont-want', 'tyj-clinic-suction'], '不要吸痰'],
      [['pi-home-dont-want', 'tyj-clinic-blood-draw'], '不要抽血'],
      [['pi-home-dont-want', 'tyj-clinic-iv-drip'], '不要输液']
    ];
    for (const [ids, expected] of negCases) {
      const seq = ids.map(byId);
      const batch = buildCandidateSentenceBatch(seq, 0);
      expect(batch[0].text).toContain(expected);
      expect(batch[0].text).not.toMatch(/不要(?:我要|我想|请)/);
      const natural = synthesizeNaturalBaseSentence(seq);
      expect(natural).toContain('不');
    }

    // Pause / don't-understand must never drop their core semantics
    const suctionPause = synthesizeNaturalBaseSentence([
      byId('tyj-clinic-suction'),
      byId('tyj-clinic-pause')
    ]);
    expect(suctionPause).toContain('吸痰');
    expect(suctionPause).toContain('停一下');

    const dontUnderstand = synthesizeNaturalBaseSentence([
      byId('tyj-clinic-dont-understand')
    ]);
    expect(dontUnderstand).toContain('听不懂');
  });

  test('E3-T03 version 16 migration is idempotent across v12/v13/v14/v15, preserves drafts and custom boards, and respects deletions', async () => {
    const { rootConfig } = createPersistenceContext({
      demoMode: true,
      storage: {
        getItem: async () => null,
        setItem: async () => {},
        removeItem: async () => {}
      }
    });
    expect(rootConfig.version).toBeGreaterThanOrEqual(18);

    const advancedV17 = defaultsBeforeGalleryV18(
      defaultsBeforeGalleryV19(
        defaultsBeforeReviewedStaticPictures(
          defaultsBeforeBatch18Pictures(
            defaultsBeforeBatch2NinePictures(advanced)
          )
        )
      )
    );
    const preClinic = defaultsBeforeClinicPack(advancedV17);
    const preWave10 = defaultsBeforeWave10Pictures(preClinic);
    const preSpoken = defaultsBeforeSpokenVocabulary(preWave10);
    const preSpokenRoot = preSpoken.find(b => b.id === 'root');
    const preSpokenMedical = preSpoken.find(b => b.id === 'SkmWY6DhwpW');
    const preWave10Root = preWave10.find(b => b.id === 'root');
    const preWave10Medical = preWave10.find(b => b.id === 'SkmWY6DhwpW');
    const preWave10Body = preWave10.find(b => b.id === 'rJ3FTw2D6b');
    const preClinicMedical = preClinic.find(b => b.id === 'SkmWY6DhwpW');
    const preClinicBody = preClinic.find(b => b.id === 'rJ3FTw2D6b');
    const draft = [{ id: 'tyj-here-hurts', label: '疼' }];
    const personalBoard = {
      id: 'personal-1',
      name: '个人板',
      tiles: [{ id: 'p-1', label: '自定义' }]
    };

    // v14 -> v16 upgrade (already ran v14, pre-v15 Wave 10B pictures)
    const v14State = {
      _persist: { version: 14, rehydrated: true },
      board: {
        boards: [
          preWave10Root,
          preWave10Medical,
          preWave10Body,
          personalBoard
        ],
        output: draft,
        syncMeta: {}
      }
    };
    const migrated14 = await createMigrate(boardMigrations)(v14State, 16);
    expect(
      migrated14.board.boards.some(b => b.id === CLINIC_PACK_BOARD_ID)
    ).toBe(true);
    expect(
      migrated14.board.boards
        .find(b => b.id === 'root')
        .tiles.some(t => t.id === CLINIC_PACK_ROOT_LINK_ID)
    ).toBe(true);
    expect(
      migrated14.board.boards
        .find(b => b.id === 'SkmWY6DhwpW')
        .tiles.some(t => t.id === CLINIC_PACK_MEDICAL_LINK_ID)
    ).toBe(true);
    expect(migrated14.board.output).toBe(draft);
    expect(migrated14.board.boards.find(b => b.id === 'personal-1')).toBe(
      personalBoard
    );
    // Strict idempotency
    expect(migrateDefaultClinicPack(migrated14, advanced)).toBe(migrated14);
    expect(boardMigrations[16](migrated14)).toBe(migrated14);

    // v15 -> v16 upgrade (simulates a2a734ba@v15 device that skipped placeholder slot 14:
    // missing tyj-pain-level-1..5 and still using legacy colors)
    const toLegacyColors = tiles =>
      tiles.map(t => ({
        ...t,
        backgroundColor: t.loadBoard ? 'rgb(187, 222, 251)' : 'rgb(255, 241, 118)'
      }));
    const v15BodyBase = toLegacyColors(
      preClinicBody.tiles.filter(t => !PAIN_SCALE_TILE_IDS.includes(t.id))
    );
    const v15State = {
      _persist: { version: 15, rehydrated: true },
      board: {
        boards: [
          {
            ...preClinic.find(b => b.id === 'root'),
            tiles: toLegacyColors(preClinic.find(b => b.id === 'root').tiles)
          },
          {
            ...preClinicMedical,
            tiles: toLegacyColors(preClinicMedical.tiles)
          },
          {
            ...preClinicBody,
            tiles: v15BodyBase
          },
          personalBoard
        ],
        output: draft,
        syncMeta: {}
      }
    };
    const migrated15 = await createMigrate(boardMigrations)(v15State, 16);
    expect(
      migrated15.board.boards.some(b => b.id === CLINIC_PACK_BOARD_ID)
    ).toBe(true);
    const migrated15Root = migrated15.board.boards.find(b => b.id === 'root');
    expect(
      migrated15Root.tiles.some(t => t.id === CLINIC_PACK_ROOT_LINK_ID)
    ).toBe(true);
    expect(
      migrated15Root.tiles.find(t => t.id === 'SkBQMRqpX5t-').backgroundColor
    ).toBe('#FADAD8');
    expect(
      migrated15.board.boards
        .find(b => b.id === 'SkmWY6DhwpW')
        .tiles.some(t => t.id === CLINIC_PACK_MEDICAL_LINK_ID)
    ).toBe(true);
    const migrated15Body = migrated15.board.boards.find(b => b.id === 'rJ3FTw2D6b');
    expect(
      PAIN_SCALE_TILE_IDS.every(id =>
        migrated15Body.tiles.some(t => t.id === id)
      )
    ).toBe(true);
    const migrated15Clinic = migrated15.board.boards.find(
      b => b.id === CLINIC_PACK_BOARD_ID
    );
    expect(
      migrated15Clinic.tiles.find(t => t.id === 'tyj-here-hurts').image
    ).toBe('/symbols/tuyujia/pain-general.svg');
    expect(
      migrated15Clinic.tiles.find(t => t.id === 'pi-home-dont-want').image
    ).toBe('/symbols/tuyujia/dont-want.svg');
    expect(
      migrated15Clinic.tiles.find(t => t.id === 'pi-home-call-doctor').image
    ).toBe('/symbols/tuyujia/call-doctor.svg');
    expect(migrated15.board.output).toBe(draft);
    expect(migrated15.board.boards.find(b => b.id === 'personal-1')).toBe(
      personalBoard
    );
    // Strict idempotency on repeat v16 run
    expect(boardMigrations[16](migrated15)).toBe(migrated15);

    // v12 -> v16 with pre-spoken-vocab + legacy colors (exercises v13 -> v14 -> v15 -> v16 chain)
    const legacyColorRoot = {
      ...preSpokenRoot,
      tiles: preSpokenRoot.tiles.map(t => ({
        ...t,
        backgroundColor: t.loadBoard ? 'rgb(187, 222, 251)' : 'rgb(255, 241, 118)'
      }))
    };
    const legacyColorMedical = {
      ...preSpokenMedical,
      tiles: preSpokenMedical.tiles.map(t => ({
        ...t,
        backgroundColor: t.loadBoard ? 'rgb(187, 222, 251)' : 'rgb(255, 241, 118)'
      }))
    };
    const v12State = {
      _persist: { version: 12, rehydrated: true },
      board: {
        boards: [legacyColorRoot, legacyColorMedical],
        output: draft,
        syncMeta: {}
      }
    };
    const migrated12 = await createMigrate(boardMigrations)(v12State, 16);
    expect(
      migrated12.board.boards.some(b => b.id === CLINIC_PACK_BOARD_ID)
    ).toBe(true);
    expect(
      migrated12.board.boards
        .find(b => b.id === 'root')
        .tiles.some(t => t.id === CLINIC_PACK_ROOT_LINK_ID)
    ).toBe(true);
    expect(migrated12.board.output).toBe(draft);
    expect(boardMigrations[16](migrated12)).toBe(migrated12);

    // v13 -> v16 with post-v13 legacy colors
    const v13Root = preWave10Root;
    const v13State = {
      _persist: { version: 13, rehydrated: true },
      board: {
        boards: [
          {
            ...v13Root,
            tiles: v13Root.tiles.map(t => ({
              ...t,
              backgroundColor: t.loadBoard ? 'rgb(187, 222, 251)' : 'rgb(255, 241, 118)'
            }))
          },
          {
            ...preWave10Medical,
            tiles: preWave10Medical.tiles.map(t => ({
              ...t,
              backgroundColor: t.loadBoard ? 'rgb(187, 222, 251)' : 'rgb(255, 241, 118)'
            }))
          }
        ],
        output: draft,
        syncMeta: {}
      }
    };
    const migrated13 = await createMigrate(boardMigrations)(v13State, 16);
    expect(
      migrated13.board.boards.some(b => b.id === CLINIC_PACK_BOARD_ID)
    ).toBe(true);
    expect(
      migrated13.board.boards
        .find(b => b.id === 'root')
        .tiles.some(t => t.id === CLINIC_PACK_ROOT_LINK_ID)
    ).toBe(true);
    expect(migrated13.board.output).toBe(draft);
    expect(boardMigrations[16](migrated13)).toBe(migrated13);

    // Respects syncMeta.isDeleted
    const deletedState = {
      _persist: { version: 14, rehydrated: true },
      board: {
        boards: [preClinic.find(b => b.id === 'root'), preClinicMedical],
        syncMeta: { [CLINIC_PACK_BOARD_ID]: { isDeleted: true } }
      }
    };
    expect(migrateDefaultClinicPack(deletedState, advanced)).toBe(deletedState);

    // Never mutates fixed / grid / custom root
    const fixedState = {
      _persist: { version: 14, rehydrated: true },
      board: {
        boards: [
          { ...preClinic.find(b => b.id === 'root'), isFixed: true },
          clinicBoard
        ],
        syncMeta: {}
      }
    };
    expect(migrateDefaultClinicPack(fixedState, advanced)).toBe(fixedState);
  });

  test('E3-T04 links 1-step to U2 passport and conditional U3 pain scale, preserves draft, isolates receive stage, and triggers zero cloud calls', () => {
    const fetchSpy = jest.fn(() => {
      throw new Error('Unexpected fetch in offline E3 test');
    });
    const originalFetch = global.fetch;
    global.fetch = fetchSpy;
    try {
      const outputDraft = [
        clinicBoard.tiles.find(t => t.id === 'tyj-here-hurts'),
        clinicBoard.tiles.find(t => t.id === 'tyj-clinic-pause')
      ];
      const onTileClick = jest.fn();
      const switchBoard = jest.fn();

      const wrapper = shallow(
        <Board
          intl={intlMock}
          isLocked
          disableBackButton={false}
          initialCoreMode="express"
          board={clinicBoard}
          boards={[rootBoard, medicalBoard, bodyBoard, clinicBoard]}
          output={outputDraft}
          onTileClick={onTileClick}
          switchBoard={switchBoard}
        />
      );

      // Aux buttons appear inside subboard navigation on tyj-clinic-pack-v1
      const aux = wrapper.find('.Board__subboardAuxActions');
      expect(aux).toHaveLength(1);
      const btns = aux.find('button.Board__subboardAuxBtn');
      expect(btns).toHaveLength(2);
      btns.forEach(btn => {
        expect(btn.prop('style').minWidth).toBeGreaterThanOrEqual(48);
        expect(btn.prop('style').minHeight).toBeGreaterThanOrEqual(48);
        expect(INTERNAL_CODE_RE.test(btn.prop('aria-label') || '')).toBe(false);
        expect(INTERNAL_CODE_RE.test(btn.text())).toBe(false);
        expect(btn.find('ExpressImeIcon')).toHaveLength(1);
      });

      // 1-step U2 passport open & close preserves output draft
      btns.at(0).simulate('click');
      expect(wrapper.state('passportOpen')).toBe(true);
      wrapper.instance().handleClosePassport();
      expect(wrapper.state('passportOpen')).toBe(false);
      expect(wrapper.instance().props.output).toBe(outputDraft);

      // 1-step U3 pain scale navigation preserves output draft and pushes via onTileClick
      btns.at(1).simulate('click');
      expect(onTileClick).toHaveBeenCalledWith({
        id: 'tyj-clinic-pain-scale-entry',
        label: '选择有多疼',
        loadBoard: 'rJ3FTw2D6b'
      });
      expect(wrapper.instance().props.output).toBe(outputDraft);

      // Zero leakage into receive stage
      const receiveStage = wrapper.find('.Board__receiveStage');
      expect(receiveStage.find('.Board__subboardAuxActions')).toHaveLength(0);
      expect(receiveStage.text()).not.toContain('复诊与住院');
      expect(receiveStage.text()).not.toContain('吸痰');
      expect(receiveStage.text()).not.toContain('抽血');

      // Hides U3 pain-scale button cleanly when rJ3FTw2D6b lacks pain-scale cards
      const bodyWithoutPain = { ...bodyBoard, tiles: [] };
      const wrapperNoU3 = shallow(
        <Board
          intl={intlMock}
          isLocked
          disableBackButton={false}
          initialCoreMode="express"
          board={clinicBoard}
          boards={[rootBoard, medicalBoard, bodyWithoutPain, clinicBoard]}
          output={outputDraft}
          onTileClick={onTileClick}
          switchBoard={switchBoard}
        />
      );
      expect(
        wrapperNoU3.find('.Board__subboardAuxActions button.Board__subboardAuxBtn')
      ).toHaveLength(1);

      // Does not mount E3 aux bar on unrelated subboards
      const wrapperMedical = shallow(
        <Board
          intl={intlMock}
          isLocked
          disableBackButton={false}
          initialCoreMode="express"
          board={medicalBoard}
          boards={[rootBoard, medicalBoard, bodyBoard, clinicBoard]}
          output={outputDraft}
          onTileClick={onTileClick}
          switchBoard={switchBoard}
        />
      );
      expect(wrapperMedical.find('.Board__subboardAuxActions')).toHaveLength(0);

      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('E3-T05 & Wave 8N P0 offline Mandarin MP3 coverage: all 16 E3 clinic cards and 18 Wave 8N P0 standalone cards map to verified local MP3 assets', () => {
    const entries = require('../../providers/SpeechProvider/staticMandarinEntries.json');
    const audioDir = path.join(PUBLIC_DIR, 'audio', 'zh-CN');

    for (const tile of clinicBoard.tiles) {
      const singlePhrase = getTileSpeechText(tile, false);
      const seqPhrase = getTileSpeechText(tile, true);
      for (const phrase of [singlePhrase, seqPhrase]) {
        const mp3 = entries[phrase];
        expect(mp3).toMatch(/^[a-f0-9]{16}\.mp3$/);
        const fullAudioPath = path.join(audioDir, mp3);
        expect(fs.existsSync(fullAudioPath)).toBe(true);
        expect(fs.statSync(fullAudioPath).size).toBeGreaterThanOrEqual(700);
      }
    }

    const wave8nP0Expectations = [
      ['SkmWY6DhwpW', 'BkkTVC96QqK-', '我需要吸入器'],
      ['SywlK6Phv6Z', 'Syn2Q0cp7cYb', '我想睡觉'],
      ['SkmWY6DhwpW', 'HJ6nNR56m9YW', '我肚子疼'],
      ['SkmWY6DhwpW', 'Byia409aX9Yb', '我想吐'],
      ['rJ3FTw2D6b', 'Hkog7A5aQ9Y-', '我这里痒'],
      ['SkmWY6DhwpW', 'SkgpERq6X9tW', '我这里起疹子了'],
      ['SkmWY6DhwpW', 'SkYaVRqT7ct-', '我这里有伤口'],
      ['SkmWY6DhwpW', 'r1mpNRqaX5YZ', '我需要吃药'],
      ['SkmWY6DhwpW', 'HyDTN05pX9KW', '我要吃药片'],
      ['SkmWY6DhwpW', 'Hkqp4C5pQqYb', '我需要吸氧'],
      ['SkmWY6DhwpW', 'Bk3pEC5pXqtW', '帮我量体温'],
      ['SkmWY6DhwpW', 'rkOpEC9pQcKb', '帮我量血压'],
      ['SkmWY6DhwpW', 'tuyujia-builtin-hearing-aid', '帮我拿助听器'],
      ['HkYF6DnP6-', 'tuyujia-builtin-object-heat', '这个很烫'],
      ['SywlK6Phv6Z', 'tuyujia-builtin-roll-over', '帮我翻身'],
      ['SywlK6Phv6Z', 'reviewed-action-30117', '我想吃药'],
      ['SywlK6Phv6Z', 'reviewed-action-7298', '帮我倒水'],
      ['H1iZY6DnvT-', 'tuyujia-builtin-change-clothes', '帮我换衣服']
    ];

    for (const [boardId, tileId, expectedVocalization] of wave8nP0Expectations) {
      const targetBoard = advanced.find(b => b.id === boardId);
      const tile = targetBoard.tiles.find(t => t.id === tileId);
      expect(tile).toMatchObject({
        vocalization: expectedVocalization,
        standaloneVocalization: true
      });
      const mp3 = entries[expectedVocalization];
      expect(mp3).toMatch(/^[a-f0-9]{16}\.mp3$/);
      expect(fs.statSync(path.join(audioDir, mp3)).size).toBeGreaterThanOrEqual(700);
    }
  });
});
