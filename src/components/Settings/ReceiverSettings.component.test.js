import React from 'react';
import { mount } from 'enzyme';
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

  test('defaults to Mandarin, weakVoiceSafeMode off, OCR off and persists updates', () => {
    const onChanged = jest.fn();
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, onChanged);

    const wrapper = mount(<ReceiverSettings />);
    expect(wrapper.text()).toContain('说出图识别与输入');
    expect(wrapper.text()).toContain('识别语言偏好');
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

    weakSwitch.simulate('change', { target: { checked: true } });
    ocrSwitch.simulate('change', { target: { checked: true } });
    wrapper.find('ForwardRef(Select)').prop('onChange')({
      target: { value: 'yue-HK' }
    });
    wrapper.update();

    expect(loadReceiverPreferences()).toEqual({
      weakVoiceSafeMode: true,
      imageOcrEnabled: true,
      recognitionLanguage: 'yue-HK'
    });
    expect(onChanged).toHaveBeenCalledTimes(3);

    window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, onChanged);
    wrapper.unmount();
  });
});
