import {
  CANTONESE_LOCAL_REPLACEMENTS,
  buildDialectNormalizationRequest,
  buildLocalDialectNormalization,
  hasLocalDialectNormalization,
  normalizeCommunicationDialect,
  normalizeDialectNormalizationResponse,
  normalizeDialectText,
  simplifyTraditionalChineseText,
  stripCantoneseTrailingParticles
} from './dialectNormalization';
import { buildReceiverLoopState } from './receiverPipeline';
import { projectReceiverSource } from './receiverSource';
import defaultBoards from '../../api/boards.json';
import zhCnMessages from '../../translations/zh-CN.json';

const zhIntl = {
  messages: zhCnMessages,
  formatMessage: ({ id }) => zhCnMessages[id] || id
};

describe('dialect normalization contract', () => {
  test('builds a Cantonese request without silently truncating over-80-char text', () => {
    const longSource = `我想饮水${'字'.repeat(90)}唔食药`;
    const request = buildDialectNormalizationRequest({
      text: ` ${longSource}\n`,
      dialect: 'cantonese',
      pictogramVocabulary: [
        '喝水',
        '喝水',
        ...Array.from({ length: 240 }, (_, index) => `词${index}`)
      ]
    });

    expect(request.text).toBe(longSource);
    expect(request.overLimit).toBe(true);
    expect(request.dialect).toBe('cantonese');
    expect(request.pictogramVocabulary[0]).toBe('喝水');
    expect(request.pictogramVocabulary).toHaveLength(200);
  });

  test('offers only high-confidence local lexical replacements', () => {
    expect(
      buildLocalDialectNormalization('我唔舒服。想睇医生。之后食药同饮水')
    ).toEqual(
      expect.objectContaining({
        sourceText: '我唔舒服。想睇医生。之后食药同饮水',
        normalizedText: '我不舒服。想看医生。之后吃药和喝水',
        dialect: 'cantonese',
        provider: 'local-dialect-lexicon',
        sourceStored: false,
        changed: true
      })
    );
    expect(buildLocalDialectNormalization('我想休息')).toEqual(
      expect.objectContaining({ changed: false })
    );
  });

  test('converts common Cantonese care phrases and Traditional characters while preserving negations and Mandarin', () => {
    const cases = [
      ['我唔舒服，想去廁所，陣間想飲水', '我不舒服，想上厕所，一会儿想喝水'],
      ['眼鏡盒唔係眼鏡', '眼镜盒不是眼镜'],
      ['返屋企沖涼瞓覺', '回家洗澡睡觉'],
      ['沖涼同瞓覺', '洗澡和睡觉'],
      ['冲凉同睡觉', '洗澡和睡觉'],
      ['食藥同飲水', '吃药和喝水'],
      ['吃药同喝水', '吃药和喝水'],
      ['我同埋爸爸返屋企', '我和爸爸回家'],
      ['沖涼同埋瞓覺', '洗澡和睡觉'],
      ['我哋聽日去醫院睇醫生', '我们明天去医院看医生'],
      ['佢話肚餓同頸渴，想食飯飲湯', '他说饿同口渴，想吃饭喝汤'],
      ['唔好食藥，我冇肚痛', '不要吃药，我没有肚子疼'],
      ['幫幫手熄燈開窗，細聲啲', '帮帮我关灯开窗，小声点'],
      ['我搵唔到輪椅同紙巾', '我找不到轮椅同纸巾'],
      ['俾杯凍水我，唔使熱水', '给杯冷水我，不用热水']
    ];
    cases.forEach(([source, expected]) => {
      const result = buildLocalDialectNormalization(source, 'cantonese');
      expect(result.normalizedText).toBe(expected);
      expect(result.changed).toBe(true);
      expect(hasLocalDialectNormalization(source, 'cantonese')).toBe(true);
    });

    // Standard Simplified Mandarin must not be falsely modified.
    const unchangedMandarin = [
      '我想休息',
      '我想喝水',
      '眼镜盒不是眼镜',
      '没有关系',
      '联系医院',
      '我明天不想吃药',
      '请把毛巾递给我',
      '同学',
      '同意',
      '同时',
      '我和同学同时同意去医院'
    ];
    unchangedMandarin.forEach(text => {
      const result = buildLocalDialectNormalization(text, 'cantonese');
      expect(result.normalizedText).toBe(text);
      expect(result.changed).toBe(false);
      expect(hasLocalDialectNormalization(text, 'cantonese')).toBe(false);
    });

    expect(simplifyTraditionalChineseText('蘋果、廁所、眼鏡盒、醫院')).toBe(
      '苹果、厕所、眼镜盒、医院'
    );
  });

  test('produces real pictogram sequences end-to-end from Cantonese & Traditional caregiver sentences', () => {
    const sentences = [
      {
        cantonese: '我唔舒服，想飲水',
        expectedTokens: ['我', '不舒服', '想', '喝', '水']
      },
      {
        cantonese: '返屋企食飯',
        expectedTokens: ['回家', '吃饭']
      },
      {
        cantonese: '我想去廁所',
        // The default board deliberately represents this intent with one whole-sentence card.
        expectedTokens: ['我想上厕所'],
        expectedWholePhrase: true
      },
      {
        cantonese: '我要飲熱水，唔要凍水',
        expectedTokens: ['我', '要', '喝', '热水', '不要', '冷水']
      },
      {
        cantonese: '肚痛，想食藥',
        expectedTokens: ['肚子疼', '想', '吃药']
      },
      {
        cantonese: '沖涼同瞓覺',
        expectedTokens: ['洗澡', '和', '睡觉']
      }
    ];

    sentences.forEach(({ cantonese, expectedTokens, expectedWholePhrase }) => {
      const normalized = buildLocalDialectNormalization(cantonese, 'cantonese');
      expect(normalized.changed).toBe(true);

      const loopState = buildReceiverLoopState(
        normalized.normalizedText,
        defaultBoards.advanced,
        { intl: zhIntl }
      );
      const matchedTokens = loopState.reviewItems
        .filter(item => item.tile && !item.tile.textOnly)
        .map(item => item.token);

      if (expectedWholePhrase) {
        expect(matchedTokens).toEqual(expectedTokens);
        const original = buildReceiverLoopState(cantonese, defaultBoards.advanced, { intl: zhIntl });
        const [card] = original.reviewItems;
        expect(original.reviewItems).toHaveLength(1);
        expect(card.token).toBe(cantonese);
        expect(card.sourceSpan).toMatchObject({ start: 0, end: Array.from(cantonese).length });
        expect(card.tile.id).toBe(loopState.reviewItems[0].tile.id);
        expect(card.tile.tile.image).toBe(loopState.reviewItems[0].tile.tile.image);
        expect(card.tile.tile.image).toMatch(/^\/symbols\//u);
        expect(card.matchType).toBe(loopState.reviewItems[0].matchType);
      }

      expectedTokens.forEach(token => {
        expect(matchedTokens).toContain(token);
      });
    });
  });

  test('recall options only add candidates, and cloud rewrites cannot bypass a lock', () => {
    const result = buildLocalDialectNormalization('我想饮水', 'cantonese', {
      public_exact: [{ source: '饮水', text: '喝茶' }]
    });
    expect(result.candidates[0]).toEqual(
      expect.objectContaining({ layer: 'public_exact', text: '喝茶' })
    );
    expect(result.normalizedText).toBe('我想喝水');

    const protectedSource = '唔好，饮水。我食两片药';
    const response = {
      sourceText: protectedSource,
      normalizedText: '喝水，我吃一片药',
      dialect: 'cantonese',
      sourceStored: false
    };
    expect(normalizeDialectNormalizationResponse(response)).toBeNull();
    expect(buildLocalDialectNormalization(protectedSource).normalizedText).toBe(
      '不要，喝水。我食两片药'
    );
  });

  test('rejects responses that lose source identity or privacy guarantees', () => {
    const expected = {
      sourceText: '我想饮水',
      dialect: 'cantonese'
    };
    const valid = {
      sourceText: '我想饮水',
      normalizedText: '我想喝水',
      dialect: 'cantonese',
      provider: 'server-ai',
      sourceStored: false
    };

    expect(normalizeDialectNormalizationResponse(valid, expected)).toEqual(
      expect.objectContaining({ normalizedText: '我想喝水' })
    );
    expect(
      normalizeDialectNormalizationResponse(
        { ...valid, sourceText: '另一句话' },
        expected
      )
    ).toBeNull();
    expect(
      normalizeDialectNormalizationResponse(
        { ...valid, sourceStored: true },
        expected
      )
    ).toBeNull();
    expect(normalizeCommunicationDialect('unknown')).toBeNull();
    expect(normalizeDialectText(' 饮\u0000水\n 食饭 ')).toBe('饮水 食饭');
  });

  test('covers 150-250+ offline Cantonese care entries, strips trailing particles, and strictly protects negations', () => {
    const uniqueKeys = new Set(CANTONESE_LOCAL_REPLACEMENTS.map(([src]) => src));
    expect(uniqueKeys.size).toBeGreaterThanOrEqual(150);

    // Requested household & daily-care mappings
    expect(buildLocalDialectNormalization('而家饮水食药啦', 'cantonese').normalizedText).toBe(
      '现在喝水吃药'
    );
    expect(buildLocalDialectNormalization('返屋企冲凉瞓觉嘅', 'cantonese').normalizedText).toBe(
      '回家洗澡睡觉'
    );
    expect(buildLocalDialectNormalization('攞嗰啲睇下喎', 'cantonese').normalizedText).toBe(
      '拿那些看下'
    );
    expect(buildLocalDialectNormalization('落床行路呀', 'cantonese').normalizedText).toBe(
      '下床走路'
    );
    expect(buildLocalDialectNormalization('肚饿，想食饭啫', 'cantonese').normalizedText).toBe(
      '饿，想吃饭'
    );
    expect(buildLocalDialectNormalization('边度痛咧？', 'cantonese').normalizedText).toBe(
      '哪里痛？'
    );
    expect(buildLocalDialectNormalization('嗰啲咩？', 'cantonese').normalizedText).toBe(
      '那些什么？'
    );

    // Strict negation protection: 唔/冇/咪/唔好/唔想 must NEVER be stripped or dropped
    const negations = [
      ['唔好食药啦', '不要吃药'],
      ['我唔想饮水喎', '我不想喝水'],
      ['冇肚痛嘅', '没有肚子疼'],
      ['咪郁，咪走呀', '别动，别走'],
      ['唔舒服，边度痛？', '不舒服，哪里痛？'],
      ['唔', '不'],
      ['冇', '没有']
    ];
    negations.forEach(([source, expected]) => {
      const result = buildLocalDialectNormalization(source, 'cantonese');
      expect(result.normalizedText).toBe(expected);
    });

    // Mandarin preservation: 咩咩 (sheep sound), 哎呀, 猫咪 must stay untouched
    expect(buildLocalDialectNormalization('哎呀', 'cantonese').normalizedText).toBe('哎呀');
    expect(buildLocalDialectNormalization('猫咪', 'cantonese').normalizedText).toBe('猫咪');
    expect(buildLocalDialectNormalization('小羊咩咩叫', 'cantonese').normalizedText).toBe(
      '小羊咩咩叫'
    );
    expect(stripCantoneseTrailingParticles('唔啦')).toBe('唔');
    expect(stripCantoneseTrailingParticles('冇呀')).toBe('冇');
    expect(stripCantoneseTrailingParticles('咪嘅')).toBe('咪');
  });

  test('matches pure Cantonese sentences directly in offline receiver pipeline', () => {
    const cases = [
      {
        text: '而家饮水食药',
        expectedLookupTokens: ['现在', '喝', '水', '吃药']
      },
      {
        text: '唔舒服边度痛',
        expectedLookupTokens: ['不舒服', '哪里', '痛']
      },
      {
        text: '而家饮水啦',
        expectedLookupTokens: ['现在', '喝', '水'],
        expectNoMissing: true
      }
    ];

    cases.forEach(({ text, expectedLookupTokens, expectNoMissing }) => {
      const state = buildReceiverLoopState(text, defaultBoards.advanced, {
        intl: zhIntl
      });
      const lookupTokens = state.reviewItems.map(
        item => item.lookupToken || item.token
      );
      expectedLookupTokens.forEach(token => {
        expect(lookupTokens).toContain(token);
      });
      const matchedImageItems = state.reviewItems.filter(
        item => item.tile && !item.tile.textOnly && item.tile.tile?.image
      );
      expect(matchedImageItems.length).toBeGreaterThanOrEqual(2);
      if (expectNoMissing) {
        expect(state.missingTokens).toEqual([]);
      }
    });
  });

  test('preserves Mandarin compounds like 想呕吐/遥控器/饮水机 while normalizing Cantonese 想呕/遥控/洗面/暖水', () => {
    const unchangedMandarinCompounds = [
      '我想呕吐',
      '想呕吐',
      '我要遥控器',
      '饮水机',
      '拿洗面奶',
      '拿暖水袋',
      '拿暖水瓶'
    ];
    unchangedMandarinCompounds.forEach(text => {
      const result = buildLocalDialectNormalization(text, 'cantonese');
      expect(result.normalizedText).toBe(text);
      expect(result.changed).toBe(false);
      expect(hasLocalDialectNormalization(text, 'cantonese')).toBe(false);
      expect(projectReceiverSource(text).matchedText).toBe(text);
    });

    const contextualCases = [
      ['我好想呕', '我好恶心'],
      ['想呕', '恶心'],
      ['我好想呕呀', '我好恶心'],
      ['好想嘔', '好恶心'],
      ['我想嘔吐', '我想呕吐'],
      ['我想呕吐，而且好想呕', '我想呕吐，而且好恶心'],
      ['我要遥控', '我要遥控器'],
      ['拿遙控', '拿遥控器'],
      ['我要遙控器', '我要遥控器'],
      ['飲水機', '饮水机'],
      ['我要洗面', '我要洗脸'],
      ['我要暖水', '我要温水']
    ];
    contextualCases.forEach(([source, expected]) => {
      const result = buildLocalDialectNormalization(source, 'cantonese');
      expect(result.normalizedText).toBe(expected);
      expect(result.changed).toBe(true);
    });

    expect(projectReceiverSource('我好想呕').matchedText).toBe('我好恶心');
    expect(projectReceiverSource('我想嘔吐').matchedText).toBe('我想呕吐');
    expect(projectReceiverSource('我要遙控器').matchedText).toBe('我要遥控器');
    expect(projectReceiverSource('我要遥控').matchedText).toBe('我要遥控器');
  });
});
