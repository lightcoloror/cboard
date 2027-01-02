import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import {
  EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_STORAGE_KEY,
  saveEmergencyCustomSlot
} from '../../../common/communicationSupport/emergencyCommunication';

describe('EmergencyCommunicationDialog', () => {
  let originalSpeechSynthesis;
  beforeEach(() => {
    originalSpeechSynthesis = window.speechSynthesis;
    window.speechSynthesis = { getVoices: () => [{ lang: 'zh-CN' }] };
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });
  afterEach(() => {
    window.speechSynthesis = originalSpeechSynthesis;
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });

  test('tries speech without a native voice, keeps large text and ignores a replaced phrase failure', () => {
    window.speechSynthesis = { getVoices: () => [] };
    const onStop = jest.fn();
    const onSpeak = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onStop={onStop}
        onClose={jest.fn()}
        onSpeak={onSpeak}
        onConfirm={jest.fn()}
      />
    );
    wrapper.find('[data-emergency-phrase="help"]').first().simulate('click');
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('帮帮我');
    expect(
      wrapper.find('button[aria-label="停止播报"]').prop('disabled')
    ).toBe(false);
    expect(onSpeak).toHaveBeenCalledWith('帮帮我', expect.any(Function));
    wrapper.find('[data-emergency-phrase="stop"]').first().simulate('click');
    act(() => onSpeak.mock.calls[0][1]({ error: true, message: '旧句失败' }));
    expect(wrapper.update().text()).not.toContain('旧句失败');
    act(() => onSpeak.mock.calls[1][1]({ error: true, message: '现在没连上网' }));
    expect(wrapper.update().text()).toContain('现在没连上网');
    wrapper.find('button[aria-label="停止播报"]').simulate('click');
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('停下来');
    wrapper.unmount();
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

    wrapper.find('[data-emergency-phrase="breath"]').first().simulate('click');
    wrapper.update();

    expect(onSpeak).toHaveBeenCalledWith('我呼吸困难', expect.any(Function));
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: 'express',
        sentence: '我呼吸困难'
      })
    );
    expect(wrapper.text()).toContain('我呼吸困难');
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

  test('renders the 9 clinical emergency cards without water, toilet, or quiet', () => {
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    const cards = wrapper.find('button[data-emergency-phrase]');
    expect(cards).toHaveLength(9);
    expect(cards.map(card => card.prop('data-emergency-phrase'))).toEqual(
      EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.id)
    );
    expect(
      cards.map(card => {
        const pic = card.find('StaticFirstImage');
        return pic.exists() ? pic.prop('src') : undefined;
      })
    ).toEqual(EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.image));
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyPictogramFallback')
    ).toHaveLength(0);
    expect(cards.map(card => card.text()).join('')).not.toContain('!');
    expect(wrapper.find('[data-emergency-phrase="water"]')).toHaveLength(0);
    expect(wrapper.find('[data-emergency-phrase="toilet"]')).toHaveLength(0);
    expect(wrapper.find('[data-emergency-phrase="quiet"]')).toHaveLength(0);

    const stopCard = cards.findWhere(
      card => card.prop('data-emergency-phrase') === 'stop'
    );
    const stopImage = stopCard.find('img');
    stopImage.simulate('error', { currentTarget: stopImage.getDOMNode() });
    expect(stopImage.getDOMNode().hidden).toBe(true);
    expect(stopCard.text()).toContain('停下来');
    wrapper.unmount();
  });

  test('keeps all nine cards in their original order and only shows text above the grid', () => {
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    const fallbackImages = EMERGENCY_COMMUNICATION_PHRASES.map(({ id, text, image }) => {
      const card = () => wrapper.find(`button[data-emergency-phrase="${id}"]`);
      const primary = card().find('StaticFirstImage');
      if (primary.exists()) {
        if (card().find('img.CommunicationSupportPanel__emergencyPictogram').exists()) {
          card().find('img.CommunicationSupportPanel__emergencyPictogram').simulate('error');
          wrapper.update();
        } else {
          act(() => { primary.prop('onError')({ currentTarget: null }); });
          wrapper.update();
        }
      }
      const fallback = card().find('img.CommunicationSupportPanel__emergencyFallbackIcon').prop('src');
      expect(fallback).toMatch(/^data:image\/(svg\+xml|png|webp);base64,/);
      expect(fallback).toBe(global.__TYJ_EMERGENCY_FALLBACKS__[image]);
      const primaryImg = card().find('img.CommunicationSupportPanel__emergencyPictogram:not(.CommunicationSupportPanel__emergencyFallbackIcon)').first();
      if (primaryImg.exists()) expect(primaryImg.prop('hidden')).toBe(true);
      card().simulate('click');
      const display = wrapper.find('.CommunicationSupportPanel__emergencyDisplay');
      expect(display.text()).toBe(text);
      expect(display.prop('aria-live')).toBeUndefined();
      expect(display.find('[role="status"]')).toHaveLength(0);
      expect(wrapper.find('[role="status"]')).toHaveLength(1);
      expect(display.getDOMNode().querySelectorAll('img, svg')).toHaveLength(0);
      const cards = wrapper.find('button[data-emergency-phrase]');
      expect(cards.map(tile => tile.prop('data-emergency-phrase'))).toEqual(
        EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.id)
      );
      expect(cards.filterWhere(tile => tile.prop('aria-pressed')).getDOMNode())
        .toBe(card().getDOMNode());
      return fallback;
    });
    expect(new Set(fallbackImages).size).toBe(9);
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

    wrapper.find('[data-emergency-phrase="help"]').first().simulate('click');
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
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('帮帮我');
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

  test('replaying the large phrase does not confirm twice', () => {
    const onSpeak = jest.fn();
    const onConfirm = jest.fn();
    const wrapper = mount(<EmergencyCommunicationDialog open onClose={jest.fn()}
      onSpeak={onSpeak} onStop={jest.fn()} onConfirm={onConfirm} />);
    const display = () => wrapper.find('button.CommunicationSupportPanel__emergencyDisplay');
    expect(display().prop('disabled')).toBe(true);
    wrapper.find('button[data-emergency-phrase="help"]').simulate('click');
    display().simulate('click');
    expect(onSpeak.mock.calls[1][0]).toBe(onSpeak.mock.calls[0][0]);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('moves the pressed state between fixed cards and permits selecting a previous phrase again', () => {
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onStop={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    const gridButtons = () =>
      wrapper.find(
        '.CommunicationSupportPanel__emergencyGrid button[data-emergency-phrase]'
      );

    expect(gridButtons()).toHaveLength(9);

    wrapper.find('button[data-emergency-phrase="help"]').simulate('click');
    wrapper.update();
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('帮帮我');
    expect(gridButtons()).toHaveLength(9);
    expect(gridButtons().filter('[data-emergency-phrase="help"]').prop('aria-pressed')).toBe(true);

    wrapper.find('button[data-emergency-phrase="stop"]').simulate('click');
    wrapper.update();
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('停下来');
    expect(gridButtons()).toHaveLength(9);
    expect(gridButtons().filter('[data-emergency-phrase="stop"]').prop('aria-pressed')).toBe(true);
    expect(gridButtons().filter('[data-emergency-phrase="help"]').prop('aria-pressed')).toBe(false);

    wrapper.find('button[data-emergency-phrase="help"]').simulate('click');
    wrapper.update();
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('帮帮我');
    expect(gridButtons().filter('[data-emergency-phrase="help"]').prop('aria-pressed')).toBe(true);
    expect(gridButtons().filter('[data-emergency-phrase="stop"]').prop('aria-pressed')).toBe(false);
    wrapper.unmount();
  });

  test('renders and speaks persisted 9th-slot presets and custom phrases', () => {
    saveEmergencyCustomSlot({ mode: 'hospital', customText: '' });
    const onSpeak = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={onSpeak}
        onStop={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    const customButton = () =>
      wrapper.find('button[data-emergency-phrase="custom"]').first();
    expect(customButton().text()).toBe('叫护士吸痰');
    customButton().simulate('click');
    wrapper.update();
    expect(onSpeak).toHaveBeenCalledWith(
      '请叫护士，帮我吸痰',
      expect.any(Function)
    );
    expect(
      wrapper.find('.CommunicationSupportPanel__emergencyDisplay').text()
    ).toBe('请叫护士，帮我吸痰');

    act(() => {
      saveEmergencyCustomSlot({
        mode: 'custom',
        customText: '我有低血糖，请给我糖'
      });
    });
    wrapper.update();
    wrapper.find('button[data-emergency-phrase="breath"]').simulate('click');
    wrapper.update();
    expect(customButton().text()).toBe('我有低血糖');
    customButton().simulate('click');
    wrapper.update();
    expect(onSpeak).toHaveBeenLastCalledWith(
      '我有低血糖，请给我糖',
      expect.any(Function)
    );
    wrapper.unmount();
  });

  test('Q3 opens minimal secondary body-part (8) and 0-10 pain scale panel only from 我很痛', () => {
    const onSpeak = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={onSpeak}
        onStop={jest.fn()}
        onConfirm={jest.fn()}
      />
    );

    // Main screen stays minimal: no secondary entry before selecting 我很痛
    expect(wrapper.find('[data-testid="emergency-pain-detail-entry"]')).toHaveLength(0);
    wrapper.find('button[data-emergency-phrase="help"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="emergency-pain-detail-entry"]')).toHaveLength(0);

    // Selecting 我很痛 reveals the compact secondary entry
    wrapper.find('button[data-emergency-phrase="pain"]').simulate('click');
    wrapper.update();
    const entryBtn = wrapper.find('[data-testid="emergency-pain-detail-entry"]');
    expect(entryBtn).toHaveLength(1);
    expect(entryBtn.text()).toBe('指哪里痛 / 有多痛');

    entryBtn.simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="emergency-pain-detail-panel"]')).toHaveLength(1);
    expect(wrapper.find('[data-pain-part]')).toHaveLength(8);
    expect(wrapper.find('[data-pain-score]')).toHaveLength(11);

    wrapper.find('[data-pain-part="stomach"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-pain-part="stomach"]').prop('aria-pressed')).toBe(true);
    expect(onSpeak).toHaveBeenLastCalledWith('我肚子痛', expect.any(Function));

    wrapper.find('[data-pain-score="7"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-pain-score="7"]').prop('aria-pressed')).toBe(true);
    expect(onSpeak).toHaveBeenLastCalledWith(
      '我肚子痛，疼痛程度 7 分，很疼',
      expect.any(Function)
    );

    // One-tap return restores the 9-grid emergency screen
    wrapper.find('[data-testid="emergency-pain-detail-back"]').simulate('click');
    wrapper.update();
    expect(wrapper.find('[data-testid="emergency-pain-detail-panel"]')).toHaveLength(0);
    expect(wrapper.find('button[data-emergency-phrase]')).toHaveLength(9);
    wrapper.unmount();
  });
});
