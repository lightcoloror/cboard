import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route } from 'react-router-dom';
import {
  LISTEN_NUMBERS_MIC_AUTHORIZED_KEY,
  ListenNumbersProvider,
  requestMicrophoneAuthorization,
  useListenNumbers
} from './ListenNumbersContext';
import ListenNumbersPage from './ListenNumbersPage.component';

const mockStartListening = jest.fn();
const mockStopListening = jest.fn();
let mockSpeechState = {
  isAvailable: true,
  isListening: false,
  interimText: '',
  audioLevel: 0,
  error: null
};

jest.mock('../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: () => ({
    ...mockSpeechState,
    startListening: mockStartListening,
    stopListening: mockStopListening
  })
}));

const mockPlay = jest.fn();
const mockPlayerStop = jest.fn();

jest.mock('../../common/communicationSupport/browserExpressionAudio', () => ({
  createBrowserExpressionAudio: () => ({
    play: mockPlay,
    stop: mockPlayerStop
  })
}));

function ContextHarness({ onReady }) {
  const ctx = useListenNumbers();
  onReady(ctx);
  return null;
}

function mountListenNumbers(initialPath = '/listen-numbers') {
  let latestCtx = null;
  let routeLocation = null;
  let routeHistory = null;
  const wrapper = mount(
    <MemoryRouter initialEntries={[initialPath]}>
      <ListenNumbersProvider>
        <Route
          path="*"
          render={({ history, location }) => {
            routeHistory = history;
            routeLocation = location;
            return (
              <>
                <ContextHarness onReady={ctx => (latestCtx = ctx)} />
                {location.pathname === '/listen-numbers' && (
                  <ListenNumbersPage />
                )}
              </>
            );
          }}
        />
      </ListenNumbersProvider>
    </MemoryRouter>
  );
  return {
    wrapper,
    getCtx: () => latestCtx,
    getLocation: () => routeLocation,
    getHistory: () => routeHistory
  };
}

describe('ListenNumbers v2.1.2 regression & integration', () => {
  const originalPermissionsDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    'permissions'
  );
  const originalMediaDevices = navigator.mediaDevices;

  const stubPermissionsQuery = state => {
    const status = {
      state,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    };
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: jest.fn().mockResolvedValue(status)
      }
    });
    return status;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    window.localStorage.removeItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY);
    mockStartListening.mockReset();
    mockStopListening.mockReset();
    mockPlay.mockReset();
    mockPlayerStop.mockReset();
    mockSpeechState = {
      isAvailable: true,
      isListening: false,
      interimText: '',
      audioLevel: 0,
      error: null
    };
    delete window.__tuyujiaUnlockSenseVoiceAudioContext;
  });

  afterEach(() => {
    jest.useRealTimers();
    window.localStorage.removeItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY);
    if (originalPermissionsDescriptor) {
      Object.defineProperty(
        navigator,
        'permissions',
        originalPermissionsDescriptor
      );
    } else {
      delete navigator.permissions;
    }
    navigator.mediaDevices = originalMediaDevices;
    delete window.__tuyujiaUnlockSenseVoiceAudioContext;
  });

  test('unmount stops a pending WAV and closes its prewarmed context', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    window.__tuyujiaUnlockSenseVoiceAudioContext = () => ({ close });
    let resolvePlayback;
    mockPlay.mockReturnValue(
      new Promise(resolve => {
        resolvePlayback = resolve;
      })
    );
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');
    act(() => getCtx().askPrice('item'));
    wrapper.unmount();
    expect(mockPlayerStop).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    await act(async () => resolvePlayback({ ok: true }));
    jest.runOnlyPendingTimers();
    expect(mockStartListening).not.toHaveBeenCalled();
  });

  test('unlocks SenseVoice AudioContext synchronously on askPrice and waits 200ms tail cooldown before listening', async () => {
    const unlockSpy = jest.fn();
    window.__tuyujiaUnlockSenseVoiceAudioContext = unlockSpy;

    let resolvePlay;
    mockPlay.mockImplementation(
      () =>
        new Promise(resolve => {
          resolvePlay = resolve;
        })
    );

    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    act(() => {
      getCtx().askPrice('item');
    });

    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockStartListening).not.toHaveBeenCalled();

    await act(async () => {
      resolvePlay({ ok: true });
      await Promise.resolve();
    });

    // Still inside 200ms speaker tail cooldown
    expect(mockStartListening).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(199);
    });
    expect(mockStartListening).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(mockStartListening).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  test('cancels 200ms cooldown timer if user stops before listening begins', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('total');
      await Promise.resolve();
    });

    act(() => {
      getCtx().stopListening();
      jest.advanceTimersByTime(300);
    });

    expect(mockStartListening).not.toHaveBeenCalled();
    expect(getCtx().status).toBe('no-numbers');
    wrapper.unmount();
  });

  test('unauthorized first entry stays idle on /listen-numbers without calling startListening', () => {
    const mounted = mountListenNumbers('/board/root');

    act(() => {
      mounted.getCtx().startAndNavigate();
    });
    mounted.wrapper.update();

    expect(mounted.getLocation().pathname).toBe('/listen-numbers');
    expect(mounted.getCtx().status).toBe('idle');
    expect(mounted.getCtx().hasMicPermission).toBe(false);
    expect(mockStartListening).not.toHaveBeenCalled();
    expect(mounted.wrapper.text()).toContain('尚未授权麦克风，暂未开始收听');
    const startButton = mounted.wrapper
      .find('button.listen-numbers-action-btn')
      .filterWhere(node => node.text().includes('开始听'))
      .first();
    expect(startButton.prop('disabled')).toBe(false);
    mounted.wrapper.unmount();
  });

  test('after manual listening succeeds, subsequent startAndNavigate pushes /listen-numbers before starting speech recognition', () => {
    const events = [];
    let getHist;
    mockStartListening.mockImplementation(() => {
      events.push('startListening:' + getHist().location.pathname);
      mockSpeechState = { ...mockSpeechState, isListening: true };
    });

    const mounted = mountListenNumbers('/board/root');
    getHist = mounted.getHistory;

    act(() => {
      mounted.getCtx().startAndNavigate();
    });
    mounted.wrapper.update();
    expect(mockStartListening).not.toHaveBeenCalled();

    act(() => {
      mounted.wrapper
        .find('button.listen-numbers-action-btn')
        .filterWhere(node => node.text().includes('开始听'))
        .first()
        .simulate('click');
    });
    mounted.wrapper.update();

    expect(window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)).toBe(
      '1'
    );
    expect(mounted.getCtx().hasMicPermission).toBe(true);
    expect(events).toEqual(['startListening:/listen-numbers']);

    events.length = 0;
    mockSpeechState = { ...mockSpeechState, isListening: false };
    act(() => {
      getHist().push('/board/root');
    });
    act(() => {
      mounted.getCtx().startAndNavigate();
    });

    expect(mounted.getLocation().pathname).toBe('/listen-numbers');
    expect(events).toEqual(['startListening:/listen-numbers']);
    mounted.wrapper.unmount();
  });

  test('browser Permissions API granted auto-starts listening on startAndNavigate even without stored flag', async () => {
    stubPermissionsQuery('granted');
    const events = [];
    let getHist;
    mockStartListening.mockImplementation(() => {
      events.push('startListening:' + getHist().location.pathname);
    });

    const mounted = mountListenNumbers('/board/root');
    getHist = mounted.getHistory;
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      mounted.getCtx().startAndNavigate();
    });

    expect(mounted.getLocation().pathname).toBe('/listen-numbers');
    expect(events).toEqual(['startListening:/listen-numbers']);
    expect(window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)).toBe(
      '1'
    );
    mounted.wrapper.unmount();
  });

  test.each(['prompt', 'denied'])(
    'browser Permissions API %s overrides stale stored flag and stays idle',
    async state => {
      window.localStorage.setItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY, '1');
      stubPermissionsQuery(state);

      const mounted = mountListenNumbers('/board/root');
      await act(async () => {
        await Promise.resolve();
      });

      act(() => {
        mounted.getCtx().startAndNavigate();
      });

      expect(mounted.getLocation().pathname).toBe('/listen-numbers');
      expect(mounted.getCtx().status).toBe('idle');
      expect(mounted.getCtx().hasMicPermission).toBe(false);
      expect(mockStartListening).not.toHaveBeenCalled();
      expect(
        window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)
      ).toBeNull();
      mounted.wrapper.unmount();
    }
  );

  test('mic permission error clears stored authorization so next entry stays idle', () => {
    window.localStorage.setItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY, '1');
    mockStartListening.mockImplementation(() => {
      mockSpeechState = {
        ...mockSpeechState,
        isListening: false,
        error: '麦克风权限被拒绝，请在浏览器设置中允许访问麦克风'
      };
    });

    const mounted = mountListenNumbers('/board/root');
    act(() => {
      mounted.getCtx().startAndNavigate();
    });
    mounted.wrapper.update();

    expect(mounted.getCtx().status).toBe('error');
    expect(mounted.getCtx().hasMicPermission).toBe(false);
    expect(
      window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)
    ).toBeNull();

    mockStartListening.mockClear();
    mockSpeechState = { ...mockSpeechState, error: null };
    act(() => {
      mounted.getHistory().push('/board/root');
    });
    act(() => {
      mounted.getCtx().startAndNavigate();
    });

    expect(mounted.getCtx().status).toBe('idle');
    expect(mockStartListening).not.toHaveBeenCalled();
    mounted.wrapper.unmount();
  });

  test('pre-authorizing via requestMicPermission releases tracks, unlocks audio, and enables one-tap listening', async () => {
    const unlockSpy = jest.fn();
    window.__tuyujiaUnlockSenseVoiceAudioContext = unlockSpy;
    const stopSpy = jest.fn();
    const getUserMediaMock = jest.fn().mockResolvedValue({
      getTracks: () => [{ stop: stopSpy }]
    });
    navigator.mediaDevices = { getUserMedia: getUserMediaMock };

    const events = [];
    let getHist;
    mockStartListening.mockImplementation(() => {
      events.push('startListening:' + getHist().location.pathname);
      mockSpeechState = { ...mockSpeechState, isListening: true };
    });

    const mounted = mountListenNumbers('/board/root');
    getHist = mounted.getHistory;

    let authResult;
    await act(async () => {
      authResult = await mounted.getCtx().requestMicPermission();
    });

    expect(authResult).toEqual({ granted: true, state: 'granted' });
    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(getUserMediaMock).toHaveBeenCalledWith({ audio: true });
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)).toBe(
      '1'
    );
    expect(mounted.getCtx().hasMicPermission).toBe(true);

    act(() => {
      mounted.getCtx().startAndNavigate();
    });

    expect(mounted.getLocation().pathname).toBe('/listen-numbers');
    expect(events).toEqual(['startListening:/listen-numbers']);
    mounted.wrapper.unmount();
  });

  test('abandoned microphone authorization releases the stream without updating the provider', async () => {
    let resolveStream;
    const pendingStream = new Promise(resolve => {
      resolveStream = resolve;
    });
    navigator.mediaDevices = { getUserMedia: jest.fn(() => pendingStream) };
    const stop = jest.fn();
    const { wrapper, getCtx } = mountListenNumbers('/board/root');
    let abandoned = false;
    const result = getCtx().requestMicPermission({
      isAbandoned: () => abandoned
    });
    abandoned = true;
    await act(async () => {
      resolveStream({ getTracks: () => [{ stop }] });
      await expect(result).resolves.toEqual({
        granted: false,
        state: 'abandoned'
      });
    });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(getCtx().hasMicPermission).toBe(false);
    expect(localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)).toBeNull();
    wrapper.unmount();
  });

  test('denied or unavailable getUserMedia during pre-authorization leaves /listen-numbers idle without stored flag', async () => {
    const deniedError = Object.assign(new Error('Permission denied'), {
      name: 'NotAllowedError'
    });
    navigator.mediaDevices = {
      getUserMedia: jest.fn().mockRejectedValue(deniedError)
    };

    const mounted = mountListenNumbers('/board/root');
    let deniedResult;
    await act(async () => {
      deniedResult = await mounted.getCtx().requestMicPermission();
    });

    expect(deniedResult).toEqual({ granted: false, state: 'denied' });
    expect(mounted.getCtx().hasMicPermission).toBe(false);
    expect(
      window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)
    ).toBeNull();

    act(() => {
      mounted.getCtx().startAndNavigate();
    });
    expect(mounted.getCtx().status).toBe('idle');
    expect(mockStartListening).not.toHaveBeenCalled();
    mounted.wrapper.unmount();

    navigator.mediaDevices = undefined;
    await expect(requestMicrophoneAuthorization()).resolves.toEqual({
      granted: false,
      state: 'unavailable'
    });
    expect(
      window.localStorage.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY)
    ).toBeNull();
  });

  test('filters field-test promo broadcasts, remembers 25s fragments, renders gentle notice, and clears notice on real quote', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('item');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });

    const onSpeechResult = mockStartListening.mock.calls[0][0];

    // 1. Multi-item promo broadcast with commas
    act(() => {
      onSpeechResult(
        '花姐，云南七彩花生12蚊8一斤，冬菇28蚊一斤，牦牛肉粥13蚊一斤。'
      );
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([]);
    expect(wrapper.text()).toContain('已忽略疑似促销广播，请靠近摊主听报价');

    // 2. Same broadcast without commas
    act(() => {
      onSpeechResult('花姐云南七彩花生12蚊8一斤冬菇28蚊一斤牦牛肉粥13蚊一斤');
    });
    expect(getCtx().recognizedItems).toEqual([]);

    // 3. Other field promo phrases
    act(() => {
      onSpeechResult(
        '大王一品仓100多种商品1元抢购，全场服装5折起，欢迎新老朋友前来选购。'
      );
      onSpeechResult('温州企业正常再次降价，全场29元，最后两桌。');
    });
    expect(getCtx().recognizedItems).toEqual([]);

    // 4. 14s later fragment from remembered promo broadcast
    act(() => {
      jest.advanceTimersByTime(14000);
      onSpeechResult('云南七彩花生12蚊8一斤');
    });
    expect(getCtx().recognizedItems).toEqual([]);

    // 5. Real stall vendor quote arrives -> card appears and promo notice clears
    act(() => {
      onSpeechResult('七弯半。');
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([{ value: '7.5', unit: '元' }]);
    expect(wrapper.text()).not.toContain(
      '已忽略疑似促销广播，请靠近摊主听报价'
    );

    // Duplicate repeat does not stack another identical card
    act(() => {
      onSpeechResult('七蚊半。');
    });
    expect(getCtx().recognizedItems).toEqual([{ value: '7.5', unit: '元' }]);

    // Field non-price noise does not pollute cards
    act(() => {
      onSpeechResult('啲滴啲走走走呢两三个年嗰度。');
      onSpeechResult('还有儿子我拿我还有两个过了。');
    });
    expect(getCtx().recognizedItems).toEqual([{ value: '7.5', unit: '元' }]);

    wrapper.unmount();
  });

  test('recalls real colloquial quotes and suppresses listening-only hint when status is no-numbers', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('item');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });

    const onSpeechResult = mockStartListening.mock.calls[0][0];

    act(() => {
      onSpeechResult('嗯。');
    });
    wrapper.update();
    expect(getCtx().status).toBe('listening');
    expect(wrapper.text()).toContain('（暂未检测到价格数字，继续收听中…）');

    act(() => {
      getCtx().stopListening();
    });
    wrapper.update();
    expect(getCtx().status).toBe('no-numbers');
    expect(wrapper.text()).toContain('没听清价格，请再听一次');
    expect(wrapper.text()).not.toContain('（暂未检测到价格数字，继续收听中…）');

    // Start again and verify colloquial quotes
    act(() => {
      getCtx().restartListening('item');
    });
    const onSpeechResult2 = mockStartListening.mock.calls[1][0];
    act(() => {
      onSpeechResult2('8.5一斤');
      onSpeechResult2('每斤8.5');
      onSpeechResult2('卖十五');
      onSpeechResult2('这个18');
      onSpeechResult2('十五块？');
      onSpeechResult2('不是，十四块');
      onSpeechResult2('1块50');
      onSpeechResult2('十五文');
      onSpeechResult2('十个半。');
      onSpeechResult2('七万半。');
    });
    expect(getCtx().recognizedItems).toEqual([
      { value: '8.5', unit: '元', label: '按单位报价', per: '斤' },
      { value: '15', unit: '元' },
      { value: '18', unit: '元' },
      { value: '14', unit: '元' },
      { value: '1.5', unit: '元' },
      { value: '15', unit: '元' },
      { value: '10.5', unit: '元' },
      { value: '7.5', unit: '元' }
    ]);

    act(() => {
      onSpeechResult2('一共二十八块，找你两块');
    });
    expect(getCtx().recognizedItems).toEqual([
      { value: '28', unit: '元', label: '听到总价' }
    ]);

    // 90s inactivity auto-stop
    act(() => {
      jest.advanceTimersByTime(90000);
    });
    expect(mockStopListening).toHaveBeenCalled();
    expect(getCtx().status).toBe('success');

    wrapper.unmount();
  });

  test('accepts late flushed quote after manual stop and ignores stale results after restart', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('item');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });

    const onSpeechResult1 = mockStartListening.mock.calls[0][0];

    act(() => {
      getCtx().stopListening();
    });
    expect(getCtx().status).toBe('no-numbers');

    // In-flight final utterance flushed by SenseVoice stop() arrives shortly after
    act(() => {
      onSpeechResult1('七蚊半。');
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([{ value: '7.5', unit: '元' }]);
    expect(getCtx().status).toBe('success');

    // Starting a new session must clear drainingSession so older late results are ignored
    act(() => {
      getCtx().restartListening('item');
    });
    act(() => {
      onSpeechResult1('二十块');
    });
    expect(getCtx().recognizedItems).toEqual([]);

    wrapper.unmount();
  });
});

test('offers manual price entry when speech recognition is unavailable', () => {
  mockSpeechState = { ...mockSpeechState, isAvailable: false };
  const { wrapper } = mountListenNumbers();
  wrapper
    .find('input#manual-price')
    .simulate('change', { target: { value: '35.5' } });
  expect(wrapper.find('output.listen-numbers-manual-readout').text()).toBe(
    '35.5 元'
  );
  wrapper.unmount();
  mockSpeechState = { ...mockSpeechState, isAvailable: true };
});

test('allows manual price entry when recognition is available', () => {
  mockSpeechState = { ...mockSpeechState, isAvailable: true, error: null };
  const { wrapper } = mountListenNumbers();
  expect(wrapper.find('input#manual-price')).toHaveLength(0);
  wrapper
    .find('button')
    .filterWhere(button => button.text() === '手动输入价格')
    .first()
    .simulate('click');
  wrapper
    .find('input#manual-price')
    .simulate('change', { target: { value: '28.5' } });
  expect(wrapper.find('output.listen-numbers-manual-readout').text()).toBe(
    '28.5 元'
  );
  wrapper.unmount();
});
