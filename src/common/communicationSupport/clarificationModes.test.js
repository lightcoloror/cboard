import {
  CALENDAR_RELATIVE_DAYS,
  EXPLANATION_MODES,
  EXPLANATION_MODE_IDS,
  applyStuckSlotReplacement,
  canExecuteClarificationConfirmation,
  createClarificationModeSession,
  decomposeSentenceForClarification,
  getFocusedModeCandidate,
  reduceClarificationModeSession
} from './clarificationModes';
import {
  CONFIRMATION_STATUS,
  assertCanExecuteConfirmedOutput
} from './explicitConfirmationStateMachine';
import { upsertPersonalImagePreference } from './personalImagePreferences';

const PRIVATE_SAMPLE_IMG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const CLINIC_SENTENCE = '明天下午女儿陪我去医院复查';
const CLINIC_ITEMS = [
  { id: 'slot-time', label: '明天下午', image: '' },
  { id: 'slot-person', label: '女儿', image: '' },
  { id: 'slot-action', label: '陪我去', image: '' },
  { id: 'slot-place', label: '医院', image: '/symbols/mulberry/hospital.svg' },
  { id: 'slot-checkup', label: '复查', image: '' }
];

describe('P1-03 clarificationModes pure domain & state machine gates (CM-T01 ~ CM-T10)', () => {
  test('CM-T01: decomposes reference sentence into <=4 segments and replaces ONLY the stuck slot while preserving understood parts', () => {
    expect(EXPLANATION_MODES.map(m => m.id)).toEqual([
      'sequence_strip',
      'calendar_picker',
      'personal_photo',
      'relation_card',
      'object_demo_cue'
    ]);

    const decompTime = decomposeSentenceForClarification({
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0
    });
    expect(decompTime.segments.length).toBeLessThanOrEqual(4);
    expect(decompTime.segments.filter(s => s.isStuck)).toHaveLength(1);
    expect(decompTime.segments.find(s => s.isStuck).text).toBe('明天下午');
    expect(
      decompTime.segments
        .filter(s => !s.isStuck)
        .every(s => s.isUnderstood && s.badge === '已明白')
    ).toBe(true);

    const replacedTime = applyStuckSlotReplacement({
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0,
      replacementLabel: '后天下午'
    });
    expect(replacedTime.sentence).toBe('后天下午女儿陪我去医院复查');
    expect(replacedTime.sentence).toContain('女儿陪我去医院复查');
    expect(replacedTime.output.slice(1)).toEqual(CLINIC_ITEMS.slice(1));

    const replacedPerson = applyStuckSlotReplacement({
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1,
      replacementLabel: '老伴'
    });
    expect(replacedPerson.sentence).toBe('明天下午老伴陪我去医院复查');
    expect(replacedPerson.output[0]).toEqual(CLINIC_ITEMS[0]);
    expect(replacedPerson.output.slice(2)).toEqual(CLINIC_ITEMS.slice(2));
  });

  test('CM-T02: calendar_picker never defaults to 今天, contrasts 今天 vs 明天 (+1 天), and rejecting mistaken 今天 preserves original 明天下午', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t02',
      initialMode: EXPLANATION_MODE_IDS.calendarPicker,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0
    });

    expect(CALENDAR_RELATIVE_DAYS.map(d => d.value)).toEqual([
      '昨天',
      '今天',
      '明天',
      '后天'
    ]);
    expect(session.selectedDay).toBeNull();
    expect(session.selectedPeriod).toBeNull();
    expect(session.confirmationGate.focusedCandidateId).toBeNull();
    expect(session.temporalComparison.hint).toContain('明天（+1 天');
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    // Selecting only period ("下午") still must NOT default day to "今天"
    session = reduceClarificationModeSession(session, {
      type: 'SELECT_CALENDAR_PART',
      period: '下午'
    });
    expect(session.selectedDay).toBeNull();
    expect(session.confirmationGate.focusedCandidateId).toBeNull();

    // Mistakenly tapping "今天" warns about +1 day difference and remains unconfirmed
    session = reduceClarificationModeSession(session, {
      type: 'SELECT_CALENDAR_PART',
      day: '今天'
    });
    expect(session.uiStatus).toBe('focused');
    expect(session.temporalComparison.isTodayVsTomorrowWarning).toBe(true);
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: false,
      reason: 'unconfirmed'
    });

    // Rejecting ("不对") clears mistaken pick and preserves original "明天下午"
    session = reduceClarificationModeSession(session, {
      type: 'REJECT_EXPLANATION'
    });
    expect(session.uiStatus).toBe('rejected');
    expect(session.selectedDay).toBeNull();
    expect(session.originalSentence).toBe(CLINIC_SENTENCE);
    expect(session.originalItems[0].label).toBe('明天下午');
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: false,
      reason: 'rejected'
    });
  });

  test('CM-T03: relation_card treats partner guesses (儿子/护工) as unconfirmed candidates and preserves 女儿 on reject or still-unclear', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t03',
      initialMode: EXPLANATION_MODE_IDS.relationCard,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1
    });

    session = reduceClarificationModeSession(session, {
      type: 'RECORD_PARTNER_GUESS',
      terms: ['儿子', '护工']
    });
    expect(session.uiStatus).toBe('waiting');
    expect(session.confirmationGate.focusedCandidateId).toBeNull();
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    const sonCand = session.candidates.find(c => c.label === '儿子');
    const daughterCand = session.candidates.find(c => c.label === '女儿');
    expect(sonCand.isPartnerGuess).toBe(true);
    expect(daughterCand.isOriginalMention).toBe(true);

    // Rejecting wrong guess keeps original 女儿 intact
    const rejected = reduceClarificationModeSession(session, {
      type: 'REJECT_EXPLANATION'
    });
    expect(rejected.originalSentence).toBe(CLINIC_SENTENCE);
    expect(rejected.originalItems[1].label).toBe('女儿');
    expect(canExecuteClarificationConfirmation(rejected).allowed).toBe(false);

    // Clicking "继续不明白 / 还不明白" also preserves 女儿 and moves to next explanation mode unconfirmed
    const nextModeSession = reduceClarificationModeSession(session, {
      type: 'STILL_UNCLEAR'
    });
    expect(nextModeSession.mode).not.toBe(EXPLANATION_MODE_IDS.relationCard);
    expect(nextModeSession.unclearRounds).toBe(1);
    expect(nextModeSession.uiStatus).toBe('waiting');
    expect(nextModeSession.originalItems[1].label).toBe('女儿');
    expect(canExecuteClarificationConfirmation(nextModeSession).allowed).toBe(
      false
    );
  });

  test('CM-T04: personal_photo degrades safely when empty or scope-mismatched and never leaks cross-profile or external images', () => {
    const profileAPrefs = upsertPersonalImagePreference(
      [],
      {
        tileId: 'slot-person',
        boardId: 'family',
        labelSnapshot: '女儿',
        image: PRIVATE_SAMPLE_IMG
      },
      {
        identity: { patientId: 'patient-a', workspaceId: 'ws-1' },
        now: () => 1700000000000
      }
    );

    // Empty preferences -> explicit fallback copy, zero candidates
    const emptySession = createClarificationModeSession({
      turnId: 'cm-t04-empty',
      initialMode: EXPLANATION_MODE_IDS.personalPhoto,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1,
      personalImagePreferences: [],
      identity: { patientId: 'patient-a', workspaceId: 'ws-1' }
    });
    expect(emptySession.personalPhotos).toHaveLength(0);
    expect(emptySession.candidates).toHaveLength(0);
    expect(emptySession.personalPhotoFallback).toBe(
      '暂无熟悉照片，可改用其他方式'
    );

    // Cross-profile (patient-b reading patient-a preferences + external URL attempt) -> strictly empty
    const mismatchedSession = createClarificationModeSession({
      turnId: 'cm-t04-mismatch',
      initialMode: EXPLANATION_MODE_IDS.personalPhoto,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1,
      personalImagePreferences: [
        ...profileAPrefs,
        {
          scope: 'device-private',
          tileId: 'slot-person',
          boardId: 'family',
          labelSnapshot: '女儿',
          image: 'https://example.com/remote-leak.jpg',
          patientId: 'patient-b',
          workspaceId: 'ws-1'
        }
      ],
      identity: { patientId: 'patient-b', workspaceId: 'ws-1' }
    });
    expect(mismatchedSession.personalPhotos).toHaveLength(0);
    expect(mismatchedSession.personalPhotoFallback).toBe(
      '暂无熟悉照片，可改用其他方式'
    );

    // Same-scope (patient-a + ws-1) -> resolves local device-private photo, still unconfirmed initially
    const matchedSession = createClarificationModeSession({
      turnId: 'cm-t04-match',
      initialMode: EXPLANATION_MODE_IDS.personalPhoto,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1,
      personalImagePreferences: profileAPrefs,
      identity: { patientId: 'patient-a', workspaceId: 'ws-1' }
    });
    expect(matchedSession.personalPhotos).toHaveLength(1);
    expect(matchedSession.personalPhotos[0].image).toBe(PRIVATE_SAMPLE_IMG);
    expect(canExecuteClarificationConfirmation(matchedSession).allowed).toBe(
      false
    );
  });

  test('CM-T05: object_demo_cue and all 5 modes work purely locally with <=3 silent offline steps', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t05',
      initialMode: EXPLANATION_MODE_IDS.objectDemoCue,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0
    });

    expect(session.demoSteps.length).toBeGreaterThan(0);
    expect(session.demoSteps.length).toBeLessThanOrEqual(3);
    const cand = session.candidates[0];
    expect(cand).toBeDefined();

    session = reduceClarificationModeSession(session, {
      type: 'FOCUS_MODE_CANDIDATE',
      candidateId: cand.id
    });
    expect(getFocusedModeCandidate(session).id).toBe(cand.id);
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    session = reduceClarificationModeSession(session, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: 100
    });
    expect(session.uiStatus).toBe('confirmed');
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: true
    });
  });

  test('CM-T06: switching explanation mode clears focus and immediately revokes any prior confirmation', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t06',
      initialMode: EXPLANATION_MODE_IDS.calendarPicker,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0
    });

    session = reduceClarificationModeSession(session, {
      type: 'SELECT_CALENDAR_PART',
      day: '明天',
      period: '下午'
    });
    expect(session.uiStatus).toBe('focused');

    // Mode switch while focused clears focus and keeps waiting
    const switchedFromFocus = reduceClarificationModeSession(session, {
      type: 'SWITCH_EXPLANATION_MODE',
      modeId: EXPLANATION_MODE_IDS.relationCard
    });
    expect(switchedFromFocus.uiStatus).toBe('waiting');
    expect(switchedFromFocus.confirmationGate.focusedCandidateId).toBeNull();
    expect(canExecuteClarificationConfirmation(switchedFromFocus).allowed).toBe(
      false
    );

    // Confirm first, then switch mode -> must revoke confirmation immediately
    const confirmed = reduceClarificationModeSession(session, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: 200
    });
    expect(confirmed.uiStatus).toBe('confirmed');
    const oldReceipt = confirmed.lastConfirmReceipt;

    const switchedAfterConfirm = reduceClarificationModeSession(confirmed, {
      type: 'SWITCH_EXPLANATION_MODE',
      modeId: EXPLANATION_MODE_IDS.objectDemoCue
    });
    expect(switchedAfterConfirm.uiStatus).toBe('waiting');
    expect(switchedAfterConfirm.revokedReason).toBe('mode_switch');
    expect(switchedAfterConfirm.lastConfirmReceipt).toBeNull();
    expect(
      canExecuteClarificationConfirmation(switchedAfterConfirm).allowed
    ).toBe(false);
    expect(
      assertCanExecuteConfirmedOutput(switchedAfterConfirm.confirmationGate, {
        ...oldReceipt,
        trigger: 'explicit'
      })
    ).toEqual({ allowed: false, reason: 'stale_confirmation' });
  });

  test('CM-T07: idle timeout never alters confirmation status to confirmed', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t07',
      initialMode: EXPLANATION_MODE_IDS.sequenceStrip,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 0
    });

    session = reduceClarificationModeSession(session, {
      type: 'TIMEOUT_ELAPSED'
    });
    expect(session.timedOut).toBe(true);
    expect(session.uiStatus).toBe('waiting');
    expect(session.timeoutMessage).toContain('还没想好没关系');
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: false,
      reason: 'unconfirmed'
    });
  });

  test('CM-T08: partner guesses, screen flip, swap-other, and non-explicit triggers are strictly denied by assertCanExecuteConfirmedOutput', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t08',
      initialMode: EXPLANATION_MODE_IDS.relationCard,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1
    });

    session = reduceClarificationModeSession(session, {
      type: 'RECORD_PARTNER_GUESS',
      terms: ['儿子', '老伴']
    });
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    session = reduceClarificationModeSession(session, {
      type: 'TOGGLE_FLIP'
    });
    expect(session.flipped).toBe(true);
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    // Focus a candidate, then attempt non-explicit triggers (timer / partner_guess / flip)
    const targetId = session.candidates[0].id;
    session = reduceClarificationModeSession(session, {
      type: 'FOCUS_MODE_CANDIDATE',
      candidateId: targetId
    });
    for (const badTrigger of ['timer', 'partner_guess', 'flip', 'auto']) {
      const attempted = reduceClarificationModeSession(session, {
        type: 'EXPLICIT_CONFIRM_MODE',
        trigger: badTrigger,
        confirmedAt: 300
      });
      expect(attempted.uiStatus).not.toBe('confirmed');
      expect(canExecuteClarificationConfirmation(attempted).allowed).toBe(
        false
      );
    }
  });

  test('CM-T09: two-step FOCUS -> EXPLICIT_CONFIRM grants allowed=true and OVERTURN_CONFIRMATION increments revision with withdrawn=true', () => {
    let session = createClarificationModeSession({
      turnId: 'cm-t09',
      initialMode: EXPLANATION_MODE_IDS.relationCard,
      originalSentence: CLINIC_SENTENCE,
      originalItems: CLINIC_ITEMS,
      stuckIndex: 1
    });

    const daughterId = session.candidates.find(c => c.label === '女儿').id;
    // Direct confirm before focus is blocked
    const premature = reduceClarificationModeSession(session, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: 400
    });
    expect(premature.uiStatus).toBe('waiting');
    expect(canExecuteClarificationConfirmation(premature).allowed).toBe(false);

    // Step 1: Focus
    session = reduceClarificationModeSession(session, {
      type: 'FOCUS_MODE_CANDIDATE',
      candidateId: daughterId
    });
    expect(session.uiStatus).toBe('focused');
    expect(canExecuteClarificationConfirmation(session).allowed).toBe(false);

    // Step 2: Explicit confirm
    session = reduceClarificationModeSession(session, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: 450
    });
    const revBeforeOverturn = session.confirmationGate.revision;
    const oldReceipt = session.lastConfirmReceipt;
    expect(session.confirmationGate.status).toBe(
      CONFIRMATION_STATUS.explicitlyConfirmed
    );
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: true
    });

    // Overturn ("改口")
    const overturned = reduceClarificationModeSession(session, {
      type: 'OVERTURN_CONFIRMATION'
    });
    expect(overturned.uiStatus).toBe('waiting');
    expect(overturned.confirmationGate.revision).toBe(revBeforeOverturn + 1);
    expect(overturned.confirmationGate.withdrawn).toBe(true);
    expect(canExecuteClarificationConfirmation(overturned)).toEqual({
      allowed: false,
      reason: 'withdrawn'
    });
    expect(
      assertCanExecuteConfirmedOutput(overturned.confirmationGate, {
        ...oldReceipt,
        trigger: 'explicit'
      })
    ).toEqual({ allowed: false, reason: 'stale_confirmation' });
  });

  test('CM-T10: preserves negation ("明天下午不要去医院") across all 5 explanation modes and introduces zero U5 hotspot fields', () => {
    const negSentence = '明天下午不要去医院';
    const negItems = [
      { id: 'n-time', label: '明天下午', image: '' },
      { id: 'n-neg', label: '不要', image: '/symbols/mulberry/no.svg' },
      { id: 'n-go', label: '去', image: '' },
      { id: 'n-hosp', label: '医院', image: '/symbols/mulberry/hospital.svg' }
    ];

    let session = createClarificationModeSession({
      turnId: 'cm-t10',
      initialMode: EXPLANATION_MODE_IDS.sequenceStrip,
      originalSentence: negSentence,
      originalItems: negItems,
      stuckIndex: 0
    });

    expect(session.requiredFields).toEqual(
      expect.arrayContaining(['negation', 'temporal'])
    );
    expect(
      session.segments.some(seg => seg.isNegation && seg.text.includes('不要'))
    ).toBe(true);

    for (const mode of EXPLANATION_MODES) {
      session = reduceClarificationModeSession(session, {
        type: 'SWITCH_EXPLANATION_MODE',
        modeId: mode.id
      });
      expect(session.originalSentence).toContain('不要');
      session.candidates.forEach(cand => {
        expect(cand.sentence).toContain('不要');
        expect(cand.output.some(it => it.label === '不要')).toBe(true);
        expect(cand.presentedFields).toContain('negation');
        expect(cand).not.toHaveProperty('hotspot');
        expect(cand).not.toHaveProperty('hotspots');
        expect(cand).not.toHaveProperty('coords');
      });
    }

    // Confirming "后天下午" in calendar_picker keeps "不要" intact
    session = reduceClarificationModeSession(session, {
      type: 'SWITCH_EXPLANATION_MODE',
      modeId: EXPLANATION_MODE_IDS.calendarPicker
    });
    session = reduceClarificationModeSession(session, {
      type: 'SELECT_CALENDAR_PART',
      day: '后天',
      period: '下午'
    });
    session = reduceClarificationModeSession(session, {
      type: 'EXPLICIT_CONFIRM_MODE',
      trigger: 'explicit',
      confirmedAt: 500
    });
    expect(canExecuteClarificationConfirmation(session)).toEqual({
      allowed: true
    });
    expect(session.lastConfirmReceipt.candidate.sentence).toBe(
      '后天下午不要去医院'
    );
  });
});
