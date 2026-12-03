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
  test('finishes a manually stopped SenseVoice utterance but discards a closed one', () => {
    const instances = [];
    class FakeSenseVoice {
      static __isSenseVoice = true;
      constructor() {
        this.stop = jest.fn();
        this.abort = jest.fn();
        instances.push(this);
      }
      start() {
        this.onstart();
      }
    }
    const original = window.SpeechRecognition;
    window.SpeechRecognition = FakeSenseVoice;
    let speech;
    const heard = jest.fn();
    const wrapper = mount(
      <SpeechHarness
        onChange={value => {
          speech = value;
        }}
      />
    );
    const finalEvent = {
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: '旧结果' } }]
    };
    try {
      act(() => speech.startListening(heard));
      act(() => speech.stopListening());
      expect(instances[0].stop).toHaveBeenCalledTimes(1);
      act(() => instances[0].onresult(finalEvent));
      expect(heard).toHaveBeenCalledWith('旧结果');

      heard.mockClear();
      act(() => speech.startListening(heard));
      act(() => speech.cancelListening());
      expect(instances[1].abort).toHaveBeenCalledTimes(1);
      expect(speech.isListening).toBe(false);
      act(() => instances[1].onresult(finalEvent));
      expect(heard).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = original;
    }
  });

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

  test('sensevoice-adapter routes all requests to lang=auto, parses detectedLang, buffers ~200ms tail on stop(), and aborts on second stop()', async () => {
    const originalSpeechRecognition = window.SpeechRecognition;
    const originalWebkitSpeechRecognition = window.webkitSpeechRecognition;
    const hadMediaDevices = Object.prototype.hasOwnProperty.call(
      navigator,
      'mediaDevices'
    );
    const originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices'
    );
    const originalGetUserMedia =
      navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    const originalAudioContext = window.AudioContext;
    const originalFetch = global.fetch;

    let audioProcessor = null;
    const trackStop = jest.fn();
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        text: '我要上廁所',
        raw: '<|yue|><|NEUTRAL|><|Speech|><|withitn|>我要上廁所'
      })
    });
    const fakeGetUserMedia = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: trackStop }]
    });

    try {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = fakeGetUserMedia;
      } else {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          writable: true,
          value: { getUserMedia: fakeGetUserMedia }
        });
      }
      window.AudioContext = class FakeAudioContext {
        constructor() {
          this.sampleRate = 16000;
          this.state = 'running';
          this.destination = {};
        }
        resume() {
          return Promise.resolve();
        }
        close() {
          this.state = 'closed';
          return Promise.resolve();
        }
        createMediaStreamSource() {
          return { connect: jest.fn(), disconnect: jest.fn() };
        }
        createScriptProcessor() {
          audioProcessor = {
            connect: jest.fn(),
            disconnect: jest.fn(),
            onaudioprocess: null
          };
          return audioProcessor;
        }
        createGain() {
          return {
            gain: { value: 0 },
            connect: jest.fn(),
            disconnect: jest.fn()
          };
        }
      };
      global.fetch = fetchMock;

      const adapter = require('../../../public/sensevoice-adapter.js');
      expect(adapter.resolveSenseVoiceEndpoint('yue-HK', { port: '' })).toBe(
        '/api/sensevoice?lang=auto'
      );
      expect(
        adapter.resolveSenseVoiceEndpoint('yue-HK', { port: '19029' })
      ).toBe('/__sensevoice?lang=auto');
      expect(adapter.resolveSenseVoiceEndpoint('zh-CN', { port: '' })).toBe(
        '/api/sensevoice?lang=auto'
      );
      expect(adapter.resolveSenseVoiceEndpoint('auto', { port: '' })).toBe(
        '/api/sensevoice?lang=auto'
      );
      expect(
        adapter.parseSenseVoiceDetectedLang(
          '<|yue|><|NEUTRAL|><|Speech|><|withitn|>我唔舒服'
        )
      ).toBe('yue');
      expect(
        adapter.parseSenseVoiceDetectedLang(
          '<|zh|><|EMO_UNKNOWN|><|Speech|><|withitn|>我想喝水'
        )
      ).toBe('zh');

      const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
      const rec = new Cls();
      rec.continuous = false;
      rec.lang = 'yue-HK';
      const results = [];
      let ended = false;
      rec.onresult = event => {
        const last = event.results[event.results.length - 1];
        if (last && last.isFinal) {
          results.push({
            transcript: last[0].transcript,
            eventLang: event.detectedLang,
            itemLang: last.detectedLang
          });
        }
      };
      rec.onend = () => {
        ended = true;
      };

      rec.start();
      await Promise.resolve();
      await Promise.resolve();

      const feedFrame = amplitude => {
        const input = new Float32Array(4096).fill(amplitude);
        const output = new Float32Array(4096);
        audioProcessor.onaudioprocess({
          inputBuffer: { getChannelData: () => input },
          outputBuffer: { getChannelData: () => output }
        });
      };

      // Feed ~0.51s of speech (2 frames = 8192 samples at 16kHz), then ~0.77s silence (3 frames).
      // Under old 0.70s limit this would cut prematurely; under 1.35s single-shot limit it must NOT submit yet.
      feedFrame(0.2);
      feedFrame(0.2);
      feedFrame(0.0);
      feedFrame(0.0);
      feedFrame(0.0);
      expect(fetchMock).not.toHaveBeenCalled();

      // First stop() enters ~200ms tail collection rather than clipping immediately.
      rec.stop();
      expect(fetchMock).not.toHaveBeenCalled();

      // Feeding one trailing frame (4096 samples = 256ms >= 200ms at 16kHz) flushes buffered speech + tail.
      feedFrame(0.15);
      await new Promise(resolve => setTimeout(resolve, 20));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock.mock.calls[0][0]).toBe('/api/sensevoice?lang=auto');
      // Triggers on frame 1 (256ms >= 130ms) with empty preRoll: 6 frames (24576 samples) => 44 + 49152 bytes
      expect(fetchMock.mock.calls[0][1].body.size).toBe(44 + 24576 * 2);
      expect(results).toEqual([
        { transcript: '我要上廁所', eventLang: 'yue', itemLang: 'yue' }
      ]);
      expect(ended).toBe(true);
      expect(trackStop).toHaveBeenCalled();

      // Second stop() during the ~200ms tail window must abort immediately without uploading.
      fetchMock.mockClear();
      const rec2 = new Cls();
      rec2.continuous = false;
      let ended2 = false;
      rec2.onend = () => {
        ended2 = true;
      };
      rec2.start();
      await Promise.resolve();
      await Promise.resolve();
      feedFrame(0.2);
      feedFrame(0.2);
      rec2.stop();
      expect(fetchMock).not.toHaveBeenCalled();
      rec2.stop();
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(ended2).toBe(true);
    } finally {
      window.SpeechRecognition = originalSpeechRecognition;
      window.webkitSpeechRecognition = originalWebkitSpeechRecognition;
      if (hadMediaDevices && originalMediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          originalMediaDevicesDescriptor
        );
      } else if (navigator.mediaDevices && originalGetUserMedia) {
        navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      } else {
        delete navigator.mediaDevices;
      }
      window.AudioContext = originalAudioContext;
      global.fetch = originalFetch;
    }
  });

  test('sensevoice-adapter recalibrates loud wet-market noiseFloor above 0.008 and aborts hung fetches on timeout', async () => {
    const originalSpeechRecognition = window.SpeechRecognition;
    const originalWebkitSpeechRecognition = window.webkitSpeechRecognition;
    const hadMediaDevices = Object.prototype.hasOwnProperty.call(
      navigator,
      'mediaDevices'
    );
    const originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices'
    );
    const originalGetUserMedia =
      navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    const originalAudioContext = window.AudioContext;
    const originalFetch = global.fetch;

    let audioProcessor = null;
    const fakeGetUserMedia = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: jest.fn() }]
    });
    const fetchMock = jest.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener(
            'abort',
            () => {
              const err = new Error('The operation was aborted.');
              err.name = 'AbortError';
              reject(err);
            },
            { once: true }
          );
        })
    );

    try {
      if (navigator.mediaDevices) {
        navigator.mediaDevices.getUserMedia = fakeGetUserMedia;
      } else {
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          writable: true,
          value: { getUserMedia: fakeGetUserMedia }
        });
      }
      window.AudioContext = class FakeAudioContext {
        constructor() {
          this.sampleRate = 16000;
          this.state = 'running';
          this.destination = {};
        }
        resume() {
          return Promise.resolve();
        }
        close() {
          this.state = 'closed';
          return Promise.resolve();
        }
        createMediaStreamSource() {
          return { connect: jest.fn(), disconnect: jest.fn() };
        }
        createScriptProcessor() {
          audioProcessor = {
            connect: jest.fn(),
            disconnect: jest.fn(),
            onaudioprocess: null
          };
          return audioProcessor;
        }
        createGain() {
          return {
            gain: { value: 0 },
            connect: jest.fn(),
            disconnect: jest.fn()
          };
        }
      };
      global.fetch = fetchMock;

      const adapter = require('../../../public/sensevoice-adapter.js');
      const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
      const rec = new Cls();
      rec.continuous = true;
      rec._fetchTimeoutMs = 30;
      const errors = [];
      let ended = false;
      rec.onerror = err => errors.push(err);
      rec.onend = () => {
        ended = true;
      };

      rec.start();
      await Promise.resolve();
      await Promise.resolve();

      const feedFrame = amplitude => {
        const input = new Float32Array(4096).fill(amplitude);
        const output = new Float32Array(4096);
        audioProcessor.onaudioprocess({
          inputBuffer: { getChannelData: () => input },
          outputBuffer: { getChannelData: () => output }
        });
      };

      for (let i = 0; i < 30; i++) {
        feedFrame(0.03);
      }
      expect(rec._noiseFloor).toBeGreaterThan(0.008);

      await new Promise(resolve => setTimeout(resolve, 60));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(errors).toEqual([]);
      expect(ended).toBe(false);

      for (let burst = 0; burst < 2; burst++) {
        for (let i = 0; i < 4; i++) feedFrame(0.2);
        for (let i = 0; i < 4; i++) feedFrame(0.0);
        await new Promise(resolve => setTimeout(resolve, 60));
      }
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(errors).toEqual([
        { error: 'network', message: 'ASR request timeout' }
      ]);
      expect(ended).toBe(true);
    } finally {
      window.SpeechRecognition = originalSpeechRecognition;
      window.webkitSpeechRecognition = originalWebkitSpeechRecognition;
      if (hadMediaDevices && originalMediaDevicesDescriptor) {
        Object.defineProperty(
          navigator,
          'mediaDevices',
          originalMediaDevicesDescriptor
        );
      } else if (navigator.mediaDevices && originalGetUserMedia) {
        navigator.mediaDevices.getUserMedia = originalGetUserMedia;
      } else {
        delete navigator.mediaDevices;
      }
      window.AudioContext = originalAudioContext;
      global.fetch = originalFetch;
    }
  });

  test('uses SenseVoice onAudioLevel directly without starting a duplicate audio level monitor', () => {
    const instances = [];
    class FakeSenseVoiceWithLevel {
      static __isSenseVoice = true;
      constructor() {
        this.onAudioLevel = null;
        this.stop = jest.fn();
        this.abort = jest.fn();
        instances.push(this);
      }
      start() {
        this.onstart();
      }
    }
    const createAudioLevelMonitor = jest.fn();
    const original = window.SpeechRecognition;
    window.SpeechRecognition = FakeSenseVoiceWithLevel;
    let speech;
    const wrapper = mount(
      <SpeechHarness
        options={{ createAudioLevelMonitor }}
        onChange={value => {
          speech = value;
        }}
      />
    );
    try {
      const onRecoverableEnd = jest.fn(() => true);
      act(() =>
        speech.startListening(jest.fn(), {
          continuous: true,
          onRecoverableEnd
        })
      );
      wrapper.update();
      expect(createAudioLevelMonitor).not.toHaveBeenCalled();

      act(() => instances[0].onAudioLevel(0.72));
      wrapper.update();
      expect(speech.audioLevelAvailable).toBe(true);
      expect(speech.audioLevel).toBe(0.72);

      act(() => speech.stopListening());
      wrapper.update();
      expect(instances[0].stop).toHaveBeenCalledTimes(1);
      expect(speech.isListening).toBe(false);
      expect(speech.audioLevel).toBe(0);
      expect(speech.audioLevelAvailable).toBe(false);

      act(() => instances[0].onend());
      expect(onRecoverableEnd).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      window.SpeechRecognition = original;
    }
  });
});
