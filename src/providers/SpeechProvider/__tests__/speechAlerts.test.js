import React from 'react';
import { mount } from 'enzyme';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router-dom';
import Snackbar from '@material-ui/core/Snackbar';
import Alert from '@material-ui/lab/Alert';
import zhCN from '../../../translations/zh-CN.json';
import enUS from '../../../translations/en-US.json';
import Notifications from '../../../components/Notifications/Notifications.component';
import { SHOW_NOTIFICATION } from '../../../components/Notifications/Notifications.constants';
import {
  START_SPEECH,
  END_SPEECH,
  ELEVEN_LABS
} from '../SpeechProvider.constants';

jest.unmock('react-intl');

function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function flushMicrotasks() {
  return Promise.resolve().then(() => Promise.resolve());
}

function buildMockStore({ voices = [], options = {} } = {}) {
  const actions = [];
  const state = {
    language: { lang: options.lang || 'zh-CN' },
    speech: {
      voices,
      ttsEngine: {},
      ttsDefaultEngine: {},
      langs: ['zh-CN'],
      elevenLabsApiKey: '',
      elevenLabsVoiceSettings: {},
      options: {
        lang: 'zh-CN',
        voiceURI: null,
        isCloud: null,
        pitch: 1.0,
        rate: 1.0,
        volume: 1,
        ...options
      }
    }
  };
  return {
    actions,
    getState: () => state,
    dispatch: jest.fn(action => {
      if (typeof action === 'function') {
        return action(
          dispatched => {
            actions.push(dispatched);
            return dispatched;
          },
          () => state
        );
      }
      actions.push(action);
      return action;
    })
  };
}

function loadSpeechModules(mockStore) {
  let tts;
  let speechActions;
  jest.isolateModules(() => {
    jest.doMock('../../../store', () => ({
      __esModule: true,
      default: jest.fn(),
      getStore: () => mockStore
    }));
    tts = require('../tts').default;
    speechActions = require('../SpeechProvider.actions');
  });
  return { tts, speechActions };
}

describe('speech alerts classification and top banner UI', () => {
  let originalSpeechSynthesis;
  let originalUtterance;
  let originalGetBoundingClientRect;

  beforeEach(() => {
    originalSpeechSynthesis = window.speechSynthesis;
    originalUtterance = global.SpeechSynthesisUtterance;
    originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
    document.documentElement.style.removeProperty('--cboard-top-banner-offset');
  });

  afterEach(() => {
    window.speechSynthesis = originalSpeechSynthesis;
    global.SpeechSynthesisUtterance = originalUtterance;
    HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    document.documentElement.style.removeProperty('--cboard-top-banner-offset');
    jest.useRealTimers();
    jest.restoreAllMocks();
    jest.dontMock('../../../store');
  });

  test('dispatches localSpeechUnavailable instead of cloudSpeakError when speechSynthesis is undefined', async () => {
    window.speechSynthesis = undefined;
    const mockStore = buildMockStore({
      voices: [{ voiceURI: 'local-zh', lang: 'zh-CN', localService: true }],
      options: { voiceURI: 'local-zh', isCloud: false }
    });
    const { speechActions } = loadSpeechModules(mockStore);
    const onend = jest.fn();

    await expect(
      mockStore.dispatch(speechActions.speak('水', onend))
    ).resolves.not.toThrow();

    expect(mockStore.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: START_SPEECH, text: '水' }),
        expect.objectContaining({ type: END_SPEECH }),
        expect.objectContaining({
          type: SHOW_NOTIFICATION,
          kind: 'localSpeechUnavailable'
        })
      ])
    );
    expect(
      mockStore.actions.find(a => a.kind === 'cloudSpeakError')
    ).toBeUndefined();
    expect(onend).toHaveBeenCalledTimes(1);
  });

  test('plays native speechSynthesis cleanly with zero error banners', async () => {
    const speakMock = jest.fn(utterance => {
      setTimeout(() => {
        if (typeof utterance.onend === 'function') {
          utterance.onend({ type: 'end' });
        }
      }, 0);
    });
    global.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
    };
    window.speechSynthesis = {
      getVoices: () => [
        { voiceURI: 'native-zh', lang: 'zh-CN', name: 'Native' }
      ],
      speak: speakMock,
      cancel: jest.fn()
    };

    const mockStore = buildMockStore({
      voices: [{ voiceURI: 'native-zh', lang: 'zh-CN', localService: true }],
      options: { voiceURI: 'native-zh', isCloud: false }
    });
    const { speechActions } = loadSpeechModules(mockStore);
    const onend = jest.fn();

    mockStore.dispatch(speechActions.speak('水', onend));
    await new Promise(resolve => setTimeout(resolve, 25));

    expect(speakMock).toHaveBeenCalledTimes(1);
    expect(onend).toHaveBeenCalledTimes(1);
    expect(
      mockStore.actions.filter(a => a.type === SHOW_NOTIFICATION)
    ).toHaveLength(0);
  });

  test('routes native speechSynthesis onerror to localSpeechUnavailable', async () => {
    global.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
    };
    window.speechSynthesis = {
      getVoices: () => [
        { voiceURI: 'native-zh', lang: 'zh-CN', name: 'Native' }
      ],
      speak: utterance => {
        setTimeout(() => {
          if (typeof utterance.onerror === 'function') {
            utterance.onerror({ error: 'synthesis-failed' });
          }
        }, 0);
      },
      cancel: jest.fn()
    };

    const mockStore = buildMockStore({
      voices: [{ voiceURI: 'native-zh', lang: 'zh-CN', localService: true }],
      options: { voiceURI: 'native-zh', isCloud: false }
    });
    const { speechActions } = loadSpeechModules(mockStore);

    mockStore.dispatch(speechActions.speak('冷水'));
    await new Promise(resolve => setTimeout(resolve, 25));

    expect(mockStore.actions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: SHOW_NOTIFICATION,
          kind: 'localSpeechUnavailable'
        })
      ])
    );
    expect(
      mockStore.actions.find(a => a.kind === 'cloudSpeakError')
    ).toBeUndefined();
  });

  test('routes cloud voice error and cloud timeout strictly to cloudSpeakError', async () => {
    const cloudVoice = {
      voiceURI: 'cloud-zh',
      lang: 'zh-CN',
      voiceSource: ELEVEN_LABS,
      isCloud: true
    };
    const mockStore = buildMockStore({
      voices: [cloudVoice],
      options: { voiceURI: 'cloud-zh', isCloud: true }
    });
    const { tts, speechActions } = loadSpeechModules(mockStore);

    const speakSpy = jest
      .spyOn(tts, 'speak')
      .mockImplementationOnce((_text, { onend }) => {
        onend({ error: true, voiceSource: 'cloud', reason: 'cloud-synthesis' });
        return Promise.resolve();
      })
      .mockImplementationOnce((_text, _options, setCloudSpeakAlertTimeout) => {
        setCloudSpeakAlertTimeout();
        return new Promise(() => {});
      });

    mockStore.dispatch(speechActions.speak('喝水'));
    await flushPromises();

    jest.useFakeTimers();
    mockStore.dispatch(speechActions.speak('热水'));
    jest.advanceTimersByTime(5000);
    await flushMicrotasks();
    jest.useRealTimers();

    expect(speakSpy).toHaveBeenCalledTimes(2);
    const alertKinds = mockStore.actions
      .filter(a => a.type === SHOW_NOTIFICATION)
      .map(a => a.kind);
    expect(alertKinds).toEqual(['cloudSpeakError', 'cloudSpeakError']);
  });

  test('Notifications renders localSpeechUnavailable as top info banner with bilingual copy and updates --cboard-top-banner-offset without online error text', () => {
    HTMLElement.prototype.getBoundingClientRect = function mockRect() {
      return {
        top: 0,
        left: 0,
        right: 360,
        bottom: 52,
        width: 360,
        height: 52
      };
    };

    const handleDismiss = jest.fn();
    const wrapper = mount(
      <IntlProvider locale="zh-CN" messages={zhCN}>
        <Notifications
          open
          kind="localSpeechUnavailable"
          message=""
          config={{}}
          handleNotificationDismissal={handleDismiss}
        />
      </IntlProvider>
    );

    const snackbar = wrapper.find(Snackbar);
    expect(snackbar).toHaveLength(1);
    expect(snackbar.prop('anchorOrigin')).toEqual({
      vertical: 'top',
      horizontal: 'center'
    });

    const alert = wrapper.find(Alert);
    expect(alert).toHaveLength(1);
    expect(alert.prop('severity')).toBe('info');
    expect(wrapper.text()).toContain(
      '当前浏览器暂不支持本机语音朗读，不影响图文沟通。'
    );
    expect(wrapper.text()).not.toContain('您的互联网连接不足以复制在线语音');
    expect(
      document.documentElement.style.getPropertyValue(
        '--cboard-top-banner-offset'
      )
    ).toBe('52px');

    const closeBtn = alert.find('button');
    expect(closeBtn.length).toBeGreaterThan(0);
    closeBtn.first().simulate('click');
    expect(handleDismiss).toHaveBeenCalledTimes(1);

    wrapper.unmount();
    expect(
      document.documentElement.style.getPropertyValue(
        '--cboard-top-banner-offset'
      )
    ).toBe('0px');

    const enWrapper = mount(
      <IntlProvider locale="en-US" messages={enUS}>
        <Notifications
          open
          kind="localSpeechUnavailable"
          message=""
          config={{}}
          handleNotificationDismissal={jest.fn()}
        />
      </IntlProvider>
    );
    expect(enWrapper.text()).toContain(
      'Device speech playback is unavailable in this browser. Visual communication still works.'
    );
    enWrapper.unmount();
  });

  test('Notifications renders cloudSpeakError as top error banner', () => {
    const wrapper = mount(
      <IntlProvider locale="zh-CN" messages={zhCN}>
        <MemoryRouter>
          <Notifications
            open
            kind="cloudSpeakError"
            message=""
            config={{}}
            handleNotificationDismissal={jest.fn()}
          />
        </MemoryRouter>
      </IntlProvider>
    );

    expect(wrapper.find(Snackbar).prop('anchorOrigin')).toEqual({
      vertical: 'top',
      horizontal: 'center'
    });
    expect(wrapper.find(Alert).prop('severity')).toBe('error');
    wrapper.unmount();
  });
});
