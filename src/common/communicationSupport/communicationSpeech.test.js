import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import API from '../../api';
import { recognizeCommunicationAudio, useCommunicationSpeechRecognition } from './communicationSpeech';

const mockStart = jest.fn();
const mockCancel = jest.fn();
jest.mock('./browserSpeech', () => ({
  useBrowserSpeechRecognition: () => ({
    isSenseVoice: true,
    startListening: mockStart,
    cancelListening: mockCancel
  })
}));
jest.mock('./cordovaSpeech', () => ({
  useCordovaSpeechRecognition: () => ({ isPluginPresent: false })
}));
jest.mock('../../api', () => ({
  __esModule: true,
  default: {
    getCommunicationAiHealth: jest.fn(),
    understandCommunicationOmniAudio: jest.fn()
  }
}));

const audio = new Blob(['synthetic audio'], { type: 'audio/wav' });
const asr = { text: '十二蚊一斤。' };

test.each([
  { transcript: '十二蚊一斤。', purpose: 'communication' },
  { transcript: '', purpose: 'price' },
  { transcript: '十二蚊一斤。', purpose: 'price', needClarify: true }
])('falls back if the result cannot be used for price recognition (%j)', async result => {
  const transcribe = jest.fn().mockResolvedValue(asr);
  const recognizeOmni = jest.fn().mockResolvedValue(result);
  const signal = new AbortController().signal;
  await expect(recognizeCommunicationAudio(audio, {
    signal,
    recognizeOmni,
    transcribe,
    purpose: 'price',
    acceptsOmni: candidate => candidate.purpose === 'price'
  })).resolves.toEqual(asr);
  expect(transcribe).toHaveBeenCalledWith(audio, signal);
});

test('canceling during Omni recognition does not send the audio to ASR', async () => {
  const request = new AbortController();
  const transcribe = jest.fn();
  const recognizeOmni = async () => {
    request.abort();
    throw new Error('canceled');
  };
  await expect(recognizeCommunicationAudio(audio, {
    signal: request.signal, recognizeOmni, transcribe
  })).resolves.toBeNull();
  expect(transcribe).not.toHaveBeenCalled();
});

test('only accounts authorized by the server get Omni, including continuous price input', async () => {
  let speech;
  function Harness({ accountId }) {
    speech = useCommunicationSpeechRecognition('zh-CN', { accountId });
    return null;
  }
  API.getCommunicationAiHealth.mockResolvedValue({ omniAudioConfigured: true });
  API.understandCommunicationOmniAudio.mockResolvedValue({
    transcript: '十二蚊一斤。',
    purpose: 'price'
  });
  const wrapper = mount(<Harness accountId="" />);
  try {
    expect(API.getCommunicationAiHealth).not.toHaveBeenCalled();
    speech.startListening(jest.fn(), { continuous: true, purpose: 'price' });
    expect(mockStart.mock.calls.at(-1)[1].recognizeAudio).toBeUndefined();

    await act(async () => wrapper.setProps({ accountId: 'synthetic-admin' }));
    expect(speech.microphoneOmniAvailable).toBe(true);
    speech.startListening(jest.fn(), { continuous: true, purpose: 'price' });
    const { recognizeAudio, continuous } = mockStart.mock.calls.at(-1)[1];
    expect(continuous).toBe(true);
    const transcribe = jest.fn();
    const signal = new AbortController().signal;
    await expect(recognizeAudio(audio, signal, transcribe)).resolves.toMatchObject(asr);
    expect(API.understandCommunicationOmniAudio).toHaveBeenCalledWith(
      audio, [], signal, { purpose: 'price', timeout: 2400 }
    );
    expect(transcribe).not.toHaveBeenCalled();

    API.getCommunicationAiHealth.mockResolvedValue({ omniAudioConfigured: false });
    await act(async () => wrapper.setProps({ accountId: 'other-account' }));
    expect(mockCancel).toHaveBeenCalled();
    speech.startListening(jest.fn(), { continuous: true, purpose: 'price' });
    expect(mockStart.mock.calls.at(-1)[1].recognizeAudio).toBeUndefined();
  } finally {
    wrapper.unmount();
  }
});
