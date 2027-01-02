import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { Blob } from 'buffer';
import { createAudioOutbox, createMemoryAudioOutboxStore, createOutboxHttpRequest } from './audioOutbox';
import { createTurnInterruptCoordinator } from './turnInterruptCoordinator';

const source = fs.readFileSync(
  path.resolve(__dirname, '../../../public/sensevoice-adapter.js'),
  'utf8'
);

function fixture(options = {}, response = { text: '候选句' }, recognize, store = createMemoryAudioOutboxStore()) {
  const track = {
    stop: jest.fn(),
    getSettings: () => ({
      noiseSuppression: true,
      autoGainControl: false,
      echoCancellation: false,
      deviceId: 'private-device-id',
      groupId: 'private-group-id'
    })
  };
  const getUserMedia = jest.fn(async () => ({
    getTracks: () => [track],
    getAudioTracks: () => [track]
  }));
  const makeNode = () => ({ connect() {}, disconnect() {} });
  const processor = makeNode();
  const context = {
    sampleRate: 8000,
    resume: async () => {},
    close: async () => {},
    createGain: () => ({ ...makeNode(), gain: {} }),
    createMediaStreamSource: makeNode,
    createScriptProcessor: () => processor
  };
  const upload = jest.fn(
    recognize || (async () => ({ ok: true, json: async () => response }))
  );
  const location = { pathname: '/test', port: '19029' };
  const window = {
    location,
    AudioContext: function AudioContext() {
      return context;
    }
  };
  vm.runInNewContext(source, {
    window,
    location,
    navigator: { mediaDevices: { getUserMedia } },
    Blob,
    AbortController,
    Event,
    fetch: upload,
    setTimeout,
    clearTimeout,
    console: { log() {} }
  });
  let id = 0;
  const makeId = () => `fixture-${++id}`;
  const getScope = () => 'fixture';
  const outbox = createAudioOutbox({
    store,
    getScope,
    makeId,
    hash: async () => 'fixture-hash',
    transport: {
      async recognizeDirect(row) {
        const result = await upload('/__sensevoice?lang=auto', {
          body: row.blob
        });
        return result.json();
      },
      async revoke(operation) {
        return { revoked: true, opId: operation.opId };
      }
    }
  });
  const coordinator = createTurnInterruptCoordinator({ tailMs: 0, makeId });
  coordinator.configure({
    enqueueRevocation: operation => outbox.enqueueRevocation(operation)
  });
  window.SpeechRecognition.configureOutbox({
    outbox,
    acknowledgeResult: ({ audioId, accountScope }) => outbox.acknowledge(audioId, accountScope),
    coordinator,
    getScope,
    makeId,
    directRecognition: () => true
  });

  const recognition = new window.SpeechRecognition(options);
  if (options.singleShot) recognition.continuous = false;
  const started = new Promise(resolve => {
    recognition.onstart = resolve;
  });
  const ended = new Promise(resolve => {
    recognition.onend = resolve;
  });
  const statuses = [];
  recognition.onrecognitionstatus = ({ status }) => statuses.push(status);
  recognition.start();
  return {
    recognition,
    endpoint: window.SpeechRecognition.resolveEndpoint,
    started,
    ended,
    statuses,
    getUserMedia,
    upload,
    track,
    outbox,
    store,
    frame(value, length = 128) {
      processor.onaudioprocess({
        inputBuffer: {
          getChannelData: () => new Float32Array(length).fill(value)
        },
        outputBuffer: { getChannelData: () => new Float32Array(length) }
      });
    }
  };
}

async function readWav(f) {
  const blob = f.upload.mock.calls[0][1].body;
  const data = new DataView(await blob.arrayBuffer());
  expect(blob.type).toBe('audio/wav');
  expect(data.getUint32(24, true)).toBe(8000);
  expect(data.getUint32(40, true)).toBe(data.byteLength - 44);
  return data;
}

test('manual stop submits the complete weak segment below the VAD threshold', async () => {
  const f = fixture({ vadMode: 'shadow-only' });
  const results = jest.fn();
  f.recognition.onresult = event => {
    results(event);
    event.acknowledge();
  };
  await f.started;
  f.frame(0, 50);
  f.frame(0.001, 128);
  f.frame(-0.001, 97);
  expect(f.upload).not.toHaveBeenCalled();
  expect(f.recognition.vadDiagnostics.speechTriggered).toBe(false);
  f.recognition.stop();
  await f.ended;
  expect(f.track.stop).toHaveBeenCalledTimes(1);
  const data = await readWav(f);
  expect(data.byteLength).toBe(44 + 275 * 2);
  expect(data.getInt16(44, true)).toBe(0);
  expect(data.getInt16(44 + 50 * 2, true)).toBe(32);
  expect(data.getInt16(data.byteLength - 2, true)).toBe(-32);
  expect(f.statuses).toEqual(['candidate_needs_confirmation']);
  expect(results.mock.calls[0][0].results[0][0].transcript).toBe('候选句');
  await f.outbox.wake();
  expect((await f.store.list('fixture'))[0]).toMatchObject({ status: 'DONE', blob: undefined });
});

test('capture options are forwarded and actual settings contain only approved enum/boolean values', async () => {
  const f = fixture({
    weakVoiceSafeMode: true,
    echoCancellation: false,
    autoGainControl: false
  });
  await f.started;
  expect(f.getUserMedia).toHaveBeenCalledWith({
    audio: {
      noiseSuppression: false,
      echoCancellation: false,
      autoGainControl: false
    }
  });
  expect(f.recognition.captureSettings).toEqual({
    noiseSuppression: true,
    echoCancellation: false,
    autoGainControl: false
  });
  f.recognition.abort();
});

test('shadow endpoints leave the recorded waveform intact and report detected speech with empty text', async () => {
  const f = fixture({ vadMode: 'shadow-only' }, { text: '  ' });
  await f.started;
  f.frame(0.05);
  f.frame(0.05);
  f.frame(0, 5600);
  f.frame(0.001);
  expect(f.recognition.vadDiagnostics.endpointTriggered).toBe(true);
  expect(f.upload).not.toHaveBeenCalled();
  f.recognition.stop();
  await f.ended;
  expect((await readWav(f)).getUint32(40, true)).toBe((128 * 3 + 5600) * 2);
  expect(f.statuses).toEqual(['speech_detected_empty_text']);
});

test('silence and malformed engine responses have distinct terminal statuses', async () => {
  const silent = fixture();
  await silent.started;
  silent.frame(0);
  silent.recognition.stop();
  await silent.ended;
  expect(silent.upload).not.toHaveBeenCalled();
  expect(silent.statuses).toEqual(['no_speech_detected']);

  const failure = fixture({}, {});
  await failure.started;
  failure.frame(0.001);
  failure.recognition.stop();
  await failure.ended;
  expect(failure.statuses).toEqual(['engine_error']);
});

test('oversized capture is sealed at exactly thirty seconds', async () => {
  const f = fixture({ vadMode: 'shadow-only' });
  await f.started;
  for (let i = 0; i < 59; i++) f.frame(0.001, 4096);
  f.recognition.stop();
  await f.ended;
  expect(f.upload).toHaveBeenCalledTimes(1);
  expect((await readWav(f)).getUint32(40, true)).toBe(30 * 8000 * 2);
  expect(f.recognition.vadDiagnostics.limitReached).toBe(true);
});

test('lead-in does not trigger the automatic voiced-duration limit', async () => {
  const f = fixture();
  await f.started;
  for (let i = 0; i < 15; i++) f.frame(0, 4096);
  f.frame(0.05, 4096);
  f.frame(0.05, 4096);
  expect(f.recognition.vadDiagnostics.speechTriggered).toBe(true);
  expect(f.upload).not.toHaveBeenCalled();
  f.recognition.stop();
  await f.ended;
  expect((await readWav(f)).getUint32(40, true)).toBe(17 * 4096 * 2);
});

test('cancelling a live capture discards pending audio without uploading', async () => {
  const f = fixture({ vadMode: 'shadow-only' });
  await f.started;
  f.frame(0.001);
  f.recognition.abort();
  await f.ended;
  expect(f.upload).not.toHaveBeenCalled();
  expect(f.statuses).toEqual([]);
  expect(f.track.stop).toHaveBeenCalledTimes(1);
});

test('interrupting an already sealed recording keeps its outbox job and discards its late callback', async () => {
  let markUploading;
  let release;
  const uploading = new Promise(resolve => {
    markUploading = resolve;
  });
  const response = new Promise(resolve => {
    release = resolve;
  });
  const f = fixture({ vadMode: 'shadow-only' }, null, () => {
    markUploading();
    return response;
  });
  const onResult = jest.fn();
  f.recognition.onresult = onResult;
  await f.started;
  f.frame(0.001);
  f.recognition.stop();
  await uploading;
  f.recognition.abort();
  await f.ended;
  release({ ok: true, json: async () => ({ text: '旧回合迟到文字' }) });
  await f.outbox.wake();
  expect(onResult).not.toHaveBeenCalled();
  const rows = await f.store.list('fixture');
  expect(rows.find(row => row.kind === 'audio')).toMatchObject({
    status: 'DONE',
    resultPayload: { revoked: true }
  });
  expect(rows.find(row => row.kind === 'control')).toMatchObject({
    status: 'DONE'
  });
});

test('manual single-shot stop preserves the tail and publishes language once', async () => {
  const f = fixture({ singleShot: true }, { text: '我要上廁所', raw: '<|yue|><|NEUTRAL|>' });
  expect(f.endpoint({ port: '' })).toBe('/api/sensevoice?lang=auto');
  expect(f.endpoint({ port: '19029' })).toBe('/__sensevoice?lang=auto');
  const results = jest.fn();
  f.recognition.onresult = event => {
    if (event.results.at(-1)?.isFinal) results(event);
  };
  await f.started;
  f.frame(0.2, 2048);
  f.frame(0.2, 2048);
  for (let index = 0; index < 3; index++) f.frame(0, 2048);
  expect(f.upload).not.toHaveBeenCalled();
  f.recognition.stop();
  f.recognition.stop();
  expect(f.upload).not.toHaveBeenCalled();
  f.frame(0.15, 2048);
  await f.ended;
  expect(await readWav(f)).toMatchObject({ byteLength: 44 + 6 * 2048 * 2 });
  expect(results).toHaveBeenCalledTimes(1);
  const [event] = results.mock.calls[0];
  expect(event.detectedLang).toBe('yue');
  expect(event.results[0][0]).toMatchObject({ transcript: '我要上廁所', detectedLang: 'yue' });
  expect(f.track.stop).toHaveBeenCalled();

  const aborted = fixture({ singleShot: true });
  await aborted.started;
  aborted.frame(0.2);
  aborted.recognition.stop();
  aborted.recognition.abort();
  await aborted.ended;
  expect(aborted.upload).not.toHaveBeenCalled();
});

test('loud sustained noise recalibrates capture and hung HTTP requests time out', async () => {
  const f = fixture();
  await f.started;
  for (let index = 0; index < 30; index++) f.frame(0.03, 2048);
  expect(f.recognition._noiseFloor).toBeGreaterThan(0.008);
  f.recognition.abort();
  await f.ended;

  const fetch = jest.fn((_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
  }));
  const request = createOutboxHttpRequest({ getIdentity: () => ({ scope: 'fixture' }), fetch, timeoutMs: 30 });
  await expect(request('/api/sensevoice?lang=auto', {}, 'fixture')).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('quota failure ends recording without revoking the queued WAV', async () => {
  const store = createMemoryAudioOutboxStore();
  const update = store.update;
  store.update = async () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
  const f = fixture({}, { text: '待认领' }, undefined, store);
  const onError = jest.fn();
  f.recognition.onerror = onError;
  await f.started;
  f.frame(0.001);
  f.recognition.stop();
  await f.ended;
  expect(onError).toHaveBeenCalledWith({ error: 'storage-full', status: 'audio_queue_paused' });
  expect(f.track.stop).toHaveBeenCalledTimes(1);
  expect(f.recognition._isActive).toBe(false);
  store.update = update;
  await f.outbox.retry();
  expect((await store.list('fixture'))[0]).toMatchObject({ status: 'RESULT_READY', resultPayload: { text: '待认领' } });
});

test('resolves Cantonese endpoints (?lang=yue), preserves native __nativeSpeechRecognition, and enqueues recognitionLanguage', async () => {
  const nativeSpeechCtor = function NativeSpeechRecognition() {};
  const location = { pathname: '/test', port: '19029' };
  const win = { location, SpeechRecognition: nativeSpeechCtor };
  vm.runInNewContext(source, {
    window: win,
    location,
    navigator: { mediaDevices: {} },
    Blob,
    AbortController,
    Event,
    setTimeout,
    clearTimeout,
    console: { log() {} }
  });
  expect(win.__nativeSpeechRecognition).toBe(nativeSpeechCtor);
  expect(win.SpeechRecognition.__isSenseVoice).toBe(true);
  expect(win.SpeechRecognition.resolveEndpoint({ port: '' }, 'yue-HK')).toBe('/api/sensevoice?lang=yue');
  expect(win.SpeechRecognition.resolveEndpoint({ port: '' }, 'zh-HK')).toBe('/api/sensevoice?lang=yue');
  expect(win.SpeechRecognition.resolveEndpoint({ port: '19029' }, 'yue-HK')).toBe('/__sensevoice?lang=yue');
  expect(win.SpeechRecognition.resolveEndpoint({ port: '' }, 'zh-CN')).toBe('/api/sensevoice?lang=auto');

  const f = fixture({ vadMode: 'shadow-only' });
  f.recognition.lang = 'yue-HK';
  await f.started;
  f.frame(0.05);
  f.recognition.stop();
  await f.ended;
  const rows = await f.store.list('fixture');
  expect(rows[0]).toMatchObject({ recognitionLanguage: 'yue-HK' });
});
