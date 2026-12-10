import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { LISTEN_NUMBERS_MIC_AUTHORIZED_KEY } from '../../ListenNumbers/ListenNumbersContext';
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

  const clickButton = (wrapper, label) =>
    wrapper
      .find('button')
      .filterWhere(node => node.text() === label)
      .simulate('click');

  test.each(['resolve', 'reject'])(
    'can skip pending permission before late %s',
    async outcome => {
      let settle;
      const pending = new Promise((resolve, reject) => {
        settle = outcome === 'resolve' ? resolve : reject;
      });
      const requester = jest.fn(() => pending);
      const onComplete = jest.fn();
      const wrapper = mount(
        <CommunicationOnboardingDialog
          open
          onComplete={onComplete}
          onRequestVoicePermission={requester}
        />
      );
      clickButton(wrapper, '开启语音并开始使用');
      expect(onComplete).not.toHaveBeenCalled();
      clickButton(wrapper, '先不用语音，直接开始');
      expect(onComplete).toHaveBeenCalledTimes(1);
      expect(requester.mock.calls[0][0].isAbandoned()).toBe(true);
      await act(async () => {
        settle(new Error('late permission settlement'));
      });
      expect(onComplete).toHaveBeenCalledTimes(1);
      wrapper.unmount();
    }
  );

  test.each(['skip', 'close', 'unmount'])(
    'stops a late media stream after %s without storing authorization',
    async action => {
      let resolveStream;
      const pending = new Promise(resolve => {
        resolveStream = resolve;
      });
      const originalMediaDevices = navigator.mediaDevices;
      navigator.mediaDevices = { getUserMedia: jest.fn(() => pending) };
      localStorage.removeItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY);
      const onComplete = jest.fn();
      const track = { stop: jest.fn() };
      const wrapper = mount(
        <CommunicationOnboardingDialog open onComplete={onComplete} />
      );
      try {
        clickButton(wrapper, '开启语音并开始使用');
        if (action === 'skip') clickButton(wrapper, '先不用语音，直接开始');
        if (action === 'close') wrapper.setProps({ open: false });
        if (action === 'unmount') wrapper.unmount();
        await act(async () => resolveStream({ getTracks: () => [track] }));
        expect(track.stop).toHaveBeenCalledTimes(1);
        expect(
          localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)
        ).toBeNull();
        expect(onComplete).toHaveBeenCalledTimes(action === 'skip' ? 1 : 0);
      } finally {
        if (action !== 'unmount') wrapper.unmount();
        navigator.mediaDevices = originalMediaDevices;
      }
    }
  );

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
