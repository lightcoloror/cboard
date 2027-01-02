/**
 * sensevoice-adapter.js
 * 图语家 (Tuyujia) 专用 Web Speech API 兼容层 (基于云端私有部署 SenseVoiceSmall)
 * 支持普通话/粤语免切混合收听、动态自适应 VAD、防 GC 与静音节点剪枝、即时 interim 反馈
 * 适配中国大陆环境移动端微信 (WeChat)、Safari、Chrome 等全浏览器
 */

const MANUAL_STOP_TAIL_MS = 200;
const MAX_NOISE_FLOOR = 0.06;

function parseSenseVoiceDetectedLang(raw) {
  const match = String(raw || '').match(/<\|(yue|zh|en|ja|ko)\|>/i);
  return match ? match[1].toLowerCase() : '';
}

function normalizeSenseVoiceLangParam(lang) {
  const normalized = String(lang || '')
    .trim()
    .toLowerCase();
  if (
    normalized === 'yue' ||
    normalized === 'yue-hk' ||
    normalized === 'yue-hant-hk' ||
    normalized === 'zh-hk'
  ) {
    return 'yue';
  }
  return 'auto';
}

function resolveSenseVoiceEndpoint(location = window.location, lang = 'auto') {
  const queryLang = normalizeSenseVoiceLangParam(lang);
  return location && location.port === '19029'
    ? `/__sensevoice?lang=${queryLang}`
    : `/api/sensevoice?lang=${queryLang}`;
}

function encodeWAV(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0, off = 44; i < samples.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

function createSenseVoiceRecognitionConstructor(comparison = 'raw') {
  const shareCapture = comparison === 'shared' || comparison === 'raw';
  const media = navigator.mediaDevices;
  let meterStream = null;
  let runtime;
  if (shareCapture && typeof media?.getUserMedia === 'function') {
    const getCapture = media.getUserMedia.bind(media);
    media.getUserMedia = constraints => {
      if (
        window.location.pathname === '/listen-numbers' &&
        constraints?.audio === true &&
        constraints.video === false &&
        meterStream?.active
      ) {
        // The monitor owns the clone; stopping it releases only its tracks.
        return Promise.resolve(meterStream.clone());
      }
      return getCapture(constraints);
    };
  }

  class SenseVoiceRecognition {
    constructor(options = {}) {
      const defaults = {
        echoCancellation: true,
        noiseSuppression: options.weakVoiceSafeMode !== true,
        autoGainControl: true
      };
      this._captureOptions = Object.fromEntries(
        Object.entries(defaults).map(([key, fallback]) => [
          key,
          typeof options[key] === 'boolean' ? options[key] : fallback
        ])
      );
      this._omniEligible = options.omniEligible === true;
      this._shadowOnly = options.vadMode === 'shadow-only';
      this._slowSpeechPause = options.slowSpeechPause === true;
      this._silenceEndpointSeconds =
        Number.isFinite(options.silenceEndpointSeconds) &&
        options.silenceEndpointSeconds >= 0.7 &&
        options.silenceEndpointSeconds <= 3.5
          ? options.silenceEndpointSeconds
          : null;
      this.captureSettings = null;
      this.vadDiagnostics = null;
      this.onrecognitionstatus = null;
      this.lang = 'auto';
      this.continuous = true;
      this.interimResults = true;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this._stream = null;
      this._audioContext = null;
      this._scriptProcessor = null;
      this._source = null;
      this._gainNode = null;
      this._isActive = false;
      this._pendingAudio = new Map();
      this._allResults = [];
      this._abortController = null;
    }

    start() {
      if (this._isActive) return;
      this._isActive = true;
      this._stopping = false;
      this._manualStop = false;
      this._emptyStatus = null;
      this._pendingAudio.clear();
      this._allResults = [];
      this.captureSettings = null;
      this.vadDiagnostics = Object.freeze({
        speechTriggered: false,
        endpointTriggered: false,
        limitReached: false
      });
      const controller = new AbortController();
      this._abortController = controller;
      window.__activeSenseVoiceRecognition?.abort();
      window.__activeSenseVoiceRecognition = this;
      const scope = runtime?.getScope();
      if (!scope || !runtime.outbox.canRecord()) {
        this._fail('storage-full', 'audio_queue_paused');
        return;
      }
      const turn = runtime.coordinator.beginCapture(scope);
      this._turn = turn;
      this._unsubscribe = runtime.outbox.subscribe(event =>
        this._receive(event, turn)
      );

      if (!navigator.mediaDevices?.getUserMedia) {
        this._fail('not-allowed');
        return;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      try {
        if (AudioCtx) {
          this._audioContext = new AudioCtx();
          void this._audioContext.resume().catch(() => {});
        }
      } catch (_) {
        this._audioContext = null;
      }

      turn
        .ready()
        .then(ready => {
          if (!ready || !this._accepts(turn) || this._stopping) return null;
          return navigator.mediaDevices.getUserMedia({
            audio: this._captureOptions
          });
        })
        .then(async stream => {
          if (!stream) return;
          if (
            controller !== this._abortController ||
            this._stopping ||
            !this._accepts(turn)
          ) {
            stream.getTracks().forEach(track => track.stop());
            return;
          }
          this._stream = stream;
          const settings = stream.getAudioTracks?.()[0]?.getSettings?.() || {};
          this.captureSettings = Object.freeze(
            Object.fromEntries(
              Object.keys(this._captureOptions).map(key => [
                key,
                typeof settings[key] === 'boolean' ? settings[key] : 'unknown'
              ])
            )
          );

          const context = this._audioContext || new AudioCtx();
          this._audioContext = context;
          await context.resume();
          if (
            controller !== this._abortController ||
            this._stopping ||
            !this._accepts(turn)
          )
            return;

          const sampleRate = context.sampleRate;
          // Each pending segment is capped at 30 seconds, including pre-VAD audio.
          const maxUploadSamples = (3 * 1024 * 1024 - 44) / 2;
          const pcm = new Float32Array(
            Math.min(Math.floor(sampleRate * 30), maxUploadSamples)
          );
          let length = 0;
          let hasSignal = false;
          let speechDetected = false;
          let inSpeech = false;
          let consecutiveVoicedFrames = 0;
          let speechSamples = 0;
          let silenceSamples = 0;
          let noiseFloor = 0.0025;
          this._noiseFloor = noiseFloor;
          let stopTailSamples = 0;
          this._flushCapture = () => {
            if (length && hasSignal) {
              this._commit(pcm.subarray(0, length), sampleRate, speechDetected);
            } else if (
              this._stopping &&
              !this._allResults.length &&
              !this._pendingAudio.size
            ) {
              this._reportEmpty('no_speech_detected');
            }
            length = 0;
            hasSignal = false;
            speechDetected = false;
          };
          this._beginStopTail = () => {
            stopTailSamples = Math.ceil(sampleRate * MANUAL_STOP_TAIL_MS / 1000);
            this._stopTailTimer = setTimeout(() => this._finishManualStop(), MANUAL_STOP_TAIL_MS + 100);
          };

          this._source = context.createMediaStreamSource(stream);
          this._scriptProcessor = context.createScriptProcessor(4096, 1, 1);
          this._gainNode = context.createGain();
          this._gainNode.gain.value = 0.00001;
          this._source.connect(this._scriptProcessor);
          this._scriptProcessor.connect(this._gainNode);
          this._gainNode.connect(context.destination);

          this._scriptProcessor.onaudioprocess = event => {
            event.outputBuffer.getChannelData(0).fill(0);
            if (
              controller !== this._abortController ||
              (this._stopping && !stopTailSamples) ||
              !this._accepts(turn)
            )
              return;
            const chunk = event.inputBuffer.getChannelData(0);
            let sum = 0;
            const remaining = Math.min(chunk.length, pcm.length - length);
            for (let i = 0; i < remaining; i++) {
              const sample = Number.isFinite(chunk[i]) ? chunk[i] : 0;
              pcm[length++] = sample;
              sum += sample * sample;
              hasSignal ||= sample !== 0;
            }
            if (stopTailSamples) {
              stopTailSamples = Math.max(0, stopTailSamples - remaining);
              if (!stopTailSamples || length === pcm.length) this._finishManualStop();
              return;
            }
            if (!remaining) return;
            const rms = Math.sqrt(sum / remaining);
            if (!inSpeech) {
              noiseFloor = Math.min(
                MAX_NOISE_FLOOR,
                Math.max(0.001, noiseFloor * 0.92 + rms * 0.08)
              );
              this._noiseFloor = noiseFloor;
            }
            const voicedThreshold = Math.max(0.0045, noiseFloor * 2 + 0.002);
            const holdThreshold = Math.max(0.0025, noiseFloor * 1.25);

            consecutiveVoicedFrames =
              rms > voicedThreshold ? consecutiveVoicedFrames + 1 : 0;
            if (!inSpeech && consecutiveVoicedFrames >= 2) {
              inSpeech = true;
              speechDetected = true;
              speechSamples = 0;
              this._recordVad({ speechTriggered: true });
              this._emitInterim('正在收听...');
              if (
                controller !== this._abortController ||
                this._stopping ||
                !this._accepts(turn)
              )
                return;
            }
            if (inSpeech) {
              speechSamples += remaining;
              silenceSamples =
                rms > holdThreshold ? 0 : silenceSamples + remaining;
            }
            if (length === pcm.length) {
              this._recordVad({ limitReached: true });
              this._stopping = true;
              this._manualStop = true;
              this._finishManualStop();
            } else if (
              inSpeech &&
              (silenceSamples >=
                sampleRate *
                  (this._silenceEndpointSeconds !== null
                    ? this._silenceEndpointSeconds
                    : this._slowSpeechPause
                    ? 2.2
                    : this.continuous
                    ? 0.7
                    : 1.35) ||
                (!this._shadowOnly && speechSamples >= sampleRate * 7))
            ) {
              inSpeech = false;
              silenceSamples = 0;
              consecutiveVoicedFrames = 0;
              this._recordVad({ endpointTriggered: true });
              if (!this._shadowOnly) {
                this._emitInterim('正在识别...');
                this._flushCapture?.();
                if (!this.continuous) {
                  this._stopping = true;
                  this._closeCapture();
                  runtime.coordinator.endCapture(turn);
                } else if (speechSamples >= sampleRate * 7) {
                  noiseFloor = Math.min(MAX_NOISE_FLOOR, Math.max(noiseFloor * 1.35, rms * 0.85));
                  this._noiseFloor = noiseFloor;
                }
              }
            }
          };

          if (shareCapture && window.location.pathname === '/listen-numbers')
            meterStream = stream;
          this.onstart?.(new Event('start'));
        })
        .catch(error => {
          if (controller === this._abortController && this._accepts(turn)) {
            this._fail(
              error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture'
            );
          }
        });
    }

    _recordVad(update) {
      this.vadDiagnostics = Object.freeze({
        ...this.vadDiagnostics,
        ...update
      });
    }

    _reportEmpty(status) {
      if (this._emptyStatus !== 'speech_detected_empty_text')
        this._emptyStatus = status;
      this._reportStatus(status);
    }

    _reportStatus(status) {
      this.onrecognitionstatus?.({ status });
    }

    _fail(error, status = 'engine_error') {
      this._reportStatus(status);
      this.onerror?.({ error, status });
      if (error === 'storage-full') {
        if (this._turn) runtime.coordinator.endCapture(this._turn);
        this._finish();
      } else {
        this.abort();
      }
    }

    _emitInterim(text) {
      if (!this._accepts(this._turn) || typeof this.onresult !== 'function')
        return;
      const interimItem = [{ transcript: text }];
      interimItem.isFinal = false;
      const interimList = [...this._allResults, interimItem];
      this.onresult({
        resultIndex: this._allResults.length,
        results: interimList
      });
    }

    _accepts(turn) {
      return (
        this._isActive &&
        turn &&
        turn === this._turn &&
        runtime.getScope() === turn.accountScope &&
        runtime.coordinator.accepts(turn)
      );
    }

    _commit(samples, sampleRate, speechDetected) {
      const turn = this._turn;
      if (!this._accepts(turn)) return;
      const audioId = runtime.makeId();
      const directRecognition = runtime.directRecognition(turn.accountScope);
      this._pendingAudio.set(audioId, null);
      runtime.outbox
        .enqueue(encodeWAV(samples, sampleRate), {
          audioId,
          accountScope: turn.accountScope,
          draftId: turn.turnId,
          draftGeneration: turn.generation,
          recognitionLanguage: this.lang || 'auto',
          directRecognition,
          ...(this._omniEligible && !directRecognition && { omniEligible: true }),
          commitHeaders: directRecognition
            ? undefined
            : runtime.commitHeaders?.(audioId),
          speechDetected
        })
        .catch(error => {
          if (!this._accepts(turn)) return;
          if (error.name === 'QuotaExceededError') {
            this._fail('storage-full', 'audio_queue_paused');
            return;
          }
          this._fail('audio-capture');
        });
    }

    _receive(event, turn) {
      if (
        !this._accepts(turn) ||
        event.accountScope !== turn.accountScope ||
        event.draftId !== turn.turnId ||
        event.draftGeneration !== turn.generation ||
        !this._pendingAudio.has(event.audioId)
      )
        return;
      if (event.status === 'STAGING' && navigator.onLine === false) {
        this._reportStatus('audio_queued');
        this._emitInterim('录音已保存，等待联网识别');
      }
      if (event.status === 'RETRY_WAIT' || event.status === 'QUOTA_PAUSED') {
        const paused = event.status === 'QUOTA_PAUSED';
        this._reportStatus(paused ? 'audio_queue_paused' : 'audio_queued');
        this._emitInterim(
          paused ? '存储空间不足，请释放空间后重试' : '录音已保存，等待重新识别'
        );
        return;
      }
      if (event.status === 'BLOCKED') {
        this._pendingAudio.delete(event.audioId);
        this._closeCapture();
        runtime.coordinator.endCapture(turn);
        this._reportStatus('engine_error');
        this.onerror?.({ error: 'network', status: 'engine_error' });
        this._finish();
        return;
      }
      if (event.status !== 'RESULT_READY') return;
      this._pendingAudio.set(event.audioId, event);
      // A later clip can finish while the first clip is waiting on a retry.
      // Keep the Web Speech result order equal to capture order.
      for (const [audioId, result] of this._pendingAudio) {
        if (!result || !this._accepts(turn)) return;
        this._pendingAudio.delete(audioId);
        this._publishResult(result, turn);
      }
    }

    _publishResult(event, turn) {
      if (event.resultPayload.revoked) {
        if (this._stopping && !this._pendingAudio.size) this._finish();
        return;
      }
      const acknowledge = () => runtime.acknowledgeResult(event);
      const text = event.resultPayload.text.trim();
      if (text) {
        const { raw, detectedLang, detected_lang, language, lang } = event.resultPayload;
        const detected = parseSenseVoiceDetectedLang(raw) ||
          String(detectedLang || detected_lang || language || lang || '').trim().toLowerCase();
        const item = [detected ? { transcript: text, detectedLang: detected } : { transcript: text }];
        if (detected) item.detectedLang = detected;
        if (Array.isArray(event.resultPayload.concepts)) item.concepts = event.resultPayload.concepts;
        item.isFinal = true;
        this._allResults.push(item);
        this._reportStatus('candidate_needs_confirmation');
        if (!this._accepts(turn)) return;
        this.onresult?.({
          resultIndex: this._allResults.length - 1,
          ...(detected ? { detectedLang: detected } : {}),
          results: [...this._allResults],
          acknowledge,
          status: 'candidate_needs_confirmation'
        });
      } else {
        this._reportEmpty(
          event.speechDetected
            ? 'speech_detected_empty_text'
            : 'no_speech_detected'
        );
        if (this.onrecognitionstatus) acknowledge();
      }
      if (!this._accepts(turn)) return;
      if (!this.continuous && !this._manualStop) {
        this._stopping = true;
        this._closeCapture();
        runtime.coordinator.endCapture(turn);
        this._finish(true);
      } else if (this._stopping && !this._pendingAudio.size) {
        this._finish(true);
      }
    }

    stop() {
      if (!this._isActive || this._stopping) return;
      this._stopping = true;
      this._manualStop = true;
      if (!this.continuous && this._beginStopTail) {
        this._beginStopTail();
        return;
      }
      this._finishManualStop();
    }

    _finishManualStop() {
      if (!this._isActive) return;
      clearTimeout(this._stopTailTimer);
      if (this._flushCapture) this._flushCapture();
      else this._reportEmpty('no_speech_detected');
      this._closeCapture();
      runtime.coordinator.endCapture(this._turn);
      if (!this._pendingAudio.size) this._finish(true);
    }

    abort() {
      if (!this._isActive) return;
      this._abortController.abort();
      if (this._turn) runtime.coordinator.abort(this._turn);
      this._finish();
    }

    _finish(reportEmpty = false) {
      if (!this._isActive) return;
      const status =
        reportEmpty && !this._allResults.length ? this._emptyStatus : null;
      this._isActive = false;
      this._abortController = null;
      this._pendingAudio.clear();
      this._unsubscribe?.();
      this._unsubscribe = null;
      this._turn = null;
      this._allResults = [];
      this._manualStop = false;
      if (window.__activeSenseVoiceRecognition === this)
        window.__activeSenseVoiceRecognition = null;
      this._closeCapture();
      if (status) {
        this.onerror?.({
          error:
            status === 'no_speech_detected'
              ? 'no-speech'
              : 'speech-detected-empty-text',
          status
        });
      }
      this.onend?.(new Event('end'));
    }

    _closeCapture() {
      clearTimeout(this._stopTailTimer);
      this._beginStopTail = null;
      this._flushCapture = null;
      if (meterStream === this._stream) meterStream = null;
      if (this._stream) {
        this._stream.getTracks().forEach(t => t.stop());
        this._stream = null;
      }
      if (this._scriptProcessor) {
        this._scriptProcessor.onaudioprocess = null;
        this._scriptProcessor.disconnect();
        this._scriptProcessor = null;
      }
      if (this._gainNode) {
        this._gainNode.disconnect();
        this._gainNode = null;
      }
      if (this._source) {
        this._source.disconnect();
        this._source = null;
      }
      if (this._audioContext && this._audioContext.state !== 'closed') {
        void this._audioContext.close().catch(() => {});
        this._audioContext = null;
      }
    }
  }

  SenseVoiceRecognition.__isSenseVoice = true;
  SenseVoiceRecognition.resolveEndpoint = resolveSenseVoiceEndpoint;
  SenseVoiceRecognition.configureOutbox = dependencies => {
    runtime = dependencies;
  };
  SenseVoiceRecognition.onPendingAudioResults = listener =>
    runtime?.outbox.subscribePendingResults(listener);
  SenseVoiceRecognition.acknowledgeAudioResult = result => runtime?.acknowledgeResult(result);
  SenseVoiceRecognition.abandonAudioResult = result => runtime?.outbox.abandon(result.audioId, result.accountScope);
  SenseVoiceRecognition.retryOutbox = () => runtime?.outbox.retry();
  SenseVoiceRecognition.onOutboxRecovery = listener =>
    runtime?.outbox.subscribeRecovery(listener);
  SenseVoiceRecognition.pressToRecord = () => runtime?.coordinator.press();
  return SenseVoiceRecognition;
}

if (typeof window !== 'undefined') {
  // 确保旧版机械音音频缓存被自动清除，强制拉取最新的自然双语问价提示音
  if ('caches' in window) {
    try {
      caches
        .keys()
        .then(names => {
          names.forEach(name => {
            caches.open(name).then(cache => {
              cache.delete('/audio/ask-price.wav');
              cache.delete('audio/ask-price.wav');
            });
          });
        })
        .catch(() => {});
    } catch (e) {}
  }

  // 保留浏览器原生 SpeechRecognition 引用，避免遮蔽端侧 processLocally 能力
  const existingNative =
    window.__nativeSpeechRecognition ||
    (window.SpeechRecognition && !window.SpeechRecognition.__isSenseVoice
      ? window.SpeechRecognition
      : null) ||
    (window.webkitSpeechRecognition &&
    !window.webkitSpeechRecognition.__isSenseVoice
      ? window.webkitSpeechRecognition
      : null);
  if (existingNative) {
    window.__nativeSpeechRecognition = existingNative;
  }

  // 挂载 SenseVoice 作为统一语音识别实现
  const Cls = createSenseVoiceRecognitionConstructor('raw');
  window.SpeechRecognition = Cls;
  window.webkitSpeechRecognition = Cls;
  console.log(
    '[SenseVoice] 已挂载 SenseVoice Web Speech 适配器 (普通话 / 粤语 双语免切自动识别)'
  );
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createSenseVoiceRecognitionConstructor,
    normalizeSenseVoiceLangParam,
    parseSenseVoiceDetectedLang,
    resolveSenseVoiceEndpoint,
    MAX_NOISE_FLOOR
  };
}
