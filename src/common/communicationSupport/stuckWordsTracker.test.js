import {
  MAX_STORED_EVENTS,
  STUCK_WORDS_SCHEMA_VERSION,
  STUCK_WORDS_STORAGE_KEY,
  STUCK_WORDS_WINDOW_MS,
  STUCK_WORD_REASONS,
  buildScopedStorageKey,
  clearStuckWords,
  getActiveStuckWordResolutions,
  getStuckWordReasonCounts,
  getStuckWordReasonMap,
  getStuckWordsScopedKey,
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
  PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY,
  STUCK_WORD_SHORTCUTS_STORAGE_KEY,
  isSafeLocalPersonalImageUrl,
  loadConfirmedExplanations,
  loadScopedPersonalImagePreferences,
  loadShortcutEntries,
  pinShortcutEntry,
  saveConfirmedExplanation,
  saveStuckWordPersonalImage
} from './stuckWordResolutions';
import { createScopedCommunicationStorage } from './scopedCommunicationStorage';
import { createCommunicationRepository } from './repository';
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

  test('P1-04-1: aligns personal image key with repository.js and prevents Care double prefixing', () => {
    const identityA = { patientId: 'prof-a', workspaceId: 'fam-1' };
    const identityB = { patientId: 'prof-b', workspaceId: 'fam-1' };

    const saveA = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '翻身',
      tileId: 't-turn',
      boardId: 'b-home',
      image: 'data:image/png;base64,AAAA',
      identity: identityA,
      preferences: [],
      now: BASE_NOW
    });
    expect(saveA.persisted).toBe(true);

    // Must live at the exact bare key used by repository.js
    const rawBare = window.localStorage.getItem(
      PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY
    );
    expect(rawBare).not.toBeNull();
    const parsedBare = JSON.parse(rawBare);
    expect(parsedBare).toHaveLength(1);
    expect(parsedBare[0].patientId).toBe('prof-a');

    // Empty preferences prop must NOT overwrite profile A when saving profile B
    const saveB = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '喝水',
      tileId: 't-water',
      boardId: 'b-home',
      image: 'data:image/png;base64,BBBB',
      identity: identityB,
      preferences: [],
      now: BASE_NOW + 10
    });
    expect(saveB.persisted).toBe(true);
    expect(loadScopedPersonalImagePreferences({ identity: identityA })).toHaveLength(1);
    expect(loadScopedPersonalImagePreferences({ identity: identityB })).toHaveLength(1);

    // Repository reads the exact same key and respects identity scoping
    const backing = new Map();
    const memStorage = {
      getItem: k => (backing.has(k) ? backing.get(k) : null),
      setItem: (k, v) => {
        backing.set(k, String(v));
      },
      removeItem: k => {
        backing.delete(k);
      }
    };
    const carePort = createScopedCommunicationStorage(memStorage, () => ({
      accountId: 'acc1',
      familyId: 'fam1',
      profileId: 'prof1'
    }));

    expect(getStuckWordsScopedKey(undefined, carePort)).toBe(
      STUCK_WORDS_STORAGE_KEY
    );
    expect(
      getStuckWordsScopedKey(undefined, carePort, {
        workspaceId: 'fam1',
        patientId: 'prof1'
      })
    ).toBe(STUCK_WORDS_STORAGE_KEY);
    expect(
      getStuckWordsScopedKey('communication-v2:acc1:fam1:prof1:', carePort)
    ).toBe(STUCK_WORDS_STORAGE_KEY);
    const otherIdentityKey = buildScopedStorageKey(
      STUCK_WORDS_STORAGE_KEY,
      undefined,
      carePort,
      { workspaceId: 'fam1', patientId: 'prof2' }
    );
    expect(otherIdentityKey.startsWith('communication-v2:')).toBe(false);

    const savedInCare = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '吸痰',
      tileId: 't-suction',
      boardId: 'b-care',
      image: 'data:image/png;base64,CCCC',
      identity: { workspaceId: 'fam1', patientId: 'prof1' },
      storage: carePort,
      now: BASE_NOW
    });
    expect(savedInCare.persisted).toBe(true);

    const allKeys = Array.from(backing.keys());
    expect(allKeys.length).toBeGreaterThan(0);
    allKeys.forEach(key => {
      const prefixMatches = key.match(/communication-v2:/g) || [];
      expect(prefixMatches).toHaveLength(1);
    });

    const repo = createCommunicationRepository({ storage: carePort });
    expect(repo.loadPersonalImagePreferences()).toHaveLength(1);
    expect(repo.loadPersonalImagePreferences()[0].tileId).toBe('t-suction');
  });

  test('P1-04-3: rolls back first-step writes when recording resolution fails under quota error', () => {
    const identity = { patientId: 'p-rb', workspaceId: 'ws-rb' };
    const createPartialFailStorage = initial => {
      const map = new Map(Object.entries(initial || {}));
      const port = {
        getItem: k => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => {
          if (k.includes(STUCK_WORDS_STORAGE_KEY)) {
            const err = new Error('QuotaExceededError');
            err.name = 'QuotaExceededError';
            throw err;
          }
          map.set(k, String(v));
        },
        removeItem: k => {
          map.delete(k);
        },
        _dump: () => Object.fromEntries(map.entries())
      };
      return port;
    };

    // 1) Direct personal image write rolls back to absent
    const imgStorage = createPartialFailStorage();
    const imgRes = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '翻身',
      tileId: 't-1',
      boardId: 'b-1',
      image: 'data:image/png;base64,AAAA',
      identity,
      storage: imgStorage,
      now: BASE_NOW
    });
    expect(imgRes).toEqual(
      expect.objectContaining({
        saved: false,
        persisted: false,
        reason: 'storage_error',
        rolledBack: true,
        imageSaved: false
      })
    );
    expect(imgStorage.getItem(PERSONAL_IMAGE_PREFERENCES_STORAGE_KEY)).toBeNull();

    // 2) Callback personal image write invokes rollback callback
    const rollbackSpy = jest.fn(() => true);
    const cbRes = saveStuckWordPersonalImage({
      mode: 'add_personal_photo',
      word: '翻身',
      tileId: 't-2',
      boardId: 'b-1',
      image: 'data:image/png;base64,BBBB',
      onSavePreference: jest.fn(() => true),
      onRollbackPreference: rollbackSpy,
      storage: imgStorage,
      now: BASE_NOW
    });
    expect(cbRes).toEqual(
      expect.objectContaining({
        saved: false,
        persisted: false,
        reason: 'storage_error',
        rolledBack: true,
        imageSaved: false
      })
    );
    expect(rollbackSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        tileId: 't-2',
        boardId: 'b-1',
        localOnly: true
      })
    );

    // 3) Confirmed explanation write rolls back
    const expStorage = createPartialFailStorage();
    const expRes = saveConfirmedExplanation({
      word: '明天',
      explanation: '明天下午复查',
      confirmationStatus: 'explicitly_confirmed',
      storage: expStorage,
      now: BASE_NOW
    });
    expect(expRes).toEqual(
      expect.objectContaining({
        saved: false,
        persisted: false,
        reason: 'storage_error',
        rolledBack: true
      })
    );
    expect(expStorage.getItem(CONFIRMED_EXPLANATIONS_STORAGE_KEY)).toBeNull();

    // 4) Shortcut write rolls back when newly added, preserves when duplicate
    const scStorage = createPartialFailStorage();
    const scRes = pinShortcutEntry({
      word: '吸痰',
      tileId: 't-sc',
      boardId: 'b-1',
      storage: scStorage,
      now: BASE_NOW
    });
    expect(scRes).toEqual(
      expect.objectContaining({
        pinned: false,
        persisted: false,
        reason: 'storage_error',
        rolledBack: true
      })
    );
    expect(scStorage.getItem(STUCK_WORD_SHORTCUTS_STORAGE_KEY)).toBeNull();

    const existingShortcut = JSON.stringify([
      {
        id: 'sc_keep',
        tileId: 't-keep',
        boardId: 'b-1',
        label: '翻身',
        pinnedAt: BASE_NOW - 100
      }
    ]);
    const dupStorage = createPartialFailStorage({
      [STUCK_WORD_SHORTCUTS_STORAGE_KEY]: existingShortcut
    });
    const dupRes = pinShortcutEntry({
      word: '翻身',
      tileId: 't-keep',
      boardId: 'b-1',
      storage: dupStorage,
      now: BASE_NOW
    });
    expect(dupRes.persisted).toBe(false);
    expect(dupStorage.getItem(STUCK_WORD_SHORTCUTS_STORAGE_KEY)).toBe(
      existingShortcut
    );
  });

  test('P1-04-4: enforces image URL protocol allowlist and blocks javascript/http/https/svg-data', () => {
    const identity = { patientId: 'p-sec', workspaceId: 'ws-sec' };
    const blockedUrls = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'java\nscript:alert(1)',
      'vbscript:msgbox(1)',
      'http://example.com/a.png',
      'https://example.com/a.png',
      '//example.com/a.png',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'file:///etc/passwd',
      'blob:https://example.com/123',
      '/../secret.png',
      '/symbols/a\\b.png'
    ];
    blockedUrls.forEach(badUrl => {
      expect(isSafeLocalPersonalImageUrl(badUrl)).toBe(false);
      const res = saveStuckWordPersonalImage({
        mode: 'add_personal_photo',
        word: '翻身',
        tileId: 't-1',
        boardId: 'b-1',
        image: badUrl,
        identity,
        now: BASE_NOW
      });
      expect(res).toEqual({
        saved: false,
        persisted: false,
        reason: 'invalid_image'
      });
    });

    expect(loadScopedPersonalImagePreferences({ identity })).toEqual([]);
    expect(
      isSafeLocalPersonalImageUrl('data:image/png;base64,iVBORw0KGgo=')
    ).toBe(true);
    expect(
      isSafeLocalPersonalImageUrl('data:image/jpeg;base64,/9j/4AAQ')
    ).toBe(true);
    expect(
      isSafeLocalPersonalImageUrl('/symbols/mulberry/water.svg')
    ).toBe(true);
  });

  test('P1-04-5: filters top stuck words by word-level effective reason without undercounting or badge mismatch', () => {
    const state = {
      schemaVersion: 2,
      enabled: true,
      events: [
        // 翻身: day 1 marked missing_asset, day 2 recurring event with null reason
        {
          word: '翻身',
          source: 'missing_picture',
          ts: BASE_NOW - 5000,
          reason: 'missing_asset'
        },
        {
          word: '翻身',
          source: 'clarify_mark',
          ts: BASE_NOW - 4000,
          reason: null
        },
        // 遥控器: day 1 missing_asset, day 2 updated to hard_to_find
        {
          word: '遥控器',
          source: 'clarify_mark',
          ts: BASE_NOW - 3000,
          reason: 'missing_asset'
        },
        {
          word: '遥控器',
          source: 'clarify_mark',
          ts: BASE_NOW - 2000,
          reason: 'hard_to_find'
        }
      ],
      resolutions: []
    };

    const missingFiltered = getTopStuckWords(state, {
      reason: 'missing_asset',
      now: BASE_NOW
    });
    expect(missingFiltered).toEqual([
      expect.objectContaining({
        word: '翻身',
        count: 2,
        clarifyCount: 1,
        missingPictureCount: 1
      })
    ]);

    const hardFiltered = getTopStuckWords(state, {
      reason: 'hard_to_find',
      now: BASE_NOW
    });
    expect(hardFiltered).toEqual([
      expect.objectContaining({
        word: '遥控器',
        count: 2,
        clarifyCount: 2,
        missingPictureCount: 0
      })
    ]);

    const reasonMap = getStuckWordReasonMap(state, { now: BASE_NOW });
    missingFiltered.forEach(item => {
      expect(reasonMap.get(item.word)).toBe('missing_asset');
    });
    hardFiltered.forEach(item => {
      expect(reasonMap.get(item.word)).toBe('hard_to_find');
    });
  });
});
