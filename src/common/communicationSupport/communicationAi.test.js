import {
  COMMUNICATION_AI_SOFT_TIMEOUT_MS,
  MAX_COMMUNICATION_AI_LABELS,
  MAX_COMMUNICATION_AI_VOCABULARY,
  applyCommunicationAiResegmentation,
  applyCommunicationAiSentenceResponse,
  applyOnlineExpressionClarifications,
  buildCommunicationAiRecommendTilesRequest,
  buildCommunicationAiResegmentRequest,
  buildCommunicationAiSentenceRequest,
  filterWhitelistedTileRecommendations,
  isCommunicationAiFallbackError,
  mergeTileRecommendationsWithLocal,
  sanitizeClarificationContextSentence
} from './communicationAi';
import { expressionProposal } from './confirmationEvidence';
import {
  normalizeResegmentResponse,
  validateResegmentSource
} from './resegmentationContract';
import { buildExpressionLoopState } from './expressionPipeline';
import {
  buildReceiverLoopState,
  buildReceiverHistoryEntry,
  replaceReceiverReviewItem,
  retainReceiverReviewItemAsText,
  restoreReceiverLoopState
} from './receiverPipeline';

function createBoards() {
  return [
    {
      id: 'core',
      name: '核心',
      tiles: [
        { id: 'want', label: '想', image: '/want.png' },
        { id: 'drink', label: '喝', image: '/drink.png' },
        { id: 'water', label: '水', image: '/water.png' }
      ]
    }
  ];
}

describe('communicationAi contract', () => {
  test('keeps occurrence-specific manual pictures and text through AI adoption and offline restore', () => {
    const text = '🙂水水';
    const boards = createBoards();
    const local = buildReceiverLoopState(text, boards, {
      preSegmented: ['🙂', '水', '水'],
      preserveSegments: true
    });
    const selected = {
      id: 'personal-water',
      displayLabel: '我的水杯',
      tile: {
        id: 'personal-water',
        label: '我的水杯',
        image: '/cached/personal-water.png'
      }
    };
    let items = retainReceiverReviewItemAsText(
      local.reviewItems,
      local.reviewItems[0].id
    );
    items = replaceReceiverReviewItem(items, items[1].id, selected);
    items = retainReceiverReviewItemAsText(items, items[2].id);
    const result = applyCommunicationAiResegmentation({
      text,
      boards,
      currentReviewItems: items,
      response: { tokens: ['🙂', '水', '水'] }
    });
    expect(result.requiresConfirmation).toBe(true);
    expect(result.reviewItems[0].tile.textOnly).toBe(true);
    expect(result.reviewItems[1].tile).toBe(selected);
    expect(result.reviewItems[1]).toMatchObject({
      matchType: 'manual',
      source: 'corrected'
    });
    expect(result.reviewItems[2].tile.textOnly).toBe(true);
    expect(result.quality).toMatchObject({
      imageCount: 1,
      textOnlyCount: 2,
      missingCount: 0
    });
    const entry = JSON.parse(
      JSON.stringify(buildReceiverHistoryEntry(text, result.reviewItems))
    );
    const restored = restoreReceiverLoopState(
      { ...entry, recordStatus: 'draft' },
      []
    );
    expect(restored.reviewItems[1].tile.tile.image).toBe(
      '/cached/personal-water.png'
    );
    expect(restored.reviewItems[2].tile.textOnly).toBe(true);
    expect(restored.reviewItems.map(item => item.token).join('')).toBe(text);
  });

  test('keeps confirmed backfill provenance instead of relabeling pictures as AI matches', () => {
    const local = buildReceiverLoopState('水', createBoards());
    const current = [
      { ...local.reviewItems[0], matchType: 'online', source: 'opensymbols' }
    ];
    const result = applyCommunicationAiResegmentation({
      text: '水',
      boards: createBoards(),
      currentReviewItems: current,
      response: { tokens: ['水'] }
    });
    expect(result.reviewItems[0]).toMatchObject({
      matchType: 'online',
      source: 'opensymbols'
    });
    const fresh = applyCommunicationAiResegmentation({
      text: '水',
      boards: createBoards(),
      currentReviewItems: [],
      response: { tokens: ['水'] }
    });
    expect(fresh.reviewItems[0].matchType).toBe('exact');
  });

  test('does not move a manual choice onto a split token or a changed source', () => {
    const boards = createBoards();
    const current = buildReceiverLoopState('喝水', boards, {
      preSegmented: ['喝水'],
      preserveSegments: true
    });
    const selected = {
      id: 'personal-action',
      displayLabel: '我的动作',
      tile: {
        id: 'personal-action',
        label: '我的动作',
        image: '/cached/action.png'
      }
    };
    const items = replaceReceiverReviewItem(
      current.reviewItems,
      current.reviewItems[0].id,
      selected
    );
    const split = applyCommunicationAiResegmentation({
      text: '喝水',
      boards,
      currentReviewItems: items,
      response: { tokens: ['喝', '水'] }
    });
    expect(split.reviewItems.every(item => item.tile !== selected)).toBe(true);
    const changed = applyCommunicationAiResegmentation({
      text: '喝水水',
      boards,
      currentReviewItems: items,
      response: { tokens: ['喝水', '水'] }
    });
    expect(changed.reviewItems.every(item => item.tile !== selected)).toBe(
      true
    );
  });

  test('builds a bounded current-request payload without previous conversations or feedback', () => {
    const output = Array.from({ length: 20 }, (_, index) => ({
      id: String(index),
      label: `词${index}`
    }));
    const request = buildCommunicationAiSentenceRequest({
      output,
      candidateCount: 99,
      context: {
        scene: 'rehab_clinic',
        turns: [
          {
            direction: 'express',
            text: '上一句',
            candidateFeedback: [
              { sentence: '符合意图', feedback: 'up' },
              { sentence: '不符合意图', feedback: 'down' },
              { sentence: '未评价', feedback: null }
            ]
          },
          {
            direction: 'receive',
            inputText: '未确认草稿',
            recordStatus: 'draft'
          }
        ]
      }
    });

    expect(request.pictogramLabels).toHaveLength(MAX_COMMUNICATION_AI_LABELS);
    expect(request.candidateCount).toBe(5);
    expect(request.context.recentSentences).toEqual([]);
    expect(request.context.candidateFeedback).toEqual([]);
    expect(request.context.scene).toBe('rehab_clinic');
    expect(
      buildCommunicationAiSentenceRequest({
        output,
        context: { scene: 'untrusted-location' }
      }).context.scene
    ).toBeUndefined();
  });

  test('keeps the local candidates when the online response is empty', () => {
    const localState = buildExpressionLoopState([{ id: 'water', label: '水' }]);

    expect(applyCommunicationAiSentenceResponse(localState, {})).toBe(
      localState
    );
    expect(
      applyCommunicationAiSentenceResponse(localState, {
        candidates: ['水。', '水。'],
        provider: 'test-ai'
      })
    ).toEqual(
      expect.objectContaining({
        candidateSentences: ['水。', '我的意思是：水。', '我想表达的是：水。'],
        candidateProvider: 'test-ai',
        isOfflineFallback: false,
        selectedIndex: null
      })
    );
  });

  test('requests three choices and keeps the first three distinct AI alternatives', () => {
    const output = [{ id: 'drink', label: '喝水' }];
    expect(buildCommunicationAiSentenceRequest({ output }).candidateCount).toBe(
      3
    );
    const state = applyCommunicationAiSentenceResponse(
      buildExpressionLoopState(output),
      {
        candidates: [
          '喝水。',
          '我的意思是：喝水。',
          '喝水。',
          '我想表达的是：喝水。',
          '我现在喝水。'
        ]
      }
    );
    expect(state.candidateSentences).toEqual([
      '喝水。',
      '我的意思是：喝水。',
      '我想表达的是：喝水。'
    ]);
  });

  test('reuses safe local choices after an older API or cached response adds degree/time', () => {
    const local = buildExpressionLoopState([
      { id: 'me', label: '我' },
      { id: 'pain', label: '痛' }
    ]);
    expect(
      applyCommunicationAiSentenceResponse(local, {
        candidates: ['我好痛。', '我现在很痛。']
      })
    ).toBe(local);
    const mixed = applyCommunicationAiSentenceResponse(local, {
      candidates: ['我现在很痛。', '我的意思是：我痛。']
    });
    expect(mixed.candidateSentences).toEqual([
      '我的意思是：我痛。',
      '我痛。',
      '我想表达的是：我痛。'
    ]);
    expect(mixed.aiCandidateIndices).toEqual([0]);
    expect(expressionProposal(mixed, 0)).toBe('ai');
    expect(expressionProposal(mixed, 1)).toBe('local');
    expect(expressionProposal(mixed, 2)).toBe('local');
  });

  test('N33 tracks aiCandidateIndices on online clarification responses separately from local rows', () => {
    const local = buildExpressionLoopState([
      { id: 'me', label: '我' },
      { id: 'water', label: '水' }
    ]);
    const next = applyOnlineExpressionClarifications(local, {
      candidates: ['请把水递给我。'],
      provider: 'test-ai'
    });
    expect(next.candidateSentences).toEqual([
      '我水。',
      '请把水递给我。',
      '我想喝水。'
    ]);
    expect(next.aiCandidateIndices).toEqual([1]);
    expect(expressionProposal(next, 0)).toBe('local');
    expect(expressionProposal(next, 1)).toBe('ai');
    expect(expressionProposal(next, 2)).toBe('local');
  });

  test('limits resegmentation to missing tokens and a bounded local vocabulary', () => {
    const boards = createBoards();
    const review = buildReceiverLoopState('想喝火星水', boards, {
      preSegmented: ['想', '喝', '火星', '水']
    });
    const request = buildCommunicationAiResegmentRequest({
      text: '想喝火星水',
      reviewItems: review.reviewItems,
      boards
    });

    expect(request.unmatchedTokens).toEqual(['火星']);
    expect(request.pictogramVocabulary.length).toBeLessThanOrEqual(
      MAX_COMMUNICATION_AI_VOCABULARY
    );
    expect(request.pictogramVocabulary).toEqual(
      expect.arrayContaining(['想', '喝', '水'])
    );
  });

  test('keeps unknown source words even when filtering them would improve match rate', () => {
    const boards = createBoards();
    const current = buildReceiverLoopState('想喝火星水', boards, {
      preSegmented: ['想', '喝', '火星', '水']
    });
    const applied = applyCommunicationAiResegmentation({
      currentReviewItems: current.reviewItems,
      response: {
        tokens: ['想', '喝', '火星', '水'],
        provider: 'test-ai'
      },
      text: '想喝火星水',
      boards
    });
    const rejected = applyCommunicationAiResegmentation({
      currentReviewItems: current.reviewItems,
      response: { tokens: ['不存在'] },
      text: '想喝火星水',
      boards
    });

    expect(applied.applied).toBe(true);
    expect(applied.reviewItems.map(item => item.token)).toEqual([
      '想',
      '喝',
      '火星',
      '水'
    ]);
    expect(applied.reviewItems.find(item => item.token === '火星').tile).toBe(
      null
    );
    expect(rejected.applied).toBe(false);
    expect(rejected.reviewItems).toBe(current.reviewItems);
  });

  test.each([
    ['别打针', ['打针']],
    ['喝水喝水', ['喝水']],
    ['我不是不想吃饭', ['我', '吃饭']],
    ['先吃药再喝水', ['先', '喝水', '再', '吃药']],
    ['喝水？', ['喝水']]
  ])(
    'rejects lossy output for %s and leaves the editable state untouched',
    (text, tokens) => {
      const current = buildReceiverLoopState(text, createBoards());
      const result = applyCommunicationAiResegmentation({
        text,
        response: { tokens },
        boards: createBoards(),
        currentReviewItems: current.reviewItems
      });
      expect(result.applied).toBe(false);
      expect(result.reviewItems).toBe(current.reviewItems);
    }
  );

  test.each([
    ['请把药喝了一点', ['请', '把', '药', '喝', '了', '一点'], ['请', '把', '药', '喝了', '一点'], ['喝']],
    ['喝水喝水', ['喝', '水', '喝', '水'], ['喝水', '喝水'], ['喝', '水', '喝', '水']]
  ])('keeps the current pictures when AI merges a pictured word in %s', (text, localTokens, tokens, pictured) => {
    const boards = createBoards();
    const local = buildReceiverLoopState(text, boards, {
      preSegmented: localTokens, preserveSegments: true, allowPartial: false
    });
    expect(local.reviewItems.filter(item => item.tile).map(item => item.token)).toEqual(pictured);
    const result = applyCommunicationAiResegmentation({
      text, boards, currentReviewItems: local.reviewItems, response: { tokens }
    });
    expect(result).toMatchObject({ applied: false, reason: 'picture-regression' });
    expect(result.reviewItems).toBe(local.reviewItems);
  });

  test('allows recovering a missing picture while preserving an existing picture', () => {
    const text = '请喝水';
    const boards = createBoards();
    const local = buildReceiverLoopState(text, boards, {
      preSegmented: ['请喝', '水'], preserveSegments: true, allowPartial: false
    });
    expect(local.reviewItems[0].tile).toBeNull();
    const result = applyCommunicationAiResegmentation({
      text, boards, currentReviewItems: local.reviewItems, response: { tokens: ['请', '喝', '水'] }
    });
    expect(result.applied).toBe(true);
    expect(result.reviewItems[1].tile.tile.id).toBe('drink');
    expect(result.reviewItems[2].tile).toBe(local.reviewItems[1].tile);
  });

  test('retains repeated occurrences and disables unsafe substring image matches', () => {
    const text = '喝水喝水开心果';
    const boards = [
      {
        id: 'test',
        tiles: [
          { id: 'water', label: '喝水', image: '/water.png' },
          { id: 'happy', label: '开心', image: '/happy.png' }
        ]
      }
    ];
    const result = applyCommunicationAiResegmentation({
      text,
      response: { tokens: ['喝水', '喝水', '开心果'] },
      boards,
      currentReviewItems: []
    });
    expect(result.applied).toBe(true);
    expect(result.reviewItems.map(item => item.token)).toEqual([
      '喝水',
      '喝水',
      '开心果'
    ]);
    expect(result.reviewItems[2].tile).toBe(null);
    expect(result.requiresConfirmation).toBe(true);
  });

  test('validates source identity, Unicode spans and supported response versions', () => {
    const text = '🙂喝水 喝水？';
    const normalized = normalizeResegmentResponse(text, {
      tokens: ['🙂', '喝水', ' ', '喝水', '？']
    });
    expect(normalized.segments[0]).toEqual({ start: 0, end: 1, surface: '🙂' });
    expect(normalizeResegmentResponse(text, normalized)).toEqual(normalized);
    expect(
      normalizeResegmentResponse(text, {
        ...normalized,
        sourceText: '另一个原文'
      })
    ).toBe(null);
    expect(
      normalizeResegmentResponse(text, { ...normalized, contractVersion: 99 })
    ).toBe(null);
    expect(
      normalizeResegmentResponse(text, {
        ...normalized,
        segments: [{ start: 0, end: 2, surface: '🙂' }]
      })
    ).toBe(null);
    expect(
      normalizeResegmentResponse('🙂', { tokens: ['\ud83d', '\ude42'] })
    ).toBe(null);
    expect(validateResegmentSource('水'.repeat(121))).toBe(false);
    expect(
      buildCommunicationAiResegmentRequest({
        text: '水'.repeat(121),
        boards: []
      }).text
    ).toHaveLength(121);
  });

  test('phase 1: defines 1.5s soft timeout and classifies fallback errors accurately', () => {
    expect(COMMUNICATION_AI_SOFT_TIMEOUT_MS).toBe(1500);
    expect(
      isCommunicationAiFallbackError({ code: 'AI_REQUEST_TIMEOUT', isTimeout: true })
    ).toBe(true);
    expect(isCommunicationAiFallbackError({ name: 'AbortError' })).toBe(true);
    expect(isCommunicationAiFallbackError({ code: 'ERR_CANCELED' })).toBe(true);
    expect(isCommunicationAiFallbackError({ response: { status: 503 } })).toBe(
      true
    );
    expect(isCommunicationAiFallbackError({ code: 'ERR_NETWORK' })).toBe(true);
    expect(isCommunicationAiFallbackError({ response: { status: 422 } })).toBe(
      false
    );
    expect(isCommunicationAiFallbackError({ response: { status: 429 } })).toBe(
      false
    );
  });

  test('phase 2: passes bounded anonymized 1-3 recent sentences only when explicitly authorized', () => {
    const boards = [
      {
        id: 'people',
        tiles: [
          {
            id: 'p-1',
            label: '合成林安',
            communicationCategory: 'people',
            personId: 'person-1'
          },
          {
            id: 'p-2',
            label: '虚构乙澈',
            communicationCategory: 'people',
            personId: 'person-2'
          }
        ]
      }
    ];
    const output = [
      {
        id: 'p-1',
        label: '合成林安',
        communicationCategory: 'people',
        personId: 'person-1'
      },
      { id: 'water', label: '水' }
    ];
    const context = {
      scene: 'hospital',
      turns: [
        { direction: 'receive', text: '旧第一句会被截断。' },
        { direction: 'receive', text: '合成林安在病房302床吗？电话13800138000' },
        { direction: 'express', text: '草稿不得外发', recordStatus: 'draft' },
        { direction: 'receive', text: '虚构乙澈说门牌Q777，邮箱a@b.com。' },
        { direction: 'receive', text: '你要我把水递给你吗？' }
      ],
      candidateFeedback: [{ sentence: '敏感反馈', feedback: 'down' }]
    };

    const blocked = buildCommunicationAiSentenceRequest({
      output,
      boards,
      candidateMode: 'clarification',
      context
    });
    expect(blocked.context.recentSentences).toEqual([]);
    expect(blocked.context.candidateFeedback).toEqual([]);

    const authorized = buildCommunicationAiSentenceRequest({
      output,
      boards,
      candidateMode: 'clarification',
      allowClarificationContext: true,
      context
    });
    expect(authorized.context.recentSentences).toHaveLength(3);
    expect(authorized.context.recentSentences[0]).toContain('⟦P1⟧');
    expect(authorized.context.recentSentences[0]).not.toContain('合成林安');
    expect(authorized.context.recentSentences[0]).not.toContain('13800138000');
    expect(authorized.context.recentSentences[0]).not.toContain('302床');
    expect(authorized.context.recentSentences[1]).toContain('某人');
    expect(authorized.context.recentSentences[1]).not.toContain('虚构乙澈');
    expect(authorized.context.recentSentences[1]).not.toContain('Q777');
    expect(authorized.context.recentSentences[1]).not.toContain('a@b.com');
    expect(authorized.context.recentSentences[2]).toBe('你要我把水递给你吗？');
    expect(authorized.context.candidateFeedback).toEqual([]);
    expect(JSON.stringify(authorized)).not.toMatch(
      /合成林安|虚构乙澈|13800138000|302床|Q777|a@b\.com|草稿不得外发|敏感反馈/
    );
    expect(
      Array.from(sanitizeClarificationContextSentence('字'.repeat(150))).length
    ).toBe(80);
  });

  test('phase 3: builds whitelisted recommend-tiles payload and drops hallucinated IDs', () => {
    const boards = [
      {
        id: 'home',
        tiles: [
          { id: 'me', label: '我', image: '/me.png' },
          { id: 'drink', label: '喝', image: '/drink.png' },
          { id: 'water', label: '水', image: '/water.png' },
          { id: 'nav', label: '更多', loadBoardId: 'more' },
          {
            id: 'private-p',
            label: '合成林安',
            personId: 'secret-1',
            communicationCategory: 'people',
            image: 'private://p.png'
          }
        ]
      }
    ];
    const req = buildCommunicationAiRecommendTilesRequest({
      output: [
        { id: 'me', label: '我' },
        {
          id: 'private-p',
          label: '合成林安',
          personId: 'secret-1',
          communicationCategory: 'people'
        }
      ],
      boards,
      activeBoardId: 'home',
      context: { scene: 'home' },
      limit: 6
    });
    expect(req.selectedLabels).toEqual(['我', '⟦P1⟧']);
    expect(req.candidates.map(c => c.id)).toEqual(['drink', 'water']);
    expect(JSON.stringify(req)).not.toMatch(/合成林安|secret-1|private:\/\/p\.png|\/water\.png/);

    const localTiles = [
      { id: 'drink', label: '喝', image: '/drink.png' },
      { id: 'water', label: '水', image: '/water.png' }
    ];
    const filtered = filterWhitelistedTileRecommendations(
      {
        tileIds: ['hallucinated-999', 'water', 'water', 'drink', 123],
        provider: 'fast-slm'
      },
      localTiles,
      { limit: 6 }
    );
    expect(filtered.isOfflineFallback).toBe(false);
    expect(filtered.tiles.map(t => t.id)).toEqual(['water', 'drink']);
    expect(filtered.rejectedIds).toEqual(['hallucinated-999', '123']);
    expect(filtered.tiles[0]).toBe(localTiles[1]);

    const allHallucinated = filterWhitelistedTileRecommendations(
      { tileIds: ['ghost-1', 'ghost-2'] },
      localTiles
    );
    expect(allHallucinated.isOfflineFallback).toBe(true);
    expect(allHallucinated.tiles).toEqual([]);
    expect(
      mergeTileRecommendationsWithLocal(allHallucinated, localTiles).map(
        t => t.id
      )
    ).toEqual(['drink', 'water']);
  });
});
