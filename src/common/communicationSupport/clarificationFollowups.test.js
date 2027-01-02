import boardsData from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import { createBoardDTO } from './dto';
import {
  resolveCommunicationBoardName,
  resolveCommunicationTileLabel
} from './resolvers';
import {
  EXPRESSION_CLARIFICATION_FOLLOWUP,
  buildClarificationFollowupState,
  extractClarificationReplyChoices,
  getClarificationQuestionExamples,
  getClarificationSupplementTiles,
  resolveFollowupReviewedOutput,
  resolveSupplementedExpressionChoices
} from './clarificationFollowups';
import { buildPartnerExpressionLoopState } from './expressionPipeline';
import { buildPersonalPictogramTileDTO } from './pictogramMetadataSuggestion';
import {
  applyCommunicationAiResegmentation,
  buildCommunicationAiResegmentRequest
} from './communicationAi';
import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState
} from './receiverPipeline';

const intl = {
  messages,
  formatMessage: ({ id }) => messages[id] || id
};

const advancedBoards = boardsData.advanced;
const runtimeDtoBoards = advancedBoards.map(board =>
  createBoardDTO(board, {
    resolveName: source => resolveCommunicationBoardName(source, intl),
    resolveTileLabel: source => resolveCommunicationTileLabel(source, intl)
  })
);

function makeOutput(labels) {
  return labels.map((label, index) => ({
    id: `tile-${index}-${label}`,
    label,
    image: `/symbols/synthetic/${index}.png`
  }));
}

describe('clarificationFollowups', () => {
  test('Scene 03: builds picture-verified spill followup from runtime DTO boards without looping', () => {
    const original = makeOutput(['我', '水']);
    const followup = buildClarificationFollowupState(original, runtimeDtoBoards, {
      rejectedSentences: ['我想喝水。', '请把水递给我。']
    });

    expect(followup).not.toBeNull();
    expect(followup.candidateProvider).toBe(EXPRESSION_CLARIFICATION_FOLLOWUP);
    expect(followup.needsPartnerChoice).toBe(true);
    expect(followup.partnerSelected).toBe(false);
    expect(followup.candidateSentences).toEqual([
      '水洒了。',
      '我要冷水。',
      '我不想喝水。'
    ]);

    const spillOutput = followup.reviewedOutputsBySentence['水洒了。'];
    const coldWaterOutput = followup.reviewedOutputsBySentence['我要冷水。'];
    const rejectOutput = followup.reviewedOutputsBySentence['我不想喝水。'];
    expect(spillOutput.map(item => item.label)).toEqual(['水', '洒了']);
    expect(spillOutput.map(item => item.image)).toEqual([
      expect.stringContaining('water.svg'),
      expect.stringContaining('spill_,_to.svg')
    ]);
    expect(coldWaterOutput.map(item => item.label)).toEqual(['我', '要', '冷水']);
    expect(coldWaterOutput.map(item => item.image)).toEqual([
      expect.any(String),
      expect.any(String),
      expect.stringContaining('/symbols/tuyujia/cold-water.svg')
    ]);
    expect(rejectOutput.map(item => item.label)).toEqual(['我', '不', '想', '喝', '水']);
    expect(rejectOutput.some(item => /no\.svg$/.test(item.image))).toBe(true);

    // Second rejection must return null instead of looping.
    const secondReject = buildClarificationFollowupState(original, runtimeDtoBoards, {
      rejectedSentences: ['我想喝水。', '请把水递给我。', '水洒了。', '我要冷水。', '我不想喝水。']
    });
    expect(secondReject).toBeNull();

    // Draft reload fallback without reviewedOutputsBySentence still resolves via boards.
    const reloaded = resolveFollowupReviewedOutput('水洒了。', runtimeDtoBoards);
    expect(reloaded.map(item => item.label)).toEqual(['水', '洒了']);
  });

  test('Scene 03 & 06: safely drops unpictured followup options if spill/cold-water assets are removed', () => {
    const withoutWaterExtensions = runtimeDtoBoards.map(board => ({
      ...board,
      tiles: board.tiles.filter(
        tile =>
          tile.id !== 'tuyujia-builtin-spill' &&
          tile.id !== 'tuyujia-builtin-cold-water'
      )
    }));
    const followup = buildClarificationFollowupState(
      makeOutput(['我', '水']),
      withoutWaterExtensions,
      { rejectedSentences: ['我想喝水。', '请把水递给我。'] }
    );
    expect(followup).toBeNull();
  });

  test('Scene 03 & 06: resolves supplemented spill, cold/hot water, and negation tiles', () => {
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水']))).toBeNull();
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水', '洒了']))).toEqual({
      localSentence: '水洒了。',
      candidates: ['水洒了。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['水', '洒了']))).toEqual({
      localSentence: '水洒了。',
      candidates: ['水洒了。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水', '冷水']))).toEqual({
      localSentence: '我要冷水。',
      candidates: ['我要冷水。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水', '冰水']))).toEqual({
      localSentence: '我要冰水。',
      candidates: ['我要冰水。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水', '热水']))).toEqual({
      localSentence: '我要热水。',
      candidates: ['我要热水。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '水', '不', '喝']))).toEqual({
      localSentence: '我不想喝水。',
      candidates: ['我不想喝水。'],
      needsPartnerChoice: false
    });

    const supplements = getClarificationSupplementTiles(makeOutput(['我', '水']), runtimeDtoBoards);
    expect(supplements.map(s => s.label)).toEqual(['洒了', '冷水', '冰水', '热水', '倒水', '不想喝']);
    expect(supplements.find(s => s.label === '冷水')?.pictures[0].image).toContain('/symbols/tuyujia/cold-water.svg');
    expect(supplements.find(s => s.label === '冰水')?.pictures[0].image).toBe('/symbols/tuyujia/ice-water.svg');
    expect(supplements.find(s => s.label === '热水')?.pictures[0].image).toContain('hot_drink_2.svg');

    const partnerState = buildPartnerExpressionLoopState(makeOutput(['我', '水', '洒了']));
    expect(partnerState.candidateSentences).toEqual(['水洒了。']);
    expect(partnerState.needsPartnerChoice).toBeUndefined();
  });

  test('Scene 09: builds action-linked meal negation followup and side-by-side supplement', () => {
    const original = makeOutput(['我', '米饭']);
    const followup = buildClarificationFollowupState(original, runtimeDtoBoards, {
      rejectedSentences: ['我想吃米饭。', '我想要米饭。']
    });

    expect(followup).not.toBeNull();
    expect(followup.candidateProvider).toBe(EXPRESSION_CLARIFICATION_FOLLOWUP);
    expect(followup.candidateSentences).toEqual(['我不想吃饭。', '请把米饭递给我。']);

    const denyMeal = followup.reviewedOutputsBySentence['我不想吃饭。'];
    expect(denyMeal.map(item => item.label)).toEqual(['我', '不', '想', '吃饭']);
    expect(denyMeal.map(item => item.image)).toEqual([
      expect.any(String),
      expect.stringContaining('no.svg'),
      expect.any(String),
      expect.stringContaining('38057.png')
    ]);

    const supplements = getClarificationSupplementTiles(original, runtimeDtoBoards);
    const noEatMeal = supplements.find(item => item.id === 'supplement-no-eat-meal');
    expect(noEatMeal).toBeTruthy();
    expect(noEatMeal.pictures.map(p => p.token)).toEqual(['不', '吃饭']);
    expect(noEatMeal.pictures[1].image).toContain('38057.png');
    expect(noEatMeal.appendTiles.map(t => t.label)).toEqual(['不', '吃饭']);

    // Supplemented 我 + 米饭 + 不 + 吃饭 resolves directly to 我不想吃饭。
    expect(
      resolveSupplementedExpressionChoices(makeOutput(['我', '米饭', '不', '吃饭']))
    ).toEqual({
      localSentence: '我不想吃饭。',
      candidates: ['我不想吃饭。'],
      needsPartnerChoice: false
    });
  });

  test('extractClarificationReplyChoices supports pictured questions and blocks unpictured words', () => {
    const waterOutput = makeOutput(['我', '水']);
    const riceOutput = makeOutput(['我', '米饭']);
    const examplesWater = getClarificationQuestionExamples(waterOutput);
    expect(examplesWater).toEqual(['水洒了，还是不想喝水？', '你要凉白开（冷水），还是冰水或热水？', '水洒了吗？']);
    const examplesRice = getClarificationQuestionExamples(riceOutput);
    expect(examplesRice).toEqual(['你不想吃饭吗？', '不想吃饭，还是把米饭递给你？']);

    const spillYesNo = buildReceiverHistoryEntry(
      '水洒了吗？',
      buildReceiverLoopState('水洒了吗？', advancedBoards, { intl }).reviewItems
    );
    const spillYesNoChoices = extractClarificationReplyChoices(spillYesNo, waterOutput);
    expect(spillYesNoChoices.canConfirmByPictures).toBe(true);
    expect(spillYesNoChoices.mode).toBe('yes-no');
    expect(spillYesNoChoices.options[0].sentence).toBe('水洒了。');

    const spillOrNotDrink = buildReceiverHistoryEntry(
      '水洒了，还是不想喝水？',
      buildReceiverLoopState('水洒了，还是不想喝水？', advancedBoards, { intl }).reviewItems
    );
    const twoChoices = extractClarificationReplyChoices(spillOrNotDrink, waterOutput);
    expect(twoChoices.canConfirmByPictures).toBe(true);
    expect(twoChoices.mode).toBe('choice');
    expect(twoChoices.options.map(opt => opt.sentence)).toEqual([
      '水洒了。',
      '我不想喝水。'
    ]);

    const coldOrHotQuestion = buildReceiverHistoryEntry(
      '你要冷水，还是想喝热水？',
      buildReceiverLoopState('你要冷水，还是想喝热水？', advancedBoards, { intl }).reviewItems
    );
    const tempChoices = extractClarificationReplyChoices(coldOrHotQuestion, waterOutput);
    expect(tempChoices.canConfirmByPictures).toBe(true);
    expect(tempChoices.mode).toBe('choice');
    expect(tempChoices.options.map(opt => opt.sentence)).toEqual([
      '我要冷水。',
      '我想喝热水。'
    ]);

    const denyRiceQuestion = buildReceiverHistoryEntry(
      '你不想吃饭吗？',
      buildReceiverLoopState('你不想吃饭吗？', advancedBoards, { intl }).reviewItems
    );
    const denyRiceChoices = extractClarificationReplyChoices(denyRiceQuestion, riceOutput);
    expect(denyRiceChoices.canConfirmByPictures).toBe(true);
    expect(denyRiceChoices.mode).toBe('yes-no');
    expect(denyRiceChoices.options[0].sentence).toBe('我不想吃饭。');

    // Unpictured word "苏打水" must NEVER allow picture-only confirmation.
    const missingDrinkQuestion = buildReceiverHistoryEntry(
      '你要苏打水吗？',
      buildReceiverLoopState('你要苏打水吗？', advancedBoards, { intl }).reviewItems
    );
    const missingDrinkChoices = extractClarificationReplyChoices(missingDrinkQuestion, waterOutput);
    expect(missingDrinkChoices.canConfirmByPictures).toBe(false);
    expect(missingDrinkChoices.options).toEqual([]);
  });

  test('Scene 10 & 11: builds drop/cannot-find followups, supplements, and caregiver replies', () => {
    const cupOutput = makeOutput(['我', '杯子']);
    const cupFollowup = buildClarificationFollowupState(cupOutput, runtimeDtoBoards, {
      rejectedSentences: ['请把杯子递给我。', '这是我的杯子。']
    });
    expect(cupFollowup).not.toBeNull();
    expect(cupFollowup.candidateSentences).toEqual(['杯子掉了。', '我找不到杯子。']);
    expect(cupFollowup.reviewedOutputsBySentence['杯子掉了。'].map(i => i.image)).toEqual([
      expect.stringContaining('mug_2.svg'),
      expect.stringContaining('/symbols/tuyujia/drop-item.webp')
    ]);
    expect(cupFollowup.reviewedOutputsBySentence['我找不到杯子。'].map(i => i.label)).toEqual([
      '我',
      '找',
      '不',
      '杯子'
    ]);

    const glassesOutput = makeOutput(['我', '眼镜']);
    const glassesFollowup = buildClarificationFollowupState(glassesOutput, runtimeDtoBoards, {
      rejectedSentences: ['请把眼镜递给我。', '这是我的眼镜。']
    });
    expect(glassesFollowup).not.toBeNull();
    expect(glassesFollowup.candidateSentences).toEqual(['眼镜掉了。', '我找不到眼镜。']);
    const cannotFindOutput = glassesFollowup.reviewedOutputsBySentence['我找不到眼镜。'];
    expect(cannotFindOutput.map(i => i.label)).toEqual(['我', '找', '不', '眼镜']);
    expect(cannotFindOutput.map(i => i.image)).toEqual([
      expect.any(String),
      expect.stringContaining('/symbols/tuyujia/find.webp'),
      expect.stringContaining('no.svg'),
      expect.stringContaining('glasses.svg')
    ]);

    const cupSupplements = getClarificationSupplementTiles(cupOutput, runtimeDtoBoards);
    expect(cupSupplements.map(s => s.label)).toEqual(['掉了', '找不到', '在哪里']);
    expect(cupSupplements[0].pictures[0].image).toContain('/symbols/tuyujia/drop-item.webp');
    expect(cupSupplements[1].pictures).toEqual([
      { token: '找不到', image: '/symbols/tuyujia/search-missing.svg' }
    ]);
    expect(cupSupplements[1].appendTiles.map(tile => tile.label)).toEqual(['找', '不']);

    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '杯子', '掉了']))).toEqual({
      localSentence: '杯子掉了。',
      candidates: ['杯子掉了。'],
      needsPartnerChoice: false
    });
    expect(resolveSupplementedExpressionChoices(makeOutput(['我', '眼镜', '找', '不']))).toEqual({
      localSentence: '我找不到眼镜。',
      candidates: ['我找不到眼镜。'],
      needsPartnerChoice: false
    });

    const examplesGlasses = getClarificationQuestionExamples(glassesOutput);
    expect(examplesGlasses).toEqual(['眼镜掉了，还是找不到眼镜？', '眼镜掉了吗？', '你找不到眼镜吗？']);

    const glassesTwoChoice = buildReceiverHistoryEntry(
      '眼镜掉了，还是找不到眼镜？',
      buildReceiverLoopState('眼镜掉了，还是找不到眼镜？', advancedBoards, { intl }).reviewItems
    );
    const extracted = extractClarificationReplyChoices(glassesTwoChoice, glassesOutput);
    expect(extracted.canConfirmByPictures).toBe(true);
    expect(extracted.mode).toBe('choice');
    expect(extracted.options.map(o => o.sentence)).toEqual(['眼镜掉了。', '我找不到眼镜。']);

    const glassesYesNo = buildReceiverHistoryEntry(
      '你找不到眼镜吗？',
      buildReceiverLoopState('你找不到眼镜吗？', advancedBoards, { intl }).reviewItems
    );
    const extractedYesNo = extractClarificationReplyChoices(glassesYesNo, glassesOutput);
    expect(extractedYesNo.canConfirmByPictures).toBe(true);
    expect(extractedYesNo.mode).toBe('yes-no');
    expect(extractedYesNo.options[0].sentence).toBe('我找不到眼镜。');

    // Second rejection returns null (no loop).
    expect(
      buildClarificationFollowupState(glassesOutput, runtimeDtoBoards, {
        rejectedSentences: ['请把眼镜递给我。', '这是我的眼镜。', '眼镜掉了。', '我找不到眼镜。']
      })
    ).toBeNull();
  });

  test('preserves receiver exact registered name boundaries and rejects picture-losing resegmentation', () => {
    const personBoard = {
      id: 'private-people-test',
      name: '家人',
      tiles: [
        buildPersonalPictogramTileDTO({
          id: 'person-zhangsan',
          label: '张三',
          category: 'people',
          boardId: 'private-people-test',
          image: '/synthetic-person.png'
        })
      ]
    };
    const exact = buildReceiverLoopState('请叫张三过来。', [personBoard, ...advancedBoards], { intl });
    expect(exact.reviewItems.some(item => item.token === '张三' && item.tile)).toBe(true);

    for (const trap of ['请叫张三丰过来。', '请叫李张三过来。']) {
      const mismatched = buildReceiverLoopState(trap, [personBoard, ...advancedBoards], { intl });
      expect(
        mismatched.reviewItems.some(item => item.tile?.tile?.personId === 'person-zhangsan')
      ).toBe(false);
    }

    const unregistered = buildReceiverLoopState('帮我叫小林。', [personBoard, ...advancedBoards], { intl });
    const xiaolin = unregistered.reviewItems.find(item => item.token.includes('小林'));
    expect(xiaolin).toBeTruthy();
    expect(xiaolin.tile).toBeNull();

    // Picture-loss guard on 新场景 "水洒了。" and "我不想吃饭。"
    const spillState = buildReceiverLoopState('水洒了。', advancedBoards, { intl });
    const spillRequest = buildCommunicationAiResegmentRequest({
      text: '水洒了。',
      reviewItems: spillState.reviewItems,
      boards: advancedBoards,
      intl
    });
    const badSpill = applyCommunicationAiResegmentation({
      currentReviewItems: spillState.reviewItems,
      request: spillRequest,
      response: { tokens: ['水洒', '了', '。'] },
      text: '水洒了。',
      boards: advancedBoards,
      intl
    });
    expect(badSpill.applied).toBe(false);
    expect(badSpill.reason).toBe('picture-regression');

    const mealState = buildReceiverLoopState('我不想吃饭。', advancedBoards, { intl });
    const mealRequest = buildCommunicationAiResegmentRequest({
      text: '我不想吃饭。',
      reviewItems: mealState.reviewItems,
      boards: advancedBoards,
      intl
    });
    const badMeal = applyCommunicationAiResegmentation({
      currentReviewItems: mealState.reviewItems,
      request: mealRequest,
      response: { tokens: ['我', '不想吃', '饭', '。'] },
      text: '我不想吃饭。',
      boards: advancedBoards,
      intl
    });
    expect(badMeal.applied).toBe(false);
    expect(badMeal.reason).toBe('picture-regression');

    // Picture-loss guards on Scenes 06, 10, 11 ("我要冷水。", "杯子掉了。", "我找不到眼镜。").
    for (const [sentence, badTokens] of [
      ['我要冷水。', ['我', '要冷', '水', '。']],
      ['杯子掉了。', ['杯子掉', '了', '。']],
      ['我找不到眼镜。', ['我', '找不', '到', '眼镜', '。']]
    ]) {
      const state = buildReceiverLoopState(sentence, advancedBoards, { intl });
      const request = buildCommunicationAiResegmentRequest({
        text: sentence,
        reviewItems: state.reviewItems,
        boards: advancedBoards,
        intl
      });
      const res = applyCommunicationAiResegmentation({
        currentReviewItems: state.reviewItems,
        request,
        response: { tokens: badTokens },
        text: sentence,
        boards: advancedBoards,
        intl
      });
      expect(res.applied).toBe(false);
      expect(res.reason).toBe('picture-regression');
    }
  });
});
