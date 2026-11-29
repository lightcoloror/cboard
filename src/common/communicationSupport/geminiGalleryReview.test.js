// __tests__/symbolMatching.adultCare.test.js
// 状态：待宿主执行 (Pending Host Execution)

import { matchTextToCommunicationTiles } from './symbolMatching';

describe('成人失语通信板检索：真实入口打分边界与缺陷反例测试', () => {
  const REVIEWED_BOARD_ID = 'tuyujia-reviewed-common-v1';

  // 关键构造：通用补充板置于索引 0，用户板置于索引 1。
  // 在旧代码中，若出现平分或公共卡加分，排在前列的公共卡将获胜；
  // 只有修复了普通自制卡同词私图加分（+50）后，用户卡才能在各种排列下稳定胜出。
  function createTestBoards(publicTiles = [], userTiles = []) {
    return [
      {
        id: REVIEWED_BOARD_ID,
        name: '已审核通用补充板',
        tiles: publicTiles
      },
      {
        id: 'root',
        name: '根图板',
        tiles: userTiles
      }
    ];
  }

  test('场景 1 [已知词库动词-吃饭]：同词 exact 下自制卡必须优先于带 actions 类别加分的公共卡（旧实现失败：公共卡 1020 > 用户卡 1000）', () => {
    const text = '吃饭';
    const publicTile = {
      id: 'public-eat',
      label: '吃饭',
      vocalization: '吃饭',
      image: '/symbols/mulberry/eat.svg',
      communicationCategory: 'actions',
      pictogramAttribution: {
        provider: 'mulberry',
        originalId: 'eat-01',
        name: 'Mulberry Symbols',
        license: 'CC BY-SA 2.0 UK'
      }
    };
    const userTile = {
      id: 'user-uploaded-eat',
      label: '吃饭',
      vocalization: '吃饭',
      image: 'data:image/png;base64,c3ludGhldGljLXVzZXItZWF0',
      mediaType: 'image'
    };

    const boards = createTestBoards([publicTile], [userTile]);
    const result = matchTextToCommunicationTiles(text, boards, {
      preSegmented: [text],
      preserveSegments: true,
      allowPartial: false
    });

    const matched = result.matches.find(x => x.token === text)?.tile;
    expect(matched).toBeDefined();
    // 待宿主执行断言：旧实现会命中 public-eat，修复后必须命中 user-uploaded-eat
    expect(matched.id).toBe('user-uploaded-eat');
    expect(matched.tile.image).toBe(
      'data:image/png;base64,c3ludGhldGljLXVzZXItZWF0'
    );
  });

  test('场景 2 [已知词库动词通用性-刷牙]：验证 actions 动词竞争通用性（旧实现失败：公共卡 1020 > 用户卡 1000）', () => {
    const text = '刷牙';
    const publicTile = {
      id: 'public-brush-teeth',
      label: '刷牙',
      vocalization: '刷牙',
      image: '/symbols/arasaac/brush-teeth.png',
      communicationCategory: 'actions',
      pictogramAttribution: {
        provider: 'arasaac',
        originalId: 'brush-01',
        name: 'ARASAAC',
        license: 'CC BY-NC-SA 4.0'
      }
    };
    const userTile = {
      id: 'user-uploaded-brush-teeth',
      label: '刷牙',
      vocalization: '刷牙',
      image: 'data:image/png;base64,c3ludGhldGljLXVzZXItYnJ1c2g=',
      mediaType: 'image'
    };

    const boards = createTestBoards([publicTile], [userTile]);
    const result = matchTextToCommunicationTiles(text, boards, {
      preSegmented: [text],
      preserveSegments: true,
      allowPartial: false
    });

    const matched = result.matches.find(x => x.token === text)?.tile;
    expect(matched).toBeDefined();
    // 待宿主执行断言：旧实现会命中 public-brush-teeth，修复后必须命中 user-uploaded-brush-teeth
    expect(matched.id).toBe('user-uploaded-brush-teeth');
  });

  test('场景 3 [无词库词平分反转-合成自备工具]：无类别加分且公共板在前时，自制卡仍须优先（旧实现失败：公共卡因在板列表首位抢先）', () => {
    const text = '合成自备工具';
    const publicTile = {
      id: 'public-synthetic-tool',
      label: '合成自备工具',
      vocalization: '合成自备工具',
      image: '/symbols/mulberry/tool.svg',
      pictogramAttribution: {
        provider: 'mulberry',
        originalId: 'tool-01',
        name: 'Mulberry Symbols',
        license: 'CC BY-SA 2.0 UK'
      }
    };
    const userTile = {
      id: 'user-uploaded-synthetic-tool',
      label: '合成自备工具',
      vocalization: '合成自备工具',
      image: 'data:image/png;base64,c3ludGhldGljLXVzZXItdG9vbA==',
      mediaType: 'image'
    };

    const boards = createTestBoards([publicTile], [userTile]);
    const result = matchTextToCommunicationTiles(text, boards, {
      preSegmented: [text],
      preserveSegments: true,
      allowPartial: false
    });

    const matched = result.matches.find(x => x.token === text)?.tile;
    expect(matched).toBeDefined();
    // 待宿主执行断言：旧实现中平分时首位公共卡获胜；修复后用户自制卡 +50，反超首位公共卡
    expect(matched.id).toBe('user-uploaded-synthetic-tool');
  });

  test('场景 4 [别名防跨阶段劫持]：用户卡别名字段 communicationSynonyms 不得压过精确全字公共卡（新旧实现均应通过）', () => {
    const text = '休息';
    const publicTile = {
      id: 'public-rest',
      label: '休息',
      vocalization: '休息',
      image: '/symbols/mulberry/rest.svg',
      communicationCategory: 'actions',
      pictogramAttribution: {
        provider: 'mulberry',
        originalId: 'rest-01',
        name: 'Mulberry Symbols',
        license: 'CC BY-SA 2.0 UK'
      }
    };
    const userTile = {
      id: 'user-alias-rest',
      label: '小憩',
      vocalization: '小憩',
      communicationSynonyms: '休息', // 正确字段 communicationSynonyms
      image: 'data:image/png;base64,c3ludGhldGljLWFsaWFz',
      mediaType: 'image'
    };

    const boards = createTestBoards([publicTile], [userTile]);
    const result = matchTextToCommunicationTiles(text, boards, {
      preSegmented: [text],
      preserveSegments: true,
      allowPartial: false
    });

    const matched = result.matches.find(x => x.token === text)?.tile;
    expect(matched).toBeDefined();
    // 待宿主执行断言：精确全字匹配（exact 阶段）必须压过同义词别名（synonym 阶段），私图加分绝不能跨阶段越级
    expect(matched.id).toBe('public-rest');
  });
});
