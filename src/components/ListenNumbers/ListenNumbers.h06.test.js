import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter, Route } from 'react-router-dom';
import {
  ListenNumbersProvider,
  useListenNumbers
} from './ListenNumbersContext';
import ListenNumbersPage from './ListenNumbersPage.component';

const mockStartListening = jest.fn();
const mockStopListening = jest.fn();
const mockAbortListening = jest.fn();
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
    stopListening: mockStopListening,
    abortListening: mockAbortListening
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

describe('H06 ListenNumbers dual-entry continuous quoting', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockStartListening.mockReset();
    mockStopListening.mockReset();
    mockAbortListening.mockReset();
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
    delete window.__tuyujiaUnlockSenseVoiceAudioContext;
  });

  test('renders both 问这件 and 问总价 buttons, unlocks audio context, plays Cantonese-then-Mandarin WAV, and waits 200ms cooldown', async () => {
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
    const buttons = wrapper.find('button');
    const itemBtn = buttons.filterWhere(b => b.text().includes('问这件')).first();
    const totalBtn = buttons.filterWhere(b => b.text().includes('问总价')).first();
    expect(itemBtn.exists()).toBe(true);
    expect(totalBtn.exists()).toBe(true);

    act(() => {
      itemBtn.simulate('click');
    });
    wrapper.update();
    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(mockPlay).toHaveBeenCalledWith(
      expect.stringMatching(/\/audio\/ask-item-price\.wav$/)
    );
    expect(wrapper.text()).toContain('先粤语，后普通话');
    expect(mockStartListening).not.toHaveBeenCalled();

    await act(async () => {
      resolvePlay({ ok: true });
      await Promise.resolve();
    });
    expect(mockStartListening).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(199);
    });
    expect(mockStartListening).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(mockStartListening).toHaveBeenCalledTimes(1);
    expect(getCtx().status).toBe('listening');
    wrapper.unmount();
  });

  test('keeps 28, 15.5, 15.5 without deduplication, blocks 六号, supports undoLastItem and lastQuote review', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('item');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });

    const onSpeechResult = mockStartListening.mock.calls[0][0];
    act(() => {
      onSpeechResult('六号');
      onSpeechResult('28');
      onSpeechResult('15.5');
      onSpeechResult('15.5');
    });
    wrapper.update();

    expect(getCtx().recognizedItems).toEqual([
      { value: '28', unit: '' },
      { value: '15.5', unit: '' },
      { value: '15.5', unit: '' }
    ]);

    // Manual withdrawal pops the last card without restarting listening
    const undoBtn = wrapper
      .find('button')
      .filterWhere(b => b.text().includes('撤回上一条'))
      .first();
    expect(undoBtn.exists()).toBe(true);
    act(() => {
      undoBtn.simulate('click');
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([
      { value: '28', unit: '' },
      { value: '15.5', unit: '' }
    ]);
    expect(mockStartListening).toHaveBeenCalledTimes(1);

    // Asking total price moves previous quote into 上次听到 review
    await act(async () => {
      getCtx().askPrice('total');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });
    wrapper.update();
    expect(getCtx().lastQuote).toEqual({
      scene: 'item',
      cards: [
        { value: '28', unit: '' },
        { value: '15.5', unit: '' }
      ]
    });
    expect(wrapper.text()).toContain('上次听到（问这件）');
    expect(wrapper.text()).toContain('28、15.5');

    wrapper.unmount();
  });

  test('double-clicking stop in fixed footer slot stops playback/listening and never reopens microphone', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('total');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });
    wrapper.update();

    const stopBtn = () =>
      wrapper
        .find('footer button')
        .filterWhere(b => b.text().includes('停止'))
        .first();
    const startBtn = () =>
      wrapper
        .find('footer button')
        .filterWhere(
          b => b.text().includes('开始听') || b.text().includes('再听一次')
        )
        .first();

    expect(stopBtn().exists()).toBe(true);
    expect(startBtn().exists()).toBe(true);
    expect(stopBtn().prop('disabled')).toBe(false);
    expect(startBtn().prop('disabled')).toBe(true);

    act(() => {
      stopBtn().simulate('click');
      stopBtn().simulate('click');
    });
    wrapper.update();
    expect(getCtx().status).toBe('no-numbers');
    expect(stopBtn().prop('disabled')).toBe(true);
    expect(startBtn().prop('disabled')).toBe(false);
    expect(mockStartListening).toHaveBeenCalledTimes(1);

    wrapper.unmount();
  });

  test('cancels 200ms cooldown timer if stopped before listening begins', async () => {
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

  test('filters promo broadcasts and clears promo notice on valid quote', async () => {
    mockPlay.mockResolvedValue({ ok: true });
    const { wrapper, getCtx } = mountListenNumbers('/listen-numbers');

    await act(async () => {
      getCtx().askPrice('item');
      await Promise.resolve();
      jest.advanceTimersByTime(200);
    });

    const onSpeechResult = mockStartListening.mock.calls[0][0];
    act(() => {
      onSpeechResult('全场服装5折起，欢迎新老朋友前来选购。');
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([]);
    expect(wrapper.find('[data-testid="promo-ignored-notice"]').exists()).toBe(
      true
    );

    act(() => {
      onSpeechResult('七弯半。');
    });
    wrapper.update();
    expect(getCtx().recognizedItems).toEqual([{ value: '7.5', unit: '元' }]);
    expect(wrapper.find('[data-testid="promo-ignored-notice"]').exists()).toBe(
      false
    );

    wrapper.unmount();
  });
});
