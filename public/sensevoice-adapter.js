/**
 * sensevoice-adapter.js
 * 图语家 (Tuyujia) 专用 Web Speech API 兼容层 (基于云端私有部署 SenseVoiceSmall)
 * 支持普通话/粤语免切混合收听、滑动窗口百分位自适应 VAD、16kHz 降采样与限幅软归一化、
 * 连续模式软切分与队列背压、即时 interim 状态同步与音频电平直供
 * 适配中国大陆环境移动端微信 (WeChat)、Safari、Chrome 等全浏览器
 */

const TARGET_SAMPLE_RATE = 16000;
const MANUAL_STOP_TAIL_MS = 200;
const MANUAL_STOP_TAIL_FALLBACK_MS = 300;
const CONTINUOUS_STOP_FLUSH_TIMEOUT_MS = 3500;
const FETCH_TIMEOUT_MS = 12000;
const MAX_NOISE_FLOOR = 0.045;
const MAX_CONTINUOUS_SEGMENT_MS = 5000;
const MAX_SINGLE_SEGMENT_MS = 12000;
const MAX_UPLOAD_QUEUE_DEPTH = 4;
const MAX_CONSECUTIVE_FAILURES = 3;
const SOFT_CUT_MIN_MS = 3000;
const SOFT_CUT_VALLEY_MS = 220;
const SOFT_CUT_PEAK_RATIO = 0.42;
const REENTRY_COOLDOWN_MS = 250;
const AUDIO_LEVEL_INTERVAL_MS = 80;

const DEFAULT_AUDIO_CONSTRAINTS = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 1
};

let sharedUnlockedAudioContext = null;

function getAudioContextConstructor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function unlockSharedAudioContext() {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;
  try {
    if (
      !sharedUnlockedAudioContext ||
      sharedUnlockedAudioContext.state === 'closed'
    ) {
      sharedUnlockedAudioContext = new AudioCtx();
    }
    void sharedUnlockedAudioContext.resume?.().catch?.(() => {});
    return sharedUnlockedAudioContext;
  } catch (_) {
    return null;
  }
}

function releaseSharedAudioContext(context) {
  if (!context || sharedUnlockedAudioContext !== context) return;
  sharedUnlockedAudioContext = null;
  if (context.state !== 'closed') {
    void context.close?.().catch?.(() => {});
  }
}

function downsampleTo16k(samples, sourceSampleRate) {
  if (!samples || samples.length === 0) return new Float32Array(0);
  if (
    !Number.isFinite(sourceSampleRate) ||
    sourceSampleRate <= TARGET_SAMPLE_RATE
  ) {
    return samples instanceof Float32Array
      ? samples
      : new Float32Array(samples);
  }
  const ratio = sourceSampleRate / TARGET_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
    if (end <= start) {
      output[i] = samples[Math.min(start, samples.length - 1)];
    } else {
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += samples[j];
      }
      output[i] = sum / (end - start);
    }
  }
  return output;
}

function softNormalizeSamples(samples) {
  if (!samples || samples.length === 0) return new Float32Array(0);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  if (peak <= 0.008 || peak >= 0.7) {
    return samples instanceof Float32Array
      ? samples
      : new Float32Array(samples);
  }
  const gain = Math.min(8.0, 0.7 / peak);
  const output = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * gain;
    output[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }
  return output;
}

function computePercentile(buffer, count, percentile) {
  if (!count || count <= 0) return 0.0025;
  const active = new Array(count);
  for (let i = 0; i < count; i++) active[i] = buffer[i];
  active.sort((a, b) => a - b);
  const idx = Math.min(
    count - 1,
    Math.max(0, Math.floor((count - 1) * percentile))
  );
  return active[idx];
}

function normalizeAudioLevel(rms) {
  if (!Number.isFinite(rms) || rms <= 0.0015) return 0;
  return Number(Math.min(1, Math.max(0, Math.sqrt(rms) * 2.2)).toFixed(2));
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

function resolveSenseVoiceEndpoint(
  _lang,
  loc = typeof window !== 'undefined' ? window.location : null
) {
  const basePath =
    loc && loc.port === '19029' ? '/__sensevoice' : '/api/sensevoice';
  return `${basePath}?lang=auto`;
}

function parseSenseVoiceDetectedLang(raw) {
  const match = String(raw || '').match(/<\|(yue|zh|en|ja|ko)\|>/i);
  return match ? match[1].toLowerCase() : '';
}

function createSenseVoiceRecognitionConstructor(comparison = 'raw') {
  const shareCapture = comparison === 'shared' || comparison === 'raw';
  const media =
    typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
  let meterStream = null;
  if (shareCapture && media && typeof media.getUserMedia === 'function') {
    const getCapture = media.getUserMedia.bind(media);
    media.getUserMedia = constraints => {
      if (
        typeof location !== 'undefined' &&
        location.pathname === '/listen-numbers' &&
        constraints?.audio === true &&
        constraints.video === false &&
        meterStream?.active
      ) {
        const clone = meterStream.clone();
        clone.getTracks().forEach(t => {
          t.stop = () => {}; // 避免前端电平检测组件 stop 误关物理采集音轨
        });
        return Promise.resolve(clone);
      }
      return getCapture(constraints);
    };
  }

  class SenseVoiceRecognition {
    constructor() {
      this.lang = 'auto';
      this.continuous = true;
      this.interimResults = true;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this.onAudioLevel = null;
      this._stream = null;
      this._audioContext = null;
      this._scriptProcessor = null;
      this._source = null;
      this._gainNode = null;
      this._isActive = false;
      this._uploadQueue = [];
      this._allResults = [];
      this._isUploading = false;
      this._abortController = null;
      this._inSpeech = false;
      this._speechSamples = [];
      this._sampleRate = TARGET_SAMPLE_RATE;
      this._minSamples = 0;
      this._maxSamples = 0;
      this._singleShotSubmitted = false;
      this._stoppingForFinal = false;
      this._manualStopTailPending = false;
      this._manualStopTailSamplesRemaining = 0;
      this._manualStopTailTimer = null;
      this._continuousStopFlushTimer = null;
      this._fetchTimeoutMs = FETCH_TIMEOUT_MS;
      this._noiseFloor = 0.0025;
      this._consecutiveFailures = 0;
    }

    start() {
      if (this._isActive) return;
      this._isActive = true;
      this._uploadQueue = [];
      this._allResults = [];
      this._inSpeech = false;
      this._speechSamples = [];
      this._singleShotSubmitted = false;
      this._stoppingForFinal = false;
      this._manualStopTailPending = false;
      this._manualStopTailSamplesRemaining = 0;
      this._consecutiveFailures = 0;
      if (this._manualStopTailTimer) {
        clearTimeout(this._manualStopTailTimer);
        this._manualStopTailTimer = null;
      }
      if (this._continuousStopFlushTimer) {
        clearTimeout(this._continuousStopFlushTimer);
        this._continuousStopFlushTimer = null;
      }
      this._abortController = new AbortController();
      if (typeof window !== 'undefined') {
        window.__activeSenseVoiceRecognition = this; // 保证 GC 不会回收正在运行的实例
      }
      console.log(
        '[SenseVoice] 启动多语言统一收听 (普通话 / 粤语 自动识别)...'
      );

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        console.error('[SenseVoice] 浏览器不支持 getUserMedia 录音接口');
        this._teardown();
        this.onerror?.({
          error: 'not-allowed',
          message: 'getUserMedia not supported'
        });
        this.onend?.(new Event('end'));
        return;
      }

      // Adopt pre-warmed AudioContext or initialize synchronously within the user-gesture stack.
      const SyncAudioCtx = getAudioContextConstructor();
      if (!this._audioContext || this._audioContext.state === 'closed') {
        if (
          sharedUnlockedAudioContext &&
          sharedUnlockedAudioContext.state !== 'closed'
        ) {
          this._audioContext = sharedUnlockedAudioContext;
          sharedUnlockedAudioContext = null;
        } else if (SyncAudioCtx) {
          try {
            this._audioContext = new SyncAudioCtx();
          } catch (_) {
            this._audioContext = null;
          }
        }
      }
      if (this._audioContext) {
        try {
          void this._audioContext.resume?.().catch?.(() => {});
        } catch (_) {}
      }

      const handleStream = async stream => {
        if (!this._isActive) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        this._stream = stream;
        try {
          const track = stream.getAudioTracks?.()[0];
          if (track && typeof track.getSettings === 'function') {
            console.log('[SenseVoice] 采集音轨参数:', track.getSettings());
          }
        } catch (_) {}

        const AudioCtx = getAudioContextConstructor();
        if (
          (!this._audioContext || this._audioContext.state === 'closed') &&
          AudioCtx
        ) {
          this._audioContext = new AudioCtx();
        }
        if (this._audioContext) {
          this._audioContext.onstatechange = () => {
            if (
              this._isActive &&
              this._audioContext &&
              this._audioContext.state === 'suspended'
            ) {
              void this._audioContext.resume?.().catch?.(() => {});
            }
          };
          await this._audioContext.resume?.();
        }
        if (!this._isActive || !this._audioContext) return;
        const sampleRate = this._audioContext.sampleRate;
        this._sampleRate = sampleRate;
        console.log('[SenseVoice] 麦克风已就绪，采样率: ' + sampleRate + 'Hz');
        this._source = this._audioContext.createMediaStreamSource(stream);

        // 4096 帧缓冲区（48kHz 约 85ms / 16kHz 约 256ms）
        this._scriptProcessor = this._audioContext.createScriptProcessor(
          4096,
          1,
          1
        );
        this._gainNode = this._audioContext.createGain();
        // 设置微小增益以防止 Chrome 音频图静音修剪 (silent subgraph pruning)，同时输出缓冲清零杜绝啸叫
        this._gainNode.gain.value = 0.00001;

        this._source.connect(this._scriptProcessor);
        this._scriptProcessor.connect(this._gainNode);
        this._gainNode.connect(this._audioContext.destination);

        const preCap = Math.floor(sampleRate * 0.4); // 400ms 预滚前置缓冲区
        const preRoll = new Float32Array(preCap);
        let preOff = 0;
        let preCount = 0;
        let silenceCount = 0;
        let voicedDurationMs = 0;
        let valleyDurationMs = 0;
        let segmentPeakRms = 0;
        let consecutiveMaxDurationHits = 0;
        let reentryCooldownRemainingMs = 0;
        let audioLevelElapsedMs = 0;

        const windowFrames = Math.max(
          8,
          Math.round(2400 / ((4096 / sampleRate) * 1000))
        );
        const rmsWindow = new Float32Array(windowFrames);
        let rmsWindowIdx = 0;
        let rmsWindowCount = 0;

        let noiseFloor = 0.0025;
        this._noiseFloor = noiseFloor;
        // 连续模式 650ms 静音判停；单句模式保持 1350ms 保护句内停顿
        const silenceLimit = Math.floor(
          sampleRate * (this.continuous ? 0.65 : 1.35)
        );
        const minSamples = Math.floor(sampleRate * 0.35); // 最短 350ms 有效人声
        const maxSamples = Math.floor(
          sampleRate *
            ((this.continuous
              ? MAX_CONTINUOUS_SEGMENT_MS
              : MAX_SINGLE_SEGMENT_MS) /
              1000)
        );
        this._minSamples = minSamples;
        this._maxSamples = maxSamples;

        this._scriptProcessor.onaudioprocess = e => {
          if (!this._isActive || this._singleShotSubmitted) return;
          const chunk = e.inputBuffer.getChannelData(0);
          e.outputBuffer.getChannelData(0).fill(0); // 绝对输出静音防啸叫
          const frameMs = (chunk.length / sampleRate) * 1000;

          if (this._manualStopTailPending) {
            for (let i = 0; i < chunk.length; i++)
              this._speechSamples.push(chunk[i]);
            this._manualStopTailSamplesRemaining -= chunk.length;
            if (
              this._manualStopTailSamplesRemaining <= 0 ||
              this._speechSamples.length >= maxSamples
            ) {
              this._flushManualStopTail();
            }
            return;
          }

          let sum = 0;
          for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
          const rms = Math.sqrt(sum / chunk.length);

          audioLevelElapsedMs += frameMs;
          if (audioLevelElapsedMs >= AUDIO_LEVEL_INTERVAL_MS - 5) {
            audioLevelElapsedMs = 0;
            if (typeof this.onAudioLevel === 'function') {
              this.onAudioLevel(normalizeAudioLevel(rms));
            }
          }

          // 无论是否处于语音段内，每帧均写入 2.4s 滑动窗口，使用 p15 + 非对称双时间常数追踪真实环境底噪
          rmsWindow[rmsWindowIdx] = rms;
          rmsWindowIdx = (rmsWindowIdx + 1) % windowFrames;
          if (rmsWindowCount < windowFrames) rmsWindowCount += 1;

          const p15 = computePercentile(rmsWindow, rmsWindowCount, 0.15);
          const targetFloor = Math.min(MAX_NOISE_FLOOR, Math.max(0.001, p15));
          const smoothing =
            targetFloor < noiseFloor
              ? 1 - Math.exp(-frameMs / 350)
              : 1 - Math.exp(-frameMs / 1800);
          noiseFloor = Math.min(
            MAX_NOISE_FLOOR,
            Math.max(0.001, noiseFloor + (targetFloor - noiseFloor) * smoothing)
          );
          this._noiseFloor = noiseFloor;

          const voicedThreshold = Math.max(
            0.0055,
            Math.min(0.075, noiseFloor * 1.65 + 0.0035)
          );
          const holdThreshold = Math.max(
            0.003,
            Math.min(0.055, noiseFloor * 1.2 + 0.0018)
          );

          if (reentryCooldownRemainingMs > 0) {
            reentryCooldownRemainingMs = Math.max(
              0,
              reentryCooldownRemainingMs - frameMs
            );
            voicedDurationMs = 0;
          } else if (rms > voicedThreshold) {
            voicedDurationMs += frameMs;
            if (!this._inSpeech && voicedDurationMs >= 130) {
              console.log(
                `[SenseVoice] 检测到人声输入开始 (RMS: ${rms.toFixed(
                  4
                )}, 基底: ${noiseFloor.toFixed(4)})`
              );
              this._inSpeech = true;
              this._speechSamples = [];
              const copyStart = preCount < preCap ? 0 : preOff;
              for (let i = 0; i < preCount; i++) {
                this._speechSamples.push(preRoll[(copyStart + i) % preCap]);
              }
              silenceCount = 0;
              valleyDurationMs = 0;
              segmentPeakRms = rms;
              this._syncInterimState();
            }
          } else {
            voicedDurationMs = 0;
          }

          if (this._inSpeech) {
            for (let i = 0; i < chunk.length; i++)
              this._speechSamples.push(chunk[i]);
            if (rms > segmentPeakRms) segmentPeakRms = rms;
            if (rms > holdThreshold) {
              silenceCount = 0;
            } else {
              silenceCount += chunk.length;
            }
            if (this.continuous) {
              const valleyThreshold = Math.max(
                holdThreshold,
                segmentPeakRms * SOFT_CUT_PEAK_RATIO
              );
              if (rms <= valleyThreshold) {
                valleyDurationMs += frameMs;
              } else {
                valleyDurationMs = 0;
              }
            }
          } else {
            for (let i = 0; i < chunk.length; i++) {
              preRoll[preOff] = chunk[i];
              preOff = (preOff + 1) % preCap;
            }
            preCount = Math.min(preCap, preCount + chunk.length);
          }

          if (this._inSpeech) {
            const currentSegmentMs =
              (this._speechSamples.length / sampleRate) * 1000;
            const hitMaxDuration = this._speechSamples.length >= maxSamples;
            const hitSilence = silenceCount >= silenceLimit;
            const hitSoftCut =
              this.continuous &&
              currentSegmentMs >= SOFT_CUT_MIN_MS &&
              valleyDurationMs >= SOFT_CUT_VALLEY_MS;

            if (hitMaxDuration || hitSilence || hitSoftCut) {
              if (hitMaxDuration) {
                consecutiveMaxDurationHits += 1;
                if (consecutiveMaxDurationHits >= 2) {
                  reentryCooldownRemainingMs = REENTRY_COOLDOWN_MS;
                  const p25 = computePercentile(
                    rmsWindow,
                    rmsWindowCount,
                    0.25
                  );
                  noiseFloor = Math.min(MAX_NOISE_FLOOR, Math.max(0.001, p25));
                  this._noiseFloor = noiseFloor;
                }
              } else {
                consecutiveMaxDurationHits = 0;
              }

              const samplesToCommit =
                this._speechSamples.length >= minSamples
                  ? new Float32Array(this._speechSamples)
                  : null;

              this._inSpeech = false;
              this._speechSamples = [];
              silenceCount = 0;
              voicedDurationMs = 0;
              valleyDurationMs = 0;
              segmentPeakRms = 0;
              preCount = 0;
              preOff = 0;
              preRoll.fill(0);

              if (samplesToCommit) {
                const durSec = (samplesToCommit.length / sampleRate).toFixed(2);
                console.log(
                  `[SenseVoice] 人声片段结束 (时长: ${durSec}s)，提交识别...`
                );
                if (!this.continuous) {
                  this._singleShotSubmitted = true;
                  this._stopCapture();
                }
                this._commit(samplesToCommit, sampleRate);
              } else {
                this._syncInterimState();
              }
            }
          }
        };

        if (
          shareCapture &&
          typeof location !== 'undefined' &&
          location.pathname === '/listen-numbers'
        ) {
          meterStream = stream;
        }
        if (typeof this.onstart === 'function')
          this.onstart(new Event('start'));
      };

      const mediaDevices = navigator.mediaDevices;
      mediaDevices
        .getUserMedia({ audio: { ...DEFAULT_AUDIO_CONSTRAINTS } })
        .then(handleStream, err => {
          if (
            this._isActive &&
            err &&
            (err.name === 'OverconstrainedError' || err.name === 'TypeError')
          ) {
            console.warn(
              '[SenseVoice] 自定义音频约束不受支持，自动回退至 { audio: true }:',
              err.name
            );
            return mediaDevices
              .getUserMedia({ audio: true })
              .then(handleStream);
          }
          throw err;
        })
        .catch(err => {
          console.error('[SenseVoice] 麦克风无法访问:', err.name, err.message);
          if (!this._isActive) return;
          this._teardown();
          if (typeof this.onerror === 'function')
            this.onerror({
              error:
                err.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture'
            });
          if (typeof this.onend === 'function') this.onend(new Event('end'));
        });
    }

    _getInterimStatusText({ finishingCurrentUpload = false } = {}) {
      if (!this._isActive) return '';
      if (this._inSpeech) return '正在收听...';
      const remainingUploads =
        this._uploadQueue.length +
        (this._isUploading && !finishingCurrentUpload ? 1 : 0);
      if (remainingUploads > 0) return '正在识别...';
      return '';
    }

    _buildResultsWithStatus({ finishingCurrentUpload = false } = {}) {
      const statusText = this._getInterimStatusText({ finishingCurrentUpload });
      if (!statusText) return this._allResults;
      const interimItem = [{ transcript: statusText }];
      interimItem.isFinal = false;
      return [...this._allResults, interimItem];
    }

    _syncInterimState() {
      if (!this._isActive || typeof this.onresult !== 'function') return;
      const results = this._buildResultsWithStatus();
      this.onresult({
        resultIndex: this._allResults.length,
        results
      });
    }

    _emitInterim(text) {
      if (!this._isActive || typeof this.onresult !== 'function') return;
      const interimItem = [{ transcript: text }];
      interimItem.isFinal = false;
      const interimList = [...this._allResults, interimItem];
      this.onresult({
        resultIndex: this._allResults.length,
        results: interimList
      });
    }

    _commit(samples, sampleRate) {
      if (this.continuous) {
        while (this._uploadQueue.length >= MAX_UPLOAD_QUEUE_DEPTH) {
          this._uploadQueue.shift();
        }
      } else if (this._uploadQueue.length >= MAX_UPLOAD_QUEUE_DEPTH) {
        this.onerror?.({ error: 'network' });
        this.abort();
        return;
      }
      const targetSampleRate =
        sampleRate > TARGET_SAMPLE_RATE ? TARGET_SAMPLE_RATE : sampleRate;
      const downsampled =
        sampleRate > TARGET_SAMPLE_RATE
          ? downsampleTo16k(samples, sampleRate)
          : samples;
      const normalized = softNormalizeSamples(downsampled);
      this._uploadQueue.push(encodeWAV(normalized, targetSampleRate));
      this._syncInterimState();
      this._drain();
    }

    async _drain() {
      if (this._isUploading || !this._uploadQueue.length || !this._isActive)
        return;
      this._isUploading = true;
      const blob = this._uploadQueue.shift();
      const parentController = this._abortController;
      const reqController = new AbortController();
      let timedOut = false;
      const onParentAbort = () => reqController.abort();
      if (parentController) {
        if (parentController.signal.aborted) reqController.abort();
        else
          parentController.signal.addEventListener('abort', onParentAbort, {
            once: true
          });
      }
      const timeoutMs =
        Number.isFinite(this._fetchTimeoutMs) && this._fetchTimeoutMs > 0
          ? this._fetchTimeoutMs
          : FETCH_TIMEOUT_MS;
      let timeoutId;
      let emittedResult = false;
      try {
        let asrStarted = false;
        const transcribe = async () => {
          asrStarted = true;
          if (reqController.signal.aborted || !this._isActive) return null;
          timeoutId = setTimeout(() => {
            timedOut = true;
            reqController.abort();
          }, timeoutMs);
          const endpoint = resolveSenseVoiceEndpoint(this.lang);
          const headers = { 'Content-Type': 'audio/wav' };
          if (
            Array.isArray(this.publicHotwords) &&
            this.publicHotwords.length > 0
          ) {
            headers['X-Tuyujia-Hotwords'] = encodeURIComponent(
              JSON.stringify(
                this.publicHotwords.slice(0, 48)
              )
            );
          }
          const res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: blob,
            signal: reqController.signal
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        };
        let data;
        if (typeof this.recognizeAudio === 'function') {
          try {
            data = await this.recognizeAudio(blob, reqController.signal, transcribe);
          } catch (error) {
            if (asrStarted) throw error;
          }
        }
        // A cached client may still supply the old, primary-only callback.
        if (!data && !asrStarted) data = await transcribe();
        if (reqController.signal.aborted || !this._isActive) return;
        this._consecutiveFailures = 0;
        const text = (data?.text || '').trim();
        const detectedLang =
          parseSenseVoiceDetectedLang(data?.raw) ||
          String(data?.detectedLang || '')
            .trim()
            .toLowerCase() ||
          '';
        const senseVoiceMeta = {
          text,
          detectedLang,
          avgConfidence:
            typeof data?.avg_confidence === 'number'
              ? data.avg_confidence
              : null,
          spans: Array.isArray(data?.spans) ? data.spans : [],
          lowConfidenceSpans: Array.isArray(data?.low_confidence_spans)
            ? data.low_confidence_spans
            : [],
          phoneticSuggestions: Array.isArray(data?.phonetic_suggestions)
            ? data.phonetic_suggestions
            : []
        };
        if (typeof window !== 'undefined') {
          window.__tuyujiaLastSenseVoiceMeta = senseVoiceMeta;
        }
        if (this._isActive) {
          if (text) {
            const alt = detectedLang
              ? { transcript: text, detectedLang, senseVoiceMeta }
              : { transcript: text, senseVoiceMeta };
            const item = [alt];
            item.isFinal = true;
            if (detectedLang) item.detectedLang = detectedLang;
            item.senseVoiceMeta = senseVoiceMeta;
            this._allResults.push(item);
            const idx = this._allResults.length - 1;
            if (typeof this.onresult === 'function') {
              const results = this._buildResultsWithStatus({
                finishingCurrentUpload: true
              });
              const resultEvent = {
                resultIndex: idx,
                results,
                senseVoiceMeta,
                ...(data.concepts ? { concepts: data.concepts } : {})
              };
              if (detectedLang) resultEvent.detectedLang = detectedLang;
              emittedResult = true;
              this.onresult(resultEvent);
            }
            if (!this.continuous) {
              this._finish();
              return;
            }
          } else {
            if (typeof this.onresult === 'function') {
              const results = this._buildResultsWithStatus({
                finishingCurrentUpload: true
              });
              const emptyEvent = {
                resultIndex: this._allResults.length,
                results
              };
              if (detectedLang) emptyEvent.detectedLang = detectedLang;
              emittedResult = true;
              this.onresult(emptyEvent);
            }
            if (!this.continuous) {
              this.onerror?.({ error: 'no-speech' });
              this._finish();
              return;
            }
          }
        }
      } catch (err) {
        clearTimeout(timeoutId);
        console.error('[SenseVoice] 识别请求异常:', err);
        if (this._isActive && (timedOut || err.name !== 'AbortError')) {
          this._consecutiveFailures += 1;
          const shouldAbort =
            !this.continuous ||
            this._consecutiveFailures >= MAX_CONSECUTIVE_FAILURES;
          if (shouldAbort) {
            if (typeof this.onerror === 'function') {
              this.onerror({
                error: 'network',
                message: timedOut ? 'ASR request timeout' : err.message
              });
            }
            this.abort();
          } else {
            console.warn(
              `[SenseVoice] 瞬态请求失败 (${
                this._consecutiveFailures
              }/${MAX_CONSECUTIVE_FAILURES})，丢弃当前分片继续监听`
            );
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (parentController) {
          parentController.signal.removeEventListener('abort', onParentAbort);
        }
        this._isUploading = false;
        if (this._isActive && this._uploadQueue.length) {
          this._drain();
        } else if (this._isActive && this._stoppingForFinal) {
          this._finish();
        } else if (this._isActive && !emittedResult) {
          this._syncInterimState();
        }
      }
    }

    _flushManualStopTail() {
      if (this._manualStopTailTimer) {
        clearTimeout(this._manualStopTailTimer);
        this._manualStopTailTimer = null;
      }
      if (
        !this._isActive ||
        !this._manualStopTailPending ||
        this._singleShotSubmitted
      ) {
        return;
      }
      this._manualStopTailPending = false;
      this._manualStopTailSamplesRemaining = 0;

      if (this._speechSamples.length >= this._minSamples) {
        const samples = new Float32Array(this._speechSamples);
        const sampleRate = this._sampleRate;
        const durSec = (samples.length / sampleRate).toFixed(2);
        console.log(
          `[SenseVoice] 手动停止尾音缓冲完成 (时长: ${durSec}s)，提交识别...`
        );
        this._singleShotSubmitted = true;
        this._inSpeech = false;
        this._speechSamples = [];
        this._stopCapture();
        this._commit(samples, sampleRate);
      } else {
        this._finish();
      }
    }

    stop() {
      if (!this._isActive) return;
      if (!this.continuous && !this._stoppingForFinal) {
        if (!this._singleShotSubmitted && this._inSpeech) {
          this._stoppingForFinal = true;
          this._manualStopTailPending = true;
          this._manualStopTailSamplesRemaining = Math.ceil(
            (this._sampleRate * MANUAL_STOP_TAIL_MS) / 1000
          );
          console.log(
            `[SenseVoice] 手动停止，继续采集约 ${MANUAL_STOP_TAIL_MS}ms 尾音后提交识别...`
          );
          this._emitInterim('正在识别...');
          this._manualStopTailTimer = setTimeout(() => {
            this._flushManualStopTail();
          }, MANUAL_STOP_TAIL_FALLBACK_MS);
          return;
        }
        if (this._isUploading || this._uploadQueue.length > 0) {
          this._stoppingForFinal = true;
          this._stopCapture();
          return;
        }
      }
      if (this.continuous) {
        if (this._stoppingForFinal) {
          this.abort();
          return;
        }
        if (this._inSpeech && this._speechSamples.length >= this._minSamples) {
          const samples = new Float32Array(this._speechSamples);
          const sampleRate = this._sampleRate;
          this._inSpeech = false;
          this._speechSamples = [];
          this._stopCapture();
          this._stoppingForFinal = true;
          this._commit(samples, sampleRate);
        } else {
          this._inSpeech = false;
          this._speechSamples = [];
        }
        if (this._isUploading || this._uploadQueue.length > 0) {
          this._stoppingForFinal = true;
          this._stopCapture();
          this._syncInterimState();
          this._continuousStopFlushTimer = setTimeout(() => {
            if (this._isActive && this._stoppingForFinal) {
              this.abort();
            }
          }, CONTINUOUS_STOP_FLUSH_TIMEOUT_MS + (this.omniTimeoutMs || 0));
          return;
        }
      }
      this.abort();
    }

    abort() {
      if (this._abortController) this._abortController.abort();
      this._uploadQueue = [];
      this._finish();
    }

    _finish() {
      const wasActive = this._isActive;
      this._teardown();
      if (wasActive && typeof this.onend === 'function') {
        this.onend(new Event('end'));
      }
    }

    _stopCapture() {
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
        this._audioContext.onstatechange = null;
        void this._audioContext.close().catch(() => {});
        this._audioContext = null;
      }
    }

    _teardown() {
      this._isActive = false;
      this._allResults = [];
      this._inSpeech = false;
      this._speechSamples = [];
      this._singleShotSubmitted = false;
      this._stoppingForFinal = false;
      this._manualStopTailPending = false;
      this._manualStopTailSamplesRemaining = 0;
      if (this._manualStopTailTimer) {
        clearTimeout(this._manualStopTailTimer);
        this._manualStopTailTimer = null;
      }
      if (this._continuousStopFlushTimer) {
        clearTimeout(this._continuousStopFlushTimer);
        this._continuousStopFlushTimer = null;
      }
      if (
        typeof window !== 'undefined' &&
        window.__activeSenseVoiceRecognition === this
      ) {
        window.__activeSenseVoiceRecognition = null;
      }
      this._stopCapture();
    }
  }

  SenseVoiceRecognition.__isSenseVoice = true;
  SenseVoiceRecognition.unlockAudioContext = unlockSharedAudioContext;
  return SenseVoiceRecognition;
}

if (typeof window !== 'undefined') {
  window.__tuyujiaUnlockSenseVoiceAudioContext = unlockSharedAudioContext;
  window.__tuyujiaReleaseSenseVoiceAudioContext = releaseSharedAudioContext;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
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
    DEFAULT_AUDIO_CONSTRAINTS,
    FETCH_TIMEOUT_MS,
    MAX_CONTINUOUS_SEGMENT_MS,
    MAX_NOISE_FLOOR,
    MAX_UPLOAD_QUEUE_DEPTH,
    createSenseVoiceRecognitionConstructor,
    downsampleTo16k,
    encodeWAV,
    parseSenseVoiceDetectedLang,
    resolveSenseVoiceEndpoint,
    softNormalizeSamples,
    unlockSharedAudioContext
  };
}
