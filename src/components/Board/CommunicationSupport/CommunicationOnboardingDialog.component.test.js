import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import CommunicationOnboardingDialog from './CommunicationOnboardingDialog.component';

describe('CommunicationOnboardingDialog', () => {
  test('explains both directions and skips mic permission when continuing without voice', () => {
    const onComplete = jest.fn();
    const onRequestVoicePermission = jest.fn();
    const wrapper = mount(
      <CommunicationOnboardingDialog
        open
        onComplete={onComplete}
        onRequestVoicePermission={onRequestVoicePermission}
      />
    );

    expect(wrapper.text()).toContain('患者表达');
    expect(wrapper.text()).toContain('接收理解');
    expect(wrapper.text()).toContain('离线优先');
    expect(wrapper.text()).toContain('开启语音并开始使用');
    expect(wrapper.text()).toContain('先不用语音，直接开始');

    wrapper
      .find('ForwardRef(Button)')
      .filterWhere(node => node.text() === '先不用语音，直接开始')
      .first()
      .simulate('click');

    expect(onRequestVoicePermission).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('requests voice permission before completing and completes even when denied or rejected', async () => {
    const onComplete = jest.fn();
    const onRequestVoicePermission = jest.fn().mockResolvedValue({
      granted: true,
      state: 'granted'
    });
    const wrapper = mount(
      <CommunicationOnboardingDialog
        open
        onComplete={onComplete}
        onRequestVoicePermission={onRequestVoicePermission}
      />
    );

    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '开启语音并开始使用')
        .first()
        .simulate('click');
      await Promise.resolve();
    });

    expect(onRequestVoicePermission).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    wrapper.unmount();

    const onCompleteAfterReject = jest.fn();
    const failingRequester = jest
      .fn()
      .mockRejectedValue(new Error('Permission denied'));
    const fallbackWrapper = mount(
      <CommunicationOnboardingDialog
        open
        onComplete={onCompleteAfterReject}
        onRequestVoicePermission={failingRequester}
      />
    );

    await act(async () => {
      fallbackWrapper
        .find('ForwardRef(Button)')
        .filterWhere(node => node.text() === '开启语音并开始使用')
        .first()
        .simulate('click');
      await Promise.resolve();
    });

    expect(failingRequester).toHaveBeenCalledTimes(1);
    expect(onCompleteAfterReject).toHaveBeenCalledTimes(1);
    fallbackWrapper.unmount();
  });

  test('keeps onboarding screen scrollable inside dialog while pinning the primary action row', () => {
    const css = fs.readFileSync(
      path.join(__dirname, 'CommunicationSupportPanel.css'),
      'utf8'
    );
    const screenStart = css.indexOf(
      '.CommunicationSupportPanel__onboardingScreen {'
    );
    const screenEnd = css.indexOf('}', screenStart);
    const actionsStart = css.indexOf(
      '.CommunicationSupportPanel__onboardingActions {'
    );
    const actionsEnd = css.indexOf('}', actionsStart);

    const screenRule = css.slice(screenStart, screenEnd);
    const actionsRule = css.slice(actionsStart, actionsEnd);

    expect(screenRule).not.toContain('min-height: 100%');
    expect(screenRule).toContain('overflow-y: auto');
    expect(actionsRule).toContain('flex: 0 0 auto');
  });
});
