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

function createSenseVoiceRecognitionConstructor(comparison = 'raw') {
  const shareCapture = comparison === 'shared' || comparison === 'raw';
  const media = navigator.mediaDevices;
  let meterStream = null;
  if (shareCapture && media) {
    const getCapture = media.getUserMedia.bind(media);
    media.getUserMedia = constraints => {
      if (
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
    }

    start() {
      if (this._isActive) return;
      this._isActive = true;
      this._uploadQueue = [];
      this._allResults = [];
      this._abortController = new AbortController();
      window.__activeSenseVoiceRecognition = this; // 保证 GC 不会回收正在运行的实例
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
          this._audioContext = new AudioCtx();
          await this._audioContext.resume();
          if (!this._isActive) return;
          const sampleRate = this._audioContext.sampleRate;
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
          let preOff = 0,
            inSpeech = false,
            speechSamples = [],
            silenceCount = 0;
          let consecutiveVoicedFrames = 0;
          let noiseFloor = 0.0025;
          const silenceLimit = Math.floor(sampleRate * 0.7); // 700ms 平衡截断
          const minSamples = Math.floor(sampleRate * 0.35); // 最短 350ms 有效人声
          const maxSamples = Math.floor(sampleRate * 7.0); // 最长 7.0s 分段

          this._scriptProcessor.onaudioprocess = e => {
            if (!this._isActive) return;
            const chunk = e.inputBuffer.getChannelData(0);
            e.outputBuffer.getChannelData(0).fill(0); // 绝对输出静音防啸叫

            let sum = 0;
            for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
            const rms = Math.sqrt(sum / chunk.length);

            if (!inSpeech) {
              noiseFloor = Math.min(
                0.008,
                Math.max(0.001, noiseFloor * 0.95 + rms * 0.05)
              );
            }
            const voicedThreshold = Math.max(0.0045, noiseFloor * 2.0 + 0.002);
            const holdThreshold = Math.max(0.0025, noiseFloor * 1.25);

            if (rms > voicedThreshold) {
              consecutiveVoicedFrames++;
              if (!inSpeech && consecutiveVoicedFrames >= 2) {
                console.log(
                  `[SenseVoice] 检测到人声输入开始 (RMS: ${rms.toFixed(
                    4
                  )}, 基底: ${noiseFloor.toFixed(4)})`
                );
                inSpeech = true;
                speechSamples = [];
                for (let i = 0; i < preCap; i++)
                  speechSamples.push(preRoll[(preOff + i) % preCap]);
                this._emitInterim('正在收听...');
              }
            } else {
              consecutiveVoicedFrames = 0;
            }

            if (inSpeech) {
              for (let i = 0; i < chunk.length; i++)
                speechSamples.push(chunk[i]);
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

            if (
              inSpeech &&
              (speechSamples.length >= maxSamples ||
                silenceCount >= silenceLimit)
            ) {
              if (speechSamples.length >= minSamples) {
                const durSec = (speechSamples.length / sampleRate).toFixed(2);
                console.log(
                  `[SenseVoice] 人声片段结束 (时长: ${durSec}s)，提交识别...`
                );
                this._emitInterim('正在识别...');
                this._commit(new Float32Array(speechSamples), sampleRate);
              }
              inSpeech = false;
              speechSamples = [];
              silenceCount = 0;
              consecutiveVoicedFrames = 0;
            }
          };

          if (shareCapture && location.pathname === '/listen-numbers')
            meterStream = stream;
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
      try {
        const endpoint =
          window.location.port === '19029'
            ? '/__sensevoice?lang=auto'
            : '/api/sensevoice?lang=auto';
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav' },
          body: blob,
          signal: this._abortController
            ? this._abortController.signal
            : undefined
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const text = (data?.text || '').trim();
        console.log('[SenseVoice] ASR 识别结果: "' + text + '"');

        if (this._isActive) {
          if (text) {
            const item = [{ transcript: text }];
            item.isFinal = true;
            this._allResults.push(item);
            const idx = this._allResults.length - 1;
            if (typeof this.onresult === 'function') {
              this.onresult({ resultIndex: idx, results: this._allResults });
            }
            if (!this.continuous) {
              this.stop();
              return;
            }
          } else {
            if (typeof this.onresult === 'function') {
              this.onresult({
                resultIndex: this._allResults.length,
                results: this._allResults
              });
            }
          }
        }
      } catch (err) {
        console.error('[SenseVoice] 识别请求异常:', err);
        if (
          this._isActive &&
          err.name !== 'AbortError' &&
          typeof this.onerror === 'function'
        ) {
          this.onerror({ error: 'network', message: err.message });
          this.abort();
        }
      } finally {
        this._isUploading = false;
        if (this._isActive && this._uploadQueue.length) this._drain();
      }
    }

    stop() {
      this.abort();
    }
    abort() {
      if (this._abortController) this._abortController.abort();
      this._uploadQueue = [];
      this._teardown();
      if (typeof this.onend === 'function') this.onend(new Event('end'));
    }

    _teardown() {
      this._isActive = false;
      this._allResults = [];
      window.__activeSenseVoiceRecognition = null;
      if (meterStream === this._stream) meterStream = null;
      if (this._stream) {
        this._stream.getTracks().forEach(t => t.stop());
        this._stream = null;
      }
      if (this._scriptProcessor) {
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

  // 挂载 SenseVoice 作为统一语音识别实现
  const Cls = createSenseVoiceRecognitionConstructor('raw');
  window.SpeechRecognition = Cls;
  window.webkitSpeechRecognition = Cls;
  console.log(
    '[SenseVoice] 已挂载 SenseVoice Web Speech 适配器 (普通话 / 粤语 双语免切自动识别)'
  );
}
