import { buildPartnerExpressionChoices } from './phraseSuggestions';
import { evaluateClarificationHighlightSignal } from './expressionPipeline';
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
import {
  buildReceiverOutputPreview,
  buildReceiverLoopState,
  buildReceiverMeaningAssessment
} from './receiverPipeline';

const boards = boardsFixture.advanced;
const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};

test('matches a reviewed board alias and keeps its translated display label', () => {
  const result = matchTextToCommunicationTiles('插排', boards, {
    intl, preSegmented: ['插排']
  });
  expect(result.matches[0].tile).toMatchObject({
    displayLabel: '插线板',
    tile: { image: '/symbols/mulberry/extension_lead.svg' }
  });
});

test.each(['打针', '别打针'])('%s is not an IV drip', text => {
  const { matches } = matchTextToCommunicationTiles(text, boards, { intl });
  const injection = matches.find(item => item.token === '打针');
  expect(injection).toBeDefined();
  expect(buildReceiverOutputPreview(matches).map(item => item.label).join('')).toBe(text);
  expect(injection.tile?.displayLabel).not.toBe('输液');
  expect(injection.tile?.tile.image || '').not.toContain('clinic-iv-drip');
});

test.each(['没吃药', '不是头疼是牙疼', '吃药了', '药吃过了'])('keeps markers for %s', text => {
  const { matches } = matchTextToCommunicationTiles(text, boards, { intl });
  expect(buildReceiverOutputPreview(matches).map(item => item.label).join('')).toBe(text);
  const output = createCommunicationOutputFromMatches(matches);
  const choices = buildPartnerExpressionChoices(output, () => null);
  if (text === '没吃药') {
    expect(choices.candidates).toEqual([]);
    expect(evaluateClarificationHighlightSignal(output).shouldHighlight).toBe(true);
  }
  expect(choices.localSentence).toContain(text.startsWith('不是') ? '不是' : text);
});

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
  test('keeps standalone speech out of matching and automatic missing-token repair', () => {
    const tile = {
      id: 'short-no',
      label: '不',
      vocalization: '不要',
      standaloneVocalization: true,
      image: '/symbols/mulberry/no.svg'
    };
    const catalog = buildCommunicationTileCatalog([
      { id: 'core', tiles: [tile] }
    ]);
    expect(catalog[0].labels).toEqual(['不']);
    expect(catalog[0].tile.vocalization).toBe('不要');

    const records = [
      { id: 'missing-no', normalizedToken: '不要', status: 'new' }
    ];
    expect(findSafeLocalMissingTokenResolutions(records, catalog)).toEqual([]);

    const match = { tile: catalog[0], token: '不', matchType: 'manual' };
    const [receiverCard] = createCommunicationOutputFromMatches([match], {
      preserveAutomaticSource: true
    });
    expect(receiverCard.vocalization).toBe('不');
    const [expressCard] = createCommunicationOutputFromMatches([match]);
    expect(expressCard).toMatchObject({
      label: '不',
      vocalization: '不要',
      standaloneVocalization: true
    });
  });

  test('matches the replaced and added action and food cards by their spoken meanings', () => {
    const active = [...boards, ...picSeePal];
    for (const [text, image] of [
      ['呼喊', '/symbols/mulberry/call_out_,_to.svg'],
      ['打电话', '/symbols/arasaac/toCallOut.png'],
      ['外卖饭盒', '/symbols/tuyujia/takeaway-box-commons-70059284.png'],
      ['再说一次', '/symbols/tuyujia/say-it-again.svg'],
      ['递给我', '/symbols/tuyujia/hand-to-me.svg']
    ]) {
      const result = matchTextToCommunicationTiles(text, active, {
        intl,
        preSegmented: [text]
      });
      expect(findMatch(result, text).tile.tile.image).toBe(image);
    }
  });

  test('uses the reviewed action labels and leaves kinship search terms out of sentence matching', () => {
    const catalog = buildCommunicationTileCatalog(
      [...boards, ...picSeePal],
      intl
    );
    const byId = new Map(catalog.map(item => [item.id, item]));
    expect(byId.get('ulZBEmoyR').displayLabel).toBe('做饭');
    expect(byId.get('62MO4Zxrc').displayLabel).toBe('关门');
    expect(byId.get('X8bk5E5Oe')).toMatchObject({
      displayLabel: '室内',
      synonyms: expect.arrayContaining(['里面'])
    });
    for (const [id, label, synonym] of [
      ['znB8dkzR2', '爷爷', '外公'],
      ['HJYySAc6Q9YW', '爷爷', '外公'],
      ['i6G14YDX2', '奶奶', '外婆'],
      ['r19yB0cTX5F-', '奶奶', '外婆']
    ]) {
      expect(byId.get(id).displayLabel).toBe(label);
      expect(byId.get(id).synonyms).not.toContain(synonym);
    }
  });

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

  test.each(['背痛', '腰背痛', '后腰痛', '腰痛', '后背痛'])(
    'uses the reviewed back-ache tile for %s while preserving the source term',
    token => {
      const result = matchTextToCommunicationTiles(token, boards, {
        intl,
        preSegmented: [token],
        preserveSegments: true,
        allowPartial: false
      });
      expect(result.matches[0]).toMatchObject({
        token,
        tile: { id: 'SJi2N0cT7ctb', displayLabel: '背痛' }
      });
    }
  );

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
    expect(findMatch(result, '护士').tile.tile).toMatchObject({
      labelKey: 'symbol.peopleProfession.nurse',
      image: '/symbols/jellow/6308.png',
      pictogramProvider: 'jellow',
      pictogramOriginalId: '6308'
    });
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

    expect(want.tile).toMatchObject({ id: 'pi-home-want', displayLabel: '要' });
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
    expect(want.tile).toMatchObject({ id: 'pi-home-want', displayLabel: '要' });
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

    expect(result.segmentation.segments).toEqual(['我', '想', '喝', '水']);
    expect(result.matches.filter(match => !match.tile)).toEqual([]);
    expect(findMatch(result, '我').tile.id).toBe('pi-core-i');
    expect(findMatch(result, '想').tile.id).toBe('pi-home-want');
  });

  test('keeps drink action and water object in the real segmentation path', () => {
    const result = matchTextToCommunicationTiles('想喝水', boards, { intl });

    expect(result.segmentation.segments).toEqual(['想', '喝', '水']);
    expect(findMatch(result, '想').tile.id).toBe('pi-home-want');
    expect(findMatch(result, '喝').tile.tile.labelKey).toBe(
      'symbol.drinkType.drink'
    );
    expect(findMatch(result, '水').tile.tile.labelKey).toBe(
      'symbol.drinkType.water'
    );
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

  test.each(['想', '想要', '需要', '要'])(
    'uses one core desire picture for %s',
    token => {
      const result = matchTextToCommunicationTiles(`我${token}喝水`, boards, {
        intl
      });
      expect(result.segmentation.segments).toEqual(['我', token, '喝', '水']);
      expect(findMatch(result, token).tile).toMatchObject({
        id: 'pi-home-want',
        displayLabel: '要'
      });
      expect(findMatch(result, '喝').tile.tile.labelKey).toBe(
        'symbol.drinkType.drink'
      );
      expect(findMatch(result, '水').tile.tile.labelKey).toBe(
        'symbol.drinkType.water'
      );
    }
  );

  test.each([
    ['我想上厕所', ['我想上厕所']],
    ['我想上厕所。', ['我想上厕所']],
    ['上厕所', ['我想上厕所']],
    ['我要上厕所', ['我', '要', '我想上厕所']],
    ['他在外面', ['他', '外面']],
    ['她在外面', ['她', '外面']],
    ['医生在哪里？', ['医生', '哪里']]
  ])('matches only the required pictures for %s', (text, labels) => {
    const checkSequence = () => {
      const result = matchTextToCommunicationTiles(text, boards, { intl });
      expect(
        result.matches
          .filter(match => match.tile && !match.tile.textOnly)
          .map(match => match.tile.displayLabel)
      ).toEqual(labels);
      expect(result.matches.map(match => match.token).join('')).toBe(text);
    };
    checkSequence();
    withoutIntlSegmenter(checkSequence);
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
    ['看个电视', '/symbols/arasaac/reviewed-actions/2782.png', '看电视']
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

test('downstairs and chilled drinks resolve independently of water and reverse meanings', () => {
  const result = matchTextToCommunicationTiles('我要下楼喝冷饮', boards, {
    intl
  });
  expect(findMatch(result, '下楼')?.tile?.tile.image).toBe(
    '/symbols/arasaac/reviewed-actions/6053.png'
  );
  expect(findMatch(result, '冷饮')?.tile?.tile.image).toBe(
    '/symbols/picom/63000.png'
  );
  for (const token of [
    '冷水',
    '冰水',
    '热水',
    '上楼',
    '热饮',
    '冰红茶',
    '橙汁'
  ]) {
    const match = findMatch(matchSegments([token]), token);
    expect(['6053', '63000']).not.toContain(
      match?.tile?.tile.pictogramOriginalId
    );
  }
  expect(findMatch(matchSegments(['冷水']), '冷水').tile.tile.image).toBe(
    '/symbols/tuyujia/cold-water.svg'
  );
  expect(findMatch(matchSegments(['凉白开']), '凉白开').tile.tile.image).toBe(
    '/symbols/tuyujia/cold-water.svg'
  );
  expect(findMatch(matchSegments(['冰水']), '冰水').tile.tile.image).toBe(
    '/symbols/tuyujia/ice-water.svg'
  );
});

test('keeps light controls separate from the object and from each other', () => {
  const result = matchTextToCommunicationTiles('请开灯，然后关灯', boards, {
    intl
  });
  expect(findMatch(result, '开灯')?.tile?.tile.pictogramOriginalId).toBe(
    '8103'
  );
  expect(findMatch(result, '关灯')?.tile?.tile.pictogramOriginalId).toBe(
    '8027'
  );
  for (const token of ['灯', '调亮', '调暗', '关门', '打开']) {
    expect(['8103', '8027']).not.toContain(
      findMatch(matchSegments([token]), token)?.tile?.tile.pictogramOriginalId
    );
  }
});

test.each([
  ['装满', 'fill-up-static.svg'], ['加满', 'fill-up-static.svg'],
  ['寻找', 'find.svg'], ['你', 'you.png'], ['打开盒子', 'open-box.png']
])(
  'uses reviewed picture for %s',
  (token, id) => {
    const result = matchTextToCommunicationTiles(
      token,
      [...boards, ...picSeePal],
      {
        intl,
        preSegmented: [token]
      }
    );
    expect(findMatch(result, token).tile.tile.image).toBe(
      '/symbols/tuyujia/' + id
    );
  }
);

test.each(['打开', '拧开盖子', '开门', '开灯'])(
  'keeps %s separate from opening a box',
  token => {
    const result = matchTextToCommunicationTiles(
      token,
      [...boards, ...picSeePal],
      {
        intl,
        preSegmented: [token]
      }
    );
    expect(findMatch(result, token)?.tile?.tile.image).not.toBe(
      '/symbols/tuyujia/open-box.png'
    );
  }
);

describe('Wave 10B symbolMatching enhancements and anti-regression guards', () => {
  const fullCatalogBoards = [...boards, ...picSeePal];

  test.each([
    ['请叫医生', ['请叫', '医生'], '/symbols/mulberry/doctor_1a.svg'],
    ['叫医生', ['叫', '医生'], '/symbols/mulberry/doctor_1a.svg'],
    ['请叫家人', ['请叫', '家人'], '/symbols/mulberry/family.svg'],
    ['叫家人', ['叫', '家人'], '/symbols/mulberry/family.svg']
  ])(
    'splits %s into [呼叫, 目标人] with 100% source fidelity',
    (text, expectedTokens, expectedPersonImage) => {
      const result = matchTextToCommunicationTiles(text, fullCatalogBoards, {
        intl
      });
      expect(result.matches.map(m => m.token)).toEqual(expectedTokens);
      expect(result.matches.map(m => m.token).join('')).toBe(text);
      expect([
        '/symbols/mulberry/call_out_,_to.svg',
        '/symbols/tuyujia/shout.png'
      ]).toContain(result.matches[0].tile?.tile.image);
      expect(result.matches[0].tile?.tile.image).not.toMatch(/32085|39610/);
      expect(result.matches[1].tile?.tile.image).toBe(expectedPersonImage);

      const output = createCommunicationOutputFromMatches(result.matches, {
        preserveAutomaticSource: true
      });
      expect(output).toHaveLength(2);
      expect(output.map(o => o.vocalization).join('')).toBe(text);
    }
  );

  test('does not split self-introduction or existing nurse phrase, and falls back smoothly when target person card is missing', () => {
    const intro = matchTextToCommunicationTiles('我叫小明', fullCatalogBoards, {
      intl
    });
    expect(
      intro.matches.some(m =>
        [
          '/symbols/mulberry/call_out_,_to.svg',
          '/symbols/tuyujia/shout.png'
        ].includes(m.tile?.tile.image)
      )
    ).toBe(false);

    const nurse = matchTextToCommunicationTiles('我叫护士', fullCatalogBoards, {
      intl
    });
    expect(nurse.matches.map(m => m.token)).toEqual(['我', '叫', '护士']);

    const customNoDoctorBoard = [
      {
        id: 'custom-only-whole-call',
        tiles: [
          {
            id: 'pi-home-call-doctor',
            label: '请叫医生',
            vocalization: '请叫医生',
            communicationSynonyms: '叫医生,找医生',
            image: '/symbols/tuyujia/call-doctor.svg'
          },
          {
            id: 'Bkk6XAc6m9KZ',
            label: '喊叫',
            image: '/symbols/tuyujia/shout.png'
          }
        ]
      }
    ];
    const fallback = matchTextToCommunicationTiles(
      '叫医生',
      customNoDoctorBoard,
      { intl }
    );
    expect(fallback.matches).toHaveLength(1);
    expect(fallback.matches[0].tile?.tile.image).toBe(
      '/symbols/tuyujia/call-doctor.svg'
    );
  });

  test('unbinds legacy chest/head-lightning pain images for generic pain while preserving chest pain and regional pain', () => {
    const legacyPainBoard = [
      {
        id: 'legacy-pain',
        tiles: [
          {
            id: 'old-chest',
            label: '痛',
            vocalization: '痛',
            image: '/symbols/arasaac/i_am_pain.png',
            communicationSynonyms: '疼,疼痛,我痛'
          },
          {
            id: 'old-head-bolt',
            label: '我痛',
            vocalization: '我痛',
            image: '/symbols/arasaac/picinterpreter-care/2367.png',
            communicationSynonyms: '痛,疼,疼痛,这里疼',
            pictogramProvider: 'arasaac',
            pictogramOriginalId: '2367'
          },
          {
            id: 'explicit-chest',
            label: '胸痛',
            vocalization: '胸痛',
            image: '/symbols/arasaac/i_am_pain.png',
            communicationSynonyms: '胸疼,胸口疼'
          }
        ]
      }
    ];

    for (const genericText of ['痛', '疼', '我痛', '这里疼']) {
      const res = matchTextToCommunicationTiles(genericText, legacyPainBoard, {
        intl,
        preSegmented: [genericText]
      });
      expect(res.matches[0].tile).toBeNull();
    }

    const leftHandPain = matchTextToCommunicationTiles(
      '左手疼',
      [
        ...legacyPainBoard,
        {
          id: 'hands',
          tiles: [
            {
              id: 'lh',
              label: '左手',
              image: '/symbols/mulberry/left_hand.svg'
            }
          ]
        }
      ],
      { intl }
    );
    expect(findMatch(leftHandPain, '疼')?.tile).toBeNull();

    const chestRes = matchTextToCommunicationTiles('胸痛', legacyPainBoard, {
      intl,
      preSegmented: ['胸痛']
    });
    expect(chestRes.matches[0].tile?.id).toBe('explicit-chest');

    // Migrated default boards match pain-general.svg and preserve regional pain cards
    expect(
      findMatch(matchTextToCommunicationTiles('左手疼', boards, { intl }), '疼')
        ?.tile?.tile.image
    ).toBe('/symbols/tuyujia/pain-general.svg');
    expect(
      findMatch(matchTextToCommunicationTiles('头痛', boards, { intl }), '头痛')
        ?.tile?.tile.image
    ).toBe('/symbols/mulberry/headache.svg');
    expect(
      findMatch(matchTextToCommunicationTiles('牙痛', boards, { intl }), '牙痛')
        ?.tile?.tile.image
    ).toBe('/symbols/mulberry/toothache.svg');
    expect(
      findMatch(
        matchTextToCommunicationTiles('腰背痛', boards, { intl }),
        '腰背痛'
      )?.tile?.tile.image
    ).toBe('/symbols/tuyujia/back-ache.svg');
  });

  test('blocks legacy 11595/37160 drawings, binds decline.svg and want.svg, and keeps bare 不/想妈妈 boundaries intact', () => {
    const legacyCoreBoard = [
      {
        id: 'legacy-core',
        tiles: [
          {
            id: 'old-dont-want',
            label: '不要',
            image: '/symbols/arasaac/picinterpreter-care/11595.png',
            communicationSynonyms: '不想,不需要,不用',
            pictogramProvider: 'arasaac',
            pictogramOriginalId: '11595'
          },
          {
            id: 'old-want',
            label: '要',
            image: '/symbols/arasaac/picinterpreter-care/37160.png',
            communicationSynonyms: '想,想要,需要',
            pictogramProvider: 'arasaac',
            pictogramOriginalId: '37160'
          }
        ]
      }
    ];

    expect(
      findMatch(
        matchTextToCommunicationTiles('不要出门', legacyCoreBoard, { intl }),
        '不要'
      )?.tile
    ).toBeNull();
    expect(
      findMatch(
        matchTextToCommunicationTiles('我要水', legacyCoreBoard, { intl }),
        '要'
      )?.tile
    ).toBeNull();

    // Default boards bind new transparent vector SVGs cleanly
    const dontGoOut = matchTextToCommunicationTiles('不要出门', boards, {
      intl
    });
    expect(findMatch(dontGoOut, '不要')?.tile?.tile.image).toBe(
      '/symbols/tuyujia/decline.svg'
    );

    const noPain = matchTextToCommunicationTiles('我不痛', boards, { intl });
    expect(findMatch(noPain, '不')?.tile?.tile.image).toBe(
      '/symbols/mulberry/no.svg'
    );
    expect(findMatch(noPain, '痛')?.tile?.tile.image).toBe(
      '/symbols/tuyujia/pain-general.svg'
    );

    const dontSleep = matchTextToCommunicationTiles('我不想睡觉', boards, {
      intl
    });
    expect(findMatch(dontSleep, '不')?.tile?.tile.image).toBe(
      '/symbols/mulberry/no.svg'
    );
    expect(findMatch(dontSleep, '想')?.tile?.tile.image).toBe(
      '/symbols/tuyujia/want.svg'
    );

    for (const desireTerm of ['要', '想', '想要', '需要']) {
      const r = matchTextToCommunicationTiles(`我${desireTerm}喝水`, boards, {
        intl
      });
      expect(findMatch(r, desireTerm)?.tile?.tile.image).toBe(
        '/symbols/tuyujia/want.svg'
      );
    }

    const missMom = matchTextToCommunicationTiles('想妈妈', boards, { intl });
    expect(findMatch(missMom, '想')?.tile).toBeNull();
  });

  test.each([
    ['我后腰痛', '后腰痛'],
    ['我腰痛', '腰痛'],
    ['我后背痛', '后背痛'],
    ['我腰背痛', '腰背痛']
  ])(
    'achieves 100%% 2/2 receiver match on %s with back-ache.svg and zero assistance warning',
    (sentence, painToken) => {
      const runAssertion = () => {
        const state = buildReceiverLoopState(sentence, boards, { intl });
        expect(state.reviewItems.map(item => item.token)).toEqual([
          '我',
          painToken
        ]);
        expect(state.matchRate).toBe(1);
        expect(state.missingTokens).toEqual([]);
        const painItem = state.reviewItems.find(
          item => item.token === painToken
        );
        expect(painItem?.tile?.id).toBe('SJi2N0cT7ctb');
        expect(painItem?.tile?.tile.image).toBe(
          '/symbols/tuyujia/back-ache.svg'
        );
        const assessment = buildReceiverMeaningAssessment(
          sentence,
          state.reviewItems
        );
        expect(assessment.requiresAssistance).toBe(false);
        expect(assessment.unresolvedMeaningItems).toEqual([]);
      };

      runAssertion();
      withoutIntlSegmenter(runAssertion);
    }
  );
});
