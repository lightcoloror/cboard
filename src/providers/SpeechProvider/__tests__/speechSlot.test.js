import { speak, cancelSpeech } from '../SpeechProvider.actions';
import tts from '../tts';

jest.mock('../tts', () => ({__esModule:true, default:{speak:jest.fn(),cancel:jest.fn()}}));
const play = text => speak(text)(jest.fn(), () => ({speech:{options:{}}}));
const stop = () => cancelSpeech()(jest.fn());
afterEach(() => { stop(); jest.clearAllMocks(); jest.useRealTimers(); });

test('20 taps within 10 ms finish exactly two utterances without clipping', () => {
  jest.useFakeTimers();
  const ended = jest.fn();
  tts.speak.mockImplementation((_, {onend}) => {
    setTimeout(() => { ended(); onend(); },100);
  });
  for (let n=0;n<20;n++) {
    play('请帮我');
    if (n%2) jest.advanceTimersByTime(1);
  }
  expect(tts.speak).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(200);
  expect(ended).toHaveBeenCalledTimes(2);
  expect(tts.speak).toHaveBeenCalledTimes(2);
  expect(tts.cancel).not.toHaveBeenCalled();
});

test('switch and stop discard pending replay even after late completion', () => {
  tts.speak.mockReset();
  play('甲'); play('甲'); play('乙'); play('乙'); stop();
  tts.speak.mock.calls.forEach(([,options]) => options.onend());
  expect(tts.speak.mock.calls.map(([text])=>text)).toEqual(['甲','乙']);
  expect(tts.cancel).toHaveBeenCalledTimes(2);
});
