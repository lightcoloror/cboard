import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import EmergencyCustomSlotSettings from './EmergencyCustomSlotSettings.component';
import {
  EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT,
  EMERGENCY_CUSTOM_SLOT_STORAGE_KEY,
  loadEmergencyCustomSlot
} from '../../common/communicationSupport/emergencyCommunication';

describe('EmergencyCustomSlotSettings', () => {
  beforeEach(() => {
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });

  afterEach(() => {
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });

  test('defaults to home preset, switches to hospital preset, and saves custom phrase', () => {
    const onChanged = jest.fn();
    window.addEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, onChanged);

    const wrapper = mount(<EmergencyCustomSlotSettings />);
    expect(wrapper.text()).toContain('紧急求助第 9 格（场景/自定义）');
    expect(wrapper.text()).toContain('快打 120，请帮我叫救护车');

    act(() => {
      wrapper.find('ForwardRef(Select)').prop('onChange')({
        target: { value: 'hospital' }
      });
    });
    wrapper.update();
    expect(loadEmergencyCustomSlot()).toEqual({
      mode: 'hospital',
      customText: ''
    });
    expect(wrapper.text()).toContain('请叫护士，帮我吸痰');

    act(() => {
      wrapper.find('ForwardRef(Select)').prop('onChange')({
        target: { value: 'custom' }
      });
    });
    wrapper.update();
    const input = wrapper
      .find('input[aria-label="自定义紧急求助短句"]')
      .first();
    expect(input.exists()).toBe(true);
    input.simulate('change', {
      target: { value: '我有低血糖，请给我糖' }
    });
    wrapper.find('form').simulate('submit', { preventDefault: jest.fn() });
    wrapper.update();

    expect(loadEmergencyCustomSlot()).toEqual({
      mode: 'custom',
      customText: '我有低血糖，请给我糖'
    });
    expect(wrapper.text()).toContain('我有低血糖，请给我糖');
    expect(wrapper.text()).toContain('已保存自定义紧急求助短句');
    expect(onChanged).toHaveBeenCalledTimes(3);

    window.removeEventListener(EMERGENCY_CUSTOM_SLOT_CHANGED_EVENT, onChanged);
    wrapper.unmount();
  });

  test('shows a visible error when storage persistence fails', () => {
    const spy = jest
      .spyOn(window.Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota');
      });
    try {
      const wrapper = mount(<EmergencyCustomSlotSettings />);
      act(() => {
        wrapper.find('ForwardRef(Select)').prop('onChange')({
          target: { value: 'hospital' }
        });
      });
      wrapper.update();
      expect(wrapper.text()).toContain('偏好未保存，请重试');
      wrapper.unmount();
    } finally {
      spy.mockRestore();
    }
  });
});
