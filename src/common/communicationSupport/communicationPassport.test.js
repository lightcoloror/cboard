import {
  DEFAULT_COMMUNICATION_PASSPORT,
  PASSPORT_PRESET_TIPS,
  PASSPORT_PRIVACY_GUARD_MESSAGE,
  buildCommunicationPassportSpokenText,
  clearCommunicationPassport,
  loadCommunicationPassport,
  saveCommunicationPassport
} from './communicationPassport';
import { createBrowserLocalDeviceDataPort } from './browserLocalDeviceData';

const ISSUE_CODE_RE = /U\d|Batch\s*\d+|[A-Z]-\d{3}/i;

describe('U2 communicationPassport local data model & privacy guardrails', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('U2-T01: initializes de-identified default passport with 4 tips, empty emergency fields, and zero internal codes', () => {
    const initial = loadCommunicationPassport({ scopeKey: 'guest' });
    expect(initial.enabledTipIds).toEqual([
      'speak-slowly',
      'one-question',
      'wait-pointing',
      'repeat-confirm'
    ]);
    expect(initial.optionalEmergency).toEqual({
      contactLabel: '',
      contactNumber: '',
      careCaution: ''
    });
    expect(DEFAULT_COMMUNICATION_PASSPORT.optionalEmergency).toEqual({
      contactLabel: '',
      contactNumber: '',
      careCaution: ''
    });

    const allCopy = [
      initial.headline,
      initial.subheadline,
      buildCommunicationPassportSpokenText(initial),
      ...PASSPORT_PRESET_TIPS.flatMap(t => [t.title, t.subtitle, t.spokenText])
    ].join(' ');
    expect(ISSUE_CODE_RE.test(allCopy)).toBe(false);
  });

  test('U2-T02: enforces scope isolation, 18-digit ID card interception, length clamping, and full local data cleanup', async () => {
    // Scope isolation between account A, account B, and guest
    const savedA = saveCommunicationPassport(
      {
        enabledTipIds: ['speak-slowly', 'write-keywords'],
        optionalEmergency: {
          contactLabel: '家属（演示甲）',
          contactNumber: '000-1111-2222',
          careCaution: '饮水请慢防呛咳'
        }
      },
      { scopeKey: 'communication-v2:acct-a:fam-1:prof-1:' }
    );
    expect(savedA.ok).toBe(true);

    const guestView = loadCommunicationPassport({ scopeKey: 'local' });
    const otherAcctView = loadCommunicationPassport({
      scopeKey: 'communication-v2:acct-b:fam-2:prof-2:'
    });
    expect(guestView.optionalEmergency.contactNumber).toBe('');
    expect(otherAcctView.optionalEmergency.contactNumber).toBe('');
    expect(
      loadCommunicationPassport({
        scopeKey: 'communication-v2:acct-a:fam-1:prof-1:'
      }).optionalEmergency.contactLabel
    ).toBe('家属（演示甲）');

    // 18-digit Chinese ID card interception across all 3 fields
    for (const field of ['contactLabel', 'contactNumber', 'careCaution']) {
      const rejected = saveCommunicationPassport(
        {
          enabledTipIds: ['speak-slowly'],
          optionalEmergency: {
            [field]: '证号11010119900307123X'
          }
        },
        { scopeKey: 'local' }
      );
      expect(rejected.ok).toBe(false);
      expect(rejected.error).toBe(PASSPORT_PRIVACY_GUARD_MESSAGE);
    }
    expect(
      loadCommunicationPassport({ scopeKey: 'local' }).optionalEmergency
    ).toEqual({
      contactLabel: '',
      contactNumber: '',
      careCaution: ''
    });

    // Length clamping (20 / 24 / 40 chars) and stripping transient emergencyRevealed
    const clamped = saveCommunicationPassport(
      {
        enabledTipIds: ['speak-slowly'],
        emergencyRevealed: true,
        optionalEmergency: {
          contactLabel: '一'.repeat(30),
          contactNumber: '0'.repeat(35),
          careCaution: '慢'.repeat(55)
        }
      },
      { scopeKey: 'local' }
    );
    expect(clamped.ok).toBe(true);
    expect(clamped.value.emergencyRevealed).toBeUndefined();
    expect(Array.from(clamped.value.optionalEmergency.contactLabel)).toHaveLength(20);
    expect(Array.from(clamped.value.optionalEmergency.contactNumber)).toHaveLength(24);
    expect(Array.from(clamped.value.optionalEmergency.careCaution)).toHaveLength(40);

    // Spoken text NEVER includes optional emergency info
    const spoken = buildCommunicationPassportSpokenText(clamped.value);
    expect(spoken).not.toContain('000000');
    expect(spoken).not.toContain('慢慢慢慢');

    // Scoped clear & full device clear integration
    clearCommunicationPassport({ scopeKey: 'local' });
    expect(
      loadCommunicationPassport({ scopeKey: 'local' }).optionalEmergency
        .contactLabel
    ).toBe('');
    expect(
      loadCommunicationPassport({
        scopeKey: 'communication-v2:acct-a:fam-1:prof-1:'
      }).optionalEmergency.contactLabel
    ).toBe('家属（演示甲）');

    const port = createBrowserLocalDeviceDataPort({
      indexedDbStorage: { clear: jest.fn().mockResolvedValue(undefined) },
      localStorage: () => window.localStorage,
      sessionStorage: () => window.sessionStorage,
      reload: jest.fn()
    });
    const cleared = await port.clearAllLocalData({ reloadAfterClear: false });
    expect(cleared.ok).toBe(true);
    expect(
      loadCommunicationPassport({
        scopeKey: 'communication-v2:acct-a:fam-1:prof-1:'
      }).optionalEmergency.contactLabel
    ).toBe('');
  });
});
