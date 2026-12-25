import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import axios from 'axios';
import CommunicationPassportDialog from './CommunicationPassportDialog.component';
import { saveCommunicationPassport } from '../../../common/communicationSupport/communicationPassport';

const ISSUE_CODE_RE = /\b(?:U\d|Batch\s*\d+|[A-Z]-\d{3}|G0\d|S0\d)\b/i;

describe('U2 CommunicationPassportDialog UI, zero-DOM lock, flip, and offline checks', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('U2-T03: enforces 100% icon-paired buttons & status banners, >= 48px touch targets, and zero issue codes', () => {
    const wrapper = mount(
      <CommunicationPassportDialog
        open
        speechFailed
        onClose={jest.fn()}
        onEmergency={jest.fn()}
        onSpeak={jest.fn()}
        onOpenManagement={jest.fn()}
      />
    );

    const dialogNode = document.querySelector('.CommunicationPassport');
    expect(dialogNode).not.toBeNull();

    const buttons = Array.from(dialogNode.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    buttons.forEach(btn => {
      expect(Boolean(btn.querySelector('svg, img'))).toBe(true);
      const minH = parseInt(btn.style.minHeight || '0', 10);
      expect(minH).toBeGreaterThanOrEqual(48);
      expect(ISSUE_CODE_RE.test(btn.textContent || '')).toBe(false);
      expect(ISSUE_CODE_RE.test(btn.getAttribute('aria-label') || '')).toBe(
        false
      );
    });

    const statuses = Array.from(dialogNode.querySelectorAll('[role="status"]'));
    expect(statuses.length).toBeGreaterThanOrEqual(1);
    statuses.forEach(node => {
      expect(Boolean(node.querySelector('svg, img'))).toBe(true);
      expect(ISSUE_CODE_RE.test(node.textContent || '')).toBe(false);
    });

    wrapper.unmount();
  });

  test('U2-T04: mounts ZERO plaintext emergency DOM by default, renders no tel:/sms: links when revealed, and auto-relocks on background or reopen', () => {
    saveCommunicationPassport({
      enabledTipIds: ['speak-slowly', 'wait-pointing'],
      optionalEmergency: {
        contactLabel: '示例家属称谓',
        contactNumber: '000-8888-9999',
        careCaution: '饮水请慢防呛咳'
      }
    });

    const wrapper = mount(
      <CommunicationPassportDialog
        open
        onClose={jest.fn()}
        onEmergency={jest.fn()}
      />
    );

    const getBodyText = () =>
      document.querySelector('.CommunicationPassport')?.textContent || '';

    // 1. Default hidden: ZERO emergency plaintext anywhere in DOM
    expect(getBodyText()).not.toContain('示例家属称谓');
    expect(getBodyText()).not.toContain('000-8888-9999');
    expect(getBodyText()).not.toContain('饮水请慢防呛咳');

    // 2. Tap privacy gate to reveal: plaintext shown, strictly zero tel: or sms: anchors
    act(() => {
      wrapper.find('button.CommunicationPassport__privacyBtn').simulate('click');
    });
    wrapper.update();
    expect(getBodyText()).toContain('示例家属称谓');
    expect(getBodyText()).toContain('000-8888-9999');
    expect(getBodyText()).toContain('饮水请慢防呛咳');
    expect(
      document.querySelectorAll('a[href^="tel:"], a[href^="sms:"], a[href^="mailto:"]')
    ).toHaveLength(0);

    // 3. Backgrounding (visibilitychange -> hidden) immediately unmounts emergency DOM
    const origVisibility = Object.getOwnPropertyDescriptor(
      document,
      'visibilityState'
    );
    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden',
      configurable: true
    });
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      wrapper.update();
      expect(getBodyText()).not.toContain('000-8888-9999');
      expect(getBodyText()).not.toContain('示例家属称谓');
    } finally {
      if (origVisibility) {
        Object.defineProperty(document, 'visibilityState', origVisibility);
      } else {
        Object.defineProperty(document, 'visibilityState', {
          value: 'visible',
          configurable: true
        });
      }
    }

    // 4. Reveal again, then close & reopen -> automatically relocked
    act(() => {
      wrapper.find('button.CommunicationPassport__privacyBtn').simulate('click');
    });
    wrapper.update();
    expect(getBodyText()).toContain('000-8888-9999');

    wrapper.setProps({ open: false });
    wrapper.update();
    wrapper.setProps({ open: true });
    wrapper.update();
    expect(getBodyText()).not.toContain('000-8888-9999');

    wrapper.unmount();
  });

  test('U2-T05: speaks only universal tips (never emergency info), rotates only cardBody on 180° flip, and makes 0 network calls', () => {
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(() => Promise.reject(new Error('Network forbidden')));
    const axiosGetSpy = jest.spyOn(axios, 'get');
    const axiosPostSpy = jest.spyOn(axios, 'post');
    const onSpeak = jest.fn();

    saveCommunicationPassport({
      enabledTipIds: ['speak-slowly', 'one-question'],
      optionalEmergency: {
        contactLabel: '私密称谓示例',
        contactNumber: '000-7777-6666',
        careCaution: '右手不便示例'
      }
    });

    try {
      const wrapper = mount(
        <CommunicationPassportDialog
          open
          onClose={jest.fn()}
          onEmergency={jest.fn()}
          onSpeak={onSpeak}
        />
      );

      // Flip rotates only cardBody; header & footer remain unrotated
      act(() => {
        wrapper
          .find('button.CommunicationPassport__topBtn--flip')
          .simulate('click');
      });
      wrapper.update();
      expect(
        document
          .querySelector('.CommunicationPassport__cardBody')
          .classList.contains('is-flipped')
      ).toBe(true);
      expect(
        document
          .querySelector('.CommunicationPassport__header')
          .classList.contains('is-flipped')
      ).toBe(false);
      expect(
        document
          .querySelector('.CommunicationPassport__footer')
          .classList.contains('is-flipped')
      ).toBe(false);

      // Speak button speaks universal tips ONLY
      act(() => {
        wrapper.find('button.CommunicationPassport__speakBtn').simulate('click');
      });
      expect(onSpeak).toHaveBeenCalledTimes(1);
      const spokenArg = onSpeak.mock.calls[0][0];
      expect(spokenArg).toContain('请慢一点跟我说');
      expect(spokenArg).toContain('一次只问我一件事');
      expect(spokenArg).not.toContain('私密称谓示例');
      expect(spokenArg).not.toContain('000-7777-6666');
      expect(spokenArg).not.toContain('右手不便示例');

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(axiosGetSpy).not.toHaveBeenCalled();
      expect(axiosPostSpy).not.toHaveBeenCalled();

      wrapper.unmount();
    } finally {
      fetchSpy.mockRestore();
      axiosGetSpy.mockRestore();
      axiosPostSpy.mockRestore();
    }
  });

  test('P2-2: cancels standalone fallback speechSynthesis on close or backgrounding and opens CommunicationManagementDialog directly on passport tab', () => {
    const CommunicationManagementDialog = require('./CommunicationManagementDialog.component')
      .default;
    const origSpeechSynthesis = window.speechSynthesis;
    const origUtterance = window.SpeechSynthesisUtterance;
    const cancel = jest.fn();
    const speak = jest.fn();

    window.speechSynthesis = { cancel, speak, speaking: false, pending: false };
    window.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
    };

    try {
      const onClose = jest.fn();
      const wrapper = mount(
        <CommunicationPassportDialog open onClose={onClose} />
      );

      // Start built-in speechSynthesis fallback (no onSpeak / onStop props)
      act(() => {
        wrapper
          .find('button.CommunicationPassport__speakBtn')
          .simulate('click');
      });
      wrapper.update();
      expect(speak).toHaveBeenCalledTimes(1);
      cancel.mockClear();

      // Backgrounding without onStop cancels fallback speechSynthesis
      const origVisibility = Object.getOwnPropertyDescriptor(
        document,
        'visibilityState'
      );
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true
      });
      try {
        act(() => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
      } finally {
        if (origVisibility) {
          Object.defineProperty(document, 'visibilityState', origVisibility);
        } else {
          Object.defineProperty(document, 'visibilityState', {
            value: 'visible',
            configurable: true
          });
        }
      }
      expect(cancel).toHaveBeenCalledTimes(1);

      // Speak again, then click Return -> cancels fallback speechSynthesis
      act(() => {
        wrapper
          .find('button.CommunicationPassport__speakBtn')
          .simulate('click');
      });
      cancel.mockClear();
      act(() => {
        wrapper
          .find('button.CommunicationPassport__topBtn--back')
          .simulate('click');
      });
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
      wrapper.unmount();

      // Verify CommunicationManagementDialog lands on passport tab both on initial open and reopen
      const mgmt = mount(
        <CommunicationManagementDialog
          open
          initialTab="phrases"
          onClose={jest.fn()}
          onSavedPhrasesChange={jest.fn()}
          onHistoryChange={jest.fn()}
          onApplyOutput={jest.fn()}
          onSpeak={jest.fn()}
        />
      );
      expect(mgmt.text()).not.toContain('保存沟通名片设置');

      mgmt.setProps({ open: false });
      mgmt.update();
      mgmt.setProps({ open: true, initialTab: 'passport' });
      mgmt.update();
      expect(mgmt.text()).toContain('保存沟通名片设置');
      mgmt.unmount();
    } finally {
      window.speechSynthesis = origSpeechSynthesis;
      window.SpeechSynthesisUtterance = origUtterance;
    }
  });
});
