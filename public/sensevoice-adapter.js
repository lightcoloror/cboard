/**
 * sensevoice-adapter.js
 * 图语家 (Tuyujia) 专用 Web Speech API 兼容层 (基于云端私有部署 SenseVoiceSmall)
 * 支持普通话/粤语免切混合收听、动态自适应 VAD、防 GC 与静音节点剪枝、即时 interim 反馈
 * 适配中国大陆环境移动端微信 (WeChat)、Safari、Chrome 等全浏览器
 */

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

const MANUAL_STOP_TAIL_MS = 200;
const MANUAL_STOP_TAIL_FALLBACK_MS = 300;
const FETCH_TIMEOUT_MS = 12000;
const MAX_NOISE_FLOOR = 0.06;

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
      this._sampleRate = 16000;
      this._minSamples = 0;
      this._maxSamples = 0;
      this._singleShotSubmitted = false;
      this._stoppingForFinal = false;
      this._manualStopTailPending = false;
      this._manualStopTailSamplesRemaining = 0;
      this._manualStopTailTimer = null;
      this._fetchTimeoutMs = FETCH_TIMEOUT_MS;
      this._noiseFloor = 0.0025;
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
      if (this._manualStopTailTimer) {
        clearTimeout(this._manualStopTailTimer);
        this._manualStopTailTimer = null;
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

      // Initialize AudioContext synchronously within the user-gesture stack for iOS Safari / WeChat WebView.
      const SyncAudioCtx =
        typeof window !== 'undefined'
          ? window.AudioContext || window.webkitAudioContext
          : null;
      if (SyncAudioCtx && !this._audioContext) {
        try {
          this._audioContext = new SyncAudioCtx();
          void this._audioContext.resume?.().catch?.(() => {});
        } catch (_) {
          this._audioContext = null;
        }
      }

      navigator.mediaDevices
        .getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        })
        .then(async stream => {
          if (!this._isActive) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          this._stream = stream;
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!this._audioContext || this._audioContext.state === 'closed') {
            this._audioContext = new AudioCtx();
          }
          await this._audioContext.resume();
          if (!this._isActive) return;
          const sampleRate = this._audioContext.sampleRate;
          this._sampleRate = sampleRate;
          console.log(
            '[SenseVoice] 麦克风已就绪，采样率: ' + sampleRate + 'Hz'
          );
          this._source = this._audioContext.createMediaStreamSource(stream);

          // 4096 帧缓冲区（约 85ms 粒度）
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
          let silenceCount = 0;
          let consecutiveVoicedFrames = 0;
          let noiseFloor = 0.0025;
          this._noiseFloor = noiseFloor;
          // 接收端使用单句模式：首段最终结果会停止采集，自然句内停顿需要比连续问价更宽容的静音阈值。
          const silenceLimit = Math.floor(
            sampleRate * (this.continuous ? 0.7 : 1.35)
          );
          const minSamples = Math.floor(sampleRate * 0.35); // 最短 350ms 有效人声
          const maxSamples = Math.floor(
            sampleRate * (this.continuous ? 7.0 : 12.0)
          ); // 连续 7s / 单句 12s（服务端上限 15s）
          this._minSamples = minSamples;
          this._maxSamples = maxSamples;

          this._scriptProcessor.onaudioprocess = e => {
            if (!this._isActive || this._singleShotSubmitted) return;
            const chunk = e.inputBuffer.getChannelData(0);
            e.outputBuffer.getChannelData(0).fill(0); // 绝对输出静音防啸叫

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

            if (!this._inSpeech) {
              noiseFloor = Math.min(
                MAX_NOISE_FLOOR,
                Math.max(0.001, noiseFloor * 0.92 + rms * 0.08)
              );
              this._noiseFloor = noiseFloor;
            }
            const voicedThreshold = Math.max(0.0045, noiseFloor * 2.0 + 0.002);
            const holdThreshold = Math.max(0.0025, noiseFloor * 1.25);

            if (rms > voicedThreshold) {
              consecutiveVoicedFrames++;
              if (!this._inSpeech && consecutiveVoicedFrames >= 2) {
                console.log(
                  `[SenseVoice] 检测到人声输入开始 (RMS: ${rms.toFixed(
                    4
                  )}, 基底: ${noiseFloor.toFixed(4)})`
                );
                this._inSpeech = true;
                this._speechSamples = [];
                for (let i = 0; i < preCap; i++)
                  this._speechSamples.push(preRoll[(preOff + i) % preCap]);
                this._emitInterim('正在收听...');
              }
            } else {
              consecutiveVoicedFrames = 0;
            }

            if (this._inSpeech) {
              for (let i = 0; i < chunk.length; i++)
                this._speechSamples.push(chunk[i]);
              if (rms > holdThreshold) {
                silenceCount = 0;
              } else {
                silenceCount += chunk.length;
              }
            } else {
              for (let i = 0; i < chunk.length; i++) {
                preRoll[preOff] = chunk[i];
                preOff = (preOff + 1) % preCap;
              }
            }

            const hitMaxDuration = this._speechSamples.length >= maxSamples;
            if (
              this._inSpeech &&
              (hitMaxDuration || silenceCount >= silenceLimit)
            ) {
              if (this._speechSamples.length >= minSamples) {
                const durSec = (
                  this._speechSamples.length / sampleRate
                ).toFixed(2);
                console.log(
                  `[SenseVoice] 人声片段结束 (时长: ${durSec}s)，提交识别...`
                );
                if (!this.continuous) {
                  this._singleShotSubmitted = true;
                  this._stopCapture();
                }
                this._emitInterim('正在识别...');
                this._commit(new Float32Array(this._speechSamples), sampleRate);
              }
              if (hitMaxDuration) {
                // Re-anchor ambient noise floor after a full maxSamples segment so loud stalls stop looping on background noise.
                noiseFloor = Math.min(
                  MAX_NOISE_FLOOR,
                  Math.max(noiseFloor * 1.35, rms * 0.85)
                );
                this._noiseFloor = noiseFloor;
              }
              this._inSpeech = false;
              this._speechSamples = [];
              silenceCount = 0;
              consecutiveVoicedFrames = 0;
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
      if (this._uploadQueue.length >= 12) {
        this.onerror?.({ error: 'network' });
        this.abort();
        return;
      }
      this._uploadQueue.push(encodeWAV(samples, sampleRate));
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
      const timeoutId = setTimeout(() => {
        timedOut = true;
        reqController.abort();
      }, timeoutMs);
      try {
        const endpoint = resolveSenseVoiceEndpoint(this.lang);
        const headers = { 'Content-Type': 'audio/wav' };
        if (
          typeof window !== 'undefined' &&
          Array.isArray(window.__tuyujiaSenseVoicePublicHotwords) &&
          window.__tuyujiaSenseVoicePublicHotwords.length > 0
        ) {
          headers['X-Tuyujia-Hotwords'] = encodeURIComponent(
            JSON.stringify(
              window.__tuyujiaSenseVoicePublicHotwords.slice(0, 48)
            )
          );
        }
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: blob,
          signal: reqController.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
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
        console.log(
          '[SenseVoice] ASR 识别结果: "' +
            text +
            '"' +
            (detectedLang ? ` (lang: ${detectedLang})` : '')
        );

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
              const resultEvent = {
                resultIndex: idx,
                results: this._allResults,
                senseVoiceMeta
              };
              if (detectedLang) resultEvent.detectedLang = detectedLang;
              this.onresult(resultEvent);
            }
            if (!this.continuous) {
              this._finish();
              return;
            }
          } else {
            if (typeof this.onresult === 'function') {
              const emptyEvent = {
                resultIndex: this._allResults.length,
                results: this._allResults
              };
              if (detectedLang) emptyEvent.detectedLang = detectedLang;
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
        if (
          this._isActive &&
          (timedOut || err.name !== 'AbortError') &&
          typeof this.onerror === 'function'
        ) {
          this.onerror({
            error: 'network',
            message: timedOut ? 'ASR request timeout' : err.message
          });
          this.abort();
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
        this._emitInterim('正在识别...');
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
  return SenseVoiceRecognition;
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
    FETCH_TIMEOUT_MS,
    MAX_NOISE_FLOOR,
    createSenseVoiceRecognitionConstructor,
    encodeWAV,
    parseSenseVoiceDetectedLang,
    resolveSenseVoiceEndpoint
  };
}
