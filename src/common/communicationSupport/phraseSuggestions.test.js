import {
  generateCommunicationCandidateSentences,
  preservesExpressionMeaning,
  filterFaithfulExpressionCandidates,
  buildExpressionClarificationChoices
} from './phraseSuggestions';
import {
  buildExpressionConfirmationSnapshot,
  buildExpressionLoopState,
  buildPartnerExpressionLoopState
} from './expressionPipeline';

test.each([
  [['我', '要', '我想上厕所'], '我要上厕所。'],
  [['我', '我想上厕所'], '我想上厕所。'],
  [['我', '我要喝水'], '我要喝水。'],
  [['我', '现在', '要', '我想上厕所'], '我现在要上厕所。'],
  [['我', '不要', '牛奶'], '我不要牛奶。'],
  [['我', '不要', '我想上厕所'], '我不要我想上厕所。'],
  [['你', '要', '我想上厕所'], '你要我想上厕所。'],
  [['他', '外面'], '他在外面。'],
  [['医生', '哪里'], '医生在哪里？'],
  [['医生', '在', '外面'], '医生在外面。']
])(
  'renders the selected short phrase without changing the cards: %j',
  (labels, sentence) => {
    const output = labels.map(label => ({ label }));
    expect(buildPartnerExpressionLoopState(output)).toMatchObject({
      candidateSentences: [sentence],
      outputSnapshot: output
    });
  }
);

test.each([['您的'], ['我们的'], ['妈妈', '的']])(
  'keeps an isolated possessive as original words pending clarification: %j',
  (...labels) => {
    const output = labels.map(label => ({ label }));
    expect(
      buildPartnerExpressionLoopState(output, { localOnly: true })
    ).toMatchObject({
      outputSnapshot: output,
      candidateSentences: [labels.join('') + '。'],
      needsPartnerChoice: true,
      partnerSelected: false
    });
  }
);

test.each([['您的', '耳机'], ['这个', '是', '您的']])(
  'keeps a grounded possessive expression available: %j',
  (...labels) => {
    const result = buildPartnerExpressionLoopState(
      labels.map(label => ({ label })),
      { localOnly: true }
    );
    expect(result.candidateSentences).toEqual([labels.join('') + '。']);
    expect(result.needsPartnerChoice).toBeUndefined();
  }
);

test.each([
  [['我们', '聊天', '十分钟'], '我们聊十分钟。'],
  [['我们', '想', '聊天'], '我们想聊天。']
])(
  'renders an action followed by a duration without changing the selected cards',
  (labels, sentence) => {
    const output = labels.map(label => ({ label }));
    expect(buildPartnerExpressionLoopState(output)).toMatchObject({
      candidateSentences: [sentence],
      outputSnapshot: output
    });
  }
);

test.each([
  [['请', '帮忙', '他', '打开', '窗户'], '请帮他打开窗户。'],
  [['请帮忙', '阿宁', '翻身'], '请帮阿宁翻身。'],
  [['帮忙', '妈妈', '找', '钥匙'], '帮妈妈找钥匙。']
])(
  'renders the help verb with its recipient and leaves the selected cards intact',
  (labels, expected) => {
    const output = labels.map(label => ({
      label,
      ...(label === '阿宁' ? { personId: 'registered-person' } : {})
    }));
    const result = buildPartnerExpressionLoopState(output);
    expect(result.candidateSentences).toEqual([expected]);
    expect(result.outputSnapshot).toEqual(output);
  }
);

test.each([
  ['请', '帮忙'],
  ['请', '帮忙', '我', '的', '妈妈'],
  ['请', '帮忙', '我', '的', '女儿', '打开', '窗户'],
  ['请', '帮忙', '他', '不', '去'],
  ['请', '帮忙', '他', '窗户']
])(
  'leaves the original wording when the action or recipient boundary is unclear',
  (...labels) => {
    const result = buildPartnerExpressionLoopState(
      labels.map(label => ({ label }))
    );
    expect(result.candidateSentences).toEqual([labels.join('') + '。']);
  }
);

describe('three local expression choices', () => {
  test.each([
    ['我', '想', '喝水'],
    ['我', '今晚', '不', '回家', '吃饭'],
    ['她', '没有', '吃药'],
    ['你', '喝', '两杯', '水'],
    ['请帮忙']
  ])(
    'retains the selected meaning in three distinct choices: %j',
    (...labels) => {
      const candidates = generateCommunicationCandidateSentences(labels);
      expect(candidates).toHaveLength(3);
      expect(new Set(candidates).size).toBe(3);
      candidates.forEach(sentence =>
        expect(sentence).toContain(labels.join(''))
      );
      expect(
        buildExpressionLoopState(labels.map(label => ({ label })))
          .candidateSentences
      ).toEqual(candidates);
    }
  );
});

describe('expression meaning guard', () => {
  test.each([
    [['我', '痛'], '我好痛。'],
    [['我', '痛'], '我现在很痛。'],
    [['我', '有点', '痛'], '我痛。'],
    [['我', '不', '吃药'], '我吃药。'],
    [['我', '不是', '不', '想', '吃饭'], '我不想吃饭。'],
    [['我', '今晚', '不', '回家', '吃饭'], '我不回家吃饭。'],
    [['请', '给', '我', '两杯', '水'], '请给我一杯水。'],
    [['请', '给', '我', '两杯', '水'], '请给我水。'],
    [['⟦P1⟧', '叫', '⟦P2⟧'], '⟦P2⟧叫⟦P1⟧。'],
    [['⟦P1⟧', '叫', '⟦P2⟧', '找', '⟦P1⟧'], '⟦P1⟧叫⟦P2⟧找他。'],
    [['喝水'], '我想要喝水。'],
    [['我', '痛'], '我痛，好吗？'],
    [['我', '不', '回家', '吃饭'], '我回家不吃饭。'],
    [['我', '痛'], '我痛，因为摔倒了。'],
    [['我', '痛'], '我的意思是：我现在很痛。'],
    [['明早', '七点半', '吃饭'], '明早七点吃饭。'],
    [['没有', '发烧'], '有发烧。'],
    [['你', '回家', '吗'], '你回家。'],
    [['热一下', '水'], '水太热。'],
    [['饭后', '吃药'], '饭前吃药。']
  ])(
    'rejects unsupported additions, omissions or reordered roles: %j / %s',
    (labels, candidate) => {
      expect(preservesExpressionMeaning(labels, candidate)).toBe(false);
    }
  );

  test.each([
    ['我', '痛'],
    ['我', '不', '吃药'],
    ['我', '不是', '不', '想', '吃饭'],
    ['明早', '七点半', '吃饭'],
    ['请帮忙'],
    ['水'],
    ['你', '回家', '吗？'],
    ['⟦P1⟧', '叫', '⟦P2⟧', '找', '⟦P1⟧'],
    ['喝水', '喝水']
  ])('keeps three local options without adding facts: %j', (...labels) => {
    const result = generateCommunicationCandidateSentences(labels);
    expect(result).toHaveLength(3);
    result.forEach(sentence =>
      expect(preservesExpressionMeaning(labels, sentence)).toBe(true)
    );
    expect(result.some(sentence => sentence.includes('好吗'))).toBe(false);
  });

  test('filters before deduplication without hiding bad alternatives behind a valid one', () => {
    expect(
      filterFaithfulExpressionCandidates(
        ['我', '痛'],
        [
          '我好痛。',
          '我痛。',
          '我痛',
          '我的意思是：我痛。',
          null,
          { sentence: '我痛' }
        ]
      )
    ).toEqual(['我痛。', '我的意思是：我痛。']);
  });

  test('builds clarification choices for negation-medicine and directional transfer', () => {
    expect(buildExpressionClarificationChoices(['我', '不', '药'])).toEqual([
      '我不想吃药。',
      '那不是我的药。'
    ]);
    expect(buildExpressionClarificationChoices(['我', '妈妈', '水杯'])).toEqual(
      ['我把水杯递给妈妈。', '妈妈把水杯递给我。']
    );
    expect(buildExpressionClarificationChoices(['妈妈', '给', '苹果'])).toEqual(
      ['妈妈给我苹果。', '我给妈妈苹果。']
    );
    expect(buildExpressionClarificationChoices(['我', '给', '苹果'])).toEqual(
      []
    );
    expect(
      buildExpressionClarificationChoices(['妈妈', '给', '我', '苹果'])
    ).toEqual([]);
    expect(buildExpressionClarificationChoices(['妈妈', '给', '爸爸'])).toEqual(
      []
    );
  });
});

test('joins complete action cards in their original order', () => {
  const output = ['骑自行车', '去洗澡', '喝牛奶'].map(label => ({ label }));
  const result = buildPartnerExpressionLoopState(output, { localOnly: true });
  expect(result.outputSnapshot).toEqual(output);
  expect(result.candidateSentences).toEqual(['骑自行车，再去洗澡，再喝牛奶。']);
  expect(result.needsPartnerChoice).toBeUndefined();
  const snapshot = buildExpressionConfirmationSnapshot(result);
  expect(snapshot.candidates[0].presentedFields).toEqual(
    snapshot.requiredFields
  );
});

test('keeps the stop and finish readings pending with their original cards', () => {
  const labels = ['停止', '骑自行车', '去洗澡', '喝牛奶'];
  const output = labels.map(label => ({ label }));
  const result = buildPartnerExpressionLoopState(output, { localOnly: true });
  expect(result).toMatchObject({
    outputSnapshot: output,
    needsPartnerChoice: true,
    partnerSelected: false,
    originalSentence: '停止、骑自行车、去洗澡、喝牛奶。',
    candidateSentences: [
      '停止、骑自行车、去洗澡、喝牛奶。',
      '现在停止骑自行车，再去洗澡，再喝牛奶。',
      '先骑完自行车，再去洗澡，再喝牛奶。'
    ]
  });
  expect(buildExpressionClarificationChoices(labels)).toEqual([]);
  const snapshot = buildExpressionConfirmationSnapshot(result);
  expect(
    snapshot.candidates.map(candidate => candidate.presentedFields)
  ).toEqual([[], snapshot.requiredFields, snapshot.requiredFields]);
});
