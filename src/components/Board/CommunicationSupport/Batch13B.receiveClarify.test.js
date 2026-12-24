import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import DualClarificationDialog from './DualClarificationDialog.component';
import ReceiverDisplay from './ReceiverDisplay.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import CommunicationPlaybackDialog from './CommunicationPlaybackDialog.component';
import { buildPrivateProtectedSegments } from './privateTokenProtection';
import { buildReceiverLoopState } from '../../../common/communicationSupport/receiverPipeline';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return (
      <div className="MockSymbol" data-image={props.image || ''}>
        {props.label}
      </div>
    );
  };
});

const PRIVATE_PHOTO_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const SAMPLE_BOARDS = [
  {
    id: 'home-people',
    name: '家人',
    tiles: [
      {
        id: 'device_private_dad',
        label: '爸爸',
        source: 'device-private',
        image: PRIVATE_PHOTO_DATA_URI
      },
      {
        id: 'look-tile',
        label: '看',
        image: '/symbols/mulberry/look.svg'
      },
      {
        id: 'water-warm',
        label: '温水',
        image: '/symbols/mulberry/water.svg'
      },
      {
        id: 'water-hot',
        label: '热水',
        image: '/symbols/mulberry/hot_drink.svg'
      }
    ]
  }
];

describe('Batch 13B: Receiver workspace, private token lookahead, DualClarification and S02 regression guard', () => {
  test('protects private kinship word 爸爸 from being torn apart inside unknown spans and masks it by default in share preview', async () => {
    const protectedCheck = (utterance) => {
      const base = buildReceiverLoopState(utterance, SAMPLE_BOARDS, {});
      const guardedSegments = buildPrivateProtectedSegments(
        base.inputText,
        base.reviewItems,
        SAMPLE_BOARDS,
        null
      );
      const finalState = guardedSegments
        ? buildReceiverLoopState(utterance, SAMPLE_BOARDS, {
            preSegmented: guardedSegments
          })
        : base;
      const dadMatch = finalState.reviewItems.find(item => item.token === '爸爸');
      expect(dadMatch).toBeDefined();
      expect(dadMatch.tile).toBeTruthy();
      expect(dadMatch.tile.tile.image).toBe(PRIVATE_PHOTO_DATA_URI);
      return finalState;
    };

    protectedCheck('看爸爸独角兽');
    protectedCheck('找爸爸独角兽');
    const state = protectedCheck('陪爸爸独角兽');

    // Verify private photo is hidden by default in ReceiverDisplay share preview
    // and share list uses dedicated non-collapsing lead + nowrap label structure (fixes P2-01)
    const dadOutput = state.outputPreview.find(item => item.label === '爸爸');
    expect(dadOutput).toBeDefined();
    const items = [
      dadOutput,
      { id: 'txt-1', label: '独角兽', image: '', textOnly: true }
    ];
    const wrapper = mount(
      <ReceiverDisplay
        open
        title="大字给 TA 看"
        items={items}
        speechText={state.inputText}
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
        onShare={jest.fn(() => Promise.resolve({ ok: true }))}
      />
    );
    try {
      // Unmatched item renders SVG text-card placeholder instead of bare text
      expect(
        wrapper.find('.CommunicationSupportPanel__textReference svg').length
      ).toBeGreaterThan(0);

      // Open share preview
      wrapper
        .find('button[aria-label="分享整句"]')
        .first()
        .simulate('click');
      wrapper.update();

      expect(wrapper.find('.CommunicationSupportPanel__shareItem')).toHaveLength(2);
      expect(
        wrapper.find('.CommunicationSupportPanel__shareItemLead .PatientVisualIcon').length
      ).toBeGreaterThanOrEqual(2);
      expect(
        wrapper.find('.CommunicationSupportPanel__shareItemLabel').map(n => n.text())
      ).toEqual(['爸爸', '独角兽']);
      expect(wrapper.find('.CommunicationSupportPanel__privatePlaceholder').text()).toContain(
        '私图隐藏'
      );
      // Private thumbnail image must NOT be exposed before explicit consent checkbox is checked
      expect(
        wrapper.find('.CommunicationSupportPanel__shareItemLead img')
      ).toHaveLength(0);

      // Explicit per-card opt-in reveals the private image for this share only
      wrapper
        .find('.CommunicationSupportPanel__privateConsent input[type="checkbox"]')
        .simulate('change', { target: { checked: true } });
      wrapper.update();
      expect(
        wrapper.find('.CommunicationSupportPanel__shareItemLead img')
      ).toHaveLength(1);
    } finally {
      wrapper.unmount();
    }
  });

  test('receiver workspace keeps sticky SOS button, zero canned examples, no 80-char truncation, and blocks over-80 matching', () => {
    const onEmergency = jest.fn();
    const onCancelSpeech = jest.fn();
    const wrapper = mount(
      <ReceiverLoopPanel
        simplified
        boards={SAMPLE_BOARDS}
        onApplyOutput={jest.fn()}
        onJumpBoard={jest.fn()}
        onCancelSpeech={onCancelSpeech}
        onEmergency={onEmergency}
        onOpenClarify={jest.fn()}
      />
    );
    try {
      // Sticky SOS button visible on default receive workspace
      const sosBtn = wrapper.find('[data-testid="receiver-sticky-sos"]');
      expect(sosBtn).toHaveLength(1);
      expect(sosBtn.find('svg').exists()).toBe(true);
      sosBtn.simulate('click');
      expect(onCancelSpeech).toHaveBeenCalledTimes(1);
      expect(onEmergency).toHaveBeenCalledTimes(1);

      // Zero canned example buttons in normal receive mode
      expect(wrapper.find('.CommunicationSupportPanel__example')).toHaveLength(0);

      // No silent maxlength truncation on receiver input
      const textarea = wrapper.find('textarea#receiver-input');
      expect(textarea.prop('maxLength')).toBeUndefined();

      // Typing 85 chars retains full text, shows over-limit count and plain-language warning
      const overText = '喝'.repeat(85);
      act(() => {
        wrapper
          .find('ForwardRef(TextField)#receiver-input')
          .first()
          .prop('onChange')({ target: { value: overText } });
      });
      wrapper.update();
      expect(wrapper.find('textarea#receiver-input').prop('value')).toBe(overText);
      expect(wrapper.find('[data-testid="receiver-char-count"]').text()).toBe('85 / 80');
      expect(wrapper.find('[data-testid="receiver-char-count"]').hasClass('is-over')).toBe(true);
      expect(wrapper.text()).toContain('一次说一句，更方便 TA 看图');
    } finally {
      wrapper.unmount();
    }
  });

  test('ReceiverDisplay exposes one-tap entry to DualClarification with pre-marked cards and keeps correct view-mode icons', () => {
    const onOpenClarify = jest.fn();
    const onEmergency = jest.fn();
    const items = [
      { id: 'look', label: '看', image: '/symbols/mulberry/look.svg' },
      { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
    ];
    const wrapper = mount(
      <ReceiverDisplay
        open
        title="大字给 TA 看"
        items={items}
        speechText="看水"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onRepairScope={jest.fn()}
        onReplay={jest.fn()}
        onEmergency={onEmergency}
        onOpenClarify={onOpenClarify}
      />
    );
    try {
      // View mode buttons both have icons
      const modeButtons = wrapper.find('.CommunicationSupportPanel__displayModes button');
      modeButtons.forEach(btn => {
        expect(btn.find('svg').length).toBeGreaterThan(0);
      });

      // Emergency button present in top actions
      wrapper.find('.CommunicationSupportPanel__rxSosBtn').simulate('click');
      expect(onEmergency).toHaveBeenCalledTimes(1);

      // Mark 2nd card as not understood and launch DualClarification carrying preMarked=[1]
      wrapper.find('button[aria-label="没明白"]').simulate('click');
      wrapper
        .find('button')
        .filterWhere(n => n.text() === '挑出不懂的图')
        .simulate('click');
      wrapper
        .find('button[aria-label="第 2 张：水 没看懂"]')
        .simulate('click');
      wrapper.update();

      const clarifyBtn = wrapper.find('.CommunicationSupportPanel__clarifyLaunchBtn');
      expect(clarifyBtn.text()).toContain('带这 1 张进「一起澄清」专页');
      clarifyBtn.simulate('click');
      expect(onOpenClarify).toHaveBeenCalledWith(
        expect.objectContaining({
          source: 'rxDisplay',
          sentence: '看水',
          preMarked: [1]
        })
      );
    } finally {
      wrapper.unmount();
    }
  });

  test('DualClarificationDialog supports face-to-face flip with natural scroll compensation, stuck marking, patient-only confirmation, and overturn', () => {
    const onPatientConfirm = jest.fn();
    const onSpeak = jest.fn();
    const onClose = jest.fn();
    const wrapper = mount(
      <DualClarificationDialog
        open
        originalItems={[
          { id: 'want', label: '要', image: '/symbols/mulberry/want.svg' },
          { id: 'water', label: '水', image: '' }
        ]}
        originalSentence="要水"
        initialStuckIndices={[1]}
        boards={SAMPLE_BOARDS}
        onSpeak={onSpeak}
        onCancelSpeech={jest.fn()}
        onPatientConfirm={onPatientConfirm}
        onClose={onClose}
      />
    );
    try {
      // Zero internal engineering codes visible in UI
      expect(wrapper.text()).not.toMatch(/\b(S0[1-9]|N3[0-9]|R-0\d{2}|G0[1-9]|H[0-2]\d|X[0-2]\d)\b/);

      // Pre-marked stuck badge renders with icon + text
      expect(wrapper.find('.DualClarification__stuckBadge').text()).toBe('卡这里');
      expect(wrapper.find('.DualClarification__stuckBadge svg').exists()).toBe(true);

      // Toggle face-to-face 180-degree flip
      const flipBtn = wrapper.find('button[aria-label="面对面翻转患者视图"]');
      expect(flipBtn.prop('aria-pressed')).toBe(false);
      flipBtn.simulate('click');
      wrapper.update();
      expect(
        wrapper.find('button[aria-label="面对面翻转患者视图"]').prop('aria-pressed')
      ).toBe(true);
      expect(wrapper.find('.DualClarification__main').hasClass('is-flipped')).toBe(true);

      // Verify flipped wheel scroll compensates 180-deg rotation instead of reversing
      const mainDom = wrapper.find('.DualClarification__main').getDOMNode();
      Object.defineProperty(mainDom, 'scrollHeight', { configurable: true, value: 900 });
      Object.defineProperty(mainDom, 'clientHeight', { configurable: true, value: 400 });
      mainDom.scrollTop = 120;
      wrapper.find('.DualClarification__main').simulate('wheel', {
        deltaY: 40,
        preventDefault: jest.fn()
      });
      expect(mainDom.scrollTop).toBe(80);

      // Caregiver inputs "热水 还是 温水" -> generates contrast cards WITHOUT locking confirmation
      wrapper.find('.DualClarification__partnerInput').simulate('change', {
        target: { value: '热水 还是 温水' }
      });
      wrapper.find('.DualClarification__partnerSend').simulate('click');
      wrapper.update();

      const optCards = wrapper.find('.DualClarification__optCard');
      expect(optCards).toHaveLength(3); // 热水, 温水, 换一个
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(wrapper.find('[data-testid="dual-clarify-confirmed"]')).toHaveLength(0);

      // Patient tapping "温水" stages pick only (partner / initial tap never auto-locks)
      optCards.at(1).simulate('click');
      wrapper.update();
      expect(onPatientConfirm).not.toHaveBeenCalled();
      expect(wrapper.find('[data-testid="dual-clarify-confirmed"]')).toHaveLength(0);

      // Only patient tapping "就是这个" locks confirmation
      wrapper.find('.DualClarification__keyBtn--yes').simulate('click');
      wrapper.update();
      expect(onPatientConfirm).toHaveBeenCalledTimes(1);
      expect(onPatientConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ label: '温水' })
      );
      expect(wrapper.find('[data-testid="dual-clarify-confirmed"]').text()).toContain(
        'TA 本人已确认：温水'
      );

      // Explicit overturn ("改口") unlocks confirmation cleanly
      wrapper.find('.DualClarification__overturnBtn').simulate('click');
      wrapper.update();
      expect(wrapper.find('[data-testid="dual-clarify-confirmed"]')).toHaveLength(0);

      // Gesture strip is pure non-button legend (prevents mis-taps)
      expect(wrapper.find('.DualClarification__gestureStrip button')).toHaveLength(0);
      expect(wrapper.find('.DualClarification__gestureChip svg')).toHaveLength(3);

      // Back button closes cleanly
      wrapper.find('button[aria-label="返回原页面"]').simulate('click');
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });

  test('EmergencyCommunicationDialog renders pictogram beside selected large text and safe non-overlapping stop banner', () => {
    const original = window.speechSynthesis;
    window.speechSynthesis = { getVoices: () => [{ lang: 'zh-CN' }] };
    const onStop = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onStop={onStop}
        onConfirm={jest.fn()}
      />
    );
    try {
      wrapper.find('[data-emergency-phrase="help"]').first().simulate('click');
      wrapper.update();

      const display = wrapper.find('.CommunicationSupportPanel__emergencyDisplay');
      expect(display.text()).toBe('帮帮我');
      expect(display.find('img.CommunicationSupportPanel__emergencyDisplayPictogram')).toHaveLength(1);

      // Clicking stop renders in-flow safe toast banner (never positioned over red card)
      wrapper.find('button[aria-label="停止播报"]').first().simulate('click');
      wrapper.update();
      expect(onStop).toHaveBeenCalledTimes(1);
      expect(wrapper.find('.CommunicationSupportPanel__emergencySafeToast').exists()).toBe(true);
      expect(wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()).toBe('帮帮我');
    } finally {
      wrapper.unmount();
      window.speechSynthesis = original;
    }
  });

  test('CommunicationPlaybackDialog turns replay into red stop button when speaking with onStop and keeps icon-paired paged footer', () => {
    const onStop = jest.fn();
    const wrapper = mount(
      <CommunicationPlaybackDialog
        open
        item={{
          sentence: '我想喝温水。',
          output: [{ id: 'water', label: '温水', image: '' }]
        }}
        isSpeaking
        statusLabel="正在播报"
        replayLabel="播报整句"
        doneLabel="返回"
        onReplay={jest.fn()}
        onStop={onStop}
        onClose={jest.fn()}
      />
    );
    try {
      expect(wrapper.find('.CommunicationSupportPanel__playbackMissing svg').exists()).toBe(true);
      const stopBtn = wrapper.find('button.CommunicationSupportPanel__playbackStopBtn');
      expect(stopBtn).toHaveLength(1);
      stopBtn.simulate('click');
      expect(onStop).toHaveBeenCalledTimes(1);
    } finally {
      wrapper.unmount();
    }
  });
});
