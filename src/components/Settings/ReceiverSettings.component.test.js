import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ReceiverSettings from './ReceiverSettings.component';
import {
  loadReceiverPreferences,
  RECEIVER_PREFERENCES_CHANGED_EVENT,
  RECEIVER_PREFERENCES_STORAGE_KEY
} from '../../common/communicationSupport/receiverPreferences';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY,
  loadExternalSharePrivateMediaPolicy
} from '../../common/communicationSupport/externalSharePrivateMediaPolicy';

describe('ReceiverSettings', () => {
  beforeEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
  });

  afterEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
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
    expect(wrapper.text()).toContain('外部分享私有图策略');
    expect(loadExternalSharePrivateMediaPolicy()).toBe('ask-each-time');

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

    act(() => {
      wrapper
        .find('.Settings__receiverSharePolicySelect ForwardRef(Select)')
        .first()
        .prop('onChange')({
        target: { value: 'replace-with-public' }
      });
    });
    wrapper.update();
    expect(loadExternalSharePrivateMediaPolicy()).toBe('replace-with-public');

    expect(loadReceiverPreferences()).toEqual({
      weakVoiceSafeMode: true,
      slowSpeechPause: false,
      imageOcrEnabled: true,
      recognitionLanguage: 'yue-HK',
      languagePersistenceMode: 'remember-switch'
    });
    expect(onChanged).toHaveBeenCalledTimes(4);

    window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, onChanged);
    wrapper.unmount();
  });
});
