import API from './api';
import { getStore } from '../store';
import {
  buildCommunicationAiSentenceRequest,
  DEFAULT_COMMUNICATION_AI_TIMEOUT_MS,
  MAX_COMMUNICATION_AI_TIMEOUT_MS,
  raceWithCommunicationRequestTimeout,
  resolveCommunicationRequestTimeout
} from '../common/communicationSupport/communicationAi';
import { buildPersonalPictogramTileDTO } from '../common/communicationSupport/pictogramMetadataSuggestion';
import { buildPartnerExpressionLoopState } from '../common/communicationSupport/expressionPipeline';
import {
  attachExpressionDraftRequest,
  createExpressionDraftService
} from '../common/communicationSupport/expressionDraft';

jest.mock('../store');
jest.mock('../components/Account/Login/Login.actions', () => ({
  logout: jest.fn(() => ({ type: 'SYNTHETIC_LOGOUT' }))
}));
jest.mock('../history', () => ({ push: jest.fn() }));
jest.unmock('axios');

describe('P02/R-017 clarification privacy, isCurrent guard, draft defense, and timeout', () => {
  const previousEnv = { ...process.env };
  const store = getStore();
  let previousUser;
  let previousAdapter;
  let previousCrypto;
  let adapter;

  beforeEach(() => {
    Object.keys(localStorage)
      .filter(key => key.startsWith('care-ai-request-v1:'))
      .forEach(key => localStorage.removeItem(key));
    previousUser = store.getState().app.userData;
    previousAdapter = API.axiosInstance.defaults.adapter;
    previousCrypto = global.crypto;
    global.crypto = require('crypto').webcrypto;
    process.env.REACT_APP_CARE_COLLABORATION = 'false';
    store.getState().app.userData = {
      id: 'synthetic-user-a',
      authToken: 'synthetic-token-a'
    };
    adapter = jest.fn(async config => ({
      data: {
        candidates: ['请把水递给我。', '我想喝水。'],
        tokens: ['想', '喝', '水'],
        normalizedText: '我想喝水',
        text: '识别结果'
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config
    }));
    API.axiosInstance.defaults.adapter = adapter;
  });

  afterEach(() => {
    jest.useRealTimers();
    API.axiosInstance.defaults.adapter = previousAdapter;
    global.crypto = previousCrypto;
    store.getState().app.userData = previousUser;
    process.env = { ...previousEnv };
    localStorage.removeItem('care-selection-v1:synthetic-user-a');
    localStorage.removeItem(
      'care-funding-v1:synthetic-user-a:profile-synthetic-a'
    );
  });

  test('P02/R-017: strips recentSentences, turns, feedback, and private photo/person details from clarification requests', () => {
    const privatePersonTile = buildPersonalPictogramTileDTO({
      id: 'private-person-1',
      boardId: 'private',
      category: 'people',
      label: '合成林安',
      image: 'synthetic-private://photo-secret-999'
    });
    const output = [
      privatePersonTile,
      { id: 'water', label: '水', image: '/symbols/water.svg' }
    ];
    const request = buildCommunicationAiSentenceRequest({
      output,
      candidateMode: 'clarification',
      context: {
        scene: 'hospital',
        recentSentences: [
          '合成门牌Q777。',
          '虚构乙澈，你要我把什么递给你？',
          '合成林安刚来过病房'
        ],
        turns: [
          { direction: 'receive', text: '合成门牌Q777。' },
          { direction: 'receive', text: '虚构乙澈，你要我把什么递给你？' }
        ],
        candidateFeedback: [{ sentence: '敏感旧反馈', feedback: 'down' }]
      }
    });

    expect(request).toEqual({
      contractVersion: 1,
      pictogramLabels: ['⟦P1⟧', '水'],
      candidateCount: 2,
      candidateMode: 'clarification',
      context: {
        recentSentences: [],
        candidateFeedback: [],
        scene: 'hospital'
      }
    });
    expect(Object.keys(request.context).sort()).toEqual([
      'candidateFeedback',
      'recentSentences',
      'scene'
    ]);
    const serialized = JSON.stringify(request);
    expect(serialized).not.toMatch(
      /合成林安|虚构乙澈|合成门牌Q777|photo-secret-999|private-person-1|敏感旧反馈|turns/
    );
  });

  test.each([
    ['recentSentences', req => { req.context.recentSentences = ['合成门牌Q777。']; }],
    ['candidateFeedback', req => { req.context.candidateFeedback = ['旧反馈']; }],
    ['turns', req => { req.context.turns = [{ text: '虚构乙澈' }]; }],
    ['extraKey', req => { req.context.extraNote = '病房号888'; }],
    ['missingContext', req => { delete req.context; }]
  ])(
    'P02/R-017: API directly blocks clarification payload containing %s with zero transport',
    async (_label, mutate) => {
      const req = buildCommunicationAiSentenceRequest({
        output: [
          { id: 'me', label: '我' },
          { id: 'water', label: '水' }
        ],
        candidateMode: 'clarification',
        context: { scene: 'hospital' }
      });
      mutate(req);

      await expect(
        API.generateCommunicationSentences(req, { isCurrent: () => true })
      ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
      expect(adapter).not.toHaveBeenCalled();
    }
  );

  test('P02/R-017: API blocks clarification requests missing or failing isCurrent before dispatch, in interceptor, and post-response', async () => {
    const makeReq = () =>
      buildCommunicationAiSentenceRequest({
        output: [
          { id: 'me', label: '我' },
          { id: 'water', label: '水' }
        ],
        candidateMode: 'clarification',
        context: { scene: 'hospital' }
      });

    // Missing isCurrent
    await expect(
      API.generateCommunicationSentences(makeReq())
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    // Returning false
    await expect(
      API.generateCommunicationSentences(makeReq(), { isCurrent: () => false })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    // Throwing guard
    await expect(
      API.generateCommunicationSentences(makeReq(), {
        isCurrent: () => {
          throw new Error('scope unavailable');
        }
      })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    expect(adapter).not.toHaveBeenCalled();

    // Context drifts between dispatch and request interceptor
    let current = true;
    const interceptor = API.axiosInstance.interceptors.request.use(config => {
      current = false;
      return config;
    });
    try {
      await expect(
        API.generateCommunicationSentences(makeReq(), {
          isCurrent: () => current
        })
      ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
      expect(adapter).not.toHaveBeenCalled();
    } finally {
      API.axiosInstance.interceptors.request.eject(interceptor);
    }

    // Context drifts while response is in flight
    let inflightCurrent = true;
    adapter.mockImplementationOnce(async config => {
      expect(config.assertRequestCurrent).toBeUndefined();
      inflightCurrent = false;
      return {
        data: { candidates: ['请把水递给我。', '我想喝水。'] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
      };
    });
    await expect(
      API.generateCommunicationSentences(makeReq(), {
        isCurrent: () => inflightCurrent
      })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    expect(adapter).toHaveBeenCalledTimes(1);

    // Auth token changes mid-flight
    adapter.mockImplementationOnce(async config => {
      store.getState().app.userData = {
        id: 'synthetic-user-b',
        authToken: 'synthetic-token-b'
      };
      return {
        data: { candidates: ['请把水递给我。', '我想喝水。'] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
      };
    });
    await expect(
      API.generateCommunicationSentences(makeReq(), { isCurrent: () => true })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
  });

  test('guards resegment, dialect normalization, dialect ASR, and OCR API calls with isCurrent', async () => {
    const file = new File(['synthetic'], 'sample.png', { type: 'image/png' });
    const audio = new File(['ID3audio'], 'sample.mp3', { type: 'audio/mpeg' });

    // Pre-dispatch stale guard -> zero adapter calls
    await expect(
      API.resegmentCommunicationText(
        { text: '想喝水' },
        { isCurrent: () => false }
      )
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    await expect(
      API.normalizeCommunicationDialectText(
        { text: '我想饮水', dialect: 'cantonese' },
        { isCurrent: () => false }
      )
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    await expect(
      API.recognizeCommunicationDialectAudio(audio, { isCurrent: () => false })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    await expect(
      API.recognizeCommunicationImageText(file, { isCurrent: () => false })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    expect(adapter).not.toHaveBeenCalled();

    // Post-response stale guard -> drops response
    let active = true;
    adapter.mockImplementationOnce(async config => {
      active = false;
      return {
        data: { text: '迟到的OCR结果' },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
      };
    });
    await expect(
      API.recognizeCommunicationImageText(file, { isCurrent: () => active })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  test('attachExpressionDraftRequest blocks legacy pre-fix clarification draft replay without mutating storage', () => {
    const output = [
      { id: 'me', label: '我' },
      { id: 'water', label: '水' }
    ];
    const fresh = () =>
      buildCommunicationAiSentenceRequest({
        output,
        candidateMode: 'clarification',
        context: { scene: 'hospital' }
      });

    for (const mode of ['history', 'mode', 'labels', 'extra', 'same']) {
      let stored = null;
      const service = createExpressionDraftService({
        repository: {
          loadCommunicationIdentity: () => ({
            workspaceId: 'w-synthetic',
            patientId: 'p-synthetic'
          }),
          loadExpressionDraft: () => stored,
          writeExpressionDraft: value => {
            stored = JSON.parse(JSON.stringify(value));
          }
        }
      });
      const body = JSON.parse(JSON.stringify(fresh()));
      if (mode === 'history') body.context.recentSentences = ['合成门牌Q777。'];
      if (mode === 'mode') delete body.candidateMode;
      if (mode === 'labels') body.pictogramLabels = ['旧卡'];
      if (mode === 'extra') body.extra = '旧字段';

      service.save({
        pipeline: buildPartnerExpressionLoopState(output, { localOnly: true }),
        pendingAi: {
          requestId: 'req-synthetic',
          fingerprint: 'fp-synthetic',
          scope: {},
          body
        }
      });
      const snapshotBefore = JSON.stringify(stored);
      if (mode === 'same') {
        expect(
          JSON.parse(
            JSON.stringify(attachExpressionDraftRequest(fresh(), service))
          )
        ).toEqual(body);
      } else {
        expect(() => attachExpressionDraftRequest(fresh(), service)).toThrow(
          expect.objectContaining({ code: 'AI_REQUEST_CONTEXT_CHANGED' })
        );
      }
      expect(JSON.stringify(stored)).toBe(snapshotBefore);
    }
  });

  test('enforces bounded request timeout and cleans up timers on settle or timeout', async () => {
    jest.useFakeTimers();

    expect(resolveCommunicationRequestTimeout(undefined)).toBe(
      DEFAULT_COMMUNICATION_AI_TIMEOUT_MS
    );
    expect(resolveCommunicationRequestTimeout(120000)).toBe(
      MAX_COMMUNICATION_AI_TIMEOUT_MS
    );

    const registered = new Set();
    const fast = raceWithCommunicationRequestTimeout(
      Promise.resolve('ok'),
      5000,
      {
        registerTimer: id => registered.add(id),
        unregisterTimer: id => registered.delete(id)
      }
    );
    await expect(fast).resolves.toBe('ok');
    expect(registered.size).toBe(0);

    // Hung API adapter rejects cleanly at timeout
    let capturedTimeout;
    adapter.mockImplementationOnce(config => {
      capturedTimeout = config.timeout;
      return new Promise(() => {});
    });
    const req = buildCommunicationAiSentenceRequest({
      output: [
        { id: 'me', label: '我' },
        { id: 'water', label: '水' }
      ],
      candidateMode: 'clarification',
      context: { scene: 'hospital' }
    });
    const pending = API.generateCommunicationSentences(req, {
      isCurrent: () => true,
      timeout: 3000
    });
    const caught = pending.catch(error => error);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    jest.advanceTimersByTime(3000);
    const timeoutError = await caught;
    expect(capturedTimeout).toBe(3000);
    expect(timeoutError).toMatchObject({
      code: 'AI_REQUEST_TIMEOUT',
      isTimeout: true
    });

    // In Care collaboration mode, timeout maps to AI_REQUEST_RESULT_UNKNOWN
    process.env.REACT_APP_CARE_COLLABORATION = 'true';
    localStorage.setItem(
      'care-selection-v1:synthetic-user-a',
      JSON.stringify({ id: 'profile-synthetic-a' })
    );
    localStorage.setItem(
      'care-funding-v1:synthetic-user-a:profile-synthetic-a',
      'funding-synthetic-a'
    );
    adapter.mockImplementationOnce(() => new Promise(() => {}));
    const carePending = API.generateCommunicationSentences(req, {
      isCurrent: () => true,
      timeout: 2500
    });
    const careCaught = carePending.catch(error => error);
    await Promise.resolve();
    jest.advanceTimersByTime(2500);
    const careError = await careCaught;
    expect(careError).toMatchObject({ code: 'AI_REQUEST_RESULT_UNKNOWN' });
  });

  test('phase 1/2/3: aborts timed-out requests, allows opted-in sanitized clarification context, and whitelists recommend-tiles', async () => {
    jest.useFakeTimers();

    // Stage 1: AbortController signal aborts on 1500ms timeout
    let capturedSignal;
    adapter.mockImplementationOnce(config => {
      capturedSignal = config.signal;
      return new Promise(() => {});
    });
    const resegPending = API.resegmentCommunicationText(
      { text: '想喝水' },
      { isCurrent: () => true, timeout: 1500 }
    );
    const resegCaught = resegPending.catch(error => error);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    expect(capturedSignal && capturedSignal.aborted).toBe(false);
    jest.advanceTimersByTime(1500);
    await expect(resegCaught).resolves.toMatchObject({
      code: 'AI_REQUEST_TIMEOUT',
      isTimeout: true
    });
    expect(capturedSignal && capturedSignal.aborted).toBe(true);

    // Stage 2: sanitized recentSentences allowed ONLY with allowClarificationContext: true
    const reqWithContext = buildCommunicationAiSentenceRequest({
      output: [
        { id: 'me', label: '我' },
        { id: 'water', label: '水' }
      ],
      candidateMode: 'clarification',
      allowClarificationContext: true,
      context: {
        scene: 'hospital',
        recentSentences: ['你要我把水递给你吗？', '还是自己喝？']
      }
    });
    await expect(
      API.generateCommunicationSentences(reqWithContext, {
        isCurrent: () => true
      })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');
    expect(adapter).toHaveBeenCalledTimes(1);

    await expect(
      API.generateCommunicationSentences(reqWithContext, {
        isCurrent: () => true,
        allowClarificationContext: true
      })
    ).resolves.toMatchObject({ candidates: ['请把水递给我。', '我想喝水。'] });
    expect(adapter).toHaveBeenCalledTimes(2);

    // Reject oversized history (>3 or >80 chars) even when opted in
    const tooMany = {
      ...reqWithContext,
      context: {
        ...reqWithContext.context,
        recentSentences: ['一', '二', '三', '四']
      }
    };
    await expect(
      API.generateCommunicationSentences(tooMany, {
        isCurrent: () => true,
        allowClarificationContext: true
      })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');

    const tooLong = {
      ...reqWithContext,
      context: {
        ...reqWithContext.context,
        recentSentences: ['字'.repeat(81)]
      }
    };
    await expect(
      API.generateCommunicationSentences(tooLong, {
        isCurrent: () => true,
        allowClarificationContext: true
      })
    ).rejects.toHaveProperty('code', 'AI_REQUEST_CONTEXT_CHANGED');

    // Stage 3: recommendCommunicationTiles defaults to 1500ms, filters hallucinated IDs, aborts on hang
    let recConfig;
    adapter.mockImplementationOnce(async config => {
      recConfig = config;
      return {
        data: {
          tileIds: ['ghost-tile', 'water', 'drink', 'water'],
          provider: 'fast-slm'
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
      };
    });
    const recResult = await API.recommendCommunicationTiles(
      {
        contractVersion: 1,
        selectedLabels: ['我'],
        selectedTileIds: ['me-tile'],
        candidates: [
          { id: 'me-tile', label: '我', role: 'subject' },
          { id: 'drink', label: '喝', role: 'verb' },
          { id: 'water', label: '水', role: 'object' }
        ],
        context: { scene: 'hospital' },
        limit: 6
      },
      { isCurrent: () => true }
    );
    expect(recConfig.url).toBe('/gpt/communication/recommend-tiles');
    expect(recConfig.timeout).toBe(1500);
    const recSent = JSON.parse(recConfig.data);
    expect(recSent.selectedTileIds).toEqual(['me-tile']);
    expect(recSent.context).toEqual({ scene: 'hospital' });
    expect(recSent.scene).toBeUndefined();
    expect(recSent.candidates.map(c => c.id)).toEqual(['drink', 'water']);
    expect(recResult).toEqual({
      tileIds: ['water', 'drink'],
      provider: 'fast-slm'
    });

    let recSignal;
    adapter.mockImplementationOnce(config => {
      recSignal = config.signal;
      return new Promise(() => {});
    });
    const recPending = API.recommendCommunicationTiles(
      {
        contractVersion: 1,
        selectedLabels: ['我'],
        candidates: [{ id: 'water', label: '水' }],
        limit: 6
      },
      { isCurrent: () => true }
    );
    const recCaught = recPending.catch(error => error);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    jest.advanceTimersByTime(1500);
    await expect(recCaught).resolves.toMatchObject({
      code: 'AI_REQUEST_TIMEOUT',
      isTimeout: true
    });
    expect(recSignal && recSignal.aborted).toBe(true);
  });
});
