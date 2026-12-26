import boardsFixture from '../../api/boards.json';
import { getPictogramAttribution } from './pictogramAttribution';

const boards = boardsFixture.advanced;

function getBoard(boardId) {
  const board = boards.find(item => item.id === boardId);
  expect(board).toBeDefined();
  return board;
}

function getLiteralLabels(boardId) {
  return getBoard(boardId)
    .tiles.map(tile => tile.label)
    .filter(Boolean);
}

describe('PicInterpreter adult-care profile on CBoard defaults', () => {
  // adultCareDefaultBoards.test.js 替换片段
// 状态：待宿主执行 (Pending Host Execution)

test('keeps the mature CBoard categories and adds two linked care boards', () => {
  // 1. 图板总数断言：原 46 板 + 1 通用补充板 + 1 复诊与住院板 = 48 板
  expect(boards).toHaveLength(48);

  // 2. 严格保留原成熟类别 3 块图板断言
  expect(getBoard('r1-FTvnvaW').nameKey).toBe('symbol.foodBreadsAndBaking.food');
  expect(getBoard('SkmWY6DhwpW').nameKey).toBe('cboard.symbol.medical');
  expect(getBoard('H1iZY6DnvT-').nameKey).toBe('cboard.symbol.hygiene');

  // 3. 严格保留原两块照护核心板链接断言
  const root = getBoard('root');
  expect(root.tiles.find(t => t.id === 'pi-home-core-words')).toEqual(
    expect.objectContaining({ loadBoard: 'pi-core-words-v1' })
  );
  expect(root.tiles.find(t => t.id === 'pi-home-repair')).toEqual(
    expect.objectContaining({ loadBoard: 'pi-repair-v1' })
  );

  // 4. 新通用补充板存在且唯一
  const REVIEWED_GALLERY_BOARD_ID = 'tuyujia-reviewed-common-v1';
  const supplementBoards = boards.filter(b => b.id === REVIEWED_GALLERY_BOARD_ID);
  expect(supplementBoards).toHaveLength(1);
  const supplement = supplementBoards[0];

  // 5. Root 中挂载指向新补充板的唯一链接
  const LINK_ID = 'tuyujia-reviewed-common-link';
  expect(root.tiles.find(t => t.id === LINK_ID)).toEqual(
    expect.objectContaining({ loadBoard: REVIEWED_GALLERY_BOARD_ID })
  );

  // 6. 通用补充板 82 条无重复 ID 验证
  expect(supplement.tiles).toBeDefined();
  expect(supplement.tiles).toHaveLength(82);
  const tileIds = supplement.tiles.map(t => t.id);
  expect(new Set(tileIds).size).toBe(82);

  // 7. 来源归因与公有性约束断言（防个人数据泄入，禁止网络 URL）
  supplement.tiles.forEach(tile => {
    // 严禁包含个人数据标识
    expect(tile.owner).toBeUndefined();
    expect(tile.personId).toBeUndefined();

    // 默认图片必须为 /symbols/ 包内路径，禁止任意 http/https 网络地址
    expect(typeof tile.image).toBe('string');
    expect(tile.image).toMatch(/^\/symbols\//);

    // 调用本文件导入的 getPictogramAttribution 断言有效公开归因且非 device-private
    const attribution = getPictogramAttribution(tile);
    expect(attribution).toBeDefined();
    expect(attribution).not.toBeNull();
    expect(attribution.provider).toBeDefined();
    expect(attribution.provider).not.toBe('device-private');
    if (tile.id === 'pi-core-you') {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'you' });
    } else if (['pi-home-want', 'pi-core-want'].includes(tile.id)) {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'want' });
    } else if (tile.id === 'pi-home-dont-want') {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'dont-want' });
    } else if (['pi-home-pain', 'pi-quick-pain'].includes(tile.id)) {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'pain-general' });
    } else if (['pi-home-call-doctor', 'pi-quick-call-doctor'].includes(tile.id)) {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'call-doctor' });
    } else if (['pi-home-help', 'pi-quick-help'].includes(tile.id)) {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'help-me' });
    } else if (['pi-home-repeat', 'pi-quick-repeat', 'pi-repair-repeat'].includes(tile.id)) {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'say-it-again' });
    } else if (tile.id === 'tuyujia-hand-to-me') {
      expect(attribution).toMatchObject({ provider: 'tuyujia', originalId: 'hand-to-me' });
    } else if (tile.id === 'tuyujia-builtin-wash-face') {
      expect(attribution).toMatchObject({
        provider: 'globalsymbols', originalId: '59359', license: 'CC BY-SA 4.0'
      });
    } else {
      expect(['arasaac', 'mulberry', 'opensymbols']).toContain(attribution.provider);
    }
  });

  // 8. 验证 82 条引用非空且有效保留
  const literalLabels = getLiteralLabels(REVIEWED_GALLERY_BOARD_ID);
  expect(literalLabels.length).toBeGreaterThan(0);
  expect(literalLabels.length).toBeLessThanOrEqual(82);
});

  test('puts the PRD high-frequency adult-care actions directly on home', () => {
    expect(getLiteralLabels('root')).toEqual(
      expect.arrayContaining([
        '要',
        '不要',
        '帮帮我',
        '停止',
        '再说一次',
        '我痛',
        '我不舒服',
        '我要喝水',
        '我想上厕所',
        '请叫医生',
        '请叫家人',
        '核心词',
        '修正澄清'
      ])
    );
    expect(getLiteralLabels('BJgYav2vp-')).toEqual(
      expect.arrayContaining([
        '帮帮我',
        '停止',
        '再说一次',
        '我痛',
        '我不舒服',
        '我要喝水',
        '我想上厕所',
        '请叫医生',
        '请叫家人'
      ])
    );
  });

  test('provides dedicated core-word and repair vocabularies', () => {
    const core = getBoard('pi-core-words-v1');
    // The inspected 她 card is separate from 他; retain the actual source meaning.
    expect(core.tiles).toHaveLength(19);
    expect(core.tiles[18]).toEqual(expect.objectContaining({
      id: 'pi-core-also', label: '也', vocalization: '也', image: '/symbols/tuyujia/also-plus.svg'
    }));
    expect(core.tiles.slice(16, 18)).toEqual([
      expect.objectContaining({
        label: '很', vocalization: '很', image: '/symbols/tuyujia/degree.svg'
      }),
      expect.objectContaining({
        label: '了', vocalization: '了', image: '/symbols/tuyujia/change-state.svg'
      })
    ]);
    expect(getLiteralLabels('pi-core-words-v1')).toEqual(
      expect.arrayContaining(['我', '你', '他', '她', '要', '不', '有'])
    );
    // 6544 depicts a tin can. The old fixture expected the ambiguous English
    // "can" as ability; retain the corrected source meaning, never that alias.
    expect(
      core.tiles.find(tile => tile.pictogramOriginalId === '6544')
    ).toEqual(
      expect.objectContaining({
        label: '罐头',
        vocalization: '罐头',
        communicationCategory: 'food'
      })
    );
    expect(
      core.tiles.find(tile => tile.pictogramOriginalId === '6544')
        .communicationSynonyms
    ).not.toContain('可以');
    expect(core.tiles.map(tile => tile.labelKey).filter(Boolean)).toEqual(
      expect.arrayContaining([
        'symbol.peopleActions.toGo',
        'symbol.peopleActions.toCome',
        'symbol.peopleActions.toGive',
        'symbol.peopleActions.toWatch',
        'symbol.communicationConversation.toTalk',
        'symbol.question.where',
        'symbol.question.what',
        'symbol.question.why'
      ])
    );

    expect(getLiteralLabels('pi-repair-v1')).toEqual([
      '不对',
      '不是这个',
      '再说一次',
      '说慢一点',
      '写下来',
      '指给我看',
      '给我选项',
      '等一下',
      '我说不出话'
    ]);
  });

  test('keeps exact ARASAAC identity for every newly bundled ARASAAC tile', () => {
    const curatedTiles = boards
      .flatMap(board => board.tiles)
      .filter(tile => tile.pictogramProvider === 'arasaac');

    expect(curatedTiles.length).toBeGreaterThan(0);
    curatedTiles.forEach(tile => {
      if (tile.image === '/symbols/arasaac/opensymbols/wait-12085.png') {
        expect(getPictogramAttribution(tile)).toEqual(
          expect.objectContaining({
            provider: 'opensymbols',
            originalId: '12085',
            license: 'CC BY-NC-SA 3.0'
          })
        );
        return;
      }
      expect(getPictogramAttribution(tile)).toEqual(
        expect.objectContaining({
          provider: 'arasaac',
          originalId: tile.pictogramOriginalId,
          // Legacy bundled filenames are not numeric upstream pictogram IDs.
          // Do not fabricate a pictogram permalink for she.png.
          sourceUrl: /^\d+$/.test(tile.pictogramOriginalId)
            ? `https://arasaac.org/pictograms/zh/${tile.pictogramOriginalId}`
            : 'https://arasaac.org/'
        })
      );
    });
  });
});
