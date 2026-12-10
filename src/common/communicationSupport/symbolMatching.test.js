import boardsFixture from '../../api/boards.json';
import picSeePal from '../../api/corePicSeePal.json';
import zhMessages from '../../translations/zh-CN.communication';
import { CBOARD_COMMUNICATION_EXAMPLE_PHRASES } from './cboardConceptProfiles';
import { findSafeLocalMissingTokenResolutions } from './missingTokens';
import {
  buildCommunicationTileCatalog,
  createCommunicationOutputFromMatches,
  matchTextToCommunicationTiles
} from './symbolMatching';

const boards = boardsFixture.advanced;
const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};

function matchSegments(segments) {
  return matchTextToCommunicationTiles(segments.join(''), boards, {
    intl,
    preSegmented: segments
  });
}

function findMatch(result, token) {
  return result.matches.find(item => item.token === token);
}

function withoutIntlSegmenter(run) {
  const segmenterDescriptor = Object.getOwnPropertyDescriptor(
    Intl,
    'Segmenter'
  );

  Object.defineProperty(Intl, 'Segmenter', {
    configurable: true,
    value: undefined
  });

  try {
    return run();
  } finally {
    if (segmenterDescriptor) {
      Object.defineProperty(Intl, 'Segmenter', segmenterDescriptor);
    } else {
      delete Intl.Segmenter;
    }
  }
}
describe('communication symbol matching with cboard defaults', () => {
  test('keeps negation separate and eating intact through local picture matching on both engines', () => {
    const verify = () => {
      const result = matchTextToCommunicationTiles('我今晚不回家吃饭', boards, {
        intl
      });
      expect(result.segmentation.segments).toEqual([
        '我',
        '今晚',
        '不',
        '回家',
        '吃饭'
      ]);
      expect(result.matches.map(item => item.token).join('')).toBe(
        '我今晚不回家吃饭'
      );
      expect(findMatch(result, '吃饭').tile.tile.pictogramOriginalId).toBe(
        '38057'
      );
      expect(findMatch(result, '吃饭').sourceSpan).toEqual({
        start: 6,
        end: 8,
        offsetUnit: 'unicode-code-point'
      });
    };
    verify();
    withoutIntlSegmenter(verify);
  });

  test('an available negated picture cannot absorb a separate unmatched negation', () => {
    const result = matchTextToCommunicationTiles('不回家吃饭', [
      {
        id: 'meal',
        tiles: [
          { id: 'negative', label: '不回家', image: '/negative.png' },
          { id: 'home', label: '回家', image: '/home.png' },
          { id: 'meal', label: '吃饭', image: '/meal.png' }
        ]
      }
    ]);
    expect(result.segmentation.segments).toEqual(['不', '回家', '吃饭']);
    expect(findMatch(result, '不').tile).toBeNull();
    expect(findMatch(result, '回家').tile.displayLabel).toBe('回家');
    expect(findMatch(result, '吃饭').tile.displayLabel).toBe('吃饭');
  });

  test('never substitutes rice or a generic eating action for the eating-meal unit', () => {
    const result = matchTextToCommunicationTiles('吃饭', [
      {
        id: 'food',
        tiles: [
          { id: 'rice', label: '米饭', image: '/rice.png' },
          { id: 'eat', label: '吃', image: '/eat.png' }
        ]
      }
    ]);
    expect(result.segmentation.segments).toEqual(['吃饭']);
    expect(findMatch(result, '吃饭').tile).toBeNull();
  });

  test('checks spoken text as well as display text for a protected body location', () => {
    const result = matchTextToCommunicationTiles(
      '腰疼',
      [
        {
          id: 'b',
          tiles: [
            {
              id: 'misleading',
              label: '腰痛',
              vocalization: '痛',
              image: '/pain.png'
            }
          ]
        }
      ],
      { preSegmented: ['腰疼'], preserveSegments: true }
    );
    expect(result.matches[0].tile).toBeNull();
  });

  test.each([
    ['是', '有'],
    ['对', '好'],
    ['对', '有'],
    ['可以', '好'],
    ['躺', '睡觉'],
    ['困', '睡觉'],
    ['起来', '起床'],
    ['走', '去'],
    ['回去', '回家'],
    ['洗', '洗手'],
    ['刷', '刷牙'],
    ['腰疼', '痛'],
    ['牙痛', '痛'],
    ['背疼', '痛'],
    ['腿痛', '痛'],
    ['散步', '走']
  ])('keeps %s distinct from the legacy candidate %s', (token, generic) => {
    const legacyBoards = [
      {
        id: 'legacy',
        tiles: [
          {
            id: 'generic',
            label: generic,
            synonyms: [token],
            image: '/generic.png'
          }
        ]
      }
    ];
    const result = matchTextToCommunicationTiles(token, legacyBoards, {
      preSegmented: [token],
      preserveSegments: true,
      allowPartial: false
    });
    expect(result.matches.map(item => item.token).join('')).toBe(token);
    expect(result.matches[0].tile).toBeNull();
    const exact = matchTextToCommunicationTiles(
      token,
      [
        {
          id: 'exact',
          tiles: [{ id: 'exact', label: token, image: '/exact.png' }]
        }
      ],
      { preSegmented: [token], preserveSegments: true }
    );
    expect(exact.matches[0].tile.displayLabel).toBe(token);
  });

  test.each([
    ['腰疼', '腰痛'],
    ['腰痛', '腰疼'],
    ['牙疼', '牙痛'],
    ['牙痛', '牙疼'],
    ['背疼', '背痛'],
    ['背痛', '背疼'],
    ['腿疼', '腿痛'],
    ['腿痛', '腿疼'],
    ['走', '走路'],
    ['走路', '走'],
    ['头疼', '头痛'],
    ['大夫', '医生']
  ])('preserves the genuine variant %s to %s', (token, label) => {
    const result = matchTextToCommunicationTiles(
      token,
      [
        {
          id: 'variants',
          tiles: [{ id: 'variant', label, image: '/variant.png' }]
        }
      ],
      { preSegmented: [token], preserveSegments: true, allowPartial: false }
    );
    expect(result.matches[0].tile.displayLabel).toBe(label);
    expect(result.matches[0].token).toBe(token);
  });

  test.each(['对', '腰疼', '背疼', '腿痛'])(
    'does not silently substitute %s in the actual default boards',
    token => {
      const result = matchTextToCommunicationTiles(token, boards, {
        intl,
        preSegmented: [token],
        preserveSegments: true,
        allowPartial: false
      });
      expect(result.matches[0].tile).toBeNull();
      expect(result.matches[0].token).toBe(token);
    }
  );

  test.each(['不是', '没', '没有', '否', '不想', '不需要', '不用'])(
    'does not substitute the distinct negation form %s with a generic negation',
    token => {
      const genericBoards = [
        {
          id: 'negation',
          tiles: [
            { id: 'not', label: '不', image: '/not.png' },
            { id: 'refuse', label: '不要', image: '/refuse.png' }
          ]
        }
      ];
      const result = matchTextToCommunicationTiles(token, genericBoards, {
        preSegmented: [token],
        preserveSegments: true
      });
      expect(result.matches[0].token).toBe(token);
      expect(result.matches[0].tile).toBeNull();
      const exact = matchTextToCommunicationTiles(
        token,
        [
          {
            id: 'exact',
            tiles: [{ id: 'exact-negation', label: token, image: '/exact.png' }]
          }
        ],
        { preSegmented: [token], preserveSegments: true }
      );
      expect(createCommunicationOutputFromMatches(exact.matches)[0]).toEqual(
        expect.objectContaining({ label: token, vocalization: token })
      );
    }
  );

  test('does not add a second negation across preserved AI token boundaries', () => {
    const result = matchTextToCommunicationTiles('不开心', boards, {
      intl,
      preSegmented: ['不', '开心'],
      preserveSegments: true,
      allowPartial: false
    });
    expect(result.matches.map(item => item.token)).toEqual(['不', '开心']);
    expect(
      createCommunicationOutputFromMatches(result.matches).map(
        item => item.label
      )
    ).toEqual(['不', '开心']);
  });

  test('preserves both negative positions without reducing a double negation', () => {
    const result = matchTextToCommunicationTiles('我不是不想吃饭', boards, {
      intl
    });
    expect(result.matches.map(item => item.token).join('')).toBe(
      '我不是不想吃饭'
    );
    expect(findMatch(result, '不是').tile).toBeNull();
    expect(result.segmentation.segments).toEqual([
      '我',
      '不是',
      '不',
      '想',
      '吃饭'
    ]);
    expect(findMatch(result, '不').tile).not.toBeNull();
  });

  test('keeps lookup aliases separate from the source and its codepoint positions', () => {
    const result = matchTextToCommunicationTiles(
      '🙂家里人家里人？',
      [
        {
          id: 'b',
          tiles: [{ id: 'family', label: '家人', image: '/family.png' }]
        }
      ],
      {
        preSegmented: ['🙂', '家里人', '家里人', '？'],
        preserveSegments: true,
        allowPartial: false
      }
    );
    expect(result.matches.map(item => item.token).join('')).toBe(
      result.inputText
    );
    expect(result.matches.slice(1, 3)).toEqual([
      expect.objectContaining({
        token: '家里人',
        lookupToken: '家人',
        tile: expect.objectContaining({ id: 'family' }),
        sourceSpan: { start: 1, end: 4, offsetUnit: 'unicode-code-point' }
      }),
      expect.objectContaining({
        token: '家里人',
        lookupToken: '家人',
        sourceSpan: { start: 4, end: 7, offsetUnit: 'unicode-code-point' }
      })
    ]);
    expect(result.matches[3].tile.textOnly).toBe(true);
    expect(
      createCommunicationOutputFromMatches(result.matches).map(
        item => item.label
      )
    ).toEqual(['家人', '家人', '？']);
  });

  test('never inserts an elevator or rewrites calling a nurse during local matching', () => {
    const result = matchTextToCommunicationTiles(
      '我叫护士，坐轮椅下楼散步',
      boards,
      { intl }
    );
    expect(result.matches.map(item => item.token).join('')).toBe(
      result.inputText
    );
    expect(result.segmentation.segments).toContain('叫');
    expect(result.segmentation.segments).not.toContain('电梯');
    expect(result.segmentation.segments).not.toContain('说');
  });
  test('keeps reviewed default translations aligned with concept profiles', () => {
    const catalog = buildCommunicationTileCatalog(boards, intl);
    const doctor = catalog.find(
      item => item.tile.labelKey === 'symbol.peopleProfession.doctor'
    );
    const milk = catalog.find(
      item => item.tile.labelKey === 'symbol.drinkType.milk'
    );
    const appleJuice = catalog.find(
      item => item.tile.labelKey === 'symbol.drinkType.appleJuice'
    );
    const nurse = catalog.find(
      item => item.tile.labelKey === 'symbol.peopleProfession.nurse'
    );
    const therapist = catalog.find(
      item =>
        item.tile.labelKey === 'symbol.peopleProfession.speechLanguageTherapist'
    );
    const phone = catalog.find(
      item => item.tile.labelKey === 'symbol.electricalPhone.iphone'
    );
    const vomit = catalog.find(
      item =>
        item.tile.labelKey === 'symbol.healthcareMedicalConditions.toVomit'
    );
    const fork = catalog.find(
      item => item.tile.labelKey === 'symbol.foodKitchenItems.fork'
    );
    const knife = catalog.find(
      item => item.tile.labelKey === 'symbol.foodKitchenItems.knife'
    );
    const spoon = catalog.find(
      item => item.tile.labelKey === 'symbol.foodKitchenItems.spoon'
    );
    const bowl = catalog.find(
      item => item.tile.labelKey === 'symbol.foodKitchenItems.bowl'
    );

    expect(zhMessages['symbol.peopleProfession.doctor']).toBe('医生');
    expect(zhMessages['symbol.foodKitchenItems.bowl']).toBe('碗');
    expect(doctor.displayLabel).toBe('医生');
    expect(doctor.labels).toEqual(['医生']);
    expect(doctor.synonyms).toContain('大夫');
    expect(milk.displayLabel).toBe('牛奶');
    expect(appleJuice.displayLabel).toBe('苹果汁');
    expect(nurse.displayLabel).toBe('护士');
    expect(therapist.displayLabel).toBe('语言治疗师');
    expect(phone.displayLabel).toBe('手机');
    expect(vomit.displayLabel).toBe('想吐');
    expect(fork.displayLabel).toBe('叉子');
    expect(fork.synonyms).toEqual(expect.arrayContaining(['餐叉']));
    expect(fork.synonyms).not.toContain('分叉');
    expect(fork.excludeTokens).toContain('分叉');
    expect(knife.displayLabel).toBe('刀');
    expect(knife.synonyms).toContain('刀具');
    expect(spoon.displayLabel).toBe('勺子');
    expect(spoon.synonyms).toContain('汤匙');
    expect(bowl.displayLabel).toBe('碗');
  });

  test('matches natural Chinese tableware words to packaged CBoard images', () => {
    const result = matchSegments(['叉子', '刀', '勺子', '碗']);

    expect(
      result.matches.map(match => match.tile && match.tile.tile.labelKey)
    ).toEqual([
      'symbol.foodKitchenItems.fork',
      'symbol.foodKitchenItems.knife',
      'symbol.foodKitchenItems.spoon',
      'symbol.foodKitchenItems.bowl'
    ]);
    expect(
      result.matches.every(
        match => match.tile && Boolean(match.tile.tile.image)
      )
    ).toBe(true);
  });

  test('safely closes stale tableware gaps when duplicate tiles share one concept', () => {
    const tokens = ['叉子', '刀', '勺子', '碗'];
    const records = tokens.map((normalizedToken, index) => ({
      id: `tableware-${index}`,
      normalizedToken,
      status: index === 1 ? 'suggested' : 'new'
    }));
    const catalog = buildCommunicationTileCatalog(boards, intl);
    const resolutions = findSafeLocalMissingTokenResolutions(records, catalog);
    const expectedTileIds = matchSegments(tokens).matches.map(
      match => match.tile && match.tile.tile.id
    );

    expect(resolutions.map(item => item.recordId)).toEqual(
      records.map(item => item.id)
    );
    expect(resolutions.map(item => item.resolvedPictogramId)).toEqual(
      expectedTileIds
    );
    expect(resolutions.every(item => item.source === 'catalog-auto')).toBe(
      true
    );
  });

  test('keeps an explicit user label ahead of the default concept profile', () => {
    const catalog = buildCommunicationTileCatalog(
      [
        {
          id: 'custom',
          name: '自定义',
          tiles: [
            {
              id: 'custom-doctor',
              labelKey: 'symbol.peopleProfession.doctor',
              label: '我的医生',
              image: '/doctor.svg'
            }
          ]
        }
      ],
      intl
    );

    expect(catalog[0].displayLabel).toBe('我的医生');
    expect(catalog[0].labels).toContain('我的医生');
    expect(catalog[0].synonyms).not.toContain('大夫');
  });

  test('does not expose BoardDTO navigation tiles as communication matches', () => {
    const catalog = buildCommunicationTileCatalog([
      {
        id: 'root',
        name: '首页',
        tiles: [
          {
            id: 'folder',
            label: '饮品',
            vocalization: '饮品',
            image: '/drinks.svg',
            loadBoardId: 'drinks',
            communication: {
              synonyms: [],
              excludeTokens: [],
              category: ''
            }
          },
          {
            id: 'water',
            label: '水',
            vocalization: '水',
            image: '/water.svg',
            loadBoardId: '',
            communication: {
              synonyms: [],
              excludeTokens: [],
              category: 'food'
            }
          }
        ]
      }
    ]);

    expect(catalog.map(item => item.id)).toEqual(['water']);
  });

  test('matches versioned TileDTO communication hints without Web helpers', () => {
    const dtoBoard = {
      id: 'dto-core',
      name: '跨端核心词',
      communication: {
        category: 'core'
      },
      tiles: [
        {
          id: 'dto-want',
          label: '我想要',
          image: '/want.svg',
          communication: {
            synonyms: ['想', '希望'],
            excludeTokens: [],
            category: 'actions'
          }
        }
      ]
    };
    const result = matchTextToCommunicationTiles('想', [dtoBoard], {
      preSegmented: ['想']
    });

    expect(result.matches[0]).toEqual(
      expect.objectContaining({
        matchType: 'synonym',
        tile: expect.objectContaining({
          id: 'dto-want',
          displayLabel: '我想要',
          semanticDomain: 'actions'
        })
      })
    );
  });

  test('matches the reported want-eat-apple phrase to fruit instead of apple juice', () => {
    const result = matchSegments(['我', '想', '吃', '苹果']);
    const want = findMatch(result, '想');
    const apple = findMatch(result, '苹果');

    expect(want.tile.tile.labelKey).toBe('cboard.symbol.iWant');
    expect(want.tile.displayLabel).toBe('想');
    expect(apple.tile.tile.labelKey).toBe('symbol.foodFruit.apple');
    expect(apple.tile.tile.labelKey).not.toBe('symbol.drinkType.appleJuice');
  });

  test('matches the reported phrase through the real segmentation path', () => {
    const result = matchTextToCommunicationTiles('我想吃苹果', boards, {
      intl
    });
    const subject = findMatch(result, '我');
    const want = findMatch(result, '想');
    const apple = findMatch(result, '苹果');

    expect(subject.tile.id).toBe('pi-core-i');
    expect(want.tile.tile.labelKey).toBe('cboard.symbol.iWant');
    expect(apple.tile.tile.labelKey).toBe('symbol.foodFruit.apple');
  });

  test('keeps related terms as curation data without matching them', () => {
    const dtoBoard = {
      id: 'dto-medical',
      name: '医疗',
      tiles: [
        {
          id: 'dto-doctor',
          label: '医生',
          image: '/doctor.svg',
          communication: {
            synonyms: ['大夫'],
            relatedTerms: ['医院'],
            excludeTokens: [],
            category: 'medical'
          }
        }
      ]
    };
    const catalog = buildCommunicationTileCatalog([dtoBoard]);
    const result = matchTextToCommunicationTiles('医院', [dtoBoard], {
      preSegmented: ['医院']
    });

    expect(catalog[0].tile.communication.relatedTerms).toEqual(['医院']);
    expect(catalog[0].synonyms).toEqual(['大夫']);
    expect(result.matches[0]).toEqual(
      expect.objectContaining({
        token: '医院',
        tile: null,
        matchType: 'none'
      })
    );
  });

  test('uses the curated core pronoun without collapsing the expression', () => {
    const result = matchTextToCommunicationTiles('我想喝水', boards, {
      intl
    });

    expect(result.segmentation.segments).toEqual(['我', '想', '喝水']);
    expect(result.matches.filter(match => !match.tile)).toEqual([]);
    expect(findMatch(result, '我').tile.id).toBe('pi-core-i');
    expect(findMatch(result, '想').tile.tile.labelKey).toBe(
      'cboard.symbol.iWant'
    );
    expect(findMatch(result, '喝水').tile).toMatchObject({
      id: 'tuyujia-builtin-drink-water',
      displayLabel: '喝水'
    });
  });

  test('keeps whole neutral drink card in simple requests and splits drink choices in contrast', () => {
    const simple = matchTextToCommunicationTiles('想喝水', boards, { intl });

    expect(simple.segmentation.segments).toEqual(['想', '喝水']);
    expect(findMatch(simple, '想').tile.tile.labelKey).toBe(
      'cboard.symbol.iWant'
    );
    expect(findMatch(simple, '喝水').tile).toMatchObject({
      id: 'tuyujia-builtin-drink-water',
      displayLabel: '喝水'
    });

    const contrast = matchTextToCommunicationTiles('想喝水还是喝茶', boards, {
      intl
    });
    expect(contrast.segmentation.segments).toEqual([
      '想',
      '喝',
      '水',
      '还是',
      '喝',
      '茶'
    ]);
    expect(findMatch(contrast, '喝').tile.tile.labelKey).toBe(
      'symbol.drinkType.drink'
    );
    expect(findMatch(contrast, '水').tile.tile.labelKey).toBe(
      'symbol.drinkType.water'
    );
    expect(findMatch(contrast, '茶').tile.tile.labelKey).toBe(
      'symbol.drinkType.tea'
    );
  });

  test('never reuses first-person 我要喝水 card for neutral 喝水 token', () => {
    const legacyBoards = [
      {
        id: 'root',
        name: '首页',
        tiles: [
          {
            id: 'pi-home-drink-water',
            label: '我要喝水',
            vocalization: '我要喝水',
            image: '/symbols/arasaac/picinterpreter-care/37207.png',
            communicationSynonyms: '喝水,想喝水'
          }
        ]
      }
    ];
    const result = matchTextToCommunicationTiles('你想喝水吗？', legacyBoards, {
      intl
    });
    expect(result.segmentation.segments).toEqual([
      '你',
      '想',
      '喝水',
      '吗',
      '？'
    ]);
    expect(findMatch(result, '喝水').tile).toBeNull();
  });

  test('protects high-risk receiver phrases on the WeChat fallback path', () => {
    withoutIntlSegmenter(() => {
      const unhappy = matchTextToCommunicationTiles('我不开心', boards, {
        intl
      });
      const stomachAche = matchTextToCommunicationTiles('我肚子疼', boards, {
        intl
      });
      const applePhone = matchTextToCommunicationTiles('苹果手机', boards, {
        intl
      });

      expect(unhappy.segmentation.segments).toEqual(['我', '不开心']);
      expect(findMatch(unhappy, '不开心').tile).toBeNull();
      expect(stomachAche.segmentation.segments).toEqual(['我', '肚子疼']);
      expect(findMatch(stomachAche, '肚子疼').tile.tile.labelKey).toBe(
        'symbol.healthcareMedicalConditions.stomachAche'
      );
      expect(applePhone.segmentation.segments).toEqual(['苹果手机']);
      expect(findMatch(applePhone, '苹果手机').tile.tile.labelKey).toBe(
        'symbol.electricalPhone.iphone'
      );
    });
  });
  test('keeps every receiver example covered by the default boards', () => {
    CBOARD_COMMUNICATION_EXAMPLE_PHRASES.forEach(phrase => {
      const result = matchTextToCommunicationTiles(phrase, boards, { intl });
      const unmatched = result.matches
        .filter(match => !match.tile)
        .map(match => match.token);

      expect({ phrase, unmatched }).toEqual({ phrase, unmatched: [] });
    });
  });

  test('keeps want, need, and drink as separate concepts', () => {
    const result = matchSegments(['想', '要', '喝', '水']);

    expect(findMatch(result, '想').tile.tile.labelKey).toBe(
      'cboard.symbol.iWant'
    );
    expect(findMatch(result, '要').tile.tile.labelKey).toBe(
      'cboard.symbol.iNeed'
    );
    expect(findMatch(result, '喝').tile.tile.labelKey).toBe(
      'symbol.drinkType.drink'
    );
    expect(findMatch(result, '水').tile.tile.labelKey).toBe(
      'symbol.drinkType.water'
    );
  });

  test('does not infer sadness from negated happiness', () => {
    const result = matchSegments(['不开心']);
    const match = findMatch(result, '不开心');

    expect(match.tile).toBeNull();
  });

  test('hard-blocks risky partial matches', () => {
    const result = matchSegments(['开心果', '苹果手机']);

    expect(findMatch(result, '开心果').tile.tile.pictogramOriginalId).toBe(
      '3372'
    );
    expect(findMatch(result, '开心果').matchType).toBe('exact');
    expect(findMatch(result, '苹果手机').tile.tile.labelKey).toBe(
      'symbol.electricalPhone.iphone'
    );
    expect(findMatch(result, '苹果手机').tile.tile.labelKey).not.toBe(
      'symbol.foodFruit.apple'
    );
  });

  test('prefers specific medical concepts over generic pain', () => {
    const result = matchSegments(['头疼', '肚子疼']);

    expect(findMatch(result, '头疼').tile.tile.labelKey).toBe(
      'symbol.healthcareMedicalConditions.headache'
    );
    expect(findMatch(result, '肚子疼').tile.tile.labelKey).toBe(
      'symbol.healthcareMedicalConditions.stomachAche'
    );
  });

  test('uses calibrated labels in receiver output and speech', () => {
    const result = matchSegments(['医生']);
    const output = createCommunicationOutputFromMatches(result.matches);

    expect(output).toEqual([
      expect.objectContaining({
        label: '医生',
        vocalization: '医生'
      })
    ]);
  });

  test('preserves short-video media in receiver output', () => {
    const output = createCommunicationOutputFromMatches([
      {
        tile: {
          id: 'drink-video',
          displayLabel: '喝水动作',
          tile: {
            id: 'drink-video',
            label: '喝水动作',
            vocalization: '喝水',
            image: '/saved/drink-poster.jpg',
            mediaType: 'video',
            video: '/saved/drink.mp4'
          }
        }
      }
    ]);

    expect(output[0]).toEqual(
      expect.objectContaining({
        mediaType: 'video',
        video: '/saved/drink.mp4',
        image: '/saved/drink-poster.jpg'
      })
    );
  });

  test('ports supported high-risk PicInterpreter concepts without guessing missing ones', () => {
    const result = matchSegments([
      '恶心',
      '想吐',
      '护士',
      '治疗师',
      '康复师',
      '手机',
      '打电话',
      '头晕',
      '难受',
      '不舒服',
      '吃药',
      '胸口疼',
      '照护者'
    ]);

    expect(findMatch(result, '恶心').tile.tile.labelKey).toBe(
      'symbol.healthcareMedicalConditions.toVomit'
    );
    expect(findMatch(result, '想吐').tile.tile.labelKey).toBe(
      'symbol.healthcareMedicalConditions.toVomit'
    );
    expect(findMatch(result, '护士').tile.tile.labelKey).toBe(
      'symbol.peopleProfession.nurse'
    );
    // A general profession must not be narrowed to a particular specialty.
    expect(findMatch(result, '治疗师').tile).toBeNull();
    expect(findMatch(result, '康复师').tile).toBeNull();
    expect(findMatch(result, '手机').tile.tile.labelKey).toBe(
      'symbol.electricalPhone.iphone'
    );
    // An object-only medicine drawing does not express taking medicine.
    expect(findMatch(result, '吃药').tile.tile.pictogramOriginalId).toBe(
      '30117'
    );
    expect(findMatch(result, '吃药').tile.tile.labelKey).not.toBe(
      'symbol.healthcareMedicalItems.medicine'
    );

    ['难受', '不舒服'].forEach(token => {
      expect(findMatch(result, token).tile.id).toBe('pi-home-uncomfortable');
    });
    ['打电话', '头晕', '胸口疼', '照护者'].forEach(token => {
      expect(findMatch(result, token).tile).toBeNull();
    });
  });

  test.each([
    ['想呕吐', 'symbol.healthcareMedicalConditions.toVomit'],
    ['走', 'symbol.peopleActions.toWalk'],
    ['换件衣服', 'symbol.healthcareGroomingActivities.toChangeClothes']
  ])('matches the migrated spoken alias %s', (token, expectedLabelKey) => {
    const result = matchTextToCommunicationTiles(token, boards, { intl });

    expect(findMatch(result, token).tile.tile.labelKey).toBe(expectedLabelKey);
  });

  test.each([
    ['电视', '/symbols/mulberry/flatscreen_tv.svg', '电视'],
    ['电视机', '/symbols/mulberry/flatscreen_tv.svg', '电视'],
    ['看个电视', '/symbols/arasaac/toWatchTv.png', '看电视']
  ])(
    'distinguishes the TV set and the act of watching for %s',
    (token, image, label) => {
      const result = matchTextToCommunicationTiles(
        token,
        [...boards, ...picSeePal],
        { intl }
      );
      const match = findMatch(result, token);
      expect(match.tile).toMatchObject({
        displayLabel: label,
        tile: { image }
      });
    }
  );

  test.each([
    '干呕',
    '精力不足',
    '体温高',
    '老是咳嗽',
    '头昏脑涨',
    '呼吸不顺',
    '在出血',
    '看一本书',
    '调小',
    '调大'
  ])('preserves missing spoken concept %s without a partial guess', token => {
    const result = matchTextToCommunicationTiles(token, boards, { intl });
    const match = findMatch(result, token);

    expect(result.segmentation.segments).toEqual([token]);
    expect(match.tile).toBeNull();
    expect(match.matchType).toBe('none');
  });

  test('leaves a missing default-board concept unmatched instead of guessing', () => {
    const result = matchSegments(['头晕']);

    expect(findMatch(result, '头晕').tile).toBeNull();
  });

  test('matches curated discomfort while leaving missing actions explicit', () => {
    const result = matchSegments(['难受', '不舒服', '打电话']);

    expect(findMatch(result, '难受').tile.id).toBe('pi-home-uncomfortable');
    expect(findMatch(result, '不舒服').tile.id).toBe('pi-home-uncomfortable');
    expect(findMatch(result, '打电话').tile).toBeNull();
    expect(
      result.matches.filter(match => match.matchType === 'partial')
    ).toEqual([]);
  });
});
