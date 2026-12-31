import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ReceiverSettings from './ReceiverSettings.component';
import {
  loadReceiverPreferences,
  RECEIVER_PREFERENCES_CHANGED_EVENT,
  RECEIVER_PREFERENCES_STORAGE_KEY
} from '../../common/communicationSupport/receiverPreferences';

describe('ReceiverSettings', () => {
  beforeEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
  });

  afterEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
  });

  test('defaults to Mandarin, fixed-default mode, weakVoiceSafeMode off, OCR off and persists updates', () => {
    const onChanged = jest.fn();
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, onChanged);

    const wrapper = mount(<ReceiverSettings />);
    expect(wrapper.text()).toContain('说出图识别与输入');
    expect(wrapper.text()).toContain('识别语言偏好');
    expect(wrapper.text()).toContain('角标切换记忆模式');
    expect(wrapper.text()).toContain('说话轻时打开（收音灵敏度）');
    expect(wrapper.text()).toContain('图片识字（OCR）');

    const weakSwitch = wrapper
      .find('input[aria-label="说话轻时打开（收音灵敏度）"]')
      .first();
    const ocrSwitch = wrapper
      .find('input[aria-label="图片识字（OCR）"]')
      .first();

    expect(weakSwitch.prop('checked')).toBe(false);
    expect(ocrSwitch.prop('checked')).toBe(false);
    expect(loadReceiverPreferences().languagePersistenceMode).toBe('fixed-default');

    weakSwitch.simulate('change', { target: { checked: true } });
    ocrSwitch.simulate('change', { target: { checked: true } });
    act(() => {
      wrapper.find('.Settings__receiverLangSelect ForwardRef(Select)').first().prop('onChange')({
        target: { value: 'yue-HK' }
      });
    });
    wrapper.update();
    act(() => {
      wrapper.find('.Settings__receiverLangModeSelect ForwardRef(Select)').first().prop('onChange')({
        target: { value: 'remember-switch' }
      });
    });
    wrapper.update();

    expect(loadReceiverPreferences()).toEqual({
      weakVoiceSafeMode: true,
      imageOcrEnabled: true,
      recognitionLanguage: 'yue-HK',
      languagePersistenceMode: 'remember-switch'
    });
    expect(onChanged).toHaveBeenCalledTimes(4);

    window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, onChanged);
    wrapper.unmount();
  });
});
