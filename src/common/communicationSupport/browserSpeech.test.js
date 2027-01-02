import React, { useEffect } from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  ON_DEVICE_SPEECH_STATUS,
  checkOnDeviceSpeechRecognition,
  installOnDeviceSpeechRecognition,
  isWeChatWebView,
  normalizeBrowserRecognitionLanguage,
  shouldUseBrowserSpeechRecognition,
  useBrowserSpeechRecognition
} from './browserSpeech';

function SpeechHarness({ onChange, options }) {
  const speech = useBrowserSpeechRecognition('zh-CN', options);

  useEffect(
    () => {
      onChange(speech);
    },
    [onChange, speech]
  );

  return null;
}

describe('browser speech environment', () => {
  test('disables browser recognition inside WeChat webviews', () => {
    const userAgent = 'Mozilla/5.0 MicroMessenger/8.0.49';

    expect(isWeChatWebView(userAgent)).toBe(true);
    expect(shouldUseBrowserSpeechRecognition(userAgent)).toBe(false);
  });

  test('enables browser recognition inside WeChat when SenseVoice adapter is present', () => {
    const userAgent = 'Mozilla/5.0 MicroMessenger/8.0.49';
    const originalImpl = window.SpeechRecognition;
    try {
      window.SpeechRecognition = class {};
      window.SpeechRecognition.__isSenseVoice = true;
      expect(shouldUseBrowserSpeechRecognition(userAgent)).toBe(true);
    } finally {
      window.SpeechRecognition = originalImpl;
    }
  });

  test('keeps browser recognition available in regular browsers', () => {
    const userAgent = 'Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36';

    expect(isWeChatWebView(userAgent)).toBe(false);
    expect(shouldUseBrowserSpeechRecognition(userAgent)).toBe(true);
  });

  test('checks and installs browser-managed on-device language packs', async () => {
    const SpeechRecognitionImpl = {
      available: jest
        .fn()
        .mockResolvedValueOnce('downloadable')
        .mockResolvedValueOnce('available'),
      install: jest.fn().mockResolvedValue(true)
    };

    await expect(
      checkOnDeviceSpeechRecognition(SpeechRecognitionImpl, 'zh-CN')
    ).resolves.toBe(ON_DEVICE_SPEECH_STATUS.downloadable);
    await expect(
      installOnDeviceSpeechRecognition(SpeechRecognitionImpl, 'zh-CN')
    ).resolves.toBe(ON_DEVICE_SPEECH_STATUS.available);
    expect(SpeechRecognitionImpl.available).toHaveBeenCalledWith({
      langs: ['zh-CN'],
      processLocally: true
    });
    expect(SpeechRecognitionImpl.install).toHaveBeenCalledWith({
      langs: ['zh-CN'],
      processLocally: true
    });
  });

  test('starts recognition with processLocally after the pack is available', async () => {
    const instances = [];
    class FakeSpeechRecognition {
      static available = jest.fn().mockResolvedValue('available');
      static install = jest.fn().mockResolvedValue(true);

      constructor() {
        this.processLocally = false;
        instances.push(this);
      }

      start() {}
      stop() {}
      abort() {}
    }
    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    window.SpeechRecognition = FakeSpeechRecognition;
    const wrapper = mount(
      <SpeechHarness
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    try {
      await act(async () => {
        await Promise.resolve();
      });
      wrapper.update();
      expect(speech.onDeviceStatus).toBe(ON_DEVICE_SPEECH_STATUS.available);

      act(() => {
        speech.startListening(jest.fn(), {
          language: 'zh-CN',
          processLocally: true
        });
      });
      expect(instances[0].processLocally).toBe(true);
      expect(instances[0].lang).toBe('zh-CN');
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = originalSpeechRecognition;
    }
  });

  test('uses Cantonese only when explicitly requested for the current recording', () => {
    const instances = [];
    class FakeSpeechRecognition {
      constructor() {
        instances.push(this);
      }
      start() {}
      stop() {}
      abort() {}
    }
    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    window.SpeechRecognition = FakeSpeechRecognition;
    const wrapper = mount(
      <SpeechHarness
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    try {
      act(() => {
        speech.startListening(jest.fn(), { language: 'yue-HK' });
      });
      expect(instances[0].lang).toBe('yue-HK');
      expect(normalizeBrowserRecognitionLanguage('unknown')).toBe('zh-CN');
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = originalSpeechRecognition;
    }
  });

  test('ignores results emitted by a superseded recognition instance', () => {
    const instances = [];

    class FakeSpeechRecognition {
      constructor() {
        instances.push(this);
      }

      start() {
        if (this.onstart) {
          this.onstart();
        }
      }

      stop() {}

      abort() {}
    }

    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    const onFirstResult = jest.fn();
    const onSecondResult = jest.fn();

    window.SpeechRecognition = FakeSpeechRecognition;

    const wrapper = mount(
      <SpeechHarness
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    try {
      act(() => {
        speech.startListening(onFirstResult);
      });
      wrapper.update();

      const firstRecognition = instances[0];

      act(() => {
        speech.startListening(onSecondResult);
      });
      wrapper.update();

      const secondRecognition = instances[1];
      const buildResult = transcript => ({
        resultIndex: 0,
        results: [
          {
            0: { transcript },
            isFinal: true
          }
        ]
      });

      act(() => {
        firstRecognition.onresult(buildResult('旧结果'));
        secondRecognition.onresult(buildResult('新结果'));
      });

      expect(onFirstResult).not.toHaveBeenCalled();
      expect(onSecondResult).toHaveBeenCalledWith('新结果');
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = originalSpeechRecognition;
    }
  });

  test('exposes real audio levels and cleans the monitor across speech lifecycles', () => {
    const instances = [];
    class FakeSpeechRecognition {
      constructor() {
        instances.push(this);
      }

      start() {
        if (this.onstart) this.onstart();
      }

      stop() {}
      abort() {}
    }
    const monitor = {
      start: jest.fn(() => Promise.resolve(true)),
      stop: jest.fn()
    };
    let monitorCallbacks;
    const createAudioLevelMonitor = jest.fn(callbacks => {
      monitorCallbacks = callbacks;
      return monitor;
    });
    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    window.SpeechRecognition = FakeSpeechRecognition;
    const wrapper = mount(
      <SpeechHarness
        options={{ createAudioLevelMonitor }}
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    try {
      act(() => {
        speech.startListening(jest.fn());
      });
      wrapper.update();

      expect(createAudioLevelMonitor).toHaveBeenCalledTimes(1);
      expect(monitor.start).toHaveBeenCalledTimes(1);

      act(() => {
        monitorCallbacks.onAvailabilityChange(true);
        monitorCallbacks.onLevel(0.65);
      });
      wrapper.update();

      expect(speech.audioLevelAvailable).toBe(true);
      expect(speech.audioLevel).toBe(0.65);

      act(() => {
        speech.stopListening();
      });
      wrapper.update();
      expect(monitor.stop).toHaveBeenCalledTimes(1);
      expect(speech.audioLevelAvailable).toBe(false);
      expect(speech.audioLevel).toBe(0);

      act(() => {
        speech.startListening(jest.fn());
      });
      wrapper.update();
      act(() => {
        instances[1].onend();
      });
      wrapper.update();
      expect(monitor.stop).toHaveBeenCalledTimes(2);
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = originalSpeechRecognition;
    }

    expect(monitor.stop).toHaveBeenCalledTimes(2);
  });

  test('releases the audio monitor when the speech hook unmounts', () => {
    class FakeSpeechRecognition {
      start() {
        if (this.onstart) this.onstart();
      }
      stop() {}
      abort() {}
    }
    const monitor = {
      start: jest.fn(() => Promise.resolve(true)),
      stop: jest.fn()
    };
    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    window.SpeechRecognition = FakeSpeechRecognition;
    const wrapper = mount(
      <SpeechHarness
        options={{ createAudioLevelMonitor: () => monitor }}
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    act(() => {
      speech.startListening(jest.fn());
    });
    wrapper.unmount();
    window.SpeechRecognition = originalSpeechRecognition;

    expect(monitor.stop).toHaveBeenCalledTimes(1);
  });

  test('preserves pending single-shot SenseVoice final result when stopListening is triggered', () => {
    const instances = [];
    class FakeSenseVoiceRecognition {
      static __isSenseVoice = true;
      constructor() {
        this.continuous = false;
        this.stopCalls = 0;
        instances.push(this);
      }
      start() {
        if (this.onstart) this.onstart();
      }
      stop() {
        this.stopCalls += 1;
      }
      abort() {}
    }
    const originalSpeechRecognition = window.SpeechRecognition;
    let speech;
    const onResult = jest.fn();
    window.SpeechRecognition = FakeSenseVoiceRecognition;
    const wrapper = mount(
      <SpeechHarness
        onChange={nextSpeech => {
          speech = nextSpeech;
        }}
      />
    );

    try {
      expect(speech.isSenseVoice).toBe(true);
      act(() => {
        speech.startListening(onResult);
      });
      wrapper.update();
      expect(speech.isListening).toBe(true);
      expect(instances[0].lang).toBe('auto');

      act(() => {
        speech.stopListening();
      });
      wrapper.update();
      expect(instances[0].stopCalls).toBe(1);

      act(() => {
        instances[0].onresult({
          resultIndex: 0,
          detectedLang: 'yue',
          results: [
            {
              0: { transcript: '我唔舒服想飲水', detectedLang: 'yue' },
              isFinal: true,
              detectedLang: 'yue'
            }
          ]
        });
        instances[0].onend();
      });
      wrapper.update();

      expect(onResult).toHaveBeenCalledWith('我唔舒服想飲水', {
        detectedLang: 'yue'
      });
      expect(speech.isListening).toBe(false);
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = originalSpeechRecognition;
    }
  });


});


test('SenseVoice keeps the manual-stop result handler alive and never auto-restarts after stop', () => {
  let recognition;
  class SenseVoice {
    static __isSenseVoice = true;
    constructor(options) {
      this.options = options;
      recognition = this;
    }
    start() { this.onstart(); }
    stop() {}
    abort() {}
  }
  const original = window.SpeechRecognition;
  window.SpeechRecognition = SenseVoice;
  const onResult = jest.fn();
  const onRecoverableEnd = jest.fn();
  const captureOptions = { noiseSuppression: false, vadMode: 'shadow-only' };
  const createAudioLevelMonitor = () => ({ start() {}, stop() {} });
  let speech;
  const wrapper = mount(<SpeechHarness options={{ createAudioLevelMonitor }} onChange={value => {
    speech = value;
  }} />);
  try {
    act(() => speech.startListening(onResult, { captureOptions, onRecoverableEnd, weakVoiceSafeMode: true }));
    expect(recognition.options).toEqual({ ...captureOptions, weakVoiceSafeMode: true });
    act(() => speech.stopListening());
    const acknowledgeFirst = jest.fn();
    const acknowledgeSecond = jest.fn();
    const first = Object.assign([{ transcript: '弱声' }], { isFinal: true });
    const second = Object.assign([{ transcript: '确认候选' }], { isFinal: true });
    act(() => {
      recognition.onrecognitionstatus({ status: 'candidate_needs_confirmation' });
      recognition.onresult({ resultIndex: 0, results: [first], acknowledge: acknowledgeFirst });
      recognition.onresult({ resultIndex: 1, results: [first, second], acknowledge: acknowledgeSecond });
    });
    expect(onResult).not.toHaveBeenCalled();
    act(() => recognition.onend());
    expect(onResult).toHaveBeenCalledWith('弱声确认候选');
    expect(acknowledgeFirst).toHaveBeenCalledTimes(1);
    expect(acknowledgeSecond).toHaveBeenCalledTimes(1);
    expect(onResult.mock.invocationCallOrder[0]).toBeLessThan(acknowledgeFirst.mock.invocationCallOrder[0]);
    expect(speech.recognitionStatus).toBe('candidate_needs_confirmation');
    expect(speech.isListening).toBe(false);
    expect(onRecoverableEnd).not.toHaveBeenCalled();
  } finally {
    wrapper.unmount();
    window.SpeechRecognition = original;
  }
});

test('passes yue-HK to SenseVoice for Cantonese (yue-HK/zh-HK) and uses preserved __nativeSpeechRecognition for on-device processLocally with yue-Hant-HK -> yue-HK -> zh-HK fallback', async () => {
  const svInstances = [];
  const nativeInstances = [];
  class FakeSenseVoiceRecognition {
    static __isSenseVoice = true;
    constructor() {
      svInstances.push(this);
    }
    start() {}
    stop() {}
    abort() {}
  }
  class FakeNativeSpeechRecognition {
    static available = jest.fn(async ({ langs }) =>
      langs[0] === 'zh-HK' ? 'available' : 'unavailable'
    );
    static install = jest.fn(async ({ langs }) => langs[0] === 'zh-HK');
    constructor() {
      this.processLocally = false;
      nativeInstances.push(this);
    }
    start() {}
    stop() {}
    abort() {}
  }
  const originalSpeechRecognition = window.SpeechRecognition;
  const originalNative = window.__nativeSpeechRecognition;
  let speech;
  window.__nativeSpeechRecognition = FakeNativeSpeechRecognition;
  window.SpeechRecognition = FakeSenseVoiceRecognition;

  function CantoneseHarness({ onChange }) {
    const state = useBrowserSpeechRecognition('yue-HK');
    useEffect(() => {
      onChange(state);
    }, [onChange, state]);
    return null;
  }

  const wrapper = mount(
    <CantoneseHarness
      onChange={nextSpeech => {
        speech = nextSpeech;
      }}
    />
  );

  try {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    wrapper.update();

    expect(speech.isSenseVoice).toBe(true);
    expect(speech.onDeviceSupported).toBe(true);
    expect(speech.onDeviceStatus).toBe(ON_DEVICE_SPEECH_STATUS.available);
    expect(FakeNativeSpeechRecognition.available.mock.calls).toEqual([
      [{ langs: ['yue-Hant-HK'], processLocally: true }],
      [{ langs: ['yue-HK'], processLocally: true }],
      [{ langs: ['zh-HK'], processLocally: true }]
    ]);

    act(() => {
      speech.startListening(jest.fn(), { language: 'zh-HK' });
    });
    expect(svInstances).toHaveLength(1);
    expect(svInstances[0].lang).toBe('yue-HK');

    act(() => {
      speech.startListening(jest.fn(), {
        language: 'yue-HK',
        processLocally: true
      });
    });
    expect(nativeInstances).toHaveLength(1);
    expect(nativeInstances[0].processLocally).toBe(true);
    expect(nativeInstances[0].lang).toBe('zh-HK');
  } finally {
    wrapper.unmount();
    window.SpeechRecognition = originalSpeechRecognition;
    window.__nativeSpeechRecognition = originalNative;
  }
});
