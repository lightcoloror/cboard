import {
  MAX_STORED_EVENTS,
  STUCK_WORDS_SCHEMA_VERSION,
  STUCK_WORDS_STORAGE_KEY,
  STUCK_WORDS_WINDOW_MS,
  STUCK_WORD_REASONS,
  clearStuckWords,
  getActiveStuckWordResolutions,
  getStuckWordReasonCounts,
  getStuckWordReasonMap,
  getTopStuckWords,
  loadStuckWordsState,
  pruneStuckWordEvents,
  recordStuckWord,
  recordStuckWordResolution,
  revertStuckWordResolution,
  sanitizeStuckWord,
  setStuckWordReason,
  setStuckWordsEnabled
} from './stuckWordsTracker';
import {
  CONFIRMED_EXPLANATIONS_STORAGE_KEY,
  STUCK_WORD_SHORTCUTS_STORAGE_KEY,
  loadConfirmedExplanations,
  loadScopedPersonalImagePreferences,
  loadShortcutEntries,
  pinShortcutEntry,
  saveConfirmedExplanation,
  saveStuckWordPersonalImage
} from './stuckWordResolutions';
import { setDemoModeOverride } from '../../demoMode';
import { resetDemoCommunicationStorage } from './localData';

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
      'resolutions',
      'schemaVersion'
    ]);
    expect(parsed.schemaVersion).toBe(STUCK_WORDS_SCHEMA_VERSION);
    expect(parsed.events).toEqual([
      { word: '翻身', source: 'clarify_mark', ts: BASE_NOW, reason: null }
    ]);
    expect(parsed.resolutions).toEqual([]);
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

  test('CW-T01: loads legacy v1 payload seamlessly and upgrades to v2 without losing events', () => {
    window.localStorage.setItem(
      STUCK_WORDS_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        enabled: true,
        events: [
          { word: '翻身', source: 'clarify_mark', ts: BASE_NOW - 2000 },
          { word: '吸痰', source: 'missing_picture', ts: BASE_NOW - 1000 }
        ]
      })
    );

    const migrated = loadStuckWordsState({ now: BASE_NOW });
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.enabled).toBe(true);
    expect(migrated.events).toEqual([
      {
        word: '翻身',
        source: 'clarify_mark',
        ts: BASE_NOW - 2000,
        reason: null
      },
      {
        word: '吸痰',
        source: 'missing_picture',
        ts: BASE_NOW - 1000,
        reason: null
      }
    ]);
    expect(migrated.resolutions).toEqual([]);
    expect(getTopStuckWords(migrated, { now: BASE_NOW })).toHaveLength(2);
  });

  test('CW-T02: annotates and filters all 4 reasons and rejects invalid reason strings', () => {
    const words = ['吸痰', '遥控器', '肥皂', '明天'];
    words.forEach((word, idx) => {
      recordStuckWord({
        word,
        source: idx === 0 ? 'missing_picture' : 'clarify_mark',
        now: BASE_NOW - 1000 * (idx + 1)
      });
    });

    STUCK_WORD_REASONS.forEach((reason, idx) => {
      const res = setStuckWordReason({
        word: words[idx],
        reason,
        now: BASE_NOW
      });
      expect(res.updated).toBe(true);
      expect(res.persisted).toBe(true);
      expect(getTopStuckWords({ reason, now: BASE_NOW }).map(i => i.word)).toEqual([
        words[idx]
      ]);
    });

    const invalid = setStuckWordReason({
      word: '吸痰',
      reason: 'medical_aphasia_type',
      now: BASE_NOW
    });
    expect(invalid).toEqual(
      expect.objectContaining({
        updated: false,
        persisted: false,
        reason: 'invalid_reason'
      })
    );
    expect(getStuckWordReasonMap({ now: BASE_NOW }).get('吸痰')).toBe(
      'missing_asset'
    );
    expect(
      getStuckWordReasonCounts(loadStuckWordsState({ now: BASE_NOW }), {
        now: BASE_NOW
      })
    ).toEqual({
      missing_asset: 1,
      hard_to_find: 1,
      ambiguous_picture: 1,
      unclear_meaning: 1,
      unannotated: 0
    });
  });

  test('CW-T04: saves add_personal_photo and replace_primary_image scoped to device-private without mutating boards', () => {
    const identity = { patientId: 'p-1', workspaceId: 'w-1' };
    const boardSnapshot = {
      id: 'b-home',
      tiles: [
        { id: 't-1', label: '喝水', image: '/default/water.png' },
        { id: 't-2', label: '翻身', image: '/default/turn.png' }
      ]
    };
    const beforeBoard = JSON.parse(JSON.stringify(boardSnapshot));

    recordStuckWord({
      word: '翻身',
      source: 'missing_picture',
      identity,
      now: BASE_NOW
    });

    const addRes = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '翻身',
      reason: 'missing_asset',
      tileId: 't-2',
      boardId: 'b-home',
      labelSnapshot: '翻身',
      image: 'data:image/png;base64,AAA',
      identity,
      now: BASE_NOW
    });
    expect(addRes.saved).toBe(true);
    expect(addRes.persisted).toBe(true);
    expect(addRes.preference.scope).toBe('device-private');

    const replaceRes = saveStuckWordPersonalImage({
      mode: 'replace_primary_image',
      word: '翻身',
      reason: 'ambiguous_picture',
      tileId: 't-2',
      boardId: 'b-home',
      labelSnapshot: '翻身',
      image: 'data:image/png;base64,BBB',
      identity,
      now: BASE_NOW + 100
    });
    expect(replaceRes.saved).toBe(true);
    expect(replaceRes.persisted).toBe(true);

    const prefs = loadScopedPersonalImagePreferences({ identity });
    expect(prefs).toHaveLength(1);
    expect(prefs[0].image).toBe('data:image/png;base64,BBB');
    expect(prefs[0].scope).toBe('device-private');

    // Other identity cannot read these personal images
    expect(
      loadScopedPersonalImagePreferences({
        identity: { patientId: 'p-2', workspaceId: 'w-1' }
      })
    ).toEqual([]);

    // Original board untouched
    expect(boardSnapshot).toEqual(beforeBoard);
  });

  test('CW-T05: saveConfirmedExplanation strictly requires explicitly_confirmed status', () => {
    const identity = { patientId: 'p-1', workspaceId: 'w-1' };
    recordStuckWord({
      word: '明天',
      source: 'clarify_mark',
      identity,
      now: BASE_NOW
    });

    ['unconfirmed', 'waiting', 'focused', 'rejected', 'abstain', undefined].forEach(
      badStatus => {
        const denied = saveConfirmedExplanation({
          word: '明天',
          reason: 'unclear_meaning',
          explanation: '是明天下午去医院',
          confirmationStatus: badStatus,
          identity,
          now: BASE_NOW
        });
        expect(denied).toEqual(
          expect.objectContaining({
            saved: false,
            persisted: false,
            reason: 'unconfirmed_explanation'
          })
        );
      }
    );

    expect(
      recordStuckWordResolution({
        word: '明天',
        action: 'save_confirmed_explanation',
        refId: 'exp_fake',
        confirmationStatus: 'waiting',
        identity,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        recorded: false,
        persisted: false,
        reason: 'unconfirmed_explanation'
      })
    );

    expect(loadConfirmedExplanations({ identity })).toEqual([]);
    expect(
      getActiveStuckWordResolutions(loadStuckWordsState({ identity, now: BASE_NOW }))
    ).toEqual([]);

    const saved = saveConfirmedExplanation({
      word: '明天',
      reason: 'unclear_meaning',
      explanation: '明天下午女儿陪我去复查',
      confirmationStatus: 'explicitly_confirmed',
      tileId: 't-tmr',
      boardId: 'b-time',
      identity,
      now: BASE_NOW
    });
    expect(saved.saved).toBe(true);
    expect(saved.persisted).toBe(true);
    expect(loadConfirmedExplanations({ identity })).toHaveLength(1);

    const state = loadStuckWordsState({ identity, now: BASE_NOW });
    expect(state.resolutions).toHaveLength(1);
    expect(state.resolutions[0].refId).toBe(saved.refId);
    // Raw explanation text must NOT be leaked inside stuckWordsTracker state
    expect(JSON.stringify(state)).not.toContain('明天下午女儿陪我去复查');
  });

  test('CW-T06: pinShortcutEntry appends deduplicated reference without moving original board tiles', () => {
    const identity = { patientId: 'p-1', workspaceId: 'w-1' };
    const boards = [
      {
        id: 'root',
        tiles: [
          { id: 't-a', label: '喝水' },
          { id: 't-b', label: '上厕所' },
          { id: 't-c', label: '吸痰' }
        ]
      }
    ];
    const snapshot = JSON.parse(JSON.stringify(boards));

    const first = pinShortcutEntry({
      word: '吸痰',
      reason: 'hard_to_find',
      tileId: 't-c',
      boardId: 'root',
      label: '吸痰',
      identity,
      now: BASE_NOW
    });
    expect(first.pinned).toBe(true);
    expect(first.duplicate).toBe(false);

    const second = pinShortcutEntry({
      word: '吸痰',
      reason: 'hard_to_find',
      tileId: 't-c',
      boardId: 'root',
      label: '吸痰',
      identity,
      now: BASE_NOW + 50
    });
    expect(second.pinned).toBe(true);
    expect(second.duplicate).toBe(true);

    const shortcuts = loadShortcutEntries({ identity });
    expect(shortcuts).toHaveLength(1);
    expect(shortcuts[0].tileId).toBe('t-c');
    expect(boards).toEqual(snapshot);
  });

  test('CW-T08: clearStuckWords clears events while preserving personal images, shortcuts, and resolutions unless opted in', () => {
    const identity = { patientId: 'p-1', workspaceId: 'w-1' };
    recordStuckWord({
      word: '翻身',
      source: 'clarify_mark',
      identity,
      now: BASE_NOW
    });
    saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '翻身',
      tileId: 't-turn',
      boardId: 'b-1',
      image: 'data:image/png;base64,CCC',
      identity,
      now: BASE_NOW
    });
    pinShortcutEntry({
      word: '翻身',
      tileId: 't-turn',
      boardId: 'b-1',
      label: '翻身',
      identity,
      now: BASE_NOW
    });

    // Clear stats only (default)
    const clearedStatsOnly = clearStuckWords({ identity, now: BASE_NOW });
    expect(clearedStatsOnly.cleared).toBe(true);
    expect(clearedStatsOnly.state.events).toEqual([]);
    expect(clearedStatsOnly.state.resolutions).toHaveLength(2);
    expect(loadScopedPersonalImagePreferences({ identity })).toHaveLength(1);
    expect(loadShortcutEntries({ identity })).toHaveLength(1);

    // Clear including resolutions: personal image & shortcut still preserved
    const clearedWithRes = clearStuckWords({
      identity,
      now: BASE_NOW,
      includeResolutions: true
    });
    expect(clearedWithRes.state.resolutions).toEqual([]);
    expect(loadScopedPersonalImagePreferences({ identity })).toHaveLength(1);
    expect(loadShortcutEntries({ identity })).toHaveLength(1);

    // Revert flow
    const rec = recordStuckWordResolution({
      word: '翻身',
      action: 'pin_shortcut_entry',
      refId: 'sc_test1',
      identity,
      now: BASE_NOW
    });
    expect(rec.recorded).toBe(true);
    const rev = revertStuckWordResolution({
      word: '翻身',
      action: 'pin_shortcut_entry',
      refId: 'sc_test1',
      identity,
      now: BASE_NOW
    });
    expect(rev.reverted).toBe(true);
    expect(getActiveStuckWordResolutions(rev.state, { word: '翻身' })).toEqual(
      []
    );
  });

  test('CW-T09: isolates two synthetic profiles (p-a vs p-b) and isolates demoMode memory storage', () => {
    const profileA = { patientId: 'p-a', workspaceId: 'ws-syn' };
    const profileB = { patientId: 'p-b', workspaceId: 'ws-syn' };

    recordStuckWord({
      word: '翻身',
      source: 'clarify_mark',
      identity: profileA,
      now: BASE_NOW
    });
    setStuckWordReason({
      word: '翻身',
      reason: 'hard_to_find',
      identity: profileA,
      now: BASE_NOW
    });
    pinShortcutEntry({
      word: '翻身',
      tileId: 't-a',
      boardId: 'b-a',
      identity: profileA,
      now: BASE_NOW
    });
    saveConfirmedExplanation({
      word: '翻身',
      explanation: '帮我左侧翻身',
      confirmationStatus: 'explicitly_confirmed',
      identity: profileA,
      now: BASE_NOW
    });

    recordStuckWord({
      word: '温水',
      source: 'missing_picture',
      identity: profileB,
      now: BASE_NOW
    });

    expect(
      getTopStuckWords({ identity: profileA, now: BASE_NOW }).map(i => i.word)
    ).toEqual(['翻身']);
    expect(
      getTopStuckWords({ identity: profileB, now: BASE_NOW }).map(i => i.word)
    ).toEqual(['温水']);
    expect(loadShortcutEntries({ identity: profileB })).toEqual([]);
    expect(loadConfirmedExplanations({ identity: profileB })).toEqual([]);
    expect(
      loadStuckWordsState({ identity: profileB, now: BASE_NOW }).resolutions
    ).toEqual([]);

    // demoMode must use isolated in-memory storage and never pollute real localStorage
    const beforeLocalKeys = Object.keys(window.localStorage);
    try {
      setDemoModeOverride(true);
      resetDemoCommunicationStorage();
      recordStuckWord({
        word: '演示词',
        source: 'clarify_mark',
        now: BASE_NOW
      });
      expect(getTopStuckWords({ now: BASE_NOW }).map(i => i.word)).toEqual([
        '演示词'
      ]);
      expect(Object.keys(window.localStorage)).toEqual(beforeLocalKeys);
      expect(
        window.localStorage.getItem(CONFIRMED_EXPLANATIONS_STORAGE_KEY)
      ).toBeNull();
      expect(
        window.localStorage.getItem(STUCK_WORD_SHORTCUTS_STORAGE_KEY)
      ).toBeNull();
    } finally {
      resetDemoCommunicationStorage();
      setDemoModeOverride(null);
    }
  });

  test('CW-T10: refuses false success when setItem returns false or throws QuotaExceededError on reason/resolution writes', () => {
    const seeded = JSON.stringify({
      schemaVersion: 2,
      enabled: true,
      events: [{ word: '翻身', source: 'clarify_mark', ts: BASE_NOW, reason: null }],
      resolutions: []
    });
    const falsePort = {
      getItem: jest.fn(() => seeded),
      setItem: jest.fn(() => false)
    };
    const identity = { patientId: 'p-err', workspaceId: 'ws-err' };

    expect(
      setStuckWordReason({
        word: '翻身',
        reason: 'missing_asset',
        storage: falsePort,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        updated: false,
        persisted: false,
        reason: 'storage_error'
      })
    );

    expect(
      recordStuckWordResolution({
        word: '翻身',
        action: 'pin_shortcut_entry',
        refId: 'sc_1',
        storage: falsePort,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        recorded: false,
        persisted: false,
        reason: 'storage_error'
      })
    );

    expect(
      saveStuckWordPersonalImage({
        mode: 'add_personal_photo',
        word: '翻身',
        tileId: 't-1',
        boardId: 'b-1',
        image: 'data:image/png;base64,DDD',
        identity,
        storage: falsePort,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        saved: false,
        persisted: false,
        reason: 'storage_error'
      })
    );

    expect(
      saveConfirmedExplanation({
        word: '翻身',
        explanation: '帮我翻身',
        confirmationStatus: 'explicitly_confirmed',
        storage: falsePort,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        saved: false,
        persisted: false,
        reason: 'storage_error'
      })
    );

    expect(
      pinShortcutEntry({
        word: '翻身',
        tileId: 't-1',
        boardId: 'b-1',
        storage: falsePort,
        now: BASE_NOW
      })
    ).toEqual(
      expect.objectContaining({
        pinned: false,
        persisted: false,
        reason: 'storage_error'
      })
    );
  });
});
