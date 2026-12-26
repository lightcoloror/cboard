import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import DualClarificationDialog, {
  CLARIFY_IDLE_GUIDANCE_MS
} from './DualClarificationDialog.component';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import { EXPLANATION_MODE_IDS } from '../../../common/communicationSupport/clarificationModes';
import { upsertPersonalImagePreference } from '../../../common/communicationSupport/personalImagePreferences';
import {
  loadCommunicationHistory,
  loadReceiverRecords,
  overwriteCommunicationHistory,
  overwriteReceiverRecords
} from '../../../common/communicationSupport/localData';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <div className="MockSymbol">{props.label}</div>;
  };
});
jest.mock('../../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: jest.fn()
}));

const PRIVATE_PHOTO_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const CLINIC_SENTENCE = '明天下午女儿陪我去医院复查';
const CLINIC_ITEMS = [
  { id: 'slot-time', label: '明天下午', image: '' },
  { id: 'slot-person', label: '女儿', image: '' },
  { id: 'slot-action', label: '陪我去', image: '' },
  { id: 'slot-place', label: '医院', image: '/symbols/mulberry/hospital.svg' },
  { id: 'slot-checkup', label: '复查', image: '' }
];

describe('Wave 13C: DualClarificationDialog 5 Explanation Modes, Gates & Independent Stop-Speech (CM-T01 ~ CM-T10)', () => {
  beforeEach(() => {
    window.scrollTo = jest.fn();
    window.localStorage.clear();
    overwriteCommunicationHistory([]);
    overwriteReceiverRecords([]);
    useCommunicationSpeechRecognition.mockReturnValue({
      isAvailable: true,
      isListening: false,
      interimText: '',
      error: '',
      startListening: jest.fn(),
      stopListening: jest.fn(),
      abortListening: jest.fn()
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('CM-T01: switches between 5 explanation modes on stuck slot and replaces ONLY stuck part while preserving understood parts', () => {
    const onPatientConfirm = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t01"
        source="receive"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[0]}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      const modeTabs = wrapper.find('.ExplanationModeSwitcher__tabBtn');
      expect(modeTabs).toHaveLength(5);
      expect(modeTabs.map(btn => btn.prop('data-mode-id'))).toEqual([
        'sequence_strip',
        'calendar_picker',
        'personal_photo',
        'relation_card',
        'object_demo_cue'
      ]);

      // Switch to calendar_picker, pick 后天 + 下午, confirm -> preserves 女儿陪我去医院复查
      wrapper.find('button[data-mode-id="calendar_picker"]').simulate('click');
      wrapper.find('button[data-cal-day="后天"]').simulate('click');
      wrapper.find('button[data-cal-period="下午"]').simulate('click');
      expect(onPatientConfirm).not.toHaveBeenCalled();

      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(onPatientConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          label: '后天下午',
          sentence: '后天下午女儿陪我去医院复查',
          originalSentence: CLINIC_SENTENCE,
          explanationMode: 'calendar_picker'
        })
      );

      // Now mark slot 1 ("女儿") as stuck -> revokes old confirm, switch to relation_card, pick 老伴 -> preserves 明天下午 & 医院复查
      wrapper
        .find('.DualClarification__origCard')
        .at(1)
        .simulate('click');
      wrapper.find('button[data-mode-id="relation_card"]').simulate('click');
      wrapper.find('button[data-rel-option="老伴"]').simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');

      expect(onPatientConfirm).toHaveBeenCalledTimes(2);
      expect(onPatientConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          label: '老伴',
          sentence: '明天下午老伴陪我去医院复查',
          originalSentence: CLINIC_SENTENCE,
          explanationMode: 'relation_card'
        })
      );
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T02: calendar_picker never pre-selects 今天, warns on 今天 vs 明天 (+1 天), and rejecting 今天 preserves 明天下午', () => {
    const onPatientConfirm = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t02"
        source="receive"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[0]}
        initialExplanationMode={EXPLANATION_MODE_IDS.calendarPicker}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      const todayBtn = wrapper.find('button[data-cal-day="今天"]');
      const tomorrowBtn = wrapper.find('button[data-cal-day="明天"]');
      expect(todayBtn.prop('aria-pressed')).toBe(false);
      expect(tomorrowBtn.prop('aria-pressed')).toBe(false);
      expect(todayBtn.hasClass('is-focused')).toBe(false);
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
      expect(
        wrapper.find('.ExplanationModeSwitcher__compareBox').text()
      ).toContain('明天（+1 天');

      // Mistakenly tap 今天 -> warning displayed, NOT confirmed
      todayBtn.simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('.ExplanationModeSwitcher__compareBox.is-warning').exists()
      ).toBe(true);

      // Tap 不对 -> clears mistaken 今天, preserves original 明天下午
      wrapper.find('.DualClarification__keyBtn--no').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('button[data-cal-day="今天"]').prop('aria-pressed')
      ).toBe(false);
      expect(
        wrapper
          .find('.DualClarification__origCard')
          .at(0)
          .text()
      ).toContain('明天下午');
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T03: caregiver wrong guesses (儿子 / 护工) in relation_card never confirm and rejecting or clicking 还不明白 keeps 女儿', () => {
    const onPatientConfirm = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t03"
        source="receive"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[1]}
        initialExplanationMode={EXPLANATION_MODE_IDS.relationCard}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      // Caregiver enters single guess "儿子" and pair guess "儿子 还是 护工"
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '儿子' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();

      expect(
        wrapper
          .find('button[data-rel-option="儿子"]')
          .hasClass('is-partner-guess')
      ).toBe(true);
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
      expect(onPatientConfirm).not.toHaveBeenCalled();

      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '儿子 还是 护工' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // Patient taps "不对" -> original "女儿" preserved
      wrapper.find('.DualClarification__keyBtn--no').simulate('click');
      wrapper.update();
      expect(
        wrapper
          .find('.DualClarification__origCard')
          .at(1)
          .text()
      ).toContain('女儿');

      // Patient taps "还不明白 · 换一种解释" -> rotates mode, keeps 女儿, zero confirmation
      wrapper
        .find('button[data-testid="clarify-still-unclear"]')
        .simulate('click');
      wrapper.update();
      expect(
        wrapper
          .find('[data-testid="explanation-mode-switcher"]')
          .prop('data-active-mode')
      ).toBe('object_demo_cue');
      expect(onPatientConfirm).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T04: personal_photo shows fallback without errors when empty or cross-profile, and confirms same-scope photo only after 2 steps', () => {
    const onPatientConfirm = jest.fn();
    const otherProfilePrefs = upsertPersonalImagePreference(
      [],
      {
        tileId: 'slot-person',
        boardId: 'family',
        labelSnapshot: '女儿',
        image: PRIVATE_PHOTO_DATA_URI
      },
      {
        identity: { patientId: 'patient-other', workspaceId: 'ws-1' },
        now: () => 1700000000000
      }
    );

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t04"
        source="receive"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[1]}
        initialExplanationMode={EXPLANATION_MODE_IDS.personalPhoto}
        personalImagePreferences={otherProfilePrefs}
        identity={{ patientId: 'patient-active', workspaceId: 'ws-1' }}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      const fallback = wrapper.find('[data-testid="personal-photo-fallback"]');
      expect(fallback.exists()).toBe(true);
      expect(fallback.text()).toContain('暂无熟悉照片，可改用其他方式');
      expect(wrapper.find('.ExplanationModeSwitcher__photoCard').exists()).toBe(
        false
      );
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);

      // Fallback quick switch works cleanly
      fallback
        .find('button')
        .filterWhere(n => n.text().includes('改用分段图序'))
        .first()
        .simulate('click');
      wrapper.update();
      expect(
        wrapper
          .find('[data-testid="explanation-mode-switcher"]')
          .prop('data-active-mode')
      ).toBe('sequence_strip');

      // Supply same-scope photo and switch back to personal_photo
      const activeProfilePrefs = upsertPersonalImagePreference(
        [],
        {
          tileId: 'slot-person',
          boardId: 'family',
          labelSnapshot: '女儿',
          image: PRIVATE_PHOTO_DATA_URI
        },
        {
          identity: { patientId: 'patient-active', workspaceId: 'ws-1' },
          now: () => 1700000001000
        }
      );
      wrapper.setProps({ personalImagePreferences: activeProfilePrefs });
      wrapper.update();
      wrapper.find('button[data-mode-id="personal_photo"]').simulate('click');
      wrapper.update();

      const photoBtn = wrapper.find(
        'button[data-testid="personal-photo-option-女儿"]'
      );
      expect(photoBtn.exists()).toBe(true);
      expect(onPatientConfirm).not.toHaveBeenCalled();

      photoBtn.simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T05: works completely offline & silent across all 5 modes (navigator.onLine=false, speech unavailable, onSpeak=undefined)', () => {
    const origOnLineDescriptor = Object.getOwnPropertyDescriptor(
      window.navigator,
      'onLine'
    );
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: false
    });
    const fetchSpy = global.fetch ? jest.spyOn(global, 'fetch') : null;

    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t05"
        source="express"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[0]}
        speech={{ isAvailable: false, isListening: false }}
        onSpeak={undefined}
        onCancelSpeech={undefined}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={jest.fn()}
      />
    );

    try {
      for (const modeId of [
        'sequence_strip',
        'calendar_picker',
        'personal_photo',
        'relation_card',
        'object_demo_cue'
      ]) {
        wrapper.find(`button[data-mode-id="${modeId}"]`).simulate('click');
        wrapper.update();
        expect(
          wrapper.find(`[data-testid="explanation-panel-${modeId}"]`).exists()
        ).toBe(true);
      }

      // object_demo_cue displays <=3 silent steps and supports confirm -> overturn -> reject offline
      expect(
        wrapper.find('.ExplanationModeSwitcher__demoStep').length
      ).toBeLessThanOrEqual(3);
      wrapper
        .find('button[data-testid="mode-candidate-demo"]')
        .simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);

      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(onPatientOverturn).toHaveBeenCalledTimes(1);

      wrapper.find('.DualClarification__keyBtn--no').simulate('click');
      wrapper.update();
      expect(wrapper.find('.DualClarification__statusPill').text()).toContain(
        '不对'
      );

      // Clicking 再说一次 when onSpeak is undefined never throws
      wrapper.find('.DualClarification__keyBtn--repeat').simulate('click');
      if (fetchSpy) expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      if (fetchSpy) fetchSpy.mockRestore();
      if (origOnLineDescriptor) {
        Object.defineProperty(window.navigator, 'onLine', origOnLineDescriptor);
      } else {
        Object.defineProperty(window.navigator, 'onLine', {
          configurable: true,
          value: true
        });
      }
    }
  });

  test('CM-T06 & CM-T07 & CM-T08: mode switching revokes active confirmation; 60s/300s fake timers, partner guesses, voice & 180-deg flip never confirm', () => {
    jest.useFakeTimers();
    let capturedVoiceCb = null;
    const mockSpeech = {
      isAvailable: true,
      isListening: false,
      startListening: jest.fn(cb => {
        capturedVoiceCb = cb;
      }),
      stopListening: jest.fn(),
      abortListening: jest.fn()
    };
    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t06-08"
        source="receive"
        originalItems={CLINIC_ITEMS}
        originalSentence={CLINIC_SENTENCE}
        initialStuckIndices={[0]}
        initialExplanationMode={EXPLANATION_MODE_IDS.calendarPicker}
        speech={mockSpeech}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={jest.fn()}
      />
    );

    try {
      // CM-T07: Advance 60s and 300s -> status remains waiting, zero confirmation
      act(() => {
        jest.advanceTimersByTime(CLARIFY_IDLE_GUIDANCE_MS);
      });
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('[data-testid="clarify-timeout-hint"]').text()
      ).toContain('还没想好没关系');

      act(() => {
        jest.advanceTimersByTime(300000);
      });
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // CM-T08: Partner voice callback + partner input + 180° flip -> still unconfirmed
      wrapper.find('.DualClarification__partnerMic').simulate('click');
      act(() => {
        capturedVoiceCb('今天下午 还是 明天下午');
      });
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);

      wrapper.find('button[aria-label="面对面翻转患者视图"]').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // Confirm explicitly, then switch mode (CM-T06) -> must immediately call onPatientOverturn('mode_switch')
      wrapper.find('button[data-cal-day="明天"]').simulate('click');
      wrapper.find('button[data-cal-period="下午"]').simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(
        wrapper.find('[data-testid="dual-clarify-confirmed"]').exists()
      ).toBe(true);

      wrapper.find('button[data-mode-id="relation_card"]').simulate('click');
      wrapper.update();
      expect(onPatientOverturn).toHaveBeenCalledWith(
        expect.objectContaining({
          confirmationId: 'dual-clarify-ui-cm-t06-08',
          reason: 'mode_switch'
        })
      );
      expect(
        wrapper.find('[data-testid="dual-clarify-confirmed"]').exists()
      ).toBe(false);
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T09 & Unconfirmed Never Persists (未确认不落盘): closing after focus/guess/switch/reject writes 0 records; explicit confirm persists and overturn purges', () => {
    jest.useFakeTimers();
    const wrapper = mount(
      <CommunicationSupportPanel
        boards={[
          {
            id: 'clinic-board',
            name: '复查',
            tiles: CLINIC_ITEMS
          }
        ]}
        output={CLINIC_ITEMS}
        pictogramOrdering={{}}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onSpeak={jest.fn()}
        onCancelSpeech={jest.fn()}
        initialMode="express"
        initiallyExpanded
      />
    );

    try {
      const openDualBtn = () =>
        wrapper
          .find('button')
          .filterWhere(n => n.text().includes('双人全屏澄清'))
          .first();

      // Open DualClarification, mark slot 0, focus candidate, switch mode, advance timer, close WITHOUT confirming
      openDualBtn().simulate('click');
      wrapper.update();
      wrapper
        .find('.DualClarification__origCard')
        .at(0)
        .simulate('click');
      wrapper.find('button[data-mode-id="calendar_picker"]').simulate('click');
      wrapper.find('button[data-cal-day="明天"]').simulate('click');
      act(() => {
        jest.advanceTimersByTime(CLARIFY_IDLE_GUIDANCE_MS);
      });
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      wrapper.update();

      // HARD ASSERTION: Unconfirmed interactions write ZERO confirmed records to localStorage!
      expect(loadCommunicationHistory()).toEqual([]);
      expect(loadReceiverRecords()).toEqual([]);

      // Re-open, complete 2-step explicit confirm, then overturn ("改口") -> history purged back to []
      openDualBtn().simulate('click');
      wrapper.update();
      wrapper
        .find('.DualClarification__origCard')
        .at(0)
        .simulate('click');
      wrapper.find('button[data-mode-id="calendar_picker"]').simulate('click');
      wrapper.find('button[data-cal-day="明天"]').simulate('click');
      wrapper.find('button[data-cal-period="下午"]').simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      expect(loadCommunicationHistory()).toHaveLength(1);
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(loadCommunicationHistory()).toEqual([]);
    } finally {
      wrapper.unmount();
    }
  });

  test('CM-T10 & Task 05 Stop-Speech Gap: preserves negation (不要) across all modes, zero U5 hotspots/codes, and >=48px independent 停播 button stops speech without closing', () => {
    const onPatientConfirm = jest.fn();
    const onCancelSpeech = jest.fn();
    const onClose = jest.fn();
    const abortListening = jest.fn();
    const synthCancel = jest.fn();
    const prevSynth = window.speechSynthesis;
    window.speechSynthesis = { cancel: synthCancel };

    const negItems = [
      { id: 'n-time', label: '明天下午', image: '' },
      { id: 'n-neg', label: '不要', image: '/symbols/mulberry/no.svg' },
      { id: 'n-go', label: '去', image: '' },
      { id: 'n-hosp', label: '医院', image: '/symbols/mulberry/hospital.svg' }
    ];

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-cm-t10"
        source="express"
        originalItems={negItems}
        originalSentence="明天下午不要去医院"
        initialStuckIndices={[0]}
        speech={{
          isAvailable: true,
          isListening: true,
          startListening: jest.fn(),
          stopListening: jest.fn(),
          abortListening
        }}
        onCancelSpeech={onCancelSpeech}
        onPatientConfirm={onPatientConfirm}
        onClose={onClose}
      />
    );

    try {
      // Independent >=48px Stop-Speech button check
      const stopBtn = wrapper.find(
        'button[data-testid="dual-clarify-stop-speech"]'
      );
      expect(stopBtn.exists()).toBe(true);
      expect(stopBtn.text()).toContain('停播');
      expect(stopBtn.prop('style').minWidth).toBeGreaterThanOrEqual(48);
      expect(stopBtn.prop('style').minHeight).toBeGreaterThanOrEqual(48);

      stopBtn.simulate('click');
      expect(onCancelSpeech).toHaveBeenCalledTimes(1);
      expect(synthCancel).toHaveBeenCalledTimes(1);
      expect(abortListening).toHaveBeenCalledTimes(1);
      expect(onClose).not.toHaveBeenCalled();
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // Negation lock badge in sequence_strip
      expect(
        wrapper.find('.ExplanationModeSwitcher__seqCard.is-negation').text()
      ).toContain('不要');

      // Switch through all 5 modes -> zero engineering codes, zero U5 hotspots, "不要" always retained
      for (const modeId of [
        'calendar_picker',
        'personal_photo',
        'relation_card',
        'object_demo_cue',
        'calendar_picker'
      ]) {
        wrapper.find(`button[data-mode-id="${modeId}"]`).simulate('click');
        wrapper.update();
        expect(wrapper.html()).not.toMatch(/hotspot/i);
        expect(wrapper.text()).not.toMatch(
          /\b(CM-T\d+|U5|P1-0[1-9]|S0[1-9]|device-private)\b/
        );
      }

      wrapper.find('button[data-cal-day="后天"]').simulate('click');
      wrapper.find('button[data-cal-period="下午"]').simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');

      expect(onPatientConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          sentence: '后天下午不要去医院'
        })
      );
    } finally {
      wrapper.unmount();
      window.speechSynthesis = prevSynth;
    }
  });

  test.each([
    ['药不要吃', '吃药，不要喝水'], ['把降压药停了', '吃降压药了'],
    ['少吃半片药', '吃两片药'], ['一天两次吃药', '一天一次吃药'],
    ['半小时后吃药', '现在吃药'], ['下午三点半吃药', '上午三点半吃药'],
    ['别打针', '别走'], ['停药', '吃药'], ['停服降压药', '服降压药'],
    ['不要吃药', '吃药不喝水'], ['饭后不要吃两片药', '饭后吃两片药不喝水'],
    ['吃5毫克药', '吃药'], ['吃0.5mg药', '吃药喝一杯水'],
    ['八点吃药', '吃药'], ['08:30吃药', '饭后吃药']
  ])('blocks unsafe contrast %s → %s in whole and slot', (source, term) => {
    for (const indices of [[], [0]]) {
      const confirm = jest.fn();
      const wrapper = mount(<DualClarificationDialog open sessionId="risk" source="express"
        originalItems={[{ label: source }]} originalSentence={source}
        initialStuckIndices={indices} onPatientConfirm={confirm} onClose={jest.fn()} />);
      try {
        wrapper.find('.DualClarification__partnerInput').simulate('change', { target: { value: term + ' 还是 回家' } });
        wrapper.find('.DualClarification__partnerSend').simulate('click');
        wrapper.find('.DualClarification__optCard').first().simulate('click');
        wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
        expect(confirm).not.toHaveBeenCalled();
        expect(wrapper.find('.DualClarification__safeNotice').text()).toContain('否定');
      } finally {
        wrapper.unmount();
      }
    }
  });

  test('calendar interaction cannot clear the medication guard on refocus', () => {
    const confirm = jest.fn();
    const source = '明天把降压药停了';
    const wrapper = mount(<DualClarificationDialog open sessionId="refocus" source="receive" initialStuckIndices={[0]}
      originalItems={[{ label: source }]} originalSentence={source}
      initialExplanationMode={EXPLANATION_MODE_IDS.calendarPicker}
      onPatientConfirm={confirm} onClose={jest.fn()} />);
    try {
      wrapper.find('.DualClarification__partnerInput').simulate('change', { target: { value: '明天吃降压药了 还是 回家' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.find('.DualClarification__optCard').first().simulate('click');
      wrapper.find('button[data-cal-day="明天"]').simulate('click');
      wrapper.find('.DualClarification__optCard').first().simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      expect(confirm).not.toHaveBeenCalled();
      expect(wrapper.find('.DualClarification__safeNotice').text()).toContain('否定');
    } finally { wrapper.unmount(); }
  });

  test('changing the source withdraws a confirmed result before close', () => {
    const confirm = jest.fn();
    const overturn = jest.fn();
    const wrapper = mount(<DualClarificationDialog open sessionId="same" source="express"
      originalItems={[{ label: '喝水' }]} originalSentence="喝水"
      onPatientConfirm={confirm} onPatientOverturn={overturn} onClose={jest.fn()} />);
    try {
      wrapper.find('.DualClarification__partnerInput').simulate('change', { target: { value: '喝水 还是 回家' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.find('.DualClarification__optCard').first().simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      expect(confirm).toHaveBeenCalledTimes(1);
      act(() => { wrapper.setProps({ originalItems: [{ label: '不要吃药' }], originalSentence: '不要吃药' }); });
      wrapper.update();
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      expect(overturn).toHaveBeenCalledTimes(1);
      expect(overturn).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'same', reason: 'source_changed' }));
    } finally { wrapper.unmount(); }
  });

  test('same session cannot confirm a card after original replacement', () => {
    const confirm = jest.fn();
    const wrapper = mount(<DualClarificationDialog open sessionId="same" source="express"
      originalItems={[{ label: '喝水' }]} originalSentence="喝水"
      onPatientConfirm={confirm} onClose={jest.fn()} />);
    try {
      wrapper.find('.DualClarification__partnerInput').simulate('change', { target: { value: '喝水 还是 回家' } });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.find('.DualClarification__optCard').first().simulate('click');
      const staleConfirm = wrapper.find('.DualClarification__keyBtn--yes').prop('onClick');
      act(() => {
        wrapper.setProps({ originalItems: [{ label: '不要吃药' }], originalSentence: '不要吃药' });
      });
      wrapper.update();
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(0);
      staleConfirm();
      expect(confirm).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });

  test('Wave 13L P1-A2 (wholeSentence): blocks partner contrast confirmation when negation is dropped ("去医院 还是 回家") and allows only after negation is restored across persistent revisions', () => {
    const onPatientConfirm = jest.fn();
    const negItems = [
      { id: 'n-time', label: '明天下午', image: '' },
      { id: 'n-neg', label: '不要', image: '/symbols/mulberry/no.svg' },
      { id: 'n-go', label: '去', image: '' },
      { id: 'n-hosp', label: '医院', image: '/symbols/mulberry/hospital.svg' }
    ];

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-w13l-whole-neg"
        source="receive"
        originalItems={negItems}
        originalSentence="明天下午不要去医院"
        initialStuckIndices={[]}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      // Round 1: Caregiver enters contrast options omitting negation ("去医院 还是 回家")
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '去医院 还是 回家' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();

      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(2);
      wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(false);

      // Explicit confirm MUST be rejected by assertCanExecuteConfirmedOutput (high_risk_fields_incomplete)
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(
        wrapper.find('[data-testid="dual-clarify-confirmed"]').exists()
      ).toBe(false);
      expect(wrapper.find('.DualClarification__safeNotice').text()).toContain(
        '否定'
      );
      expect(wrapper.text()).not.toMatch(/high_risk_fields_incomplete/);

      // Round 2: Temporal kept but negation still missing ("明天下午去医院 还是 明天下午回家") -> still blocked
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '明天下午去医院 还是 明天下午回家' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      // Updating candidates must clear prior focus until patient explicitly taps again
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);
      wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // Round 3: Negation preserved ("不要去医院 还是 不要回家") -> 2-step focus + confirm succeeds
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '不要去医院 还是 不要回家' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);

      wrapper
        .find('.DualClarification__optCard')
        .at(1)
        .simulate('click');
      wrapper.update();
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(onPatientConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sentence: '不要回家',
          confirmationReceipt: expect.objectContaining({
            turnId: 'dual-clarify-ui-w13l-whole-neg-contrast',
            snapshotHash: expect.any(String)
          })
        })
      );
      expect(
        onPatientConfirm.mock.calls[0][0].confirmationReceipt.revision
      ).toBeGreaterThan(0);
    } finally {
      wrapper.unmount();
    }
  });

  test('Wave 13L P1-A2 (slot replacement & overturn revision): enforces negation, medication, and quantity completeness on contrast replacements and bumps revision on overturn', () => {
    const onPatientConfirm = jest.fn();
    const onPatientOverturn = jest.fn();
    const medItems = [
      { id: 'm-time', label: '饭后', image: '' },
      { id: 'm-core', label: '不要吃两片降压药', image: '' }
    ];

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-w13l-slot-med"
        source="express"
        originalItems={medItems}
        originalSentence="饭后不要吃两片降压药"
        initialStuckIndices={[1]}
        onPatientConfirm={onPatientConfirm}
        onPatientOverturn={onPatientOverturn}
        onClose={jest.fn()}
      />
    );

    const submitAndTryConfirmFirst = text => {
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: text }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      wrapper
        .find('.DualClarification__optCard')
        .at(0)
        .simulate('click');
      wrapper.update();
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
    };

    try {
      // 1) Missing negation -> blocked
      submitAndTryConfirmFirst('吃两片降压药 还是 吃两片止痛药');
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // 2) Missing medication -> blocked
      submitAndTryConfirmFirst('不要喝两杯水 还是 不要吃两块饼干');
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // 3) Missing quantity -> blocked
      submitAndTryConfirmFirst('不要吃降压药 还是 不要吃止痛药');
      expect(onPatientConfirm).not.toHaveBeenCalled();

      // 4) All required high-risk fields (negation + medication + quantity) preserved -> allowed
      submitAndTryConfirmFirst('不要吃一片降压药 还是 不要吃两片降压药');
      expect(onPatientConfirm).not.toHaveBeenCalled();
      submitAndTryConfirmFirst('不要服两片降压药 还是 不要吃两片降压药');
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      const firstReceipt =
        onPatientConfirm.mock.calls[0][0].confirmationReceipt;
      expect(onPatientConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sentence: '饭后 不要服两片降压药'
        })
      );

      // 5) Overturn withdraws confirmation on persistent state machine and advances revision
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(onPatientOverturn).toHaveBeenCalledTimes(1);
      expect(
        wrapper.find('.DualClarification__keyBtn--yes').prop('disabled')
      ).toBe(true);

      wrapper
        .find('.DualClarification__optCard')
        .at(1)
        .simulate('click');
      wrapper.update();
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      expect(onPatientConfirm).toHaveBeenCalledTimes(2);
      const secondReceipt =
        onPatientConfirm.mock.calls[1][0].confirmationReceipt;
      expect(secondReceipt.revision).toBeGreaterThan(firstReceipt.revision);
      expect(onPatientConfirm).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sentence: '饭后 不要吃两片降压药'
        })
      );
    } finally {
      wrapper.unmount();
    }
  });

  test('Wave 16A-R2 Microfix #1 & #2: preserves 女儿 family icon in confirmed sequence, clears stale contrast cards on mode switch, and resets shallow scrollTop=26 on stop-speech notice', () => {
    const onPatientConfirm = jest.fn();
    const daughterItems = [
      {
        id: 'slot-tomorrow',
        label: '明天',
        image: '/symbols/mulberry/tomorrow.svg'
      },
      {
        id: 'slot-afternoon',
        label: '下午',
        image: '/symbols/mulberry/afternoon.svg'
      },
      {
        id: 'slot-daughter',
        label: '女儿',
        image: '/symbols/mulberry/daughter.svg'
      },
      { id: 'slot-me', label: '我', image: '/symbols/mulberry/me.svg' },
      { id: 'slot-go', label: '去', image: '/symbols/mulberry/go_,_to.svg' }
    ];
    const familyBoards = [
      {
        id: 'family-board',
        name: '家人',
        tiles: [
          {
            id: 'fam-daughter',
            label: '女儿',
            image: '/symbols/mulberry/daughter.svg'
          },
          { id: 'fam-son', label: '儿子', image: '/symbols/mulberry/son.svg' }
        ]
      }
    ];

    const wrapper = mount(
      <DualClarificationDialog
        open
        sessionId="ui-w16a-microfixes"
        source="receive"
        originalItems={daughterItems}
        originalSentence="明天下午女儿我去"
        initialStuckIndices={[2]}
        initialExplanationMode={EXPLANATION_MODE_IDS.relationCard}
        boards={familyBoards}
        onSpeak={jest.fn()}
        onCancelSpeech={jest.fn()}
        onPatientConfirm={onPatientConfirm}
        onClose={jest.fn()}
      />
    );

    try {
      // Microfix #2: Simulate shallow scrollTop=26 before clicking 停播 -> resets to 0 so lock icon is never clipped
      const mainNode = wrapper.find('.DualClarification__main').getDOMNode();
      mainNode.scrollTop = 26;
      wrapper
        .find('button[data-testid="dual-clarify-stop-speech"]')
        .simulate('click');
      wrapper.update();
      expect(mainNode.scrollTop).toBe(0);

      // Deep intentional scroll (>80) is preserved on 停播
      mainNode.scrollTop = 180;
      wrapper
        .find('button[data-testid="dual-clarify-stop-speech"]')
        .simulate('click');
      wrapper.update();
      expect(mainNode.scrollTop).toBe(180);

      // Microfix #1: Caregiver enters contrast "儿子 还是 护工" in relation_card, then switches to object_demo_cue
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '儿子 还是 护工' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(2);

      wrapper.find('button[data-mode-id="object_demo_cue"]').simulate('click');
      wrapper.update();
      // Stale partner contrast cards from relation_card are cleared
      expect(wrapper.find('.DualClarification__optCard')).toHaveLength(0);

      // Confirming 女儿 in object_demo_cue retains original /symbols/mulberry/daughter.svg (zero textCard fallback)
      wrapper
        .find('button[data-testid="mode-candidate-demo"]')
        .simulate('click');
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();

      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      const confirmedPayload = onPatientConfirm.mock.calls[0][0];
      const daughterCard = confirmedPayload.output.find(
        it => it.label === '女儿'
      );
      expect(daughterCard).toMatchObject({
        label: '女儿',
        image: '/symbols/mulberry/daughter.svg',
        textOnly: false
      });
      const confirmedSeqImgs = wrapper.find(
        '.DualClarification__confirmedBox img.DualClarification__sequenceImg'
      );
      expect(
        confirmedSeqImgs.someWhere(
          n => n.prop('src') === '/symbols/mulberry/daughter.svg'
        )
      ).toBe(true);
    } finally {
      wrapper.unmount();
    }
  });
});
