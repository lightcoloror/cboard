import React, { useEffect } from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { useBrowserSpeechRecognition } from './browserSpeech';
import { recognizeCommunicationAudio } from './communicationSpeech';

const adapter = require('../../../public/sensevoice-adapter.js');

function createHarness() {
  const state = {
    audioProcessor: null,
    audioContexts: [],
    trackStop: jest.fn(),
    getSettings: jest.fn(() => ({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1
    }))
  };

  class FakeAudioContext {
    constructor(sampleRate = 48000) {
      this.sampleRate = FakeAudioContext.nextSampleRate || sampleRate;
      this.state = 'running';
      this.destination = {};
      this.onstatechange = null;
      this.resume = jest.fn(() => {
        this.state = 'running';
        return Promise.resolve();
      });
      this.close = jest.fn(() => {
        this.state = 'closed';
        return Promise.resolve();
      });
      state.audioContexts.push(this);
    }
    createMediaStreamSource() {
      return { connect: jest.fn(), disconnect: jest.fn() };
    }
    createScriptProcessor() {
      state.audioProcessor = {
        connect: jest.fn(),
        disconnect: jest.fn(),
        onaudioprocess: null
      };
      return state.audioProcessor;
    }
    createGain() {
      return {
        gain: { value: 0 },
        connect: jest.fn(),
        disconnect: jest.fn()
      };
    }
  }
  FakeAudioContext.nextSampleRate = 48000;

  return { state, FakeAudioContext };
}

function feedAudioFrame(processor, amplitudeOrSamples, frameSize = 4096) {
  const input =
    amplitudeOrSamples instanceof Float32Array
      ? amplitudeOrSamples
      : new Float32Array(frameSize).fill(amplitudeOrSamples);
  const output = new Float32Array(input.length);
  processor.onaudioprocess({
    inputBuffer: { getChannelData: () => input },
    outputBuffer: { getChannelData: () => output }
  });
}

async function decodeWavInt16(blob) {
  const buf = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
  const view = new DataView(buf);
  const sampleRate = view.getUint32(24, true);
  const dataLen = view.getUint32(40, true);
  const samples = new Int16Array(dataLen / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(44 + i * 2, true);
  }
  return { sampleRate, samples, byteLength: buf.byteLength };
}

function SpeechHarness({ onChange }) {
  const speech = useBrowserSpeechRecognition('zh-CN');
  useEffect(
    () => {
      onChange(speech);
    },
    [onChange, speech]
  );
  return null;
}

describe('sensevoice-adapter v2.1.2 hardening', () => {
  let originalMediaDevicesDescriptor;
  let hadMediaDevices;
  let originalGetUserMedia;
  let originalAudioContext;
  let originalFetch;
  let originalSpeechRecognition;
  let originalWebkitSpeechRecognition;

  test.each([
    [false, true, false], [false, false, false], [true, true, false], [true, false, false],
    [false, false, true]
  ])(
    'uses Omni first and reuses the audio (continuous %s, success %s, cached client %s)',
    async (continuous, succeeds, cachedClient) => {
      const { FakeAudioContext } = createHarness();
      const asr = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ text: '我想喝水' })
      });
      installBrowserMocks(jest.fn(), FakeAudioContext, asr);
      const recognition = new window.SpeechRecognition();
      recognition.continuous = continuous;
      const recorded = new Blob(['synthetic recording'], { type: 'audio/wav' });
      recognition._isActive = true;
      recognition._uploadQueue.push(recorded);
      recognition.onresult = jest.fn();
      const recognizeOmni = jest.fn(async () => {
        expect(asr).not.toHaveBeenCalled();
        if (!succeeds) throw new Error('synthetic provider failure');
        return { transcript: '我想喝水', concepts: ['喝水'] };
      });
      recognition.recognizeAudio = cachedClient
        ? recognizeOmni
        : (audio, signal, transcribe) =>
            recognizeCommunicationAudio(audio, { signal, transcribe, recognizeOmni });

      await recognition._drain();

      expect(recognizeOmni.mock.calls[0][0]).toBe(recorded);
      if (succeeds) {
        expect(asr).not.toHaveBeenCalled();
        expect(recognition.onresult.mock.calls[0][0].concepts).toEqual([
          '喝水'
        ]);
      } else {
        expect(asr).toHaveBeenCalledTimes(1);
        expect(asr.mock.calls[0][1].body).toBe(recorded);
        expect(recognition.onresult.mock.calls[0][0].concepts).toBeUndefined();
      }
    }
  );

  beforeEach(() => {
    hadMediaDevices = Object.prototype.hasOwnProperty.call(
      navigator,
      'mediaDevices'
    );
    originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(
      navigator,
      'mediaDevices'
    );
    originalGetUserMedia =
      navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    originalAudioContext = window.AudioContext;
    originalFetch = global.fetch;
    originalSpeechRecognition = window.SpeechRecognition;
    originalWebkitSpeechRecognition = window.webkitSpeechRecognition;
  });

  afterEach(() => {
    if (hadMediaDevices && originalMediaDevicesDescriptor) {
      Object.defineProperty(
        navigator,
        'mediaDevices',
        originalMediaDevicesDescriptor
      );
    } else if (navigator.mediaDevices && originalGetUserMedia) {
      navigator.mediaDevices.getUserMedia = originalGetUserMedia;
    } else if (!hadMediaDevices) {
      try {
        delete navigator.mediaDevices;
      } catch (_) {}
    }
    window.AudioContext = originalAudioContext;
    global.fetch = originalFetch;
    window.SpeechRecognition = originalSpeechRecognition;
    window.webkitSpeechRecognition = originalWebkitSpeechRecognition;
  });

  function installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock) {
    if (navigator.mediaDevices) {
      navigator.mediaDevices.getUserMedia = getUserMediaMock;
    } else {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        writable: true,
        value: { getUserMedia: getUserMediaMock }
      });
    }
    window.AudioContext = FakeAudioContext;
    global.fetch = fetchMock;
  }

  test('disables AEC/NS/AGC by default, falls back on OverconstrainedError, and adopts pre-warmed AudioContext', async () => {
    const { state, FakeAudioContext } = createHarness();
    const overErr = new Error('Constraint not satisfied');
    overErr.name = 'OverconstrainedError';
    const getUserMediaMock = jest
      .fn()
      .mockRejectedValueOnce(overErr)
      .mockResolvedValueOnce({
        active: true,
        getTracks: () => [{ stop: state.trackStop }],
        getAudioTracks: () => [{ getSettings: state.getSettings }]
      });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, jest.fn());

    expect(typeof window.__tuyujiaUnlockSenseVoiceAudioContext).toBe(
      'function'
    );
    const unlocked = adapter.unlockSharedAudioContext();
    expect(unlocked).toBe(state.audioContexts[0]);
    expect(unlocked.resume).toHaveBeenCalledTimes(1);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.start();
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(getUserMediaMock).toHaveBeenNthCalledWith(1, {
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1
      }
    });
    expect(getUserMediaMock).toHaveBeenNthCalledWith(2, { audio: true });
    expect(state.getSettings).toHaveBeenCalled();
    expect(state.audioContexts).toHaveLength(1);

    // Unexpected suspend while active triggers auto-resume
    unlocked.state = 'suspended';
    unlocked.onstatechange();
    expect(unlocked.resume.mock.calls.length).toBeGreaterThanOrEqual(3);

    rec.abort();
  });

  test('downsampleTo16k shrinks 48kHz buffers by 3x and softNormalizeSamples boosts weak speech safely', () => {
    const src48k = new Float32Array(48000);
    for (let i = 0; i < src48k.length; i++) {
      src48k[i] = 0.05 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    }
    const down = adapter.downsampleTo16k(src48k, 48000);
    expect(down).toBeInstanceOf(Float32Array);
    expect(down.length).toBe(16000);
    expect(adapter.encodeWAV(down, 16000).size).toBe(44 + 16000 * 2);

    // Pure silence / noise floor <= 0.008 is untouched
    const silence = new Float32Array([0.005, -0.004, 0.007]);
    const outSilence = adapter.softNormalizeSamples(silence);
    expect(Array.from(outSilence)).toEqual(Array.from(silence));

    // Weak speech peak=0.05 gets max +18dB (8.0x) => 0.40 without clipping
    const weak = new Float32Array([0.05, -0.025, 0.01]);
    const outWeak = adapter.softNormalizeSamples(weak);
    expect(outWeak[0]).toBeCloseTo(0.4, 5);
    expect(outWeak[1]).toBeCloseTo(-0.2, 5);

    // Medium speech peak=0.20 gets 3.5x => 0.70 (-3 dBFS)
    const med = new Float32Array([0.2, -0.1]);
    const outMed = adapter.softNormalizeSamples(med);
    expect(outMed[0]).toBeCloseTo(0.7, 5);

    // Loud speech >= 0.7 is untouched
    const loud = new Float32Array([0.85, -0.9]);
    const outLoud = adapter.softNormalizeSamples(loud);
    expect(Array.from(outLoud)).toEqual(Array.from(loud));
  });

  test('drops noiseFloor below 0.010 within 2.0s after 0.15 RMS burst and detects subsequent 0.025 RMS speech', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 48000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: '十五块', raw: '<|zh|>十五块' })
    });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.continuous = true;
    const delivered = [];
    rec.onresult = event => {
      const last = event.results[event.results.length - 1];
      if (last && last.isFinal) delivered.push(last[0].transcript);
    };

    rec.start();
    await Promise.resolve();
    await Promise.resolve();

    // 6s of 0.15 RMS noise at 48kHz (~70 frames of 85.33ms)
    for (let i = 0; i < 70; i++) {
      feedAudioFrame(state.audioProcessor, 0.15);
    }
    expect(rec._noiseFloor).toBeLessThanOrEqual(adapter.MAX_NOISE_FLOOR);

    // Switch to quiet 0.003 RMS for 2.0s (23 frames = 1.96s)
    for (let i = 0; i < 23; i++) {
      feedAudioFrame(state.audioProcessor, 0.003);
    }
    expect(rec._noiseFloor).toBeLessThan(0.01);

    // Let noise-burst uploads finish draining before testing quiet-zone speech
    await new Promise(resolve => setTimeout(resolve, 20));
    fetchMock.mockClear();
    delivered.length = 0;

    // Feed 0.025 RMS mid-distance speech (10 frames = 0.85s) then 0.85s quiet (10 frames)
    for (let i = 0; i < 10; i++) feedAudioFrame(state.audioProcessor, 0.025);
    for (let i = 0; i < 10; i++) feedAudioFrame(state.audioProcessor, 0.003);
    await new Promise(resolve => setTimeout(resolve, 30));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delivered).toContain('十五块');
    rec.abort();
  });

  test('soft-cuts continuous noisy speech at valleys, caps at 5s, and clears preRoll between segments', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 48000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });
    const uploadedBlobs = [];
    const fetchMock = jest.fn((_url, opts) => {
      uploadedBlobs.push(opts.body);
      return Promise.resolve({
        ok: true,
        json: async () => ({ text: '二十块', raw: '<|zh|>二十块' })
      });
    });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.continuous = true;
    rec.start();
    await Promise.resolve();
    await Promise.resolve();

    // Segment 1: 3.07s of +0.22 followed by 3 frames (~256ms >= 220ms) of +0.05 valley -> soft-cut!
    for (let i = 0; i < 36; i++) feedAudioFrame(state.audioProcessor, 0.22);
    for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.05);

    // Segment 2 without valleys: continuous -0.20 (no valley) hits 5s hard cap!
    // Distinctive negative sign (-0.20) verifies cleared preRoll does NOT leak +0.22/+0.05 from segment 1
    for (let i = 0; i < 65; i++) feedAudioFrame(state.audioProcessor, -0.2);
    await new Promise(resolve => setTimeout(resolve, 40));

    expect(uploadedBlobs.length).toBeGreaterThanOrEqual(2);
    const wav1 = await decodeWavInt16(uploadedBlobs[0]);
    const wav2 = await decodeWavInt16(uploadedBlobs[1]);
    expect(wav1.sampleRate).toBe(16000);
    expect(wav1.samples.length / 16000).toBeLessThanOrEqual(5.1);
    expect(wav2.samples.length / 16000).toBeLessThanOrEqual(5.1);
    // First sample of wav2 must NOT contain positive +0.22 from segment 1
    expect(wav2.samples[0]).toBeLessThanOrEqual(0);
    rec.abort();
  });

  test('applies drop-oldest queue backpressure at depth 4 and survives transient fetch failures', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 16000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });

    const pendingResolvers = [];
    let callIdx = 0;
    const fetchMock = jest.fn(() => {
      const idx = callIdx++;
      if (idx === 0) {
        // First request stays inflight until manually resolved
        return new Promise(resolve => pendingResolvers.push(resolve));
      }
      if (idx === 1) {
        // Second request suffers transient 503 (1/3 failures)
        return Promise.resolve({ ok: false, status: 503 });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({ text: `段${idx}`, raw: `<|zh|>段${idx}` })
      });
    });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.continuous = true;
    const errors = [];
    const finals = [];
    rec.onerror = err => errors.push(err);
    rec.onresult = event => {
      const item = event.results[event.resultIndex];
      if (item && item.isFinal) finals.push(item[0].transcript);
    };

    rec.start();
    await Promise.resolve();
    await Promise.resolve();

    // Push 6 segments while request #0 is inflight: queue holds max 4, dropping oldest!
    for (let seg = 0; seg < 6; seg++) {
      for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.25);
      for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.0);
    }
    expect(rec._uploadQueue.length).toBe(adapter.MAX_UPLOAD_QUEUE_DEPTH);
    expect(errors).toEqual([]);

    // Resolve request #0; queue drains #1 (503 transient dropped) and remaining 3 succeed
    pendingResolvers[0]({
      ok: true,
      json: async () => ({ text: '段0', raw: '<|zh|>段0' })
    });
    await new Promise(resolve => setTimeout(resolve, 40));

    expect(errors).toEqual([]);
    expect(finals).toEqual(['段0', '段2', '段3', '段4']);
    rec.abort();
  });

  test('preserves interim listening status when an earlier segment returns empty or final while next speech is active', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 16000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });
    let resolveFirstFetch;
    const fetchMock = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirstFetch = resolve;
          })
      )
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ text: '十二块', raw: '<|zh|>十二块' })
      });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.continuous = true;
    const interimSnapshots = [];
    rec.onresult = event => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (!event.results[i].isFinal)
          interim += event.results[i][0].transcript;
      }
      interimSnapshots.push(interim);
    };

    rec.start();
    await Promise.resolve();
    await Promise.resolve();

    // Segment A completes and starts uploading
    for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.2);
    for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.0);
    expect(interimSnapshots[interimSnapshots.length - 1]).toBe('正在识别...');

    // Segment B starts speaking while Segment A is still uploading
    feedAudioFrame(state.audioProcessor, 0.25);
    expect(interimSnapshots[interimSnapshots.length - 1]).toBe('正在收听...');

    // Segment A resolves with empty text: interim MUST remain '正在收听...'!
    resolveFirstFetch({ ok: true, json: async () => ({ text: '', raw: '' }) });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(interimSnapshots[interimSnapshots.length - 1]).toBe('正在收听...');

    // Segment B finishes and resolves with no more pending uploads: interim clears cleanly
    for (let i = 0; i < 3; i++) feedAudioFrame(state.audioProcessor, 0.0);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(interimSnapshots[interimSnapshots.length - 1]).toBe('');
    rec.abort();
  });

  test('streams onAudioLevel directly and prevents duplicate getUserMedia in useBrowserSpeechRecognition', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 48000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });
    installBrowserMocks(getUserMediaMock, FakeAudioContext, jest.fn());

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    window.SpeechRecognition = Cls;
    let speech;
    const wrapper = mount(
      <SpeechHarness
        onChange={value => {
          speech = value;
        }}
      />
    );

    try {
      await act(async () => {
        speech.startListening(jest.fn(), { continuous: true });
        await Promise.resolve();
        await Promise.resolve();
      });
      wrapper.update();

      // Only 1 getUserMedia call (from SenseVoiceRecognition), NO duplicate { audio: true, video: false } call
      expect(getUserMediaMock).toHaveBeenCalledTimes(1);
      expect(speech.isListening).toBe(true);

      act(() => {
        feedAudioFrame(state.audioProcessor, 0.16);
      });
      wrapper.update();
      expect(speech.audioLevelAvailable).toBe(true);
      expect(speech.audioLevel).toBeGreaterThan(0.5);

      act(() => {
        speech.stopListening();
      });
      wrapper.update();
      expect(speech.isListening).toBe(false);
      expect(speech.audioLevel).toBe(0);
      expect(speech.audioLevelAvailable).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  test('flushes active continuous speech on stop() before ending, while abort() drops immediately', async () => {
    const { state, FakeAudioContext } = createHarness();
    FakeAudioContext.nextSampleRate = 16000;
    const getUserMediaMock = jest.fn().mockResolvedValue({
      active: true,
      getTracks: () => [{ stop: state.trackStop }]
    });
    let resolveUpload;
    const fetchMock = jest.fn(
      () =>
        new Promise(resolve => {
          resolveUpload = resolve;
        })
    );
    installBrowserMocks(getUserMediaMock, FakeAudioContext, fetchMock);

    const Cls = adapter.createSenseVoiceRecognitionConstructor('raw');
    const rec = new Cls();
    rec.continuous = true;
    const finals = [];
    let ended = false;
    rec.onresult = event => {
      const last = event.results[event.results.length - 1];
      if (last && last.isFinal) finals.push(last[0].transcript);
    };
    rec.onend = () => {
      ended = true;
    };

    rec.start();
    await Promise.resolve();
    await Promise.resolve();

    // Speak 3 frames (~0.77s >= minSamples 0.35s) and call stop() before silence timeout
    feedAudioFrame(state.audioProcessor, 0.2);
    feedAudioFrame(state.audioProcessor, 0.2);
    feedAudioFrame(state.audioProcessor, 0.2);
    rec.stop();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(state.trackStop).toHaveBeenCalled();
    expect(ended).toBe(false);

    resolveUpload({
      ok: true,
      json: async () => ({ text: '八块五', raw: '<|zh|>八块五' })
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(finals).toEqual(['八块五']);
    expect(ended).toBe(true);

    // abort() must cancel immediately without waiting for upload
    fetchMock.mockClear();
    const rec2 = new Cls();
    rec2.continuous = true;
    let ended2 = false;
    rec2.onend = () => {
      ended2 = true;
    };
    rec2.start();
    await Promise.resolve();
    await Promise.resolve();
    feedAudioFrame(state.audioProcessor, 0.2);
    feedAudioFrame(state.audioProcessor, 0.2);
    rec2.abort();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(ended2).toBe(true);
  });
});
