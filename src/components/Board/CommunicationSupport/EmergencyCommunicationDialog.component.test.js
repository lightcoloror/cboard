import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import { EMERGENCY_COMMUNICATION_PHRASES } from '../../../common/communicationSupport/emergencyCommunication';

describe('EmergencyCommunicationDialog', () => {
  let originalSpeechSynthesis;
  beforeEach(() => {
    originalSpeechSynthesis = window.speechSynthesis;
    window.speechSynthesis = { getVoices: () => [{ lang: 'zh-CN' }] };
  });
  afterEach(() => { window.speechSynthesis = originalSpeechSynthesis; });
  test('shows the text-only fallback without play affordances or stop', () => {
    const original = window.speechSynthesis;
    const engine = new EventTarget();
    engine.getVoices = jest.fn().mockReturnValue([]);
    window.speechSynthesis = engine;
    const onStop = jest.fn();
    const onSpeak = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog open onStop={onStop} onClose={jest.fn()}
        onSpeak={onSpeak} onConfirm={jest.fn()} />
    );
    try {
      expect(wrapper.text()).toContain('当前设备无可用语音，请直接向对方展示大字');
      wrapper.find('[data-emergency-phrase="help"]').first().simulate('click');
      expect(wrapper.find('[role="status"]').text()).toBe('帮帮我');
      expect(wrapper.find('button[aria-label="停止播报"]').prop('disabled')).toBe(true);
      expect(wrapper.find('.CommunicationSupportPanel__emergencyPhraseSound')).toHaveLength(0);
      expect(onSpeak).not.toHaveBeenCalled();
      expect(onStop).not.toHaveBeenCalled();

      engine.getVoices.mockReturnValue([{ lang: 'zh-CN' }]);
      act(() => { engine.dispatchEvent(new Event('voiceschanged')); });
      expect(wrapper.update().text()).not.toContain('当前设备无可用语音');
    } finally {
      wrapper.unmount();
      window.speechSynthesis = original;
    }
  });
  test('speaks and records an emergency phrase from an independent screen', () => {
    const onSpeak = jest.fn();
    const onConfirm = jest.fn();
    const onClose = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={onClose}
        onSpeak={onSpeak}
        onConfirm={onConfirm}
      />
    );

    wrapper
      .find('[data-emergency-phrase="help"]')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onSpeak).toHaveBeenCalledWith('帮帮我');
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: 'express',
        sentence: '帮帮我'
      })
    );
    expect(wrapper.text()).toContain('帮帮我');
    expect(
      wrapper.find('.CommunicationSupportPanel__displayOverlay')
    ).toHaveLength(0);
    expect(
      wrapper
        .find(PatientActionButton)
        .filterWhere(
          button => button.prop('action') === PATIENT_ACTION_IDS.back
        )
    ).toHaveLength(1);
    wrapper.unmount();
  });

  test('renders the fixed pictogram for every card without a board or punctuation fallback', () => {
    const wrapper = mount(
      <EmergencyCommunicationDialog open onClose={jest.fn()} onSpeak={jest.fn()} onConfirm={jest.fn()} />
    );
    const cards = wrapper.find('button[data-emergency-phrase]');
    expect(cards.map(card => card.prop('data-emergency-phrase'))).toEqual(
      EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.id)
    );
    expect(cards.map(card => card.find('img').prop('src'))).toEqual(
      EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.image)
    );
    expect(wrapper.find('.CommunicationSupportPanel__emergencyPictogramFallback')).toHaveLength(0);
    expect(cards.map(card => card.text()).join('')).not.toContain('!');

    const quiet = cards.findWhere(card => card.prop('data-emergency-phrase') === 'quiet');
    const quietImage = quiet.find('img');
    quietImage.simulate('error', { currentTarget: quietImage.getDOMNode() });
    expect(quietImage.getDOMNode().hidden).toBe(true);
    expect(quiet.text()).toContain('请安静');
    wrapper.unmount();
  });

  test('S02 provides a dedicated stop-speech button that stops playback without closing or clearing the phrase', () => {
    const onSpeak = jest.fn();
    const onStop = jest.fn();
    const onClose = jest.fn();
    const onConfirm = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={onClose}
        onSpeak={onSpeak}
        onStop={onStop}
        onConfirm={onConfirm}
      />
    );

    wrapper
      .find('[data-emergency-phrase="help"]')
      .first()
      .simulate('click');
    wrapper.update();

    const stopButton = wrapper
      .find(PatientActionButton)
      .filterWhere(button => button.prop('action') === PATIENT_ACTION_IDS.stop);
    expect(stopButton).toHaveLength(1);
    expect(stopButton.prop('disabled')).toBe(false);

    stopButton.first().simulate('click');
    wrapper.update();

    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()).toBe('帮帮我');
    wrapper.unmount();
  });

  test('S02 safely disables the stop button when onStop is omitted', () => {
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    const stopButton = wrapper
      .find(PatientActionButton)
      .filterWhere(button => button.prop('action') === PATIENT_ACTION_IDS.stop)
      .first();
    expect(stopButton.prop('disabled')).toBe(true);
    const headerNode = wrapper
      .find('#communication-emergency-title')
      .first()
      .getDOMNode().parentElement;
    expect(headerNode.style.display).toBe('flex');
    expect(headerNode.style.flexWrap).toBe('wrap');
    expect(headerNode.style.boxSizing).toBe('border-box');
    wrapper.unmount();
  });
});
