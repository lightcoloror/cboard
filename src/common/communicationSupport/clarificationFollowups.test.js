import boardsData from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import { createBoardDTO } from './dto';
import {
  resolveCommunicationBoardName,
  resolveCommunicationTileLabel
} from './resolvers';
import {
  EXPRESSION_CLARIFICATION_FOLLOWUP,
  assessClarificationReplyDraft,
  buildClarificationFollowupState,
  buildClarificationRecoveryQuestions,
  buildOnlineClarificationQuestionRequest,
  buildVerifiedClarificationRecoveryQuestions,
  canAdoptGlassesSearchReply,
  canAdoptToiletClarificationReply,
  expandActionNegationVisuals,
  extractClarificationReplyChoices,
  getClarificationQuestionExamples,
  getClarificationSupplementTiles,
  readOnlineClarificationQuestion,
  resolveFollowupReviewedOutput,
  resolveSupplementedExpressionChoices
} from './clarificationFollowups';
import { buildCandidatePictureOptions } from '../../components/Board/CommunicationSupport/CandidatePictograms.component';
import { buildExpressionCriticalPictureReview, buildPartnerExpressionLoopState } from './expressionPipeline';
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
  test('turns the unchanged toilet-roll selection into two distinct pictured meanings on old boards', () => {
    const oldBoards = runtimeDtoBoards.map(board => ({ ...board,
      tiles: board.tiles.filter(tile => !tile.id.startsWith('tuyujia-builtin-need-toilet'))
    }));
    const original = [{ id: 'rJVrBC96m9Kb', label: '卫生纸', image: '/symbols/mulberry/toilet_roll.svg' }];
    expect(runtimeDtoBoards.flatMap(board => board.tiles).find(tile => tile.id === original[0].id))
      .toMatchObject(original[0]);
    expect(buildPartnerExpressionLoopState(original)).toMatchObject({ candidateSentences: ['卫生纸。'] });

    const config = { originalOutput: original, boards: oldBoards, intl,
      conversation: { turns: [{ text: '李私密刚问：你想上厕所吗？' }] } };
    const question = '要上厕所，还是需要卫生纸？';
    expect(buildVerifiedClarificationRecoveryQuestions(config)[0]).toBe(question);
    const request = buildOnlineClarificationQuestionRequest(config);
    expect(request).toMatchObject({
      pictogramLabels: ['卫生纸'], candidateMode: 'compose-question',
      meaningOptions: ['要上厕所', '需要卫生纸']
    });
    expect(JSON.stringify(request)).not.toContain('李私密');

    const { reviewItems } = buildReceiverLoopState(question, oldBoards, { intl });
    const localReply = assessClarificationReplyDraft(question, reviewItems, original, { boards: oldBoards, intl });
    expect(localReply).toMatchObject({ canConfirmByPictures: true, mode: 'choice' });
    expect(localReply.options.map(option => option.sentence)).toEqual(['要上厕所。', '需要卫生纸。']);
    expect(localReply.options.map(option => option.reviewedOutput.map(tile => tile.image))).toEqual([
      ['/symbols/mulberry/toilet_,_go_to_the.svg'], ['/symbols/mulberry/toilet_roll.svg']
    ]);
    const reverse = '需要卫生纸，还是要上厕所？';
    expect(readOnlineClarificationQuestion({
      isOfflineFallback: false, candidates: [reverse], composedMeaningIndexes: [2, 1]
    }, request.meaningOptions, original, oldBoards, intl)?.options.map(option => option.sentence))
      .toEqual(['需要卫生纸。', '要上厕所。']);

    const identicalPictures = runtimeDtoBoards.map(board => ({ ...board, tiles: board.tiles.map(tile =>
      tile.id === 'tuyujia-builtin-need-toilet' ? { ...tile, image: original[0].image } : tile
    ) }));
    expect(buildOnlineClarificationQuestionRequest({ ...config, boards: identicalPictures })).toBeNull();
    expect(buildVerifiedClarificationRecoveryQuestions({ ...config, boards: identicalPictures })).toEqual([]);
  });

  test('keeps the other toilet meaning after explicit denial and discards personal or multi-card input', () => {
    const original = makeOutput(['卫生卷纸']);
    const config = { originalOutput: original, boards: runtimeDtoBoards, intl };
    const paperDenied = ['你是要卫生卷纸吗？'];
    expect(buildVerifiedClarificationRecoveryQuestions({ ...config, rejectedQuestions: paperDenied }))
      .toEqual(['要上厕所吗？']);
    expect(buildOnlineClarificationQuestionRequest({ ...config, rejectedQuestions: paperDenied })).toBeNull();
    expect(canAdoptToiletClarificationReply(original, '需要卫生纸。', paperDenied)).toBe(false);
    expect(canAdoptToiletClarificationReply(original, '要上厕所。', paperDenied)).toBe(true);
    expect(buildVerifiedClarificationRecoveryQuestions({ ...config, rejectedQuestions: ['想上厕所吗？'] }))
      .toEqual(['需要卫生纸吗？']);
    expect(buildVerifiedClarificationRecoveryQuestions({
      ...config, rejectedQuestions: ['需要卫生纸，还是要上厕所？']
    })).toEqual([]);
    expect(buildOnlineClarificationQuestionRequest({
      ...config, originalOutput: [{ ...original[0], personId: 'device-private-id' }]
    })).toBeNull();
    expect(buildOnlineClarificationQuestionRequest({
      ...config, originalOutput: makeOutput(['李私密', '卫生纸'])
    })).toBeNull();
    expect(buildOnlineClarificationQuestionRequest({
      ...config, originalOutput: makeOutput(['我想上厕所'])
    })).toBeNull();
  });

  test('asks about timing only after an uncertain toilet comparison and retains the paper check', () => {
    const initial = '需要卫生纸，还是要上厕所？';
    const timed = '现在要上厕所，还是可以等一下再上厕所？';
    const original = makeOutput(['卫生纸']);
    const oldBoards = runtimeDtoBoards.map(board => ({ ...board,
      tiles: board.tiles.filter(tile => !/^tuyujia-builtin-(?:need-toilet|toilet-)/u.test(tile.id))
    }));
    const shown = { originalOutput: original, boards: oldBoards, intl, askedQuestions: [initial] };
    expect(buildVerifiedClarificationRecoveryQuestions(shown)).not.toContain(timed);
    expect(buildOnlineClarificationQuestionRequest(shown).pictogramLabels).toEqual(['卫生纸']);
    const uncertain = { ...shown, uncertainQuestions: [initial] };
    expect(buildVerifiedClarificationRecoveryQuestions(uncertain).slice(0, 2)).toEqual([timed, '需要卫生纸吗？']);

    const request = buildOnlineClarificationQuestionRequest(uncertain);
    expect(request).toMatchObject({
      candidateMode: 'compose-question', pictogramLabels: ['卫生纸', '上厕所'],
      meaningOptions: ['现在要上厕所', '可以等一下再上厕所']
    });
    const response = { isOfflineFallback: false, candidates: [timed], composedMeaningIndexes: [1, 2] };
    const adopted = readOnlineClarificationQuestion(
      response, request.meaningOptions, original, oldBoards, intl, [initial]
    );
    expect(adopted.options.map(option => option.sentence)).toEqual(['现在要上厕所。', '可以等一下再上厕所。']);
    expect(adopted.options.map(option => option.reviewedOutput.map(tile => tile.image))).toEqual([
      ['/symbols/tuyujia/toilet-now.png'], ['/symbols/tuyujia/toilet-can-wait.png']
    ]);

    const timingShown = { ...uncertain, askedQuestions: [initial, '可以等一下再上厕所，还是现在要上厕所？'] };
    expect(buildVerifiedClarificationRecoveryQuestions(timingShown)).toEqual(['需要卫生纸吗？']);
    expect(buildOnlineClarificationQuestionRequest(timingShown)).toBeNull();
    const actionDenied = ['要上厕所吗？'];
    expect(buildVerifiedClarificationRecoveryQuestions({ ...uncertain, rejectedQuestions: actionDenied }))
      .toEqual(['需要卫生纸吗？']);
    expect(buildVerifiedClarificationRecoveryQuestions({ ...uncertain, rejectedQuestions: [initial] })).toEqual([]);
    expect(buildOnlineClarificationQuestionRequest({ ...uncertain, rejectedQuestions: [initial] })).toBeNull();
    expect(canAdoptToiletClarificationReply(original, '现在要上厕所。', actionDenied)).toBe(false);
    expect(canAdoptToiletClarificationReply(original, '要上厕所。', ['现在要上厕所吗？'])).toBe(true);
    expect(canAdoptToiletClarificationReply(original, '现在要上厕所。', ['现在要上厕所吗？'])).toBe(false);
  });

  test('blocks a sparse glasses search and asks with visibly different object pictures', () => {
    const original = makeOutput(['请', '找', '眼镜']);
    const safe = buildExpressionCriticalPictureReview(original);
    expect(safe).toMatchObject({ candidateSentences: [], needsPartnerChoice: true, partnerSelected: false });
    expect(safe.outputSnapshot).toEqual(original);
    expect(buildExpressionCriticalPictureReview(makeOutput(['请', '找', '眼镜盒', '眼镜'])).candidateSentences).toEqual([]);
    expect(buildExpressionCriticalPictureReview(makeOutput(['找', '眼镜', '眼镜盒'])).candidateSentences).toEqual([]);
    expect(buildExpressionCriticalPictureReview(makeOutput(['请', '找', '眼镜盒']))).toBeNull();
    expect(buildExpressionCriticalPictureReview(makeOutput(['请', '找', '眼镜盒', '不是', '眼镜']))).toBeNull();
    expect(buildExpressionCriticalPictureReview(makeOutput(['我', '戴', '眼镜']))).toBeNull();

    const options = { originalOutput: original, boards: runtimeDtoBoards, intl };
    const request = buildOnlineClarificationQuestionRequest(options);
    expect(request).toMatchObject({
      candidateMode: 'compose-question',
      meaningOptions: ['找眼镜盒', '找眼镜'],
      context: { recentSentences: ['眼镜与眼镜盒'] }
    });
    const question = '找眼镜盒，还是找眼镜？';
    const reply = readOnlineClarificationQuestion({
      isOfflineFallback: false, candidates: [question], composedMeaningIndexes: [1, 2]
    }, request.meaningOptions, original, runtimeDtoBoards, intl);
    expect(reply.options.map(option => option.sentence)).toEqual(['找眼镜盒。', '找眼镜。']);
    expect(reply.options[0].reviewedOutput.map(item => item.image)).toContain('/symbols/tuyujia/eyeglasses-case.png');
    expect(reply.options[1].reviewedOutput.map(item => item.image)).not.toContain('/symbols/tuyujia/eyeglasses-case.png');

    const denied = { turns: [{ direction: 'receive', text: '不是眼镜。' }] };
    expect(buildClarificationRecoveryQuestions(original, null, [], [], denied)).toEqual(['找眼镜盒吗？']);
    expect(buildOnlineClarificationQuestionRequest({ ...options, conversation: denied })).toBeNull();
    expect(canAdoptGlassesSearchReply(original, '找眼镜。', denied)).toBe(false);
    expect(canAdoptGlassesSearchReply(original, '找眼镜。', null)).toBe(true);
    expect(canAdoptGlassesSearchReply(original, '找眼镜盒。', denied, [question])).toBe(false);

    const withoutCase = runtimeDtoBoards.map(board => ({ ...board,
      tiles: board.tiles.filter(tile => tile.id !== 'tuyujia-builtin-eyeglasses-case')
    }));
    expect(buildOnlineClarificationQuestionRequest({ ...options, boards: withoutCase })).toBeNull();
  });

  test('composes independently pictured meanings and excludes a rejected meaning without revealing names', () => {
    const recent = '李私密刚问：你想喝水吗？';
    const rejected = '水洒了吗？';
    const original = makeOutput(['我', '水', '李私密']);
    const request = buildOnlineClarificationQuestionRequest({
      originalOutput: original,
      boards: runtimeDtoBoards,
      intl,
      askedQuestions: [rejected],
      rejectedQuestions: [rejected],
      conversation: { turns: [{ text: recent }] }
    });

    expect(request.candidateMode).toBe('compose-question');
    expect(request.pictogramLabels).toEqual(['我', '水']);
    expect(request.meaningOptions).toContain('你要冷水');
    expect(request.meaningOptions).toContain('想喝热水');
    expect(request.meaningOptions).not.toContain('水洒了');
    expect(request.context.candidateFeedback).toEqual([{ sentence: '液体洒了', feedback: 'down' }]);
    expect(JSON.stringify(request)).not.toContain('李私密');
    const meanings = ['水洒了', '你要冷水', '想喝热水'];
    const question = '水洒了，还是你要冷水，还是想喝热水？';
    const response = {
      isOfflineFallback: false, composedMeaningIndexes: [1, 2, 3], candidates: [question]
    };
    expect(readOnlineClarificationQuestion(response, meanings, original, runtimeDtoBoards, intl)?.question).toBe(question);
    const { reviewItems } = buildReceiverLoopState(question, runtimeDtoBoards, { intl });
    const pictures = assessClarificationReplyDraft(question, reviewItems, original, { boards: runtimeDtoBoards, intl });
    expect(pictures.options.map(option => option.sentence)).toEqual(['水洒了。', '我要冷水。', '我想喝热水。']);
    expect(readOnlineClarificationQuestion(
      { ...response, composedMeaningIndexes: [1, 1] }, meanings, original, runtimeDtoBoards, intl
    )).toBeNull();
    expect(readOnlineClarificationQuestion(
      { ...response, candidates: [rejected] }, meanings, original, runtimeDtoBoards, intl
    )).toBeNull();
  });

  test('asks for a distinct picture-backed meaning after every option in the first question is denied', () => {
    const original = makeOutput(['勺子']);
    const rejected = '勺子掉了，还是找不到勺子，还是你的勺子在哪里？';
    const request = buildOnlineClarificationQuestionRequest({
      originalOutput: original, boards: runtimeDtoBoards, intl,
      askedQuestions: [rejected], rejectedQuestions: [rejected]
    });
    expect(request.meaningOptions).toEqual(['你把勺子递给我', '我把勺子递给你']);
    expect(request.context.candidateFeedback).toEqual([
      { sentence: '物件掉落', feedback: 'down' },
      { sentence: '寻找未果', feedback: 'down' },
      { sentence: '询问位置', feedback: 'down' }
    ]);
    const next = '你把勺子递给我，还是我把勺子递给你？';
    const response = { isOfflineFallback: false, candidates: [next], composedMeaningIndexes: [1, 2] };
    expect(readOnlineClarificationQuestion(response, request.meaningOptions, original,
      runtimeDtoBoards, intl, [rejected])?.options).toHaveLength(2);
    expect(readOnlineClarificationQuestion(response, request.meaningOptions, original,
      runtimeDtoBoards, intl, [next])).toBeNull();
  });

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
      expect.stringContaining('cold_water.svg')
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
    expect(supplements.map(s => s.label)).toEqual(['洒了', '冷水', '热水', '倒水', '不想喝']);
    expect(supplements.find(s => s.label === '冷水')?.pictures[0].image).toContain('cold_water.svg');
    expect(supplements.find(s => s.label === '热水')?.pictures[0].image).toContain('hot_water.svg');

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
    expect(examplesWater).toEqual(['水洒了，还是不想喝水？', '你要冷水，还是想喝热水？', '水洒了吗？']);
    const examplesRice = getClarificationQuestionExamples(riceOutput);
    expect(examplesRice).toEqual(['你不想吃饭吗？', '不想吃饭，还是我把米饭递给你？']);
    const riceChoiceEntry = buildReceiverHistoryEntry(
      examplesRice[1],
      buildReceiverLoopState(examplesRice[1], advancedBoards, { intl }).reviewItems
    );
    const riceChoices = extractClarificationReplyChoices(riceChoiceEntry, riceOutput, {
      boards: advancedBoards,
      intl
    });
    expect(riceChoices.canConfirmByPictures).toBe(true);
    expect(riceChoices.options.map(opt => opt.sentence)).toEqual([
      '我不想吃饭。',
      '你把米饭递给我。'
    ]);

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
      expect.stringContaining('cup_drop.svg')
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
      expect.stringContaining('find_search.svg'),
      expect.stringContaining('no.svg'),
      expect.stringContaining('glasses.svg')
    ]);

    const cupSupplements = getClarificationSupplementTiles(cupOutput, runtimeDtoBoards);
    expect(cupSupplements.map(s => s.label)).toEqual(['掉了', '找不到', '在哪里']);
    expect(cupSupplements[0].pictures[0].image).toContain('cup_drop.svg');
    expect(cupSupplements[1].pictures.map(p => p.token)).toEqual(['找', '不']);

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

  test('Blocker B: inverts giver/recipient roles bidirectionally, marks transferRecipient, and fails closed on ambiguity', () => {
    const cupOutput = [
      { id: 'pi-core-i', label: '我', image: '/symbols/arasaac/picinterpreter-care/6632.png' },
      { id: 'mug', label: '杯子', image: '/symbols/mulberry/mug_2.svg' }
    ];
    const personBoard = {
      id: 'private-people-test',
      name: '家人',
      tiles: [
        buildPersonalPictogramTileDTO({
          id: 'person-zhangsan',
          label: '张三',
          category: 'people',
          boardId: 'private-people-test',
          image: '/synthetic-zhangsan.png'
        })
      ]
    };
    const boardsWithPerson = [personBoard, ...advancedBoards];
    const parseReply = (text, boardsToUse = advancedBoards) => {
      const entry = buildReceiverHistoryEntry(
        text,
        buildReceiverLoopState(text, boardsToUse, { intl }).reviewItems
      );
      return extractClarificationReplyChoices(entry, cupOutput, {
        boards: boardsToUse,
        intl
      });
    };

    const forward = parseReply('你把杯子递给我吗？');
    expect(forward.canConfirmByPictures).toBe(true);
    expect(forward.mode).toBe('yes-no');
    expect(forward.options[0].sentence).toBe('我把杯子递给你。');
    expect(forward.options[0].reviewedOutput.map(x => x.label)).toEqual(['我', '杯子', '递给', '你']);
    expect(forward.options[0].reviewedOutput[0].image).not.toBe(
      forward.options[0].reviewedOutput[3].image
    );
    expect(forward.options[0].reviewedOutput[3].transferRecipient).toBe(true);

    const reverse = parseReply('我把杯子递给你吗？');
    expect(reverse.canConfirmByPictures).toBe(true);
    expect(reverse.mode).toBe('yes-no');
    expect(reverse.options[0].sentence).toBe('你把杯子递给我。');
    expect(reverse.options[0].reviewedOutput.map(x => x.label)).toEqual(['你', '杯子', '递给', '我']);
    expect(reverse.options[0].reviewedOutput[0].image).not.toBe(
      reverse.options[0].reviewedOutput[3].image
    );
    expect(reverse.options[0].reviewedOutput[3].transferRecipient).toBe(true);

    const desireFramed = parseReply('你是说要我把杯子递给你吗？');
    expect(desireFramed.canConfirmByPictures).toBe(true);
    expect(desireFramed.options[0].sentence).toBe('我要你把杯子递给我。');
    expect(desireFramed.options[0].reviewedOutput.map(x => x.label)).toEqual([
      '我',
      '要',
      '你',
      '杯子',
      '递给',
      '我'
    ]);

    const quotedDrop = parseReply('你是说杯子掉了吗？');
    expect(quotedDrop.canConfirmByPictures).toBe(true);
    expect(quotedDrop.options[0].sentence).toBe('杯子掉了。');

    const twoRoleChoices = parseReply('你把杯子递给我，还是我把杯子递给你？');
    expect(twoRoleChoices.canConfirmByPictures).toBe(true);
    expect(twoRoleChoices.mode).toBe('choice');
    expect(twoRoleChoices.options.map(o => o.sentence)).toEqual([
      '我把杯子递给你。',
      '你把杯子递给我。'
    ]);

    const momChoices = parseReply('你把杯子递给妈妈，还是妈妈把杯子递给你？');
    expect(momChoices.canConfirmByPictures).toBe(true);
    expect(momChoices.options.map(o => o.sentence)).toEqual([
      '我把杯子递给妈妈。',
      '妈妈把杯子递给我。'
    ]);

    // Catalog lookup enables third-party + addressee; without catalog/addressee fails closed.
    const momEntry = buildReceiverHistoryEntry(
      '我把杯子递给妈妈吗？',
      buildReceiverLoopState('我把杯子递给妈妈吗？', advancedBoards, { intl }).reviewItems
    );
    expect(extractClarificationReplyChoices(momEntry, cupOutput).canConfirmByPictures).toBe(false);
    const momWithBoards = extractClarificationReplyChoices(momEntry, cupOutput, {
      boards: advancedBoards,
      intl
    });
    expect(momWithBoards.canConfirmByPictures).toBe(true);
    expect(momWithBoards.options[0].sentence).toBe('你把杯子递给妈妈。');

    // Registered private person exact verbatim matching.
    const toZhangSan = parseReply('你把杯子递给张三吗？', boardsWithPerson);
    expect(toZhangSan.canConfirmByPictures).toBe(true);
    expect(toZhangSan.options[0].sentence).toBe('我把杯子递给张三。');
    const fromZhangSan = parseReply('张三把杯子递给你吗？', boardsWithPerson);
    expect(fromZhangSan.canConfirmByPictures).toBe(true);
    expect(fromZhangSan.options[0].sentence).toBe('张三把杯子递给我。');

    // Ambiguous, unverified, self-transfer, duplicate, or imperative replies fail closed.
    for (const bad of [
      '你把杯子递给张三丰吗？',
      '你把杯子递给小林吗？',
      '把杯子递给我吗？',
      '把杯子递给谁？',
      '我把杯子递给我吗？',
      '你把杯子递给你吗？',
      '杯子掉了，还是杯子掉了？',
      '请不要拿杯子。'
    ]) {
      const blocked = parseReply(bad, boardsWithPerson);
      expect(blocked.canConfirmByPictures).toBe(false);
      expect(blocked.options).toEqual([]);
    }

    // Identical images for giver and recipient cannot be distinguished in wordless view.
    const sameImageReply = {
      output: [
        { id: 'me', label: '我', image: '/same.png' },
        { id: 'cup', label: '杯子', image: '/cup.png' },
        { id: 'give', label: '递给', image: '/give.png' },
        { id: 'you', label: '你', image: '/same.png' }
      ],
      pictogramSequence: [
        { originalToken: '你', matchType: 'exact', preparedOutputIndex: 3 },
        { originalToken: '把', matchType: 'missing' },
        { originalToken: '杯子', matchType: 'exact', preparedOutputIndex: 1 },
        { originalToken: '递给', matchType: 'exact', preparedOutputIndex: 2 },
        { originalToken: '我', matchType: 'exact', preparedOutputIndex: 0 }
      ]
    };
      expect(
        extractClarificationReplyChoices(sameImageReply, [
          { id: 'me', label: '我', image: '/same.png' },
          { id: 'cup', label: '杯子', image: '/cup.png' }
        ]).canConfirmByPictures
      ).toBe(false);
    });

  test('2026-11-22 blockers: partial-missing diagnostics, Scene 06 cold/hot recovery, Scene 10 cup_drop, Scene 11 cannot-find vs where', () => {
    const waterOutput = makeOutput(['我', '水']);
    const riceOutput = makeOutput(['我', '米饭']);
    const cupOutput = makeOutput(['我', '杯子']);
    const glassesOutput = makeOutput(['我', '眼镜']);

    const assessText = (text, orig) =>
      assessClarificationReplyDraft(
        text,
        buildReceiverLoopState(text, advancedBoards, { intl }).reviewItems,
        orig,
        { boards: runtimeDtoBoards, intl }
      );

    // Item 1: Scene 03 & 09 free-text reproduction stays fail-closed, reports exact missing side & valid half.
    const s03Partial = assessText('你是说水洒了，还是这杯水太烫了？', waterOutput);
    expect(s03Partial.canConfirmByPictures).toBe(false);
    expect(s03Partial.options).toEqual([]);
    expect(s03Partial.blockedReason).toBe('partial_missing_pictures');
    expect(s03Partial.missingTokens).toEqual(expect.arrayContaining(['烫']));
    expect(s03Partial.validHalfOptions.map(o => o.sentence)).toEqual(['水洒了。']);
    expect(buildClarificationRecoveryQuestions(waterOutput, s03Partial, [])).toEqual([
      '水洒了吗？',
      '水洒了，还是不想喝水？',
      '你要冷水，还是想喝热水？'
    ]);

    const s09Partial = assessText('你是想换别的东西吃，还是现在不想吃饭？', riceOutput);
    expect(s09Partial.canConfirmByPictures).toBe(false);
    expect(s09Partial.options).toEqual([]);
    expect(s09Partial.blockedReason).toBe('partial_missing_pictures');
    expect(s09Partial.missingTokens).toEqual(expect.arrayContaining(['换', '东西']));
    expect(s09Partial.missingTokens).not.toContain('别');
    expect(s09Partial.validHalfOptions).toHaveLength(1);
    expect(buildClarificationRecoveryQuestions(riceOutput, s09Partial, [])[0]).toBe('你不想吃饭吗？');

    const s10Missing = assessText('你的杯子掉到地上了，还是你不知道杯子在哪儿？', cupOutput);
    expect(s10Missing.canConfirmByPictures).toBe(false);
    expect(s10Missing.missingTokens.length).toBeGreaterThan(0);

    const s11Missing = assessText('你的眼镜掉到地上了，还是你不知道眼镜在哪儿？', glassesOutput);
    expect(s11Missing.canConfirmByPictures).toBe(false);
    expect(s11Missing.missingTokens.length).toBeGreaterThan(0);

    // Item 2: Initial examples keep spill first; after spill question rejected, cold/hot moves to #1 and stays distinct.
    expect(getClarificationQuestionExamples(waterOutput)[0]).toBe('水洒了，还是不想喝水？');
    expect(buildClarificationRecoveryQuestions(waterOutput, null, ['水洒了吗？'])[0]).toBe(
      '你要冷水，还是想喝热水？'
    );
    expect(buildClarificationRecoveryQuestions(waterOutput, null, ['水洒了，还是不想喝水？'])[0]).toBe(
      '你要冷水，还是想喝热水？'
    );
    const coldOrHot = assessText('你要冷水，还是想喝热水？', waterOutput);
    expect(coldOrHot.canConfirmByPictures).toBe(true);
    expect(coldOrHot.options.map(o => o.sentence)).toEqual(['我要冷水。', '我想喝热水。']);
    expect(coldOrHot.options[0].reviewedOutput.some(i => i.image.includes('cold_water.svg'))).toBe(true);
    expect(coldOrHot.options[1].reviewedOutput.some(i => i.image.includes('hot_water.svg'))).toBe(true);

    // Item 3: Scene 10 cup_drop consistency & contrasts ("杯子掉了 / 找不到杯子" and "杯子掉了 / 人跌倒").
    const cupVsCannotFind = assessText('杯子掉了，还是找不到杯子？', cupOutput);
    expect(cupVsCannotFind.canConfirmByPictures).toBe(true);
    expect(cupVsCannotFind.options[0].sentence).toBe('杯子掉了。');
    expect(cupVsCannotFind.options[0].reviewedOutput.map(i => i.image)).toEqual([
      expect.stringContaining('mug_2.svg'),
      expect.stringContaining('cup_drop.svg')
    ]);
    expect(cupVsCannotFind.options[1].reviewedOutput.map(i => i.label)).toEqual(['我', '找', '不', '杯子']);

    const cupDropVsPersonFall = buildCandidatePictureOptions(['杯子掉了。', '我摔倒了。'], runtimeDtoBoards);
    expect(cupDropVsPersonFall.get('杯子掉了。').pictures.map(p => p.image)).toEqual([
      expect.stringContaining('mug_2.svg'),
      expect.stringContaining('cup_drop.svg')
    ]);
    expect(cupDropVsPersonFall.get('我摔倒了。').pictures.some(p => p.image.includes('fall_over_,_to.svg'))).toBe(true);
    expect(cupDropVsPersonFall.get('杯子掉了。').needsAssistance).toBe(false);

    // Item 4: Scene 11 unifies [find_,_to.svg, no.svg] across supplement, followup, reply, and CandidatePictograms,
    // and keeps "我找不到眼镜。" completely distinct from "我的眼镜在哪里？" in both option orders.
    const cfVsWhereForward = assessText('你找不到眼镜，还是你的眼镜在哪里？', glassesOutput);
    expect(cfVsWhereForward.canConfirmByPictures).toBe(true);
    expect(cfVsWhereForward.options.map(o => o.sentence)).toEqual(['我找不到眼镜。', '我的眼镜在哪里？']);
    expect(cfVsWhereForward.options[0].reviewedOutput.map(i => i.image)).toEqual([
      expect.any(String),
      expect.stringContaining('find_search.svg'),
      expect.stringContaining('no.svg'),
      expect.stringContaining('glasses.svg')
    ]);
    expect(cfVsWhereForward.options[1].reviewedOutput.map(i => i.image)).toEqual([
      expect.any(String),
      expect.stringContaining('glasses.svg'),
      expect.stringContaining('where.svg')
    ]);
    expect(cfVsWhereForward.options[0].reviewedOutput.some(i => i.image.includes('lost.svg') || i.image.includes('where.svg'))).toBe(false);

    const cfVsWhereSwapped = assessText('你的眼镜在哪里，还是你找不到眼镜？', glassesOutput);
    expect(cfVsWhereSwapped.canConfirmByPictures).toBe(true);
    expect(cfVsWhereSwapped.options.map(o => o.sentence)).toEqual(['我的眼镜在哪里？', '我找不到眼镜。']);
    expect(cfVsWhereSwapped.options[0].reviewedOutput.some(i => i.image.includes('where.svg'))).toBe(true);
    expect(cfVsWhereSwapped.options[1].reviewedOutput.some(i => i.image.includes('find_search.svg'))).toBe(true);

    const candPictures = buildCandidatePictureOptions(['我找不到眼镜。', '我的眼镜在哪里？'], runtimeDtoBoards);
    expect(candPictures.get('我找不到眼镜。').needsAssistance).toBe(false);
    expect(candPictures.get('我找不到眼镜。').pictures.map(p => p.image)).toEqual([
      expect.any(String),
      expect.stringContaining('find_search.svg'),
      expect.stringContaining('no.svg'),
      expect.stringContaining('glasses.svg')
    ]);
    expect(candPictures.get('我的眼镜在哪里？').needsAssistance).toBe(false);
    expect(candPictures.get('我的眼镜在哪里？').pictures.map(p => p.image)).toEqual([
      expect.any(String),
      expect.stringContaining('glasses.svg'),
      expect.stringContaining('where.svg')
    ]);
  });

  test('Round 2 Task 1: scopes cup_drop.svg strictly to cup subjects and keeps object_drop.svg / missing-picture clarification distinct', () => {
    const assessText = (text, orig) =>
      assessClarificationReplyDraft(
        text,
        buildReceiverLoopState(text, runtimeDtoBoards, { intl }).reviewItems,
        orig,
        { boards: runtimeDtoBoards, intl }
      );

    // 1) "杯子掉了" -> uses cup_drop.svg and is equivalent (0 gaps).
    const cupDropState = buildReceiverLoopState('杯子掉了', runtimeDtoBoards, { intl });
    expect(cupDropState.reviewItems[1].tile.tile.image).toContain('cup_drop.svg');
    const cupDropQuality = buildReceiverLoopState('杯子掉了', runtimeDtoBoards, { intl });
    expect(cupDropQuality.missingTokens).toEqual([]);
    const cupDropMeaning = require('./receiverContract').buildReceiverMeaningAssessment('杯子掉了', cupDropState.reviewItems);
    expect(cupDropMeaning.requiresAssistance).toBe(false);
    expect(cupDropMeaning.pictureCount).toBe(2);

    // 2) "眼镜掉了", "手机掉了", counterexamples ("杯子旁边的眼镜掉了", "桌上有杯子，眼镜掉了", "杯子和眼镜掉了")
    //    MUST use object_drop.svg, NEVER cup_drop.svg, and stay equivalent.
    for (const phrase of [
      '眼镜掉了',
      '手机掉了',
      '杯子旁边的眼镜掉了',
      '桌上有杯子，眼镜掉了',
      '杯子和眼镜掉了'
    ]) {
      const state = buildReceiverLoopState(phrase, runtimeDtoBoards, { intl });
      const dropRow = state.reviewItems.find(item => item.token === '掉了');
      expect(dropRow?.tile?.tile?.image).toContain('object_drop.svg');
      expect(dropRow?.tile?.tile?.image).not.toContain('cup_drop.svg');
      const meaning = require('./receiverContract').buildReceiverMeaningAssessment(phrase, state.reviewItems);
      expect(meaning.unresolvedMeaningItems.some(g => /掉了/.test(g.token))).toBe(false);
    }

    // 3) Explicitly injecting cup_drop.svg on non-cup or unknown subject MUST fail equivalence.
    const glassesState = buildReceiverLoopState('眼镜掉了', runtimeDtoBoards, { intl });
    const { buildCommunicationTileCatalog } = require('./symbolMatching');
    const cupDropCatalogItem = buildCommunicationTileCatalog(runtimeDtoBoards, intl).find(
      item => item.id === 'tuyujia-builtin-cup-drop'
    );
    expect(cupDropCatalogItem).toBeTruthy();
    const { hasEquivalentReceiverPicture, buildReceiverMeaningAssessment } = require('./receiverContract');
    expect(
      hasEquivalentReceiverPicture('掉了', cupDropCatalogItem, {
        reviewItems: glassesState.reviewItems,
        itemIndex: 1
      })
    ).toBe(false);
    const hackedItems = [glassesState.reviewItems[0], { ...glassesState.reviewItems[1], tile: cupDropCatalogItem }];
    expect(buildReceiverMeaningAssessment('眼镜掉了', hackedItems).requiresAssistance).toBe(true);

    // 4) "他摔倒了" keeps fall_over_,_to.svg; bare unknown "掉了" / "掉了吗？" goes to missing-picture clarification.
    const personFall = buildReceiverLoopState('他摔倒了', runtimeDtoBoards, { intl });
    expect(personFall.reviewItems.find(i => i.token === '摔倒')?.tile?.tile?.image).toContain('fall_over_,_to.svg');
    const bareDrop = buildReceiverLoopState('掉了', runtimeDtoBoards, { intl });
    expect(bareDrop.reviewItems[0].tile).toBeNull();
    expect(bareDrop.missingTokens).toEqual(['掉了']);
    expect(hasEquivalentReceiverPicture('掉了', bareDrop.reviewItems[0]?.tile || cupDropCatalogItem)).toBe(false);

    // 5) Caregiver reply "杯子掉了，还是找不到杯子？" keeps cup_drop; "眼镜掉了，还是找不到眼镜？" uses object_drop.
    const cupOutput = makeOutput(['我', '杯子']);
    const glassesOutput = makeOutput(['我', '眼镜']);
    const cupReply = assessText('杯子掉了，还是找不到杯子？', cupOutput);
    expect(cupReply.canConfirmByPictures).toBe(true);
    expect(cupReply.options[0].reviewedOutput[1].image).toContain('cup_drop.svg');

    const glassesReply = assessText('眼镜掉了，还是找不到眼镜？', glassesOutput);
    expect(glassesReply.canConfirmByPictures).toBe(true);
    expect(glassesReply.options[0].reviewedOutput[1].image).toContain('object_drop.svg');
    expect(glassesReply.options[0].reviewedOutput[1].image).not.toContain('cup_drop.svg');

    // 6) Expression supplements: cup gets cup_drop.svg; glasses/phone get object_drop.svg.
    const cupSups = getClarificationSupplementTiles(cupOutput, runtimeDtoBoards);
    const glassesSups = getClarificationSupplementTiles(glassesOutput, runtimeDtoBoards);
    expect(cupSups[0].pictures[0].image).toContain('cup_drop.svg');
    expect(glassesSups[0].pictures[0].image).toContain('object_drop.svg');
  });

  test('Round 2 Task 2: denied water guesses exclude repeated spill/not-drink questions and surface cold/hot immediately first', () => {
    const waterOutput = makeOutput(['我', '水']);
    const afterSpillDenied = buildClarificationRecoveryQuestions(
      waterOutput,
      null,
      ['水洒了吗？'],
      ['水洒了吗？']
    );
    expect(afterSpillDenied[0]).toBe('你要冷水，还是想喝热水？');
    expect(afterSpillDenied.some(q => /洒/.test(q))).toBe(false);

    const afterBothDenied = buildClarificationRecoveryQuestions(
      waterOutput,
      null,
      ['水洒了吗？', '你不想喝水吗？'],
      ['水洒了吗？', '你不想喝水吗？']
    );
    expect(afterBothDenied).toEqual(['你要冷水，还是想喝热水？']);

    // Scene 03 remains natural if only not-wanting-drink was denied.
    const afterNotDrinkDenied = buildClarificationRecoveryQuestions(
      waterOutput,
      null,
      ['你不想喝水吗？'],
      ['你不想喝水吗？']
    );
    expect(afterNotDrinkDenied[0]).toBe('水洒了吗？');
    expect(afterNotDrinkDenied.some(q => /不想喝/.test(q))).toBe(false);
  });
});
