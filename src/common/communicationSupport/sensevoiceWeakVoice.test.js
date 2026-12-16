import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { Blob } from 'buffer';
import { createAudioOutbox, createMemoryAudioOutboxStore } from './audioOutbox';
import { createTurnInterruptCoordinator } from './turnInterruptCoordinator';

const source = fs.readFileSync(
  path.resolve(__dirname, '../../../public/sensevoice-adapter.js'),
  'utf8'
);

function fixture(options = {}, response = { text: '候选句' }, recognize) {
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
  const store = createMemoryAudioOutboxStore();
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
    coordinator,
    getScope,
    makeId,
    directRecognition: () => true
  });

  const recognition = new window.SpeechRecognition(options);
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
  f.recognition.onresult = results;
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
    resultPayload: { text: '旧回合迟到文字' }
  });
  expect(rows.find(row => row.kind === 'control')).toMatchObject({
    status: 'DONE'
  });
});
