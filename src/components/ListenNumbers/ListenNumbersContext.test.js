import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import { ListenNumbersProvider, useListenNumbers } from './ListenNumbersContext';
import { useCommunicationSpeechRecognition } from '../../common/communicationSupport/communicationSpeech';
import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';

jest.mock('../../common/communicationSupport/communicationSpeech');
jest.mock('../../common/communicationSupport/browserExpressionAudio');

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test('dual price prompt waits for playback and cooldown, keeps repeated quotes, and never restarts after stop', async () => {
  let finishPlayback;
  const play = jest.fn(
    () =>
      new Promise(resolve => {
        finishPlayback = resolve;
      })
  );
  const stopAudio = jest.fn();
  const startListening = jest.fn();
  const stopListening = jest.fn();
  createBrowserExpressionAudio.mockReturnValue({ play, stop: stopAudio });
  useCommunicationSpeechRecognition.mockReturnValue({
    isAvailable: true,
    isListening: false,
    startListening,
    stopListening
  });
  let state;
  function Probe() {
    state = useListenNumbers();
    return null;
  }
  const wrapper = mount(
    <MemoryRouter initialEntries={['/listen-numbers']}>
      <ListenNumbersProvider>
        <Probe />
      </ListenNumbersProvider>
    </MemoryRouter>
  );
  act(() => {
    state.askPrice('item');
  });
  expect(state.status).toBe('playing');
  expect(play).toHaveBeenCalledWith(
    expect.stringMatching(/\/audio\/ask-item-price\.wav$/)
  );
  expect(startListening).not.toHaveBeenCalled();
  await act(async () => {
    finishPlayback({ ok: true });
    await Promise.resolve();
  });
  expect(startListening).not.toHaveBeenCalled();
  act(() => {
    jest.advanceTimersByTime(200);
  });
  expect(state.status).toBe('listening');
  const [[receive, { onRecoverableEnd, continuous }]] = startListening.mock.calls;
  expect(continuous).toBe(true);
  act(() => {
    receive('28元');
    receive('15.5元');
    receive('15.5元');
  });
  expect(state.recognizedItems).toHaveLength(3);
  expect(state.rawTranscript).toBe('28元，15.5元，15.5元');
  act(() => {
    state.stopListening();
  });
  expect(onRecoverableEnd()).toBe(false);
  expect(receive('99元')).toBe(false);
  expect(startListening).toHaveBeenCalledTimes(1);
  expect(state.recognizedItems).toHaveLength(3);

  act(() => {
    state.askPrice('total');
  });
  expect(play).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/audio\/ask-total-price\.wav$/)
  );
  act(() => {
    state.stopListening();
  });
  await act(async () => {
    finishPlayback({ ok: true });
    await Promise.resolve();
  });
  act(() => {
    jest.advanceTimersByTime(300);
  });
  expect(stopAudio).toHaveBeenCalledTimes(1);
  expect(startListening).toHaveBeenCalledTimes(1);
  wrapper.unmount();
});
