import React from 'react';
import { mount } from 'enzyme';
import { useScreenWakeLock } from './screenWakeLock';
import EmergencyCommunicationDialog from '../../components/Board/CommunicationSupport/EmergencyCommunicationDialog.component';
import ReceiverDisplay from '../../components/Board/CommunicationSupport/ReceiverDisplay.component';

jest.mock('../../components/UI/FullScreenDialog', () => ({
  __esModule: true,
  default: ({ open, children }) => (open ? <div data-testid="mock-fsd">{children}</div> : null),
  FullScreenDialogContent: ({ children }) => <div>{children}</div>
}));

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

function WakeLockHarness({ active }) {
  useScreenWakeLock(active);
  return <div data-active={String(Boolean(active))} />;
}

function createFakeSentinel() {
  const listeners = new Map();
  return {
    released: false,
    release: jest.fn(function release() {
      this.released = true;
      return Promise.resolve();
    }),
    addEventListener: jest.fn((event, fn) => listeners.set(event, fn)),
    removeEventListener: jest.fn(event => listeners.delete(event))
  };
}

describe('Wave A #2: useScreenWakeLock & fullscreen integration', () => {
  let originalWakeLock;
  let originalVisibilityState;

  beforeEach(() => {
    originalWakeLock = window.navigator.wakeLock;
    originalVisibilityState = Object.getOwnPropertyDescriptor(
      document,
      'visibilityState'
    );
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true
    });
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: originalWakeLock,
      configurable: true
    });
    if (originalVisibilityState) {
      Object.defineProperty(document, 'visibilityState', originalVisibilityState);
    } else {
      delete document.visibilityState;
    }
    jest.restoreAllMocks();
  });

  test('acquires on active=true, releases on active=false, re-acquires on visibilitychange, and releases on unmount', async () => {
    const firstSentinel = createFakeSentinel();
    const secondSentinel = createFakeSentinel();
    const request = jest
      .fn()
      .mockResolvedValueOnce(firstSentinel)
      .mockResolvedValueOnce(secondSentinel);
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const wrapper = mount(<WakeLockHarness active />);
    await flushMicrotasks();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('screen');

    // Background tab -> releases sentinel
    Object.defineProperty(document, 'visibilityState', {
      value: 'hidden',
      configurable: true
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(firstSentinel.release).toHaveBeenCalledTimes(1);

    // Return to foreground while still active -> automatically re-acquires
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(request).toHaveBeenCalledTimes(2);

    // Exit fullscreen -> releases sentinel
    wrapper.setProps({ active: false });
    await flushMicrotasks();
    expect(secondSentinel.release).toHaveBeenCalledTimes(1);

    // Returning to foreground when inactive must NOT re-acquire
    document.dispatchEvent(new Event('visibilitychange'));
    await flushMicrotasks();
    expect(request).toHaveBeenCalledTimes(2);

    wrapper.unmount();
  });

  test('silently degrades without throwing when navigator.wakeLock is unsupported or rejects', async () => {
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: undefined,
      configurable: true
    });

    const unsupported = mount(<WakeLockHarness active />);
    await Promise.resolve();
    unsupported.setProps({ active: false });
    unsupported.unmount();

    const denied = new Error('NotAllowedError');
    const request = jest.fn(() => Promise.reject(denied));
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const rejected = mount(<WakeLockHarness active />);
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    rejected.unmount();
  });

  test('EmergencyCommunicationDialog acquires wake lock when open and releases when closed or unmounted', async () => {
    const sentinel = createFakeSentinel();
    const request = jest.fn(() => Promise.resolve(sentinel));
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={jest.fn()}
        onSpeak={jest.fn()}
        onConfirm={jest.fn()}
      />
    );
    await flushMicrotasks();
    expect(request).toHaveBeenCalledTimes(1);

    wrapper.setProps({ open: false });
    await flushMicrotasks();
    expect(sentinel.release).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  test('ReceiverDisplay acquires wake lock when open and releases on unmount', async () => {
    const sentinel = createFakeSentinel();
    const request = jest.fn(() => Promise.resolve(sentinel));
    Object.defineProperty(window.navigator, 'wakeLock', {
      value: { request },
      configurable: true
    });

    const wrapper = mount(
      <ReceiverDisplay
        open
        title="给TA看"
        items={[{ id: 't1', label: '喝水', image: '/symbols/tuyujia/water.svg' }]}
        feedbackQuestion="看懂了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        sequenceLabel="图卡序列"
        attributionLabel="图源"
        shareLabel="分享"
        speechText="喝水"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    await flushMicrotasks();
    expect(request).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    await flushMicrotasks();
    expect(sentinel.release).toHaveBeenCalledTimes(1);
  });
});
