import {
  MAX_STORED_EVENTS,
  STUCK_WORDS_STORAGE_KEY,
  STUCK_WORDS_WINDOW_MS,
  clearStuckWords,
  getTopStuckWords,
  loadStuckWordsState,
  pruneStuckWordEvents,
  recordStuckWord,
  sanitizeStuckWord,
  setStuckWordsEnabled
} from './stuckWordsTracker';

describe('stuckWordsTracker pure local 7-day rolling statistics', () => {
  const BASE_NOW = 1766649600000;

  beforeEach(() => {
    window.localStorage.clear();
  });

  test('prunes records older than the 7-day rolling window while keeping in-window entries', () => {
    recordStuckWord({
      word: '旧词超时',
      source: 'clarify_mark',
      now: BASE_NOW - STUCK_WORDS_WINDOW_MS - 1
    });
    recordStuckWord({
      word: '临界超时',
      source: 'missing_picture',
      now: BASE_NOW - STUCK_WORDS_WINDOW_MS
    });
    recordStuckWord({
      word: '翻身',
      source: 'clarify_mark',
      now: BASE_NOW - STUCK_WORDS_WINDOW_MS + 1000
    });
    recordStuckWord({
      word: '吸痰',
      source: 'missing_picture',
      now: BASE_NOW
    });

    const state = loadStuckWordsState({ now: BASE_NOW });
    expect(state.events).toHaveLength(2);
    expect(state.events.map(item => item.word)).toEqual(['翻身', '吸痰']);

    const top = getTopStuckWords(state, { now: BASE_NOW });
    expect(top.map(item => item.word)).toEqual(['吸痰', '翻身']);
  });

  test('aggregates top 5 words with accurate source breakdown and deterministic tie-breaking', () => {
    const entries = [
      { word: '翻身', source: 'clarify_mark', ts: BASE_NOW - 9000 },
      { word: '翻身', source: 'clarify_mark', ts: BASE_NOW - 8000 },
      { word: '翻身', source: 'clarify_mark', ts: BASE_NOW - 7000 },
      { word: '翻身', source: 'missing_picture', ts: BASE_NOW - 6000 },
      { word: '翻身', source: 'missing_picture', ts: BASE_NOW - 5000 },

      { word: '吸痰', source: 'clarify_mark', ts: BASE_NOW - 4500 },
      { word: '吸痰', source: 'missing_picture', ts: BASE_NOW - 4400 },
      { word: '吸痰', source: 'missing_picture', ts: BASE_NOW - 4300 },
      { word: '吸痰', source: 'missing_picture', ts: BASE_NOW - 4200 },

      { word: '胃药', source: 'missing_picture', ts: BASE_NOW - 3500 },
      { word: '胃药', source: 'missing_picture', ts: BASE_NOW - 3400 },
      { word: '胃药', source: 'missing_picture', ts: BASE_NOW - 3300 },

      { word: '调低床头', source: 'clarify_mark', ts: BASE_NOW - 3000 },
      { word: '调低床头', source: 'clarify_mark', ts: BASE_NOW - 2000 },

      { word: '漱口水', source: 'missing_picture', ts: BASE_NOW - 2500 },
      { word: '漱口水', source: 'clarify_mark', ts: BASE_NOW - 1000 },

      { word: '温水', source: 'clarify_mark', ts: BASE_NOW - 1500 },
      { word: '毛巾', source: 'missing_picture', ts: BASE_NOW - 1600 },
      { word: '枕头', source: 'clarify_mark', ts: BASE_NOW - 1700 }
    ];

    entries.forEach(item => {
      recordStuckWord({
        word: item.word,
        source: item.source,
        now: item.ts
      });
    });

    const state = loadStuckWordsState({ now: BASE_NOW });
    const top = getTopStuckWords(state, { now: BASE_NOW });

    expect(top).toHaveLength(5);
    expect(top).toEqual([
      {
        word: '翻身',
        count: 5,
        clarifyCount: 3,
        missingPictureCount: 2,
        lastSeenAt: BASE_NOW - 5000
      },
      {
        word: '吸痰',
        count: 4,
        clarifyCount: 1,
        missingPictureCount: 3,
        lastSeenAt: BASE_NOW - 4200
      },
      {
        word: '胃药',
        count: 3,
        clarifyCount: 0,
        missingPictureCount: 3,
        lastSeenAt: BASE_NOW - 3300
      },
      {
        word: '漱口水',
        count: 2,
        clarifyCount: 1,
        missingPictureCount: 1,
        lastSeenAt: BASE_NOW - 1000
      },
      {
        word: '调低床头',
        count: 2,
        clarifyCount: 2,
        missingPictureCount: 0,
        lastSeenAt: BASE_NOW - 2000
      }
    ]);
  });

  test('blocks writes while disabled and resumes recording once re-enabled', () => {
    recordStuckWord({
      word: '翻身',
      source: 'clarify_mark',
      now: BASE_NOW - 500
    });
    setStuckWordsEnabled(false, { now: BASE_NOW });

    const r1 = recordStuckWord({
      word: '吸痰',
      source: 'clarify_mark',
      now: BASE_NOW
    });
    const r2 = recordStuckWord({
      word: '胃药',
      source: 'missing_picture',
      now: BASE_NOW
    });

    expect(r1).toEqual(
      expect.objectContaining({ recorded: false, reason: 'disabled' })
    );
    expect(r2).toEqual(
      expect.objectContaining({ recorded: false, reason: 'disabled' })
    );
    expect(loadStuckWordsState({ now: BASE_NOW }).events).toHaveLength(1);

    setStuckWordsEnabled(true, { now: BASE_NOW });
    const r3 = recordStuckWord({
      word: '吸痰',
      source: 'missing_picture',
      now: BASE_NOW + 100
    });
    expect(r3.recorded).toBe(true);
    expect(loadStuckWordsState({ now: BASE_NOW + 100 }).events).toHaveLength(2);
  });

  test('clears all events immediately while preserving the enabled setting', () => {
    ['翻身', '吸痰', '胃药', '毛巾', '温水'].forEach((word, idx) => {
      recordStuckWord({
        word,
        source: idx % 2 === 0 ? 'clarify_mark' : 'missing_picture',
        now: BASE_NOW + idx
      });
    });
    setStuckWordsEnabled(false, { now: BASE_NOW + 10 });

    const result = clearStuckWords();
    expect(result.cleared).toBe(true);
    expect(result.persisted).toBe(true);

    const after = loadStuckWordsState({ now: BASE_NOW + 20 });
    expect(after.events).toEqual([]);
    expect(after.enabled).toBe(false);
    expect(getTopStuckWords()).toEqual([]);
  });

  test('filters sensitive or invalid inputs and persists only minimal schema fields per scope', () => {
    const blockedWords = ['张伟', '李芳'];
    const invalidInputs = [
      '',
      '   ',
      '，。！？、…—',
      '123456',
      '13800138000',
      '电话13800138000',
      '联系138-0013-8000',
      '这是一段明显超过二十四个字符的自由输入完整长句子绝对不能被记录下来',
      '张伟',
      '  李芳 '
    ];

    invalidInputs.forEach(input => {
      expect(sanitizeStuckWord(input, { blockedWords })).toBe('');
      const attempt = recordStuckWord({
        word: input,
        source: 'clarify_mark',
        blockedWords,
        now: BASE_NOW
      });
      expect(attempt.recorded).toBe(false);
    });

    expect(
      recordStuckWord({
        word: '翻身',
        source: 'invalid_source',
        now: BASE_NOW
      }).recorded
    ).toBe(false);

    recordStuckWord({
      word: '  翻身  ',
      source: 'clarify_mark',
      now: BASE_NOW
    });
    recordStuckWord({
      word: '吸痰',
      source: 'missing_picture',
      scopeKey: 'profile-other',
      now: BASE_NOW
    });

    const rawJson = window.localStorage.getItem(STUCK_WORDS_STORAGE_KEY);
    const parsed = JSON.parse(rawJson);
    expect(Object.keys(parsed).sort()).toEqual([
      'enabled',
      'events',
      'schemaVersion'
    ]);
    expect(parsed.events).toEqual([
      { word: '翻身', source: 'clarify_mark', ts: BASE_NOW }
    ]);
    expect(rawJson).not.toContain('rawText');
    expect(rawJson).not.toContain('sentence');
    expect(rawJson).not.toContain('patientId');

    expect(
      getTopStuckWords({ scopeKey: 'profile-other', now: BASE_NOW }).map(
        item => item.word
      )
    ).toEqual(['吸痰']);
  });

  test('triggers zero network calls across record, read, toggle, and clear operations', () => {
    const originalFetch = global.fetch;
    const originalSendBeacon = navigator.sendBeacon;
    const xhrOpenSpy = jest.spyOn(window.XMLHttpRequest.prototype, 'open');
    const fetchSpy = jest.fn();
    const beaconSpy = jest.fn();
    global.fetch = fetchSpy;
    Object.defineProperty(navigator, 'sendBeacon', {
      value: beaconSpy,
      configurable: true,
      writable: true
    });

    try {
      recordStuckWord({ word: '翻身', source: 'clarify_mark', now: BASE_NOW });
      recordStuckWord({
        word: '吸痰',
        source: 'missing_picture',
        now: BASE_NOW + 1
      });
      getTopStuckWords({ now: BASE_NOW + 2 });
      setStuckWordsEnabled(false, { now: BASE_NOW + 3 });
      clearStuckWords();

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(beaconSpy).not.toHaveBeenCalled();
      expect(xhrOpenSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
      Object.defineProperty(navigator, 'sendBeacon', {
        value: originalSendBeacon,
        configurable: true,
        writable: true
      });
      xhrOpenSpy.mockRestore();
    }
  });

  test('caps event ring buffer at MAX_STORED_EVENTS and refuses false success on QuotaExceededError', () => {
    const bulk = Array.from({ length: MAX_STORED_EVENTS + 25 }, (_, i) => ({
      word: `词${i}`,
      source: 'clarify_mark',
      ts: BASE_NOW - (MAX_STORED_EVENTS + 30 - i) * 1000
    }));
    const pruned = pruneStuckWordEvents(bulk, BASE_NOW);
    expect(pruned).toHaveLength(MAX_STORED_EVENTS);
    expect(pruned[0].word).toBe('词25');

    const storedPayload = JSON.stringify({
      schemaVersion: 1,
      enabled: true,
      events: [{ word: '翻身', source: 'clarify_mark', ts: BASE_NOW - 1000 }]
    });
    const quotaFullStorage = {
      getItem: jest.fn(() => storedPayload),
      setItem: jest.fn(() => {
        const quotaErr = new Error('Storage quota exceeded');
        quotaErr.name = 'QuotaExceededError';
        throw quotaErr;
      })
    };

    const recordResult = recordStuckWord({
      word: '吸痰',
      source: 'missing_picture',
      storage: quotaFullStorage,
      now: BASE_NOW
    });
    expect(recordResult).toEqual(
      expect.objectContaining({
        recorded: false,
        persisted: false,
        reason: 'storage_error'
      })
    );
    expect(recordResult.state.events).toHaveLength(1);
    expect(recordResult.state.events[0].word).toBe('翻身');

    const toggleResult = setStuckWordsEnabled(false, {
      storage: quotaFullStorage,
      now: BASE_NOW
    });
    expect(toggleResult).toEqual(
      expect.objectContaining({
        enabled: true,
        persisted: false
      })
    );

    const clearResult = clearStuckWords({
      storage: quotaFullStorage,
      now: BASE_NOW
    });
    expect(clearResult).toEqual(
      expect.objectContaining({
        cleared: false,
        persisted: false,
        reason: 'storage_error'
      })
    );
    expect(clearResult.state.events).toHaveLength(1);

    const corruptedStorage = {
      getItem: jest.fn(() => '{corrupted-json'),
      setItem: jest.fn(() => {
        const quotaErr = new Error('Storage quota exceeded');
        quotaErr.name = 'QuotaExceededError';
        throw quotaErr;
      })
    };
    expect(() =>
      recordStuckWord({
        word: '翻身',
        source: 'clarify_mark',
        storage: corruptedStorage,
        now: BASE_NOW
      })
    ).not.toThrow();
    expect(
      recordStuckWord({
        word: '翻身',
        source: 'clarify_mark',
        storage: null,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        recorded: false,
        persisted: false,
        reason: 'storage_error'
      })
    );
  });
});
