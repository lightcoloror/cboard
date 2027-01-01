import { advanced } from '../../api/boards.json';
import { getPictureDestinationOptions, resolvePictureDestination, GENERAL_PICTURE_BOARD_ID } from './pictureDestination';
import { normalizeCommunicationMissingTokens } from './storage';
import { reviewMissingTokenRecord } from './missingTokens';

const options = getPictureDestinationOptions(advanced);

test('uses the display name returned by the caller for a named board', () => {
  const boards = [{ id: 'root', name: 'Cboard Classic Home' }];
  expect(getPictureDestinationOptions(boards, () => '经典通用主图板')).toEqual([
    { id: 'root', label: '经典通用主图板' }
  ]);
});

test.each([
  ['奶茶', 'HJmKTw2vT-'], ['果汁', 'HJmKTw2vT-'], ['牛奶', 'HJmKTw2vT-'],
  ['面条', 'r1-FTvnvaW'], ['鸡蛋', 'r1-FTvnvaW'],
  ['发烧', 'SkmWY6DhwpW'], ['咳嗽', 'SkmWY6DhwpW'], ['膝盖', 'rJ3FTw2D6b'],
  ['奶奶', 'SkUlYTw3wT-'], ['阿姨', 'SkUlYTw3wT-'], ['打开门', 'SywlK6Phv6Z'],
  ['车站', 'S1uxKpvhPpb'], ['左边', 'SkNbtaP3vaZ'], ['明天', 'BJRtpPnP6b'],
  ['药物', 'SkmWY6DhwpW'], ['电视机', 'rypgFTD3wT-'], ['公共汽车', 'HJfWFav3vp-'],
  ['生气', 'HkYF6DnP6-'], ['牙刷', 'H1iZY6DnvT-'], ['饭盒', 'BJ2lK6v3DaZ'],
  [' 罕见合成词𪚥 ', GENERAL_PICTURE_BOARD_ID]
])('%s uses its existing category', (word, boardId) => {
  expect(resolvePictureDestination(word, options)).toBe(boardId);
});

test('a manual destination wins, including the general folder or a fixed personal board', () => {
  const personal = { id: 'personal', name: '家里的图板', isFixed: true };
  const available = getPictureDestinationOptions([...advanced, personal]);
  expect(resolvePictureDestination('果汁', available, 'personal')).toBe(personal.id);
  expect(resolvePictureDestination('果汁', available, GENERAL_PICTURE_BOARD_ID)).toBe(GENERAL_PICTURE_BOARD_ID);
  expect(resolvePictureDestination('果汁', available, 'deleted')).toBe('HJmKTw2vT-');
  expect(resolvePictureDestination('果汁', [])).toBe(GENERAL_PICTURE_BOARD_ID);
  expect(personal).toEqual({ id: 'personal', name: '家里的图板', isFixed: true });
});

test('a reviewed image keeps its manually chosen category through storage normalization', () => {
  const record = { id: 'token', normalizedToken: '果汁', status: 'new' };
  const picture = {
    id: 'juice', label: '果汁', image: 'data:image/png;base64,YQ==',
    source: { provider: 'arasaac', originalId: '1', name: 'ARASAAC', license: 'CC BY-NC-SA', sourceUrl: 'https://arasaac.org/pictograms/1' }
  };
  const reviewed = reviewMissingTokenRecord([record], record.id, {
    status: 'resolved', resolvedPictogram: picture, destinationBoardId: 'personal'
  });
  const stored = normalizeCommunicationMissingTokens(JSON.parse(JSON.stringify(reviewed)));
  expect(stored[0]).toMatchObject({ destinationBoardId: 'personal', resolvedPictogramId: picture.id });
  expect(reviewMissingTokenRecord(stored, record.id, { status: 'new' })[0]).not.toHaveProperty('destinationBoardId');
});

describe('U6-T03 & U6-T04 offline 4-tier auto-categorization and orthogonal pastel word-class coloring', () => {
  const {
    suggestPictureClassification
  } = require('./pictureDestination');
  const {
    ALLOWED_PASTEL_CARD_HEX_SET
  } = require('./pastelColorGate');

  const GOLDEN_DATASET_70 = [
    // Drinks (8)
    ['温开水', 'HJmKTw2vT-', '#FDE8D0'],
    ['热牛奶', 'HJmKTw2vT-', '#FDE8D0'],
    ['蜂蜜水', 'HJmKTw2vT-', '#FDE8D0'],
    ['柠檬水', 'HJmKTw2vT-', '#FDE8D0'],
    ['豆浆', 'HJmKTw2vT-', '#FDE8D0'],
    ['酸奶', 'HJmKTw2vT-', '#FDE8D0'],
    ['绿茶', 'HJmKTw2vT-', '#FDE8D0'],
    ['红糖水', 'HJmKTw2vT-', '#FDE8D0'],
    // Food & Congee / Fruit / Snack (9)
    ['小米粥', 'r1-FTvnvaW', '#FDE8D0'],
    ['蒸蛋羹', 'r1-FTvnvaW', '#FDE8D0'],
    ['馄饨', 'r1-FTvnvaW', '#FDE8D0'],
    ['包子', 'r1-FTvnvaW', '#FDE8D0'],
    ['软米饭', 'r1-FTvnvaW', '#FDE8D0'],
    ['南瓜粥', 'r1-FTvnvaW', '#FDE8D0'],
    ['香蕉泥', 'r1-FTvnvaW', '#FDE8D0'],
    ['火龙果', 'r1-FTvnvaW', '#FDE8D0'],
    ['苏打饼干', 'r1-FTvnvaW', '#FDE8D0'],
    // Body parts (7)
    ['胸口', 'rJ3FTw2D6b', '#FDE8D0'],
    ['嗓子', 'rJ3FTw2D6b', '#FDE8D0'],
    ['脚后跟', 'rJ3FTw2D6b', '#FDE8D0'],
    ['后背', 'rJ3FTw2D6b', '#FDE8D0'],
    ['肩膀', 'rJ3FTw2D6b', '#FDE8D0'],
    ['小腿', 'rJ3FTw2D6b', '#FDE8D0'],
    ['手腕', 'rJ3FTw2D6b', '#FDE8D0'],
    // Medical items vs Medical actions vs Medical discomfort (12) — orthogonal pastel colors!
    ['止痛药', 'SkmWY6DhwpW', '#FDE8D0'],
    ['降压药', 'SkmWY6DhwpW', '#FDE8D0'],
    ['胃药', 'SkmWY6DhwpW', '#FDE8D0'],
    ['雾化器', 'SkmWY6DhwpW', '#FDE8D0'],
    ['体温计', 'SkmWY6DhwpW', '#FDE8D0'],
    ['血糖仪', 'SkmWY6DhwpW', '#FDE8D0'],
    ['创可贴', 'SkmWY6DhwpW', '#FDE8D0'],
    ['吸痰', 'SkmWY6DhwpW', '#DCF2E1'],
    ['测血糖', 'SkmWY6DhwpW', '#DCF2E1'],
    ['量血压', 'SkmWY6DhwpW', '#DCF2E1'],
    ['心慌', 'SkmWY6DhwpW', '#FADAD8'],
    ['胸闷', 'SkmWY6DhwpW', '#FADAD8'],
    // Care actions & Home actions (9)
    ['翻个身', 'SywlK6Phv6Z', '#DCF2E1'],
    ['拍拍背', 'SywlK6Phv6Z', '#DCF2E1'],
    ['扶我坐起', 'SywlK6Phv6Z', '#DCF2E1'],
    ['擦擦汗', 'SywlK6Phv6Z', '#DCF2E1'],
    ['挠挠痒', 'SywlK6Phv6Z', '#DCF2E1'],
    ['摇高床头', 'SywlK6Phv6Z', '#DCF2E1'],
    ['盖被子', 'SywlK6Phv6Z', '#DCF2E1'],
    ['开空调', 'SywlK6Phv6Z', '#DCF2E1'],
    ['拉窗帘', 'SywlK6Phv6Z', '#DCF2E1'],
    // Hygiene & Toiletries (6)
    ['湿纸巾', 'H1iZY6DnvT-', '#FDE8D0'],
    ['护理垫', 'H1iZY6DnvT-', '#FDE8D0'],
    ['尿壶', 'H1iZY6DnvT-', '#FDE8D0'],
    ['润唇膏', 'H1iZY6DnvT-', '#FDE8D0'],
    ['指甲刀', 'H1iZY6DnvT-', '#FDE8D0'],
    ['纸尿裤', 'H1iZY6DnvT-', '#FDE8D0'],
    // Clothes & Medical Aids (4)
    ['老花镜', 'BJ5KawhwTZ', '#FDE8D0'],
    ['助听器', 'SkmWY6DhwpW', '#FDE8D0'],
    ['拖鞋', 'BJ5KawhwTZ', '#FDE8D0'],
    ['厚外套', 'BJ5KawhwTZ', '#FDE8D0'],
    // People (5)
    ['护工阿姨', 'SkUlYTw3wT-', '#FAF3C0'],
    ['主治医生', 'SkUlYTw3wT-', '#FAF3C0'],
    ['康复师', 'SkUlYTw3wT-', '#FAF3C0'],
    ['女儿', 'SkUlYTw3wT-', '#FAF3C0'],
    ['老伴', 'SkUlYTw3wT-', '#FAF3C0'],
    // Electronics / Utensils / Places / Time / Feelings / Position (10)
    ['充电器', 'rypgFTD3wT-', '#FDE8D0'],
    ['遥控器', 'rypgFTD3wT-', '#FDE8D0'],
    ['吸管杯', 'BJ2lK6v3DaZ', '#FDE8D0'],
    ['保温饭盒', 'BJ2lK6v3DaZ', '#FDE8D0'],
    ['康复室', 'S1uxKpvhPpb', '#FDE8D0'],
    ['护士站', 'S1uxKpvhPpb', '#FDE8D0'],
    ['今天下午', 'BJRtpPnP6b', '#E2EEFB'],
    ['晚饭后', 'BJRtpPnP6b', '#E2EEFB'],
    ['着急', 'HkYF6DnP6-', '#E2EEFB'],
    ['往左边', 'SkNbtaP3vaZ', '#E2EEFB']
  ];

  test('U6-T03 achieves >= 90% Top-1 accuracy across 70 Chinese care words with orthogonal pastel colors, < 1ms avg latency, and 0 network calls', () => {
    expect(GOLDEN_DATASET_70).toHaveLength(70);
    const originalFetch = global.fetch;
    global.fetch = jest.fn(() => {
      throw new Error('Offline categorizer must never invoke fetch');
    });

    try {
      const startMs = Date.now();
      let boardHits = 0;
      let colorHits = 0;

      for (const [label, expectedBoardId, expectedHex] of GOLDEN_DATASET_70) {
        const result = suggestPictureClassification(label, {
          destinationOptions: options
        });
        expect(ALLOWED_PASTEL_CARD_HEX_SET.has(result.pastelHex)).toBe(true);
        if (result.destinationBoardId === expectedBoardId) {
          boardHits += 1;
        }
        if (result.pastelHex === expectedHex) {
          colorHits += 1;
        }
      }

      const avgMs = (Date.now() - startMs) / GOLDEN_DATASET_70.length;
      expect(boardHits / GOLDEN_DATASET_70.length).toBeGreaterThanOrEqual(0.9);
      expect(colorHits / GOLDEN_DATASET_70.length).toBeGreaterThanOrEqual(0.95);
      expect(avgMs).toBeLessThan(1);
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('U6-T04 intercepts ambiguous suffixes and falls back safely on unknown words or deleted target boards', () => {
    // Ambiguous "水" compounds must not leak into Drinks (HJmKTw2vT-)
    expect(
      suggestPictureClassification('眼药水', { destinationOptions: options })
    ).toMatchObject({
      destinationBoardId: 'SkmWY6DhwpW',
      pastelHex: '#FDE8D0'
    });
    for (const hygieneLiquid of ['漱口水', '洗发水', '花露水']) {
      const hit = suggestPictureClassification(hygieneLiquid, {
        destinationOptions: options
      });
      expect(hit.destinationBoardId).toBe('H1iZY6DnvT-');
      expect(hit.destinationBoardId).not.toBe('HJmKTw2vT-');
    }

    // 保温杯 routes to Utensils with Drinks as secondary chip option
    const cup = suggestPictureClassification('保温杯', {
      destinationOptions: options
    });
    expect(cup.destinationBoardId).toBe('BJ2lK6v3DaZ');
    expect(cup.secondaryBoardIds).toContain('HJmKTw2vT-');

    // Low-confidence / bed numbers / proper names route safely to GENERAL_PICTURE_BOARD_ID + #F4F5F2
    for (const unknown of ['302床', '那个东西', '王建国']) {
      expect(
        suggestPictureClassification(unknown, { destinationOptions: options })
      ).toMatchObject({
        destinationBoardId: GENERAL_PICTURE_BOARD_ID,
        pastelHex: '#F4F5F2',
        confidence: 'low'
      });
    }

    // Deleted target board gracefully falls back to GENERAL_PICTURE_BOARD_ID while keeping pastelHex
    const withoutDrinks = options.filter(opt => opt.id !== 'HJmKTw2vT-');
    expect(
      suggestPictureClassification('温开水', {
        destinationOptions: withoutDrinks
      })
    ).toMatchObject({
      destinationBoardId: GENERAL_PICTURE_BOARD_ID,
      pastelHex: '#FDE8D0'
    });
  });
});
