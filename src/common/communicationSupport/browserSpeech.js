import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserAudioLevelMonitor } from './browserAudioLevel';

export function isWeChatWebView(
  userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent
) {
  return /MicroMessenger/i.test(userAgent || '');
}

export function shouldUseBrowserSpeechRecognition(userAgent) {
  if (
    typeof window !== 'undefined' &&
    Boolean(
      window.SpeechRecognition?.__isSenseVoice ||
        window.webkitSpeechRecognition?.__isSenseVoice
    )
  ) {
    return true;
  }
  return !isWeChatWebView(userAgent);
}

export function normalizeBrowserRecognitionLanguage(value) {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  if (
    normalized === 'yue' ||
    normalized === 'yue-hk' ||
    normalized === 'yue-hant-hk' ||
    normalized === 'zh-hk'
  ) {
    return 'yue-HK';
  }
  return 'zh-CN';
}

export function getOnDeviceLanguageCandidates(language = 'zh-CN') {
  const normalized = normalizeBrowserRecognitionLanguage(language);
  if (normalized === 'yue-HK') {
    return ['yue-Hant-HK', 'yue-HK', 'zh-HK'];
  }
  return ['zh-CN'];
}

export function getNativeSpeechRecognitionImpl(
  win = typeof window === 'undefined' ? null : window
) {
  if (!win) return null;
  if (
    win.__nativeSpeechRecognition &&
    !win.__nativeSpeechRecognition.__isSenseVoice
  ) {
    return win.__nativeSpeechRecognition;
  }
  const candidate = win.SpeechRecognition || win.webkitSpeechRecognition || null;
  if (candidate && !candidate.__isSenseVoice) {
    return candidate;
  }
  return null;
}

export const ON_DEVICE_SPEECH_STATUS = Object.freeze({
  unsupported: 'unsupported',
  unknown: 'unknown',
  checking: 'checking',
  available: 'available',
  downloadable: 'downloadable',
  downloading: 'downloading',
  installing: 'installing',
  unavailable: 'unavailable',
  error: 'error'
});

export function supportsOnDeviceSpeechRecognition(SpeechRecognitionImpl) {
  return Boolean(
    SpeechRecognitionImpl &&
      typeof SpeechRecognitionImpl.available === 'function' &&
      typeof SpeechRecognitionImpl.install === 'function'
  );
}

export function normalizeOnDeviceSpeechStatus(value) {
  return [
    ON_DEVICE_SPEECH_STATUS.available,
    ON_DEVICE_SPEECH_STATUS.downloadable,
    ON_DEVICE_SPEECH_STATUS.downloading,
    ON_DEVICE_SPEECH_STATUS.unavailable
  ].includes(value)
    ? value
    : ON_DEVICE_SPEECH_STATUS.error;
}

const ON_DEVICE_STATUS_RANK = Object.freeze({
  [ON_DEVICE_SPEECH_STATUS.available]: 4,
  [ON_DEVICE_SPEECH_STATUS.downloading]: 3,
  [ON_DEVICE_SPEECH_STATUS.downloadable]: 2,
  [ON_DEVICE_SPEECH_STATUS.unavailable]: 1,
  [ON_DEVICE_SPEECH_STATUS.error]: 0
});

export async function resolveOnDeviceSpeechRecognition(
  SpeechRecognitionImpl,
  language = 'zh-CN'
) {
  const candidates = getOnDeviceLanguageCandidates(language);
  if (!supportsOnDeviceSpeechRecognition(SpeechRecognitionImpl)) {
    return {
      status: ON_DEVICE_SPEECH_STATUS.unsupported,
      lang: candidates[0]
    };
  }

  let bestStatus = ON_DEVICE_SPEECH_STATUS.error;
  let bestLang = candidates[0];
  let bestRank = -1;

  for (const candidate of candidates) {
    try {
      const result = await SpeechRecognitionImpl.available({
        langs: [candidate],
        processLocally: true
      });
      const status = normalizeOnDeviceSpeechStatus(result);
      const rank = ON_DEVICE_STATUS_RANK[status] ?? 0;
      if (status === ON_DEVICE_SPEECH_STATUS.available) {
        return { status, lang: candidate };
      }
      if (rank > bestRank) {
        bestRank = rank;
        bestStatus = status;
        bestLang = candidate;
      }
    } catch (error) {
      if (bestRank < 0) {
        bestRank = 0;
        bestStatus = ON_DEVICE_SPEECH_STATUS.error;
        bestLang = candidate;
      }
    }
  }

  return { status: bestStatus, lang: bestLang };
}

export async function checkOnDeviceSpeechRecognition(
  SpeechRecognitionImpl,
  language = 'zh-CN'
) {
  const resolved = await resolveOnDeviceSpeechRecognition(
    SpeechRecognitionImpl,
    language
  );
  return resolved.status;
}

export async function installOnDeviceSpeechRecognition(
  SpeechRecognitionImpl,
  language = 'zh-CN'
) {
  if (!supportsOnDeviceSpeechRecognition(SpeechRecognitionImpl)) {
    return ON_DEVICE_SPEECH_STATUS.unsupported;
  }

  const candidates = getOnDeviceLanguageCandidates(language);
  let installedLang = null;
  for (const candidate of candidates) {
    try {
      const installed = await SpeechRecognitionImpl.install({
        langs: [candidate],
        processLocally: true
      });
      if (installed) {
        installedLang = candidate;
        break;
      }
    } catch (error) {
      // Try next BCP-47 fallback candidate.
    }
  }
  if (!installedLang) return ON_DEVICE_SPEECH_STATUS.error;
  try {
    const result = await SpeechRecognitionImpl.available({
      langs: [installedLang],
      processLocally: true
    });
    return normalizeOnDeviceSpeechStatus(result);
  } catch (error) {
    return ON_DEVICE_SPEECH_STATUS.error;
  }
}

function isBrowserOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function useBrowserSpeechRecognition(language = 'zh-CN', options = {}) {
  const enabled = options.enabled !== false;
  const createAudioLevelMonitor =
    options.createAudioLevelMonitor || createBrowserAudioLevelMonitor;
  const SpeechRecognitionImpl =
    (typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)) ||
    null;
  const NativeSpeechRecognitionImpl = getNativeSpeechRecognitionImpl();
  const OnDeviceSpeechRecognitionImpl = supportsOnDeviceSpeechRecognition(
    NativeSpeechRecognitionImpl
  )
    ? NativeSpeechRecognitionImpl
    : supportsOnDeviceSpeechRecognition(SpeechRecognitionImpl)
    ? SpeechRecognitionImpl
    : null;
  const isAvailable =
    enabled &&
    Boolean(SpeechRecognitionImpl) &&
    shouldUseBrowserSpeechRecognition();
  const onDeviceSupported = Boolean(enabled && OnDeviceSpeechRecognitionImpl);

  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [lastInterimDraft, setLastInterimDraft] = useState('');
  const latestInterimRef = useRef('');
  const [recognitionStatus, setRecognitionStatus] = useState(null);
  const [audioRecoveryAvailable, setAudioRecoveryAvailable] = useState(false);
  const [pendingAudioResults, setPendingAudioResults] = useState([]);
  const manualStopRef = useRef(null);
  const [error, setError] = useState(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioLevelAvailable, setAudioLevelAvailable] = useState(false);
  const [onDeviceStatus, setOnDeviceStatus] = useState(
    onDeviceSupported
      ? ON_DEVICE_SPEECH_STATUS.unknown
      : ON_DEVICE_SPEECH_STATUS.unsupported
  );
  const [onDeviceLanguage, setOnDeviceLanguage] = useState(
    normalizeBrowserRecognitionLanguage(language)
  );
  const onDeviceResolvedLangRef = useRef(
    getOnDeviceLanguageCandidates(language)[0]
  );
  const recognitionRef = useRef(null);
  const activeIsSenseVoiceRef = useRef(false);
  const onResultRef = useRef(null);
  const mountedRef = useRef(true);
  const audioLevelMonitorRef = useRef(null);
  const audioLevelMonitorGenerationRef = useRef(0);

  useEffect(
    () => {
      if (!enabled) return undefined;
      const stopRecovery = SpeechRecognitionImpl?.onOutboxRecovery?.(setAudioRecoveryAvailable);
      const stopResults = SpeechRecognitionImpl?.onPendingAudioResults?.(setPendingAudioResults);
      return () => {
        stopRecovery?.();
        stopResults?.();
      };
    },
    [enabled, SpeechRecognitionImpl]
  );

  const stopAudioLevelMonitor = useCallback(() => {
    audioLevelMonitorGenerationRef.current += 1;
    const monitor = audioLevelMonitorRef.current;
    audioLevelMonitorRef.current = null;
    if (monitor && typeof monitor.stop === 'function') {
      monitor.stop();
    }
    if (mountedRef.current) {
      setAudioLevel(0);
      setAudioLevelAvailable(false);
    }
  }, []);

  const startAudioLevelMonitor = useCallback(
    () => {
      stopAudioLevelMonitor();
      const monitorGeneration = audioLevelMonitorGenerationRef.current;
      let monitor;

      try {
        monitor = createAudioLevelMonitor({
          onLevel: level => {
            if (
              mountedRef.current &&
              audioLevelMonitorGenerationRef.current === monitorGeneration
            ) {
              setAudioLevel(level);
            }
          },
          onAvailabilityChange: available => {
            if (
              mountedRef.current &&
              audioLevelMonitorGenerationRef.current === monitorGeneration
            ) {
              setAudioLevelAvailable(available);
            }
          }
        });
      } catch (error) {
        return;
      }

      if (!monitor || typeof monitor.start !== 'function') return;
      audioLevelMonitorRef.current = monitor;

      try {
        const startResult = monitor.start();
        if (startResult && typeof startResult.catch === 'function') {
          startResult.catch(() => {
            if (
              mountedRef.current &&
              audioLevelMonitorGenerationRef.current === monitorGeneration
            ) {
              setAudioLevel(0);
              setAudioLevelAvailable(false);
            }
          });
        }
      } catch (error) {
        stopAudioLevelMonitor();
      }
    },
    [createAudioLevelMonitor, stopAudioLevelMonitor]
  );

  useEffect(
    () => {
      mountedRef.current = true;

      return () => {
        mountedRef.current = false;
        stopAudioLevelMonitor();
        if (recognitionRef.current) {
          recognitionRef.current.abort();
        }
      };
    },
    [stopAudioLevelMonitor]
  );

  const checkOnDeviceAvailability = useCallback(
    async requestedLanguage => {
      const normalizedLanguage = normalizeBrowserRecognitionLanguage(
        requestedLanguage || language
      );
      if (!onDeviceSupported || !OnDeviceSpeechRecognitionImpl) {
        setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.unsupported);
        return ON_DEVICE_SPEECH_STATUS.unsupported;
      }

      setOnDeviceLanguage(normalizedLanguage);
      setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.checking);
      const resolved = await resolveOnDeviceSpeechRecognition(
        OnDeviceSpeechRecognitionImpl,
        normalizedLanguage
      );
      onDeviceResolvedLangRef.current = resolved.lang;
      if (mountedRef.current) setOnDeviceStatus(resolved.status);
      return resolved.status;
    },
    [OnDeviceSpeechRecognitionImpl, language, onDeviceSupported]
  );

  const installOnDeviceLanguage = useCallback(
    async requestedLanguage => {
      const normalizedLanguage = normalizeBrowserRecognitionLanguage(
        requestedLanguage || language
      );
      if (!onDeviceSupported || !OnDeviceSpeechRecognitionImpl) {
        setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.unsupported);
        return ON_DEVICE_SPEECH_STATUS.unsupported;
      }

      setOnDeviceLanguage(normalizedLanguage);
      setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.installing);
      const status = await installOnDeviceSpeechRecognition(
        OnDeviceSpeechRecognitionImpl,
        normalizedLanguage
      );
      if (status === ON_DEVICE_SPEECH_STATUS.available) {
        const resolved = await resolveOnDeviceSpeechRecognition(
          OnDeviceSpeechRecognitionImpl,
          normalizedLanguage
        );
        onDeviceResolvedLangRef.current = resolved.lang;
      }
      if (mountedRef.current) setOnDeviceStatus(status);
      return status;
    },
    [OnDeviceSpeechRecognitionImpl, language, onDeviceSupported]
  );

  useEffect(
    () => {
      if (!onDeviceSupported) {
        setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.unsupported);
        return undefined;
      }

      void checkOnDeviceAvailability(language);
      return undefined;
    },
    [checkOnDeviceAvailability, language, onDeviceSupported]
  );

  const startListening = useCallback(
    (onResult, options = {}) => {
      if (!isAvailable) {
        return;
      }

      if (recognitionRef.current) {
        const previous = recognitionRef.current;
        recognitionRef.current = null;
        previous.abort();
      }
      stopAudioLevelMonitor();

      setError(null);
      setRecognitionStatus(null);
      manualStopRef.current = null;
      setInterimText('');
      setLastInterimDraft('');
      latestInterimRef.current = '';
      onResultRef.current = onResult;

      const recognitionLanguage = normalizeBrowserRecognitionLanguage(
        options.language || language
      );
      const localLanguageReady =
        onDeviceStatus === ON_DEVICE_SPEECH_STATUS.available &&
        onDeviceLanguage === recognitionLanguage;
      const processLocally =
        options.processLocally === true ||
        (localLanguageReady && isBrowserOffline());

      if (options.processLocally === true && !localLanguageReady) {
        setError('设备内语音包尚未就绪，请先检查或下载');
        return;
      }

      const ActiveRecognitionImpl =
        processLocally && OnDeviceSpeechRecognitionImpl
          ? OnDeviceSpeechRecognitionImpl
          : SpeechRecognitionImpl;
      const usingSenseVoice = Boolean(ActiveRecognitionImpl?.__isSenseVoice);
      const recognition = usingSenseVoice
        ? new ActiveRecognitionImpl({
            ...options.captureOptions,
            ...(!processLocally && options.omniEligible === true && { omniEligible: true }),
            ...(options.weakVoiceSafeMode !== undefined && { weakVoiceSafeMode: options.weakVoiceSafeMode }),
            ...(options.slowSpeechPause !== undefined && { slowSpeechPause: options.slowSpeechPause }),
            ...(Number.isFinite(options.silenceEndpointSeconds) && {
              silenceEndpointSeconds: options.silenceEndpointSeconds
            })
          })
        : new ActiveRecognitionImpl();
      const isCurrentRecognition = () => recognitionRef.current === recognition;
      if (
        processLocally &&
        !Object.prototype.hasOwnProperty.call(recognition, 'processLocally') &&
        !('processLocally' in recognition)
      ) {
        setError('当前浏览器不能启动设备内语音识别');
        return;
      }
      const onDeviceLang =
        onDeviceLanguage === recognitionLanguage && onDeviceResolvedLangRef.current
          ? onDeviceResolvedLangRef.current
          : getOnDeviceLanguageCandidates(recognitionLanguage)[0];
      recognition.lang = usingSenseVoice
        ? recognitionLanguage === 'yue-HK'
          ? 'yue-HK'
          : 'auto'
        : processLocally
        ? onDeviceLang
        : recognitionLanguage;
      if (processLocally) recognition.processLocally = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.continuous = options.continuous === true;
      let nextFinalIndex = 0;
      const completedAudioAcknowledgements = [];
      let completedSenseVoiceText = '';
      let completedSenseVoiceLang;
      const completedConcepts = new Set();
      let recognitionError;

      if (usingSenseVoice) {
        recognition.onrecognitionstatus = ({ status }) => {
          if (mountedRef.current && isCurrentRecognition())
            setRecognitionStatus(status);
        };
      }

      recognition.onstart = () => {
        if (mountedRef.current && isCurrentRecognition()) {
          setIsListening(true);
          startAudioLevelMonitor();
        }
      };

      recognition.onresult = event => {
        if (!mountedRef.current || !isCurrentRecognition()) {
          return;
        }

        let interim = '';
        let finalText = '';
        let detectedLang =
          typeof event.detectedLang === 'string' && event.detectedLang.trim()
            ? event.detectedLang.trim().toLowerCase()
            : '';

        for (
          let resultIndex = event.resultIndex;
          resultIndex < event.results.length;
          resultIndex += 1
        ) {
          const result = event.results[resultIndex];
          const resultDetectedLang =
            (result &&
              typeof result.detectedLang === 'string' &&
              result.detectedLang.trim()) ||
            (result &&
              result[0] &&
              typeof result[0].detectedLang === 'string' &&
              result[0].detectedLang.trim()) ||
            detectedLang;
          if (resultDetectedLang && !detectedLang) {
            detectedLang = resultDetectedLang.toLowerCase();
          }
          if (result.isFinal) {
            const transcript = result[0].transcript.trim();
            const concepts = result.concepts;
            const metadata = {
              ...(resultDetectedLang && { detectedLang: resultDetectedLang.toLowerCase() }),
              ...(concepts?.length && { concepts })
            };
            if (recognition.continuous) {
              if (resultIndex >= nextFinalIndex) {
                nextFinalIndex = resultIndex + 1;
                const consume = onResultRef.current;
                if (transcript && consume) {
                  const accepted = Object.keys(metadata).length
                    ? consume(transcript, metadata)
                    : consume(transcript);
                  if (accepted !== false) event.acknowledge?.();
                }
                if (!isCurrentRecognition()) return;
              }
            } else {
              finalText += result[0].transcript;
              concepts?.forEach(term => completedConcepts.add(term));
            }
          } else {
            interim += result[0].transcript;
          }
        }

        if (interim) {
          latestInterimRef.current = interim.trim();
        }
        setInterimText(interim);

        if (finalText) {
          latestInterimRef.current = '';
          setLastInterimDraft('');
          setInterimText('');
          if (usingSenseVoice) {
            // Manual stop can drain more than one WAV. Single-shot consumers
            // should receive the whole utterance only once, when draining ends.
            if (event.acknowledge) completedAudioAcknowledgements.push(event.acknowledge);
            completedSenseVoiceText += finalText;
            completedSenseVoiceLang ||= detectedLang;
          } else {
            onResultRef.current?.(finalText.trim());
          }
        }
      };

      recognition.onerror = event => {
        if (!mountedRef.current || !isCurrentRecognition()) {
          return;
        }

        recognitionError = event.error;
        if (recognitionError === 'no-speech' && options.onRecoverableEnd)
          return;

        if (latestInterimRef.current) {
          setLastInterimDraft(latestInterimRef.current);
        }
        setIsListening(false);
        setInterimText('');
        stopAudioLevelMonitor();

        if (event.error === 'not-allowed') {
          setError('麦克风权限被拒绝，请在浏览器设置中允许访问麦克风');
        } else if (event.error === 'no-speech') {
          setError('未检测到语音，请重试');
        } else if (event.error === 'speech-detected-empty-text') {
          setError('检测到语音，但未能识别出文字，请重试');
        } else if (event.error === 'uncertain-numbers') {
          setError('没能听准数字，请对方重说一次。');
        } else if (event.error === 'storage-full') {
          setError('录音存储已暂停，请释放空间后重试同步。');
        } else if (
          event.error === 'language-not-supported' ||
          event.error === 'language-unavailable'
        ) {
          setOnDeviceStatus(ON_DEVICE_SPEECH_STATUS.downloadable);
          setError('设备内语音包不可用，请重新检查或下载');
        } else if (event.error !== 'aborted') {
          setError('语音识别失败，请重试');
        }
      };

      recognition.onend = () => {
        if (!mountedRef.current || !isCurrentRecognition()) {
          return;
        }

        stopAudioLevelMonitor();
        recognitionRef.current = null;
        activeIsSenseVoiceRef.current = false;
        const text = completedSenseVoiceText.trim();
        const consume = onResultRef.current;
        if (text && consume) {
          const metadata = {
            ...(completedSenseVoiceLang && { detectedLang: completedSenseVoiceLang }),
            ...(completedConcepts.size && { concepts: [...completedConcepts] })
          };
          const accepted = Object.keys(metadata).length ? consume(text, metadata) : consume(text);
          if (accepted !== false) completedAudioAcknowledgements.forEach(acknowledge => acknowledge());
          if (recognitionRef.current) return;
        }
        if (
          manualStopRef.current !== recognition &&
          (!recognitionError || recognitionError === 'no-speech') &&
          options.onRecoverableEnd?.()
        )
          return;
        if (recognitionError === 'no-speech' && options.onRecoverableEnd) {
          setError('未检测到语音，请重试');
        }
        setIsListening(false);
        setInterimText('');
      };

      recognitionRef.current = recognition;
      activeIsSenseVoiceRef.current = usingSenseVoice;

      try {
        recognition.start();
      } catch (error) {
        recognitionRef.current = null;
        activeIsSenseVoiceRef.current = false;
        setIsListening(false);
        setInterimText('');
        stopAudioLevelMonitor();
        setError('无法启动语音识别，请重试');
      }
    },
    [
      OnDeviceSpeechRecognitionImpl,
      SpeechRecognitionImpl,
      isAvailable,
      language,
      onDeviceLanguage,
      onDeviceStatus,
      startAudioLevelMonitor,
      stopAudioLevelMonitor
    ]
  );

  const abortListening = useCallback(
    () => {
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      activeIsSenseVoiceRef.current = false;
      recognition?.abort();
      stopAudioLevelMonitor();
      if (mountedRef.current) {
        setIsListening(false);
        setInterimText('');
      }
    },
    [stopAudioLevelMonitor]
  );

  const stopListening = useCallback(
    () => {
      const recognition = recognitionRef.current;
      if (!recognition || manualStopRef.current === recognition) return;
      manualStopRef.current = recognition;
      const isActiveSenseVoice = activeIsSenseVoiceRef.current;
      if (!isActiveSenseVoice) {
        recognitionRef.current = null;
        activeIsSenseVoiceRef.current = false;
      }
      recognition.stop();
      stopAudioLevelMonitor();
      if (mountedRef.current && !isActiveSenseVoice) {
        setIsListening(false);
        setInterimText('');
      }
    },
    [stopAudioLevelMonitor]
  );

  return {
    isAvailable,
    isSenseVoice: Boolean(SpeechRecognitionImpl?.__isSenseVoice),
    isListening,
    interimText,
    lastInterimDraft,
    error,
    recognitionStatus,
    audioRecoveryAvailable,
    finalizesOnStop: Boolean(SpeechRecognitionImpl?.__isSenseVoice),
    audioLevel,
    audioLevelAvailable,
    onDeviceSupported,
    onDeviceStatus,
    onDeviceLanguage,
    checkOnDeviceAvailability,
    installOnDeviceLanguage,
    pressToRecord: SpeechRecognitionImpl?.pressToRecord,
    pendingAudioResults: enabled ? pendingAudioResults : [],
    acknowledgeAudioResult: SpeechRecognitionImpl?.acknowledgeAudioResult,
    abandonAudioResult: SpeechRecognitionImpl?.abandonAudioResult,
    retryAudioOutbox: SpeechRecognitionImpl?.retryOutbox,
    startListening,
    stopListening,
    abortListening
  };
}
