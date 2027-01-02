import { analyzeSemanticDiff } from './semanticDiffGuard';
import {
  buildSanitizedErrorEntry,
  getAppBuildIdentifier,
  resetClientErrorTelemetryState,
  resolveClientErrorChannel,
  sanitizeErrorText,
  sendAnonymousErrorReport,
  setAnonymousErrorReportingEnabled
} from './clientErrorTelemetry';
import {
  applyCommunicationAiSentenceResponse,
  buildCommunicationAiRecommendTilesRequest,
  collectRecommendCandidateTiles,
  sanitizeClarificationContextSentence
} from './communicationAi';
import {
  normalizeResegmentResponse,
  validateResegmentSource
} from './resegmentationContract';
import { buildLocalDialectNormalization } from './dialectNormalization';
import { projectReceiverSource } from './receiverSource';
import {
  buildExpressionClarificationChoices,
  buildLocalActionSequence,
  dedupeOverlappingLabelPrefixes,
  preservesExpressionMeaning
} from './phraseSuggestions';
import {
  buildExpressionLoopState,
  buildPartnerExpressionLoopState,
  evaluateClarificationHighlightSignal
} from './expressionPipeline';
import {
  UNDO_SNACKBAR_DURATION_MS,
  getUndoSnackbarState,
  resetUndoSnackbarBus,
  showUndoSnackbar,
  triggerUndoSnackbar
} from './undoSnackbarBus';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  createDevicePrivatePictogramAttribution
} from './pictogramAttribution';

const toOutput = labels =>
  labels.map((label, idx) => ({ id: `card-${idx}`, label }));

describe('320-case adversarial eval Web P0/P1/P2 regressions', () => {
  describe('P0: semanticDiffGuard clinical safety & zero-width defense', () => {
    test('preserves decimal points and time colons while equating canonical amounts/times', () => {
      expect(analyzeSemanticDiff('降压药吃1.5片', '降压药吃15片')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });
      expect(analyzeSemanticDiff('糖浆2.5ml', '糖浆25ml')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });
      expect(analyzeSemanticDiff('8:30吃药', '9:30吃药')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['time'])
      });

      expect(analyzeSemanticDiff('降压药吃半片', '降压药吃0.5片')).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
      expect(analyzeSemanticDiff('阿司匹林10mg', '阿司匹林十毫克')).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
      expect(analyzeSemanticDiff('早上十点吃药', '早上10点吃药')).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
      expect(analyzeSemanticDiff('餐前吃二甲双胍', '饭前吃二甲双胍')).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
    });

    test('blocks clinical opposite polarity, chronic drug swaps, and multiplier dosage changes', () => {
      expect(analyzeSemanticDiff('别停药', '不要吃药')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation', 'medication'])
      });
      expect(analyzeSemanticDiff('咪停药', '不要吃药')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation', 'medication'])
      });
      expect(analyzeSemanticDiff('早上吃拜新同', '早上吃东西')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['medication'])
      });
      expect(analyzeSemanticDiff('我吃拜新同', '我吃氯吡格雷')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['medication'])
      });
      expect(analyzeSemanticDiff('我每天吃氯吡格雷', '我每天吃这个')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['medication'])
      });
      expect(analyzeSemanticDiff('医生说降压药加倍', '医生说降压药减半')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });
      expect(analyzeSemanticDiff('今晚胰岛素加倍', '今晚胰岛素照常')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['dosage'])
      });
    });

    test('catches anonymous person swaps, 没事->没吃, 您 omission, and zero-width bypasses without dialect false positives', () => {
      expect(analyzeSemanticDiff('叫⟦P1⟧来一下', '叫⟦P2⟧来一下')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['personRole'])
      });
      expect(analyzeSemanticDiff('我没事', '我没吃')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });
      expect(analyzeSemanticDiff('我没事', '我没事。')).toMatchObject({
        hasMeaningChange: false,
        changedCategories: []
      });
      expect(analyzeSemanticDiff('请您叫医生来', '请叫医生来')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['personRole'])
      });

      // Zero-width / invisible character bypass defense
      expect(analyzeSemanticDiff('我停\u200B止吃药', '我吃药')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });
      expect(analyzeSemanticDiff('医嘱禁\u200B止服用', '医嘱服用')).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining(['negation'])
      });
      expect(
        analyzeSemanticDiff(
          '明\u200B天给妈\u200B妈吃2\u200B毫克阿\u200B司\u200B匹\u200B林',
          '今天给爸爸吃20毫克布洛芬'
        )
      ).toMatchObject({
        hasMeaningChange: true,
        changedCategories: expect.arrayContaining([
          'time',
          'personRole',
          'dosage',
          'medication'
        ])
      });

      // Benign dialect parity pairs must not false-positive
      const benignPairs = [
        ['一阵间帮我落床', '一会儿帮我下床'],
        ['我今朝未食降压药', '我今天早上未吃降压药'],
        ['依家头好晕', '现在头好晕'],
        ['佢话夜晚唔好饮冻水', '他说晚上不要喝冷水'],
        ['屋企人帮我拿药', '家人帮我拿药'],
        ['唔使客气，我冇事啦', '不用客气，我没事']
      ];
      benignPairs.forEach(([src, dst]) => {
        expect(analyzeSemanticDiff(src, dst)).toMatchObject({
          hasMeaningChange: false,
          changedCategories: []
        });
      });
    });
  });

  describe('P0/P1: clientErrorTelemetry PII scrubbing & backend payload contract', () => {
    beforeEach(() => {
      window.localStorage.clear();
      resetClientErrorTelemetryState();
    });

    test('redacts 18-digit X/x IDs, segmented phones, MRNs, and English names without mangling error types', () => {
      const idOut = sanitizeErrorText(
        'id1=110101199001011234 id2=11010119900101123X id3=11010119900101123x',
        300
      );
      expect(idOut).not.toContain('110101199001011234');
      expect(idOut).not.toContain('11010119900101123X');
      expect(idOut).not.toContain('11010119900101123x');

      const phoneOut = sanitizeErrorText(
        'tel=138-0013-8000 backup=+86 138 0013 8000 alt=138 00138000 alt2=138-00138000',
        300
      );
      expect(phoneOut).not.toContain('138-0013-8000');
      expect(phoneOut).not.toContain('138 0013 8000');
      expect(phoneOut).not.toContain('138 00138000');
      expect(phoneOut).not.toContain('138-00138000');

      const mrnOut = sanitizeErrorText(
        '病历号:MRN20260819 住院号:ZY-88412 MRN=A123456 HOSP-99812',
        300
      );
      expect(mrnOut).not.toContain('MRN20260819');
      expect(mrnOut).not.toContain('ZY-88412');
      expect(mrnOut).not.toContain('A123456');
      expect(mrnOut).not.toContain('HOSP-99812');

      const nameOut = sanitizeErrorText(
        'TypeError for 患者李明 (Leo Li), patient: John Doe failed',
        300
      );
      expect(nameOut).toContain('TypeError');
      expect(nameOut).not.toContain('李明');
      expect(nameOut).not.toContain('Leo Li');
      expect(nameOut).not.toContain('John Doe');
    });

    test('emits backend-compatible channel and @-free appVersion on buildSanitizedErrorEntry and POST payload', async () => {
      const version = getAppBuildIdentifier();
      expect(version).not.toContain('@');
      expect(version).toMatch(/^[0-9A-Za-z._-]{1,48}$/);
      expect(['web', 'beta']).toContain(resolveClientErrorChannel());

      const entry = buildSanitizedErrorEntry({
        source: 'window-error',
        message: 'TypeError: synthetic failure'
      });
      expect(['web', 'beta']).toContain(entry.channel);
      expect(entry.appVersion).not.toContain('@');
      expect(entry.appVersion).toMatch(/^[0-9A-Za-z._-]{1,48}$/);
      expect(entry.errorName).toBe('Error');

      setAnonymousErrorReportingEnabled(true);
      const fetchMock = jest.fn(() => Promise.resolve({ ok: true }));
      const res = await sendAnonymousErrorReport(
        { ...entry, appVersion: 'beta@abc1234' },
        {
          fetchImpl: fetchMock,
          apiUrl: 'https://beta.tuyujia.test/api/',
          now: () => 200000
        }
      );
      expect(res).toEqual({ sent: true });
      const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(['web', 'beta', 'weapp']).toContain(sentBody.channel);
      expect(sentBody.appVersion).toBe('beta-abc1234');
      expect(sentBody.appVersion).toMatch(/^[0-9A-Za-z._-]{1,48}$/);
      expect(sentBody.errorName).toBe('Error');
      expect(sentBody.errorCode).toBe('window-error');
    });
  });

  describe('P1/P2: communicationAi & resegmentationContract hardening', () => {
    test('filters ALL device-private tiles regardless of category when includePrivateTileNames=false', () => {
      const medicalPrivateTile = {
        id: 't_item_private',
        label: '张三的降压药',
        communicationCategory: 'medical',
        pictogramAttribution: createDevicePrivatePictogramAttribution({
          boardId: 'root',
          tileId: 't_item_private',
          label: '张三的降压药'
        })
      };
      const shorthandPrivateTile = {
        id: 't_item_private_short',
        label: '李四的病历本',
        communicationCategory: 'medical',
        pictogramProvider: DEVICE_PRIVATE_PICTOGRAM_PROVIDER
      };
      const publicTile = { id: 't_water', label: '温水' };
      const candidates = collectRecommendCandidateTiles({
        candidateTiles: [medicalPrivateTile, shorthandPrivateTile, publicTile],
        output: [],
        includePrivateTileNames: false
      });
      expect(candidates.map(t => t.id)).toEqual(['t_water']);
    });

    test('redacts MRN, segmented phone, Bearer/JWT, data:image, unregistered names, and output-only personId names', () => {
      const s1 = sanitizeClarificationContextSentence(
        '患者张伟病历号BL202601电话138-0013-8000张阿姨联系John Doe'
      );
      expect(s1).not.toContain('张伟');
      expect(s1).not.toContain('BL202601');
      expect(s1).not.toContain('138-0013-8000');
      expect(s1).not.toContain('张阿姨');
      expect(s1).not.toContain('John Doe');

      const s2 = sanitizeClarificationContextSentence(
        'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig123 data:image/jpeg;base64,/9j/4AAQSkZJRg=='
      );
      expect(s2).not.toContain('eyJhbGciOiJIUzI1NiJ9');
      expect(s2).not.toContain('data:image/jpeg');

      // Output-only private personId name must be redacted from recentSentences in recommendTiles
      const req = buildCommunicationAiRecommendTilesRequest({
        output: [{ id: 'out-person-1', label: '陈伯伯', personId: 'p-chen' }],
        boards: [{ id: 'root', tiles: [{ id: 't_water', label: '水' }] }],
        aiContextDataMode: 'redacted',
        context: { recentSentences: ['陈伯伯说要喝水'] }
      });
      expect(req.context.recentSentences[0]).not.toContain('陈伯伯');
      expect(req.context.recentSentences[0]).toContain('⟦P1⟧');
    });

    test('dedupes selectedTileIds before slicing to 12, rejects URI id/label, and truncates safely by code points', () => {
      const repeatedOutput = [
        ...Array.from({ length: 12 }, () => ({ id: 't_water', label: '水' })),
        { id: 't_warm', label: '温水' }
      ];
      const req = buildCommunicationAiRecommendTilesRequest({
        output: repeatedOutput,
        candidateTiles: [
          { id: 't_water', label: '水' },
          { id: 't_warm', label: '温水' },
          { id: 'https://evil.test/img.png', label: '正常' },
          { id: 't_uri_label', label: 'data:image/png;base64,AAA' },
          { id: 't_emoji', label: `${'水'.repeat(23)}😀` },
          { id: 't_emoji_over', label: `${'水'.repeat(24)}😀` }
        ]
      });
      expect(req.selectedTileIds).toEqual(['t_water', 't_warm']);
      const ids = req.candidates.map(c => c.id);
      expect(ids).toEqual(['t_emoji', 't_emoji_over']);
      expect(req.candidates[0].label).toBe(`${'水'.repeat(23)}😀`);
      expect(req.candidates[1].label).toBe('水'.repeat(24));
      // No lone UTF-16 surrogates
      req.candidates.forEach(c => {
        expect(/[\uD800-\uDFFF]/.test(c.label.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ''))).toBe(false);
      });

      // 70-code-point rare CJK (140 UTF-16 code units) passes candidate length check
      const rare70 = '𠮷'.repeat(70);
      const localState = buildExpressionLoopState([{ id: 'r1', label: rare70 }], 1);
      const applied = applyCommunicationAiSentenceResponse(
        localState,
        { candidates: [`${rare70}。`], provider: 'mock' },
        1
      );
      expect(applied.candidateSentences[0]).toBe(`${rare70}。`);
    });

    test('resegmentationContract checks code-point length and rejects control/zero-width-only strings', () => {
      expect(validateResegmentSource('😀'.repeat(80))).toBe(true);
      expect(validateResegmentSource('𠮷'.repeat(120))).toBe(true);
      expect(validateResegmentSource('𠮷'.repeat(121))).toBe(false);
      expect(validateResegmentSource('\u200B\u200C\u200D\u2060')).toBe(false);
      expect(validateResegmentSource('喝\u0000水')).toBe(false);
      expect(validateResegmentSource('喝\u0001水')).toBe(false);
      expect(validateResegmentSource('喝\u001b[31m水')).toBe(false);
      expect(validateResegmentSource('喝\u007f水')).toBe(false);
      expect(
        normalizeResegmentResponse('喝\u001b水', { tokens: ['喝', '\u001b', '水'] })
      ).toBeNull();
    });
  });

  describe('P1/P2: Cantonese, aphasia fragments, self-correction & undoSnackbarBus boundary', () => {
    test('normalizes 咪停药/未食/饮暖水/饮水吗 and prevents 我唔想呕 -> 我不恶心', () => {
      expect(
        buildLocalDialectNormalization('咪停药，医生话唔可以停', 'cantonese').normalizedText
      ).toBe('别停药，医生话不可以停');
      expect(projectReceiverSource('咪停药，医生话唔可以停').matchedText).toBe(
        '别停药，医生话不可以停'
      );

      expect(
        buildLocalDialectNormalization('我未食，肚好饿', 'cantonese').normalizedText
      ).toBe('我未吃，肚很饿');
      expect(projectReceiverSource('我未食，肚好饿').matchedText).toBe(
        '我未吃，肚很饿'
      );

      expect(
        buildLocalDialectNormalization('我想饮暖水', 'cantonese').normalizedText
      ).toBe('我想喝温水');
      expect(projectReceiverSource('我想饮暖水').matchedText).toBe('我想喝温水');

      expect(projectReceiverSource('你想饮水吗').matchedText).toBe('你想喝水吗');
      expect(projectReceiverSource('饮水机冇热水').matchedText).toBe('饮水机没有热水');

      expect(
        buildLocalDialectNormalization('我唔想呕', 'cantonese').normalizedText
      ).toBe('我不想呕');
      expect(projectReceiverSource('我唔想呕').matchedText).toBe('我不想呕');
      expect(
        buildLocalDialectNormalization('我好想呕', 'cantonese').normalizedText
      ).toBe('我好恶心');
      expect(
        buildLocalDialectNormalization('我想呕吐', 'cantonese').normalizedText
      ).toBe('我想呕吐');
    });

    test('blocks dangling negation commas, preserves multi-card negation prefixes, and keeps 改口 self-correction intact', () => {
      expect(
        preservesExpressionMeaning(['我', '不是', '不想', '吃药'], '我不是，不想吃药。')
      ).toBe(false);
      expect(
        preservesExpressionMeaning(['我', '不可以', '下床'], '我不可以，下床。')
      ).toBe(false);

      expect(dedupeOverlappingLabelPrefixes(['不是', '不', '不是不痛'])).toEqual([
        '不是',
        '不',
        '不是不痛'
      ]);

      const selfCorrectionState = buildPartnerExpressionLoopState(
        toOutput(['热水', '，', '不', '，', '要冷水'])
      );
      expect(selfCorrectionState.originalSentence).toBe('热水，改口：要冷水。');
      expect(selfCorrectionState.candidateSentences).toEqual([]);
      expect(selfCorrectionState.needsPartnerChoice).toBe(true);

      // P2-4 ward action sequence, chronic drug clarification, double negation highlight
      expect(buildLocalActionSequence(['摇高床头', '喝水'])).toEqual({
        sentence: '摇高床头，再喝水'
      });
      expect(buildExpressionClarificationChoices(['我', '不', '降压药'])).toEqual([
        '我不想吃降压药。',
        '那不是我的降压药。'
      ]);
      expect(
        evaluateClarificationHighlightSignal(toOutput(['不', '不痛']))
      ).toMatchObject({
        shouldHighlight: true,
        reason: 'polarity-conflict'
      });
    });

    test('undoSnackbarBus enforces strict elapsed-time expiry even when setTimeout callback is delayed', () => {
      resetUndoSnackbarBus();
      const baseNow = 1000000;
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(baseNow);
      const setTimeoutSpy = jest
        .spyOn(global, 'setTimeout')
        .mockImplementation(() => 12345);
      const clearTimeoutSpy = jest
        .spyOn(global, 'clearTimeout')
        .mockImplementation(() => {});

      try {
        // 4999ms: undo still succeeds
        const onUndo1 = jest.fn();
        const onExpire1 = jest.fn();
        showUndoSnackbar({ message: 'A', onUndo: onUndo1, onExpire: onExpire1 });
        nowSpy.mockReturnValue(baseNow + UNDO_SNACKBAR_DURATION_MS - 1);
        expect(triggerUndoSnackbar()).toBe(true);
        expect(onUndo1).toHaveBeenCalledTimes(1);
        expect(onExpire1).not.toHaveBeenCalled();

        // 5000ms (delayed timer): strictly rejected, settles onExpire once
        const onUndo2 = jest.fn();
        const onExpire2 = jest.fn();
        nowSpy.mockReturnValue(baseNow);
        showUndoSnackbar({ message: 'B', onUndo: onUndo2, onExpire: onExpire2 });
        nowSpy.mockReturnValue(baseNow + UNDO_SNACKBAR_DURATION_MS);
        expect(triggerUndoSnackbar()).toBe(false);
        expect(onUndo2).not.toHaveBeenCalled();
        expect(onExpire2).toHaveBeenCalledTimes(1);
        expect(getUndoSnackbarState().open).toBe(false);

        // 5001ms (delayed timer): strictly rejected, settles onExpire once
        const onUndo3 = jest.fn();
        const onExpire3 = jest.fn();
        nowSpy.mockReturnValue(baseNow);
        showUndoSnackbar({ message: 'C', onUndo: onUndo3, onExpire: onExpire3 });
        nowSpy.mockReturnValue(baseNow + UNDO_SNACKBAR_DURATION_MS + 1);
        expect(triggerUndoSnackbar()).toBe(false);
        expect(onUndo3).not.toHaveBeenCalled();
        expect(onExpire3).toHaveBeenCalledTimes(1);
      } finally {
        resetUndoSnackbarBus();
        nowSpy.mockRestore();
        setTimeoutSpy.mockRestore();
        clearTimeoutSpy.mockRestore();
      }
    });
  });
});
