import React from 'react';
import { shallow } from 'enzyme';
import configureMockStore from 'redux-mock-store';
import thunk from 'redux-thunk';
import { SpeechProvider } from '../SpeechProvider.container';
import { syncLocalVoices } from '../SpeechProvider.actions';
import { CHANGE_VOICE, RECEIVE_VOICES } from '../SpeechProvider.constants';
import tts, { selectLocalVoiceFallback } from '../tts';

jest.mock('../../../store', () => ({ getStore: () => null }));
jest.mock('../tts', () => ({
  __esModule: true,
  default: {
    observePlatformVoices: jest.fn(),
    isSupported: jest.fn(() => true)
  },
  selectLocalVoiceFallback: jest.fn(voices => voices[0])
}));
jest.mock('../../../cordova-util', () => ({ isAndroid: () => false }));

const local = { lang: 'zh-CN', name: 'local', voiceURI: 'local' };
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('W21 preserve the chosen voice across constrained mode', () => {
  let online;
  beforeEach(() => {
    online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('does not persist a temporary local substitution over a saved voice', () => {
    const store = configureMockStore([thunk])({
      speech: { voices: [], options: { lang: 'zh-CN', voiceURI: 'chosen' } }
    });
    store.dispatch(syncLocalVoices([local]));
    const actions = store.getActions().map(action => action.type);
    expect(actions).toContain(RECEIVE_VOICES);
    expect(actions).not.toContain(CHANGE_VOICE);
    expect(selectLocalVoiceFallback).not.toHaveBeenCalled();
  });

  it('refreshes once on recovery and discards unavailable or unmounted replies', async () => {
    const pending = [];
    const getVoices = jest.fn(() => new Promise(resolve => pending.push(resolve)));
    const update = jest.fn();
    tts.isSupported.mockReturnValue(true);
    const wrapper = shallow(
      <SpeechProvider getVoices={getVoices} updateLangSpeechStatus={update}
        setCurrentVoiceSource={jest.fn()} syncLocalVoices={jest.fn()}>
        <div />
      </SpeechProvider>
    );
    const change = async up => {
      online.mockReturnValue(up);
      window.dispatchEvent(new Event(up ? 'online' : 'offline'));
      await flush();
    };
    try {
      expect(tts.observePlatformVoices).toHaveBeenCalled();
      expect(getVoices).not.toHaveBeenCalled();
      await change(true);
      await change(true);
      expect(getVoices).toHaveBeenCalledTimes(1);
      await change(false);
      await change(true);
      pending[0]([local]);
      await flush();
      expect(update).not.toHaveBeenCalled();
      pending[1]([local]);
      await flush();
      expect(update).toHaveBeenCalledTimes(1);
      await change(false);
      await change(true);
    } finally { wrapper.unmount(); }
    pending[2]([local]);
    await change(false);
    await change(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(getVoices).toHaveBeenCalledTimes(3);
  });
});
