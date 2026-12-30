import {
  BUILTIN_COMMUNICATION_METHOD_PROFILES,
  COMMUNICATION_METHOD_OPTION_COPY,
  DEFAULT_COMMUNICATION_METHOD_PREFERENCES,
  FEWER_CANDIDATES_LIMIT,
  FORBIDDEN_MEDICAL_SUBTYPE_RE,
  MEDICAL_SUBTYPE_GUARD_MESSAGE,
  applyFewerCandidatesPreference,
  containsMedicalSubtypeLabel,
  createCommunicationMethodPreferencesStore,
  getCommunicationMethodPassportTips,
  getCommunicationMethodPrefsStorageKey,
  loadCommunicationMethodPreferences,
  resetCommunicationMethodPreferences,
  resolveBoardsWithRealPhotoPreference,
  resolveItemsWithRealPhotoPreference,
  saveCommunicationMethodPreferences,
  segmentTextIntoShortPhrases,
  switchCommunicationMethodProfile
} from './communicationMethodPreferences';
import { buildCommunicationPassportSpokenText } from './communicationPassport';
import { createBrowserLocalDeviceDataPort } from './browserLocalDeviceData';

const ISSUE_CODE_RE = /\b(?:P[0-4]|TYJ|U\d|Batch\s*\d+|[A-Z]-\d{3}|G0\d|S0\d|Wave\s*\d+)\b/i;

function createSerializedStorageBacking(initialEntries = []) {
  const backing = new Map(initialEntries);
  return {
    snapshot: () => Array.from(backing.entries()),
    createPort: () => ({
      get length() {
        return backing.size;
      },
      key(index) {
        return Array.from(backing.keys())[index] ?? null;
      },
      getItem(key) {
        return backing.has(key) ? backing.get(key) : null;
      },
      setItem(key, value) {
        backing.set(String(key), String(value));
      },
      removeItem(key) {
        backing.delete(String(key));
      },
      clear() {
        backing.clear();
      }
    })
  };
}

describe('P0 communicationMethodPreferences pure local multi-profile store', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('starts with zero mandatory profile creation, safe defaults, plain-language copy, zero medical subtype labels, and zero internal codes', () => {
    const initial = loadCommunicationMethodPreferences();
    expect(initial).toEqual({
      schemaVersion: 1,
      profileId: 'default',
      preferRealPhotos: false,
      shortPhraseSegmentation: false,
      fewerCandidates: false,
      inputMode: 'direct'
    });
    expect(DEFAULT_COMMUNICATION_METHOD_PREFERENCES).toEqual({
      schemaVersion: 1,
      preferRealPhotos: false,
      shortPhraseSegmentation: false,
      fewerCandidates: false,
      inputMode: 'direct'
    });
    expect(window.localStorage.length).toBe(0);

    const allCopy = [
      ...BUILTIN_COMMUNICATION_METHOD_PROFILES.map(p => p.label),
      ...Object.values(COMMUNICATION_METHOD_OPTION_COPY).flatMap(item => [
        item.title,
        item.subtitle,
        item.passportTitle || '',
        item.passportSubtitle || '',
        item.spokenText || ''
      ])
    ].join(' ');

    expect(FORBIDDEN_MEDICAL_SUBTYPE_RE.test(allCopy)).toBe(false);
    expect(ISSUE_CODE_RE.test(allCopy)).toBe(false);
  });

  test('strictly isolates synthetic profile-a and profile-b, persists across simulated close/reopen, and resets only the active profile', () => {
    const disk = createSerializedStorageBacking();
    const sessionOneStore = createCommunicationMethodPreferencesStore({
      storage: disk.createPort(),
      getScopeKey: () => 'local'
    });

    // 1. Configure synthetic profile-a
    const switchedA = sessionOneStore.switchProfile('profile-a');
    expect(switchedA.ok).toBe(true);
    expect(switchedA.profileId).toBe('profile-a');

    const savedA = sessionOneStore.save({
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });
    expect(savedA.ok).toBe(true);
    expect(savedA.value).toEqual({
      schemaVersion: 1,
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });

    // 2. Switch to synthetic profile-b -> strictly isolated defaults, zero bleed from profile-a
    const switchedB = sessionOneStore.switchProfile('profile-b');
    expect(switchedB.ok).toBe(true);
    expect(switchedB.value).toEqual({
      schemaVersion: 1,
      profileId: 'profile-b',
      preferRealPhotos: false,
      shortPhraseSegmentation: false,
      fewerCandidates: false,
      inputMode: 'direct'
    });

    // Configure distinct preferences on profile-b
    const savedB = sessionOneStore.save({
      preferRealPhotos: false,
      shortPhraseSegmentation: true,
      fewerCandidates: false,
      inputMode: 'direct'
    });
    expect(savedB.ok).toBe(true);

    // Verify separate physical storage keys per profile
    const rawDisk = new Map(disk.snapshot());
    expect(
      JSON.parse(
        rawDisk.get(getCommunicationMethodPrefsStorageKey('local', 'profile-a'))
      )
    ).toMatchObject({
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });
    expect(
      JSON.parse(
        rawDisk.get(getCommunicationMethodPrefsStorageKey('local', 'profile-b'))
      )
    ).toMatchObject({
      preferRealPhotos: false,
      shortPhraseSegmentation: true,
      fewerCandidates: false,
      inputMode: 'direct'
    });

    // 3. Simulate app close & reopen from persisted snapshot only
    const reopenedDisk = createSerializedStorageBacking(disk.snapshot());
    const sessionTwoStore = createCommunicationMethodPreferencesStore({
      storage: reopenedDisk.createPort(),
      getScopeKey: () => 'local'
    });

    expect(sessionTwoStore.getActiveProfileId()).toBe('profile-b');
    expect(sessionTwoStore.load()).toEqual({
      schemaVersion: 1,
      profileId: 'profile-b',
      preferRealPhotos: false,
      shortPhraseSegmentation: true,
      fewerCandidates: false,
      inputMode: 'direct'
    });

    sessionTwoStore.switchProfile('profile-a');
    expect(sessionTwoStore.load()).toEqual({
      schemaVersion: 1,
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    });

    // 4. Reset defaults on profile-a -> ONLY profile-a resets; profile-b remains 100% intact
    const resetA = sessionTwoStore.reset();
    expect(resetA.ok).toBe(true);
    expect(resetA.value).toEqual({
      schemaVersion: 1,
      profileId: 'profile-a',
      preferRealPhotos: false,
      shortPhraseSegmentation: false,
      fewerCandidates: false,
      inputMode: 'direct'
    });

    sessionTwoStore.switchProfile('profile-b');
    expect(sessionTwoStore.load()).toEqual({
      schemaVersion: 1,
      profileId: 'profile-b',
      preferRealPhotos: false,
      shortPhraseSegmentation: true,
      fewerCandidates: false,
      inputMode: 'direct'
    });
  });

  test('degrades safely on storage write failures without crashing or polluting other profiles', () => {
    const preseededKeyB = getCommunicationMethodPrefsStorageKey(
      'local',
      'profile-b'
    );
    const backing = new Map([
      [
        preseededKeyB,
        JSON.stringify({
          schemaVersion: 1,
          preferRealPhotos: true,
          shortPhraseSegmentation: false,
          fewerCandidates: true,
          inputMode: 'direct'
        })
      ]
    ]);
    const failingStorage = {
      getItem: key => (backing.has(key) ? backing.get(key) : null),
      setItem: () => {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      },
      removeItem: () => {
        throw new Error('SecurityError');
      }
    };

    const switched = switchCommunicationMethodProfile('profile-a', {
      storage: failingStorage,
      scopeKey: 'local'
    });
    expect(switched.ok).toBe(false);
    expect(switched.degraded).toBe(true);
    expect(switched.profileId).toBe('profile-a');

    const degradedSave = saveCommunicationMethodPreferences(
      {
        preferRealPhotos: true,
        shortPhraseSegmentation: true,
        fewerCandidates: false,
        inputMode: 'scan'
      },
      { storage: failingStorage, scopeKey: 'local', profileId: 'profile-a' }
    );
    expect(degradedSave.ok).toBe(false);
    expect(degradedSave.degraded).toBe(true);
    expect(
      loadCommunicationMethodPreferences({
        storage: failingStorage,
        scopeKey: 'local',
        profileId: 'profile-a'
      })
    ).toEqual({
      schemaVersion: 1,
      profileId: 'profile-a',
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: false,
      inputMode: 'scan'
    });

    // profile-b preseeded data remains completely untouched
    expect(
      loadCommunicationMethodPreferences({
        storage: failingStorage,
        scopeKey: 'local',
        profileId: 'profile-b'
      })
    ).toEqual({
      schemaVersion: 1,
      profileId: 'profile-b',
      preferRealPhotos: true,
      shortPhraseSegmentation: false,
      fewerCandidates: true,
      inputMode: 'direct'
    });

    // Resetting under write failure still degrades cleanly in memory for profile-a only
    const degradedReset = resetCommunicationMethodPreferences({
      storage: failingStorage,
      scopeKey: 'local',
      profileId: 'profile-a'
    });
    expect(degradedReset.degraded).toBe(true);
    expect(degradedReset.value.preferRealPhotos).toBe(false);
    expect(
      loadCommunicationMethodPreferences({
        storage: failingStorage,
        scopeKey: 'local',
        profileId: 'profile-b'
      }).preferRealPhotos
    ).toBe(true);
  });

  test('rejects medical subtype and diagnostic labels in profile IDs, labels, and drafts', () => {
    const forbiddenTerms = [
      '运动性失语',
      '感觉性失语',
      'Broca失语',
      'Wernicke',
      '完全性失语',
      '重度失语分型',
      '临床诊断标签'
    ];

    forbiddenTerms.forEach(term => {
      expect(containsMedicalSubtypeLabel(term)).toBe(true);

      const rejectedSave = saveCommunicationMethodPreferences(
        {
          preferRealPhotos: true,
          profileLabel: term
        },
        { scopeKey: 'local', profileId: 'profile-a' }
      );
      expect(rejectedSave.ok).toBe(false);
      expect(rejectedSave.code).toBe('FORBIDDEN_MEDICAL_SUBTYPE');
      expect(rejectedSave.error).toBe(MEDICAL_SUBTYPE_GUARD_MESSAGE);

      const rejectedSwitch = switchCommunicationMethodProfile('custom-1', {
        scopeKey: 'local',
        profileLabel: term
      });
      expect(rejectedSwitch.ok).toBe(false);
      expect(rejectedSwitch.code).toBe('FORBIDDEN_MEDICAL_SUBTYPE');
    });
  });

  test('pure runtime helpers preserve 100% tile order/slots, segment clauses safely, cap candidates, and clean up on device wipe', async () => {
    const originalBoards = [
      {
        id: 'home',
        grid: {
          rows: 1,
          columns: 3,
          order: [['folder-food', 'tile-water', 'tile-cup']]
        },
        tiles: [
          {
            id: 'folder-food',
            label: '饮食',
            image: '/symbols/folder.svg',
            loadBoard: 'food'
          },
          {
            id: 'tile-water',
            label: '温水',
            image: '/symbols/water.svg',
            realPhotoImage: 'data:image/jpeg;base64,realwater'
          },
          {
            id: 'tile-cup',
            label: '杯子',
            image: '/symbols/cup.svg'
          }
        ]
      }
    ];

    const savedPersonalPhotos = [
      {
        tileId: 'other-board-cup',
        boardId: 'sub',
        labelSnapshot: '杯子',
        image: 'data:image/png;base64,realcup',
        patientId: 'p-1',
        workspaceId: 'w-1'
      }
    ];

    const offBoards = resolveBoardsWithRealPhotoPreference(originalBoards, {
      preferRealPhotos: false,
      personalImagePreferences: savedPersonalPhotos,
      personalImageIdentity: { patientId: 'p-1', workspaceId: 'w-1' }
    });
    expect(offBoards).toBe(originalBoards);

    const onBoards = resolveBoardsWithRealPhotoPreference(originalBoards, {
      preferRealPhotos: true,
      personalImagePreferences: savedPersonalPhotos,
      personalImageIdentity: { patientId: 'p-1', workspaceId: 'w-1' }
    });
    // Slot order, tile IDs, and folder links remain 100% unchanged
    expect(onBoards[0].grid.order).toEqual([
      ['folder-food', 'tile-water', 'tile-cup']
    ]);
    expect(onBoards[0].tiles.map(t => t.id)).toEqual([
      'folder-food',
      'tile-water',
      'tile-cup'
    ]);
    expect(onBoards[0].tiles.map(t => t.image)).toEqual([
      '/symbols/folder.svg',
      'data:image/jpeg;base64,realwater',
      'data:image/png;base64,realcup'
    ]);

    const itemsCheck = resolveItemsWithRealPhotoPreference(
      originalBoards[0].tiles,
      {
        preferRealPhotos: true,
        personalImagePreferences: savedPersonalPhotos,
        personalImageIdentity: { patientId: 'p-1', workspaceId: 'w-1' }
      }
    );
    expect(itemsCheck.map(t => t.id)).toEqual([
      'folder-food',
      'tile-water',
      'tile-cup'
    ]);

    // Clause segmentation preserves decimals and exact characters
    const split = segmentTextIntoShortPhrases(
      '体温 37.5 度，先喝一点温水，等会儿再去医院复查。'
    );
    expect(split).toEqual({
      isSegmented: true,
      segments: ['体温 37.5 度，', '先喝一点温水，', '等会儿再去医院复查。']
    });
    expect(split.segments.join('')).toBe(
      '体温 37.5 度，先喝一点温水，等会儿再去医院复查。'
    );

    // Fewer candidates caps at <= 2
    const cands = [{ id: '1' }, { id: '2' }, { id: '3' }];
    expect(
      applyFewerCandidatesPreference(cands, { fewerCandidates: false })
    ).toHaveLength(3);
    expect(
      applyFewerCandidatesPreference(cands, { fewerCandidates: true })
    ).toHaveLength(FEWER_CANDIDATES_LIMIT);

    // Passport tips and spoken text include active communication methods without medical labels
    const activePrefs = {
      preferRealPhotos: true,
      shortPhraseSegmentation: true,
      fewerCandidates: true,
      inputMode: 'scan'
    };
    const methodTips = getCommunicationMethodPassportTips(activePrefs);
    expect(methodTips).toHaveLength(4);
    const spoken = buildCommunicationPassportSpokenText(null, activePrefs);
    expect(spoken).toContain('分成短句');
    expect(spoken).toContain('开关扫描');
    expect(FORBIDDEN_MEDICAL_SUBTYPE_RE.test(spoken)).toBe(false);

    // Full local data clear removes all profile preferences
    saveCommunicationMethodPreferences(activePrefs, {
      scopeKey: 'local',
      profileId: 'profile-a'
    });
    const port = createBrowserLocalDeviceDataPort({
      indexedDbStorage: { clear: jest.fn().mockResolvedValue(undefined) },
      localStorage: () => window.localStorage,
      sessionStorage: () => window.sessionStorage,
      reload: jest.fn()
    });
    const cleared = await port.clearAllLocalData({ reloadAfterClear: false });
    expect(cleared.ok).toBe(true);
    expect(
      loadCommunicationMethodPreferences({
        scopeKey: 'local',
        profileId: 'profile-a'
      }).preferRealPhotos
    ).toBe(false);
  });

  test('reports degraded consistently when resetting with null storage', () => {
    const nullStorageReset = resetCommunicationMethodPreferences({
      storage: null,
      scopeKey: 'local',
      profileId: 'profile-a'
    });
    expect(nullStorageReset).toMatchObject({
      ok: false,
      degraded: true,
      code: 'STORAGE_UNAVAILABLE'
    });
  });

  test('fails closed on missing personalImageIdentity in resolveItemsWithRealPhotoPreference', () => {
    const items = [
      { id: 'tile-cup', label: '杯子', image: '/symbols/cup.svg' },
      {
        id: 'tile-water',
        label: '温水',
        image: '/symbols/water.svg',
        realPhotoImage: 'data:image/jpeg;base64,ownwater'
      }
    ];
    const otherUserPhotos = [
      {
        tileId: 'tile-cup',
        boardId: 'root',
        labelSnapshot: '杯子',
        image: 'data:image/png;base64,otherusercup',
        patientId: 'p-other',
        workspaceId: 'w-other'
      }
    ];
    const projected = resolveItemsWithRealPhotoPreference(items, {
      preferRealPhotos: true,
      personalImagePreferences: otherUserPhotos,
      personalImageIdentity: { patientId: '', workspaceId: '' }
    });
    expect(projected[0].image).toBe('/symbols/cup.svg');
    expect(projected[1].image).toBe('data:image/jpeg;base64,ownwater');
  });
});
