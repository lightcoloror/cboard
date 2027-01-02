import fs from 'fs';
import path from 'path';
import boards from '../../api/boards.json';
import { boardPreferenceStorage } from '../../demoMode';
import { createMigrate } from 'redux-persist';
import { boardMigrations } from '../../reducers';
import { defaultsBeforeBatch3FivePictures } from './defaultGalleryMigration';
import { getPictogramAttribution } from './pictogramAttribution';
import { mayAnimate } from '../../components/Board/animatedTileMedia';
import { analyzeSemanticDiff } from './semanticDiffGuard';
import { segmentChineseCommunicationText } from './segmentation';
import {
  buildPartnerExpressionChoices,
  dedupeOverlappingLabelPrefixes,
  filterFaithfulExpressionCandidates,
  generateCommunicationCandidateSentences,
  preservesExpressionMeaning
} from './phraseSuggestions';
import {
  canUseTileAudioForSentence,
  createExpressionPlaybackFrames
} from './expressionPlayback';
import { buildSelectedTileAutoReadPlan } from './selectedTileAutoRead';
import {
  applyCommunicationAiSentenceResponse,
  buildCommunicationAiRecommendTilesRequest,
  buildCommunicationAiSentenceRequest,
  collectRecommendCandidateTiles
} from './communicationAi';
import { buildExpressionLoopState } from './expressionPipeline';
import {
  AI_ASSISTANCE_PREFERENCES_STORAGE_KEY,
  AI_CONTEXT_DATA_MODES,
  loadAiAssistancePreferences,
  normalizeCommunicationPreferences,
  saveAiAssistancePreferences,
  updateAiAssistancePreferences
} from './communicationPreferences';

describe('Wave 27 batch-3 5 assets + R2 frontend fixes + overlap de-stutter + unified AI prefs', () => {
  afterEach(() => {
    try {
      boardPreferenceStorage().removeItem(AI_ASSISTANCE_PREFERENCES_STORAGE_KEY);
    } catch (_) {}
  });

  test('Block 1: batch-3 5 assets exist on disk, 3 webp assets are animated-capable, and v26 migrates drop-item', async () => {
    const publicDir = path.join(process.cwd(), 'public/symbols/tuyujia');
    for (const file of [
      'warm-water.svg',
      'search-missing.svg',
      'window-open.webp',
      'window-close.webp',
      'drop-item.webp'
    ]) {
      expect(fs.existsSync(path.join(publicDir, file))).toBe(true);
    }

    for (const animId of ['window-open', 'window-close', 'drop-item']) {
      const src = `/symbols/tuyujia/${animId}.webp`;
      expect(mayAnimate(src)).toBe(true);
      expect(
        getPictogramAttribution({
          pictogramProvider: 'tuyujia',
          pictogramOriginalId: animId,
          image: src
        })
      ).toMatchObject({
        provider: 'tuyujia',
        originalId: animId,
        sourceUrl: src
      });
    }

    const v25Boards = defaultsBeforeBatch3FivePictures(boards.advanced);
    const v25House = v25Boards.find(board => board.id === 'SywlK6Phv6Z');
    expect(
      v25House.tiles.find(tile => tile.id === 'tuyujia-builtin-drop').image
    ).toBe('/symbols/tuyujia/drop-item.svg');

    const migrated = await createMigrate(boardMigrations)(
      {
        _persist: { version: 25, rehydrated: true },
        board: { boards: [v25House], syncMeta: {} }
      },
      26
    );
    expect(
      migrated.board.boards[0].tiles.find(
        tile => tile.id === 'tuyujia-builtin-drop'
      ).image
    ).toBe('/symbols/tuyujia/drop-item.webp');
  });

  test('Block 2a: semanticDiffGuard catches 今晚→明晚 and ignores Cantonese polite phrases', () => {
    expect(analyzeSemanticDiff('今晚吃饭', '明晚吃饭')).toMatchObject({
      hasMeaningChange: true,
      changedCategories: ['time']
    });
    expect(analyzeSemanticDiff('唔好意思', '不好意思')).toMatchObject({
      hasMeaningChange: false,
      changedCategories: []
    });
    expect(
      analyzeSemanticDiff('唔该帮我拿水', '请帮我拿水').changedCategories
    ).toEqual([]);
    expect(
      analyzeSemanticDiff('唔該你帮我开窗', '请你帮我开窗').changedCategories
    ).toEqual([]);
  });

  test('Block 2b: offline segmentation preserves ⟦P1⟧ placeholder and 摇高床头 intact', () => {
    const markerSeg = segmentChineseCommunicationText('请帮⟦P1⟧拿眼镜盒');
    expect(markerSeg.segments).toContain('⟦P1⟧');
    expect(markerSeg.segments).not.toContain('⟦');
    expect(markerSeg.segments).not.toContain('P1');
    expect(markerSeg.segments).not.toContain('⟧');

    const careSeg = segmentChineseCommunicationText('先帮我摇高床头');
    expect(careSeg.segments).toContain('摇高床头');
    expect(careSeg.segments).not.toContain('高床');
  });

  test('Block 2c: safe clause pause commas pass fidelity while dangling negation pause is blocked', () => {
    const labels = ['我', '今天', '想', '喝水'];
    expect(preservesExpressionMeaning(labels, '我今天，想喝水。')).toBe(true);
    expect(
      filterFaithfulExpressionCandidates(labels, ['我今天，想喝水。'])
    ).toEqual(['我今天，想喝水。']);

    const localState = buildExpressionLoopState(
      labels.map((label, i) => ({ id: `t${i}`, label })),
      3
    );
    const applied = applyCommunicationAiSentenceResponse(
      localState,
      { candidates: ['我今天，想喝水。'], provider: 'cboard-api-ai' },
      3
    );
    expect(applied.candidateSentences[0]).toBe('我今天，想喝水。');

    expect(
      preservesExpressionMeaning(['不要', '吃药'], '不要，吃药。')
    ).toBe(false);
  });

  test('Block 2d: overlapping prefix de-stuttering fixes 我+想+我想上厕所 across sentence & speech while preserving repeats and negation', () => {
    expect(dedupeOverlappingLabelPrefixes(['我', '想', '我想上厕所'])).toEqual([
      '我想上厕所'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['我想', '我想上厕所'])).toEqual([
      '我想上厕所'
    ]);
    // Preserve single-card emphasis repeat & unsafe/pure negation prefix merge
    expect(dedupeOverlappingLabelPrefixes(['喝水', '喝水'])).toEqual([
      '喝水',
      '喝水'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['不', '不好意思'])).toEqual([
      '不',
      '不好意思'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['不', '不痛'])).toEqual([
      '不',
      '不痛'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['不要', '不要喝水'])).toEqual([
      '不要',
      '不要喝水'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['没', '没痛'])).toEqual([
      '没',
      '没痛'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['不是', '不是这个'])).toEqual([
      '不是',
      '不是这个'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['唔', '唔痛'])).toEqual([
      '唔',
      '唔痛'
    ]);
    expect(dedupeOverlappingLabelPrefixes(['我', '不想', '我不想吃'])).toEqual([
      '我不想吃'
    ]);
    expect(preservesExpressionMeaning(['不', '不痛'], '不痛。')).toBe(false);
    expect(generateCommunicationCandidateSentences(['不', '不痛'])[0]).toBe(
      '不不痛。'
    );
    expect(
      createExpressionPlaybackFrames([
        { id: 'n1', label: '不' },
        { id: 'n2', label: '不痛' }
      ])
    ).toEqual([{ type: 'speech', text: '不 不痛' }]);
    expect(
      buildSelectedTileAutoReadPlan(
        [
          { id: 'n1', label: '不' },
          { id: 'n2', label: '不痛' }
        ],
        { enabled: true }
      ).text
    ).toBe('不 不痛');

    const threeCards = [
      { id: 'c1', label: '我' },
      { id: 'c2', label: '想' },
      { id: 'c3', label: '我想上厕所' }
    ];
    expect(
      generateCommunicationCandidateSentences(threeCards.map(c => c.label))[0]
    ).toBe('我想上厕所。');
    expect(buildPartnerExpressionChoices(threeCards).localSentence).toBe(
      '我想上厕所。'
    );
    expect(createExpressionPlaybackFrames(threeCards)).toEqual([
      { type: 'speech', text: '我想上厕所' }
    ]);
    expect(
      buildSelectedTileAutoReadPlan(threeCards, { enabled: true }).text
    ).toBe('我想上厕所');
    expect(
      canUseTileAudioForSentence(
        [
          { id: 'c1', label: '我' },
          { id: 'c2', label: '想' },
          { id: 'c3', label: '我想上厕所', sound: 'local://toilet.mp3' }
        ],
        '我想上厕所。'
      )
    ).toBe(true);
  });

  test('Block 2e & 3: recommend request puts scene in context.scene, sends selectedTileIds, and gates private tile names + 3-tier context', () => {
    const privateTile = {
      id: 'priv-mom',
      label: '陈姨',
      personId: 'person-chen',
      image: 'data:image/jpeg;base64,PRIVATE_PHOTO_NEVER_UPLOAD'
    };
    const publicTile = { id: 'pub-water', label: '温水', image: '/symbols/tuyujia/warm-water.svg' };
    const selectedTile = { id: 'sel-me', label: '我' };
    const sampleBoards = [{ id: 'root', tiles: [selectedTile, privateTile, publicTile] }];

    // Default: private tile excluded
    const defaultCandidates = collectRecommendCandidateTiles({
      boards: sampleBoards,
      activeBoardId: 'root',
      output: [selectedTile]
    });
    expect(defaultCandidates.map(t => t.id)).toEqual(['pub-water']);

    // Opt-in: private tile included with id & label only (zero image data in request)
    const reqWithPrivate = buildCommunicationAiRecommendTilesRequest({
      output: [selectedTile],
      boards: sampleBoards,
      activeBoardId: 'root',
      context: {
        scene: 'hospital',
        recentSentences: ['陈姨刚才问你要不要喝温水']
      },
      includePrivateTileNames: true,
      aiContextDataMode: 'raw',
      limit: 6
    });
    expect(reqWithPrivate.scene).toBeUndefined();
    expect(reqWithPrivate.context).toEqual({
      scene: 'hospital',
      recentSentences: ['陈姨刚才问你要不要喝温水']
    });
    expect(reqWithPrivate.selectedTileIds).toEqual(['sel-me']);
    expect(reqWithPrivate.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'priv-mom', label: '陈姨' }),
        expect.objectContaining({ id: 'pub-water', label: '温水' })
      ])
    );
    expect(JSON.stringify(reqWithPrivate)).not.toContain('PRIVATE_PHOTO_NEVER_UPLOAD');
    expect(reqWithPrivate.candidates.every(c => !('image' in c))).toBe(true);

    // 3-tier clarification context: off vs redacted vs raw
    const baseSentenceArgs = {
      output: [{ id: 'me', label: '我' }, { id: 'water', label: '水' }],
      boards: sampleBoards,
      candidateMode: 'clarification',
      context: {
        scene: 'home',
        recentSentences: ['陈姨电话13800138000问你要不要喝水']
      }
    };
    const offReq = buildCommunicationAiSentenceRequest({
      ...baseSentenceArgs,
      aiContextDataMode: 'off'
    });
    expect(offReq.context.recentSentences).toEqual([]);

    const redactedReq = buildCommunicationAiSentenceRequest({
      ...baseSentenceArgs,
      aiContextDataMode: 'redacted'
    });
    expect(redactedReq.context.recentSentences[0]).not.toContain('陈姨');
    expect(redactedReq.context.recentSentences[0]).not.toContain('13800138000');

    const rawReq = buildCommunicationAiSentenceRequest({
      ...baseSentenceArgs,
      aiContextDataMode: 'raw'
    });
    expect(rawReq.context.recentSentences[0]).toContain('陈姨');
    expect(JSON.stringify(rawReq)).not.toContain('PRIVATE_PHOTO_NEVER_UPLOAD');

    // Persistence in boardPreferenceStorage() + legacy migration
    expect(
      normalizeCommunicationPreferences({ aiClarificationContextEnabled: true })
        .aiContextDataMode
    ).toBe(AI_CONTEXT_DATA_MODES.redacted);

    expect(loadAiAssistancePreferences()).toMatchObject({
      aiContextDataMode: 'off',
      aiRecommendPrivateTileNames: false,
      aiSentencePolishEnabled: true,
      aiTileRecommendationEnabled: true,
      aiResegmentationEnabled: true
    });
    saveAiAssistancePreferences({
      aiContextDataMode: 'raw',
      aiRecommendPrivateTileNames: true,
      aiTileRecommendationEnabled: false
    });
    expect(loadAiAssistancePreferences()).toMatchObject({
      aiContextDataMode: 'raw',
      aiClarificationContextEnabled: true,
      aiRecommendPrivateTileNames: true,
      aiTileRecommendationEnabled: false
    });
    updateAiAssistancePreferences({ aiContextDataMode: 'redacted' });
    expect(loadAiAssistancePreferences().aiContextDataMode).toBe('redacted');
  });
});
