import {
  buildDialectNormalizationRequest,
  buildLocalDialectNormalization,
  hasLocalDialectNormalization,
  normalizeCommunicationDialect,
  normalizeDialectNormalizationResponse,
  normalizeDialectText,
  simplifyTraditionalChineseText
} from './dialectNormalization';
import { buildReceiverLoopState } from './receiverPipeline';
import defaultBoards from '../../api/boards.json';
import zhCnMessages from '../../translations/zh-CN.json';

const zhIntl = {
  messages: zhCnMessages,
  formatMessage: ({ id }) => zhCnMessages[id] || id
};

describe('dialect normalization contract', () => {
  test('builds a bounded Cantonese request without changing the source', () => {
    const request = buildDialectNormalizationRequest({
      text: ` 我想饮水\n${'字'.repeat(140)} `,
      dialect: 'cantonese',
      pictogramVocabulary: [
        '喝水',
        '喝水',
        ...Array.from({ length: 240 }, (_, index) => `词${index}`)
      ]
    });

    expect(request.text).toHaveLength(120);
    expect(request.dialect).toBe('cantonese');
    expect(request.pictogramVocabulary[0]).toBe('喝水');
    expect(request.pictogramVocabulary).toHaveLength(200);
  });

  test('offers only high-confidence local lexical replacements', () => {
    expect(
      buildLocalDialectNormalization('我唔舒服，想睇医生，之后食药同饮水')
    ).toEqual(
      expect.objectContaining({
        sourceText: '我唔舒服，想睇医生，之后食药同饮水',
        normalizedText: '我不舒服，想看医生，之后吃药和喝水',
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
      ['佢話肚餓同頸渴，想食飯飲湯', '佢说饿同口渴，想吃饭喝汤'],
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
        expectedTokens: ['我', '不舒服', '想', '喝水']
      },
      {
        cantonese: '返屋企食飯',
        expectedTokens: ['回家', '吃饭']
      },
      {
        cantonese: '我想去廁所',
        expectedTokens: ['我', '想', '上厕所']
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

    sentences.forEach(({ cantonese, expectedTokens }) => {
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

      expectedTokens.forEach(token => {
        expect(matchedTokens).toContain(token);
      });
    });
  });

  test.each([
    ['有關係', '有关系'],
    ['聯繫醫院', '联系医院'],
    ['我係家人', '我是家人'],
    ['我系屋企', '我在家'],
    ['我俾蚊咬', '我被蚊子咬'],
    ['佢唔畀我食飯', '佢不让我吃饭'],
    ['畀杯水我', '给杯水我'],
    ['比杯水我', '给杯水我'],
    ['冇嘢食', '没有东西吃'],
    ['冇嘢飲', '没有东西喝'],
    ['我冇嘢', '我没有嘢'],
    ['翻屋企', '回家'],
    ['翻開本書', '翻开本书'],
    ['宜家想飲水', '现在想喝水'],
    ['宜家家居', '宜家家居'],
    ['攞野', '拿东西'],
    ['攞野菜', '拿野菜'],
    ['飲野', '喝东西'],
    ['唔要果個', '不要那个'],
    ['飲多D水', '喝多一点水'],
    ['飲多啲水', '喝多一点水'],
    ['维生素D', '维生素D'],
    ['呢杯比嗰杯熱', '呢杯比嗰杯热']
  ])('normalizes written variants with context for %s', (source, expected) => {
    expect(buildLocalDialectNormalization(source)).toMatchObject({
      sourceText: source,
      normalizedText: expected
    });
  });

  test.each([
    ['要食藥', '要吃药'],
    ['唔使食藥', '不用吃药'],
    ['唔好食藥', '不要吃药'],
    ['唔好走', '不要走'],
    ['你兩個關係咁唔好噉。', '你两个关系咁不好噉。'],
    ['唔...不如去嗰間餐廳吖！', '...不如去嗰间餐厅吖！'],
    ['佢係靚女', '佢是靚女'],
    ['呢部手機係行定水？', '呢部手机行货还是水货？'],
    ['有行版有水版，水就平三嚿。', '有行版有水版，水货就平三嚿。'],
    ['繼續行返原本嗰條路囖。', '继续步行返回原本那条路囖。'],
    ['答得咁行嘅？', '答得这么敷衍嘅？'],
    ['齣麵凍唔凍？', '齣面冷不冷？']
  ])(
    'selects the intended Cantonese meaning without broad replacements for %s',
    (source, expected) => {
      expect(buildLocalDialectNormalization(source)).toMatchObject({
        sourceText: source,
        normalizedText: expected
      });
    }
  );

  test.each([
    ['有關係', '是'],
    ['我俾蚊咬', '给'],
    ['佢唔俾我食飯', '给'],
    ['冇嘢食', '没事']
  ])('does not insert a conflicting picture for %s', (source, forbidden) => {
    const { normalizedText } = buildLocalDialectNormalization(source);
    const state = buildReceiverLoopState(
      normalizedText,
      defaultBoards.advanced,
      { intl: zhIntl }
    );
    const pictured = state.reviewItems.filter(
      item => item.tile && !item.tile.textOnly
    );
    expect(pictured.map(item => item.token)).not.toContain(forbidden);
  });

  test.each([
    ['返屋企', '翻屋企', '回家'],
    ['而家想飲水', '宜家想飲水', '现在'],
    ['而家想飲水', '依家想飲水', '现在']
  ])(
    'connects %s and %s to the same reviewed pictures',
    (left, right, term) => {
      const pictures = source => {
        const { normalizedText } = buildLocalDialectNormalization(source);
        const state = buildReceiverLoopState(
          normalizedText,
          defaultBoards.advanced,
          { intl: zhIntl }
        );
        return state.reviewItems
          .filter(item => item.tile && !item.tile.textOnly)
          .map(item => [item.token, item.tile.id]);
      };
      expect(pictures(left)).toContainEqual([term, expect.any(String)]);
      expect(pictures(left)).toEqual(pictures(right));
    }
  );

  test.each([
    '沖涼同瞓覺',
    '冲凉同瞓觉',
    '冲凉同训觉',
    '沖涼同訓覺',
    '冲涼同訓觉',
    '沖凉同训覺'
  ])(
    'matches the same picture identities for written Cantonese input %s',
    source => {
      const normalized = buildLocalDialectNormalization(source, 'cantonese', {
        preserveSource: true
      });
      expect(normalized.sourceText).toBe(source);
      expect(normalized.normalizedText).toBe('洗澡和睡觉');
      const options = { intl: zhIntl };
      const state = buildReceiverLoopState(
        normalized.normalizedText,
        defaultBoards.advanced,
        options
      );
      const canonical = buildReceiverLoopState(
        '洗澡和睡觉',
        defaultBoards.advanced,
        options
      );
      expect(state.reviewItems.map(item => item.tile?.id)).toEqual(
        canonical.reviewItems.map(item => item.tile?.id)
      );
      expect(
        state.reviewItems.find(item => item.token === '睡觉').tile?.id
      ).toBeTruthy();
    }
  );

  test('keeps written negation and names and leaves unrelated words containing 训 alone', () => {
    expect(buildLocalDialectNormalization('我唔想训觉').normalizedText).toBe(
      '我不想睡觉'
    );
    expect(buildLocalDialectNormalization('训练后听教练训话').changed).toBe(
      false
    );
    expect(buildLocalDialectNormalization('我参加集训觉得很累').changed).toBe(
      false
    );
    expect(buildLocalDialectNormalization('培训觉察能力').changed).toBe(false);
    expect(buildLocalDialectNormalization('我训覺啦').normalizedText).toBe(
      '我睡觉啦'
    );
    expect(
      buildLocalDialectNormalization('陳訓覺想训觉', 'cantonese', {
        protectedTerms: ['陳訓覺'],
        preserveSource: true
      }).normalizedText
    ).toBe('陳訓覺想睡觉');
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
});
