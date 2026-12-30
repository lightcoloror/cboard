import {
  EXPRESSION_PIPELINE_CONTRACT_VERSION,
  buildExpressionHistoryEntry,
  buildExpressionConfirmationSnapshot,
  buildExpressionNegationReview,
  buildExpressionLoopState,
  buildPartnerExpressionLoopState,
  buildExpressionLoopStateFromSavedPhrase,
  buildExpressionOutputSignature,
  buildExpressionSavedPhraseEntry,
  createExpressionPipelineInput,
  evaluateClarificationHighlightSignal,
  getSelectedExpressionSentence,
  moveExpressionOutputItem,
  persistExpressionHistoryEntry,
  removeExpressionOutputItem,
  runExpressionPipeline,
  selectExpressionCandidate
} from './expressionPipeline';

function createOutput() {
  return [
    { id: 'want', label: '想', image: '/want.png' },
    { id: 'water', label: '水', image: '/water.png' }
  ];
}

describe('expressionPipeline', () => {
  test('offers both readings for a matching latest received negation question', () => {
    const output = ['我', '喝', '水'].map((label, id) => ({ label, id }));
    const receive = { direction: 'receive', text: '你刚摇头说不喝水，是吗？' };
    const result = buildExpressionNegationReview(output, { turns: [receive] });
    expect(result).toMatchObject({
      outputSnapshot: output,
      candidateSentences: ['我喝水。', '我不喝水。'],
      needsPartnerChoice: true,
      partnerSelected: false
    });
    expect(selectExpressionCandidate(result, 1)).toMatchObject({
      selectedIndex: 1,
      partnerSelected: true
    });
    expect(
      buildExpressionNegationReview(output, {
        turns: [receive, { direction: 'express', text: '我喝水。' }]
      })
    ).toBeNull();
    expect(
      buildExpressionNegationReview([...output, { label: '牛奶' }], {
        turns: [receive]
      })
    ).toBeNull();
  });

  test.each([
    '你刚说不想吃饭，对吗？',
    '家属觉得你刚说不喝水，是吗？',
    '你想喝水吗？',
    '你刚说不要不要喝水，是吗？'
  ])('leaves the existing words alone for %s', text => {
    const output = ['我', '喝', '水'].map(label => ({ label }));
    expect(
      buildExpressionNegationReview(output, {
        turns: [{ direction: 'receive', text }]
      })
    ).toBeNull();
  });

  test.each([
    [['我', '茶'], ['我想喝茶。', '请把茶递给我。']],
    [['我', '要', '面包'], ['我想吃面包。', '我想要面包。']],
    [['我', '不', '药片'], ['我不想吃药片。', '那不是我的药片。']],
    [['爸爸', '奶奶', '书'], ['爸爸把书递给奶奶。', '奶奶把书递给爸爸。']]
  ])(
    'presents distinct possible readings of %j for explicit partner selection',
    (labels, sentences) => {
      const state = buildPartnerExpressionLoopState(
        labels.map(label => ({ label }))
      );
      expect(state.candidateSentences).toEqual(sentences);
      expect(state.partnerSelected).toBe(false);
      expect(selectExpressionCandidate(state, 1)).toMatchObject({
        selectedIndex: 1,
        partnerSelected: true
      });
    }
  );

  test('keeps an explicit refusal literal and exposes an incomplete desire for review', () => {
    const from = labels =>
      buildPartnerExpressionLoopState(labels.map(label => ({ label })));
    expect(from(['我', '不', '喝', '茶']).candidateSentences).toEqual([
      '我不喝茶。'
    ]);
    const refusal = from(['我', '不要', '牛奶']);
    expect(refusal.candidateSentences).toEqual(['我不要牛奶。']);
    expect(selectExpressionCandidate(refusal, 0).selectedIndex).toBe(0);
    expect(from(['我', '想'])).toMatchObject({
      candidateSentences: ['我想。'],
      needsPartnerChoice: true,
      partnerSelected: false
    });
  });

  test('builds candidates from an immutable output snapshot', () => {
    const output = createOutput();
    const state = buildExpressionLoopState(output, 3);

    output[0].label = '已改变';

    expect(state.outputSnapshot.map(item => item.label)).toEqual(['想', '水']);
    expect(state.candidateSentences).toEqual([
      '想水。',
      '我的意思是：想水。',
      '我想表达的是：想水。'
    ]);
    expect(state.outputSignature).toBe(
      buildExpressionOutputSignature([
        { id: 'want', label: '想' },
        { id: 'water', label: '水' }
      ])
    );
    expect(state.contractVersion).toBe(EXPRESSION_PIPELINE_CONTRACT_VERSION);
  });

  test('does not create a placeholder candidate for an empty output', () => {
    expect(buildExpressionLoopState([])).toEqual({
      contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
      outputSignature: '[]',
      outputSnapshot: [],
      candidateSentences: [],
      selectedIndex: null
    });
  });

  test('removes and moves selected images without mutating the source', () => {
    const output = [
      ...createOutput(),
      { id: 'rest', label: '休息', image: '/rest.png' }
    ];
    const moved = moveExpressionOutputItem(output, 2, -1);
    const removed = removeExpressionOutputItem(moved, 0);

    expect(output.map(item => item.id)).toEqual(['want', 'water', 'rest']);
    expect(moved.map(item => item.id)).toEqual(['want', 'rest', 'water']);
    expect(removed.map(item => item.id)).toEqual(['rest', 'water']);
    expect(moveExpressionOutputItem(output, 0, -1)).toBe(output);
    expect(removeExpressionOutputItem(output, 99)).toBe(output);
  });

  test('uses the selected candidate for saved phrases and confirmed history', () => {
    const state = selectExpressionCandidate(
      buildExpressionLoopState(createOutput()),
      2
    );

    expect(getSelectedExpressionSentence(state)).toBe('我想表达的是：想水。');
    expect(buildExpressionSavedPhraseEntry(state)).toEqual({
      contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
      sentence: '我想表达的是：想水。',
      output: [
        { id: 'want', label: '想', image: '/want.png' },
        { id: 'water', label: '水', image: '/water.png' }
      ]
    });
    expect(buildExpressionHistoryEntry(state)).toEqual({
      contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
      direction: 'express',
      sentence: '我想表达的是：想水。',
      labels: ['想', '水'],
      output: [
        { id: 'want', label: '想', image: '/want.png' },
        { id: 'water', label: '水', image: '/water.png' }
      ],
      candidateSentences: state.candidateSentences,
      candidates: state.candidateSentences.map(sentence => ({
        sentence,
        feedback: null
      }))
    });
  });

  test('presents a saved custom sentence first and waits for selection', () => {
    const state = buildExpressionLoopStateFromSavedPhrase({
      contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
      sentence: '请帮我喝一点水。',
      output: createOutput()
    });

    expect(state.candidateSentences[0]).toBe('请帮我喝一点水。');
    expect(state.candidateSentences).toContain('想水。');
    expect(getSelectedExpressionSentence(state)).toBe('');
    expect(
      getSelectedExpressionSentence(selectExpressionCandidate(state, 0))
    ).toBe('请帮我喝一点水。');
  });

  test('normalizes an invalid candidate count while restoring a saved phrase', () => {
    const state = buildExpressionLoopStateFromSavedPhrase(
      {
        sentence: '请帮我喝一点水。',
        output: createOutput()
      },
      0
    );

    expect(state.candidateSentences[0]).toBe('请帮我喝一点水。');
    expect(state.candidateSentences).toHaveLength(3);
  });

  test('leaves an invalid selection unset', () => {
    const state = selectExpressionCandidate(
      buildExpressionLoopState(createOutput()),
      99
    );

    expect(state.selectedIndex).toBeNull();
    expect(getSelectedExpressionSentence(state)).toBe('');
  });

  test('exposes a versioned input contract for cross-platform callers', () => {
    const input = createExpressionPipelineInput(createOutput(), 3);
    const state = runExpressionPipeline(input);

    expect(input).toEqual(
      expect.objectContaining({
        contractVersion: EXPRESSION_PIPELINE_CONTRACT_VERSION,
        candidateCount: 3
      })
    );
    expect(state.candidateSentences).toHaveLength(3);
    expect(() =>
      runExpressionPipeline({ contractVersion: 2, output: createOutput() })
    ).toThrow('Unsupported expression pipeline version');
  });

  test('only reports expression history confirmation after persistence succeeds', () => {
    const entry = buildExpressionHistoryEntry(
      selectExpressionCandidate(buildExpressionLoopState(createOutput()), 0)
    );
    const persist = jest.fn(value => ({ ...value, id: 'history-1' }));

    expect(persistExpressionHistoryEntry(entry, persist)).toEqual(
      expect.objectContaining({ id: 'history-1' })
    );
    expect(persistExpressionHistoryEntry(entry, () => null)).toBeNull();
    expect(
      persistExpressionHistoryEntry(entry, () => {
        throw new Error('quota exceeded');
      })
    ).toBeNull();
    expect(entry).not.toHaveProperty('id');
  });
});

test('the stored sentence cannot override the source picture labels for confirmation', () => {
  const state = buildExpressionLoopStateFromSavedPhrase({
    sentence: '不要喝水',
    output: [{ id: 'water', label: '喝水' }]
  });
  expect(
    buildExpressionConfirmationSnapshot(state).candidates[0].presentedFields
  ).toEqual([]);
  expect(
    buildExpressionConfirmationSnapshot({ ...state, outputSnapshot: [] })
      .candidates[0].presentedFields
  ).toEqual(['negation', 'medication', 'quantity']);
});

test('offers distinct phone actions without selecting or replacing the original pictures', () => {
  const output = [
    { id: 'me', label: '我', image: '/symbols/me.svg' },
    { id: 'phone', label: '手机', image: '/symbols/phone.svg' }
  ];
  for (const localOnly of [false, true]) {
    const state = buildPartnerExpressionLoopState(output, { localOnly });
    expect(state.outputSnapshot).toEqual(output);
    expect(state).toMatchObject({
      selectedIndex: null,
      partnerSelected: false,
      needsPartnerChoice: true
    });
    expect(state.candidateSentences).toEqual(['我拿手机。', '我打电话。']);
    const [hold, call] = state.candidateSentences.map(
      sentence => state.reviewedOutputsBySentence[sentence]
    );
    expect(hold[1].image).not.toBe(call[1].image);
    for (const [person, , phone] of [hold, call])
      expect([person, phone]).toEqual(output);
  }
  expect(
    buildPartnerExpressionLoopState([{ ...output[0], label: '你' }, output[1]])
      .candidateSentences
  ).not.toContain('我打电话。');
});

describe('evaluateClarificationHighlightSignal', () => {
  const toCards = labels =>
    labels.map((label, idx) => ({
      id: `c-${idx}`,
      label,
      image: `/symbols/c-${idx}.svg`
    }));

  test.each([
    [['我', '米饭']],
    [['我', '水']],
    [['我', '眼镜']],
    [['我', '手机']]
  ])('highlights verbless subject-object pair %j', labels => {
    const signal = evaluateClarificationHighlightSignal(toCards(labels));
    expect(signal).toEqual({
      shouldHighlight: true,
      reason: 'verbless-pair',
      hintText: '只有人物和物品，建议点「一起澄清」确认动作'
    });
  });

  test('highlights polarity conflicts (dropped negation in candidate, sandwiched negation, bare negation + noun)', () => {
    expect(
      evaluateClarificationHighlightSignal(toCards(['我', '不要', '冷水']), [
        '我要冷水。'
      ])
    ).toEqual({
      shouldHighlight: true,
      reason: 'polarity-conflict',
      hintText: '图卡含否定，建议先一起澄清核对意思'
    });

    expect(
      evaluateClarificationHighlightSignal(
        toCards(['我', '米饭', '不', '吃饭'])
      )
    ).toMatchObject({
      shouldHighlight: true,
      reason: 'polarity-conflict'
    });

    expect(
      evaluateClarificationHighlightSignal(toCards(['我', '不', '药']))
    ).toMatchObject({
      shouldHighlight: true,
      reason: 'polarity-conflict'
    });
  });

  test.each([
    [['请叫医生'], []],
    [['水'], []],
    [['我', '痛'], ['我痛。']],
    [['我', '不要', '吃药'], ['我不要吃药。']],
    [['不要', '出门'], ['不要出门。']],
    [['我', '不', '痛'], ['我不痛。']],
    [['我', '无花果', '不要'], ['我不要无花果。']],
    [['我', '不要', '无花果'], ['我不要无花果。']],
    [['我', '要', '无花果'], ['我要无花果。']],
    [['我', '要', '别针'], ['我要别针。']],
    [['我', '要', '无糖茶'], ['我要无糖茶。']],
    [['我', '要', '猫咪'], ['我要猫咪。']],
    [['我', '要', '尿不湿'], ['我要尿不湿。']],
    [['我', '没问题'], ['我没问题。']],
    [['谢谢', '不客气'], ['谢谢，不客气。']],
    [['妈妈', '不要', '吃药'], ['妈妈不要吃药。']],
    [['我', '没有', '水'], ['我没有水。']],
    [['我', '不', '想', '吃药'], ['我不想吃药。']],
    [['我', '找', '不', '眼镜'], ['我找不到眼镜。']],
    [['我', '找不到', '眼镜'], ['我找不到眼镜。']],
    [['我', '听', '不', '清'], ['我听不清。']],
    [['我', '睡', '不', '着'], ['我睡不着。']],
    [['大声喊叫', '医生'], ['请叫医生。']],
    [['呼喊', '医生'], ['叫医生。']],
    [['水', '洒了'], ['水洒了。']]
  ])('remains silent on clear expression %j', (labels, candidates) => {
    expect(
      evaluateClarificationHighlightSignal(toCards(labels), candidates)
    ).toEqual({
      shouldHighlight: false,
      reason: null,
      hintText: ''
    });
  });

  test('detects homograph and custom non-negation object polarity-bypass candidates without misclassifying verbless homograph nouns', () => {
    expect(
      evaluateClarificationHighlightSignal(toCards(['我', '无花果']))
    ).toEqual({
      shouldHighlight: true,
      reason: 'verbless-pair',
      hintText: '只有人物和物品，建议点「一起澄清」确认动作'
    });

    expect(
      evaluateClarificationHighlightSignal(toCards(['我', '不要', '无花果']), [
        '我要无花果。'
      ])
    ).toEqual({
      shouldHighlight: true,
      reason: 'polarity-conflict',
      hintText: '图卡含否定，建议先一起澄清核对意思'
    });

    expect(
      evaluateClarificationHighlightSignal(toCards(['我', '不要', '无名果']), [
        '无名果很好吃。'
      ])
    ).toEqual({
      shouldHighlight: true,
      reason: 'polarity-conflict',
      hintText: '图卡含否定，建议先一起澄清核对意思'
    });
  });
});
