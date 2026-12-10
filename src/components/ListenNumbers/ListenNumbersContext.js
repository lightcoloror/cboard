import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback
} from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import { useCommunicationSpeechRecognition } from '../../common/communicationSupport/communicationSpeech';
import {
  callCordovaSpeechRecognition,
  getCordovaSpeechRecognitionPlugin
} from '../../common/communicationSupport/cordovaSpeech';
import { extractSpokenNumbers } from '../../common/communicationSupport/spokenNumbers';
import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';
import { appendPriceReply, detectPromoBroadcast } from './priceQuote';

const PROMPT_TAIL_COOLDOWN_MS = 200;
const PROMO_MEMORY_TTL_MS = 25000;
const INACTIVITY_TIMEOUT_MS = 90000;
export const LISTEN_NUMBERS_MIC_AUTHORIZED_KEY =
  'tuyujia_listen_numbers_mic_authorized_v1';

function readStoredMicAuthorization() {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage?.getItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY) === '1'
    );
  } catch (error) {
    return false;
  }
}

function writeStoredMicAuthorization(authorized) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (authorized) {
      window.localStorage.setItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY, '1');
    } else {
      window.localStorage.removeItem(LISTEN_NUMBERS_MIC_AUTHORIZED_KEY);
    }
  } catch (error) {
    // Ignore storage restrictions.
  }
}

function isMicPermissionError(message) {
  return /权限|permission|denied|not-allowed|not authorized/i.test(
    String(message || '')
  );
}

/**
 * Request microphone access inside a user gesture and release the stream right away.
 */
export async function requestMicrophoneAuthorization({ isAbandoned } = {}) {
  const finish = state => {
    if (isAbandoned?.()) return { granted: false, state: 'abandoned' };
    const granted = state === 'granted';
    if (granted || state === 'denied') writeStoredMicAuthorization(granted);
    return { granted, state };
  };

  if (typeof window !== 'undefined') {
    window.__tuyujiaUnlockSenseVoiceAudioContext?.();
  }

  const cordovaPlugin = getCordovaSpeechRecognitionPlugin();
  if (cordovaPlugin) {
    try {
      const hasPermission = await callCordovaSpeechRecognition(
        cordovaPlugin,
        'hasPermission'
      );
      if (isAbandoned?.()) return finish('abandoned');
      if (!hasPermission) {
        const requested = await callCordovaSpeechRecognition(
          cordovaPlugin,
          'requestPermission'
        );
        if (requested === false) {
          return finish('denied');
        }
      }
      return finish('granted');
    } catch (error) {
      if (isMicPermissionError(error?.message || error)) {
        return finish('denied');
      }
      return finish('unavailable');
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  ) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stream && typeof stream.getTracks === 'function') {
        stream.getTracks().forEach(track => {
          try {
            track?.stop?.();
          } catch (stopError) {
            // Ignore track stop errors after authorization check.
          }
        });
      }
      return finish('granted');
    } catch (error) {
      if (
        ['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(
          error?.name
        ) ||
        isMicPermissionError(error?.message || error)
      ) {
        return finish('denied');
      }
      return finish('unavailable');
    }
  }

  return finish('unavailable');
}

export const ListenNumbersContext = createContext(null);

export function ListenNumbersProvider({ children, accountId }) {
  const history = useHistory();
  const location = useLocation();

  const [language, setLanguage] = useState('zh-CN');
  const [status, setStatus] = useState('idle');
  const [errorType, setErrorType] = useState(null);
  const [recognizedItems, setRecognizedItems] = useState([]);
  const [rawTranscript, setRawTranscript] = useState('');
  const [priceScene, setPriceScene] = useState(null);
  const [lastQuote, setLastQuote] = useState(null);
  const latestQuote = useRef(null);
  const [hasConflict, setHasConflict] = useState(false);
  const [promoIgnoredNotice, setPromoIgnoredNotice] = useState(null);
  const activeSession = useRef(null);
  const drainingSession = useRef(null);
  const audioPlayer = useRef(null);
  const prewarmedContext = useRef(null);
  const promptCooldownTimer = useRef(null);
  const inactivityTimer = useRef(null);
  const promoMemoryRef = useRef([]);
  const browserPermissionRef = useRef(null);
  const storedAuthorizedRef = useRef(readStoredMicAuthorization());
  const [hasMicPermission, setHasMicPermission] = useState(
    () => storedAuthorizedRef.current
  );

  const isMicAuthorized = useCallback(
    () =>
      browserPermissionRef.current !== null
        ? browserPermissionRef.current === 'granted'
        : storedAuthorizedRef.current,
    []
  );

  const syncMicPermission = useCallback(
    () => {
      const granted = isMicAuthorized();
      setHasMicPermission(granted);
      return granted;
    },
    [isMicAuthorized]
  );

  const requestMicPermission = useCallback(
    async options => {
      const result = await requestMicrophoneAuthorization(options);
      if (options?.isAbandoned?.()) return result;
      if (result.granted) {
        browserPermissionRef.current = 'granted';
        storedAuthorizedRef.current = true;
        writeStoredMicAuthorization(true);
        syncMicPermission();
      } else if (result.state === 'denied') {
        browserPermissionRef.current = 'denied';
        storedAuthorizedRef.current = false;
        writeStoredMicAuthorization(false);
        syncMicPermission();
      } else {
        syncMicPermission();
      }
      return result;
    },
    [syncMicPermission]
  );

  useEffect(
    () => {
      let alive = true;
      let permissionStatus = null;
      let handleChange = null;
      const applyPermissionState = state => {
        if (!alive) return;
        if (!['granted', 'prompt', 'denied'].includes(state)) return;
        browserPermissionRef.current = state;
        const granted = state === 'granted';
        storedAuthorizedRef.current = granted;
        writeStoredMicAuthorization(granted);
        syncMicPermission();
      };

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.permissions?.query === 'function'
      ) {
        Promise.resolve(navigator.permissions.query({ name: 'microphone' }))
          .then(result => {
            if (!alive || !result) return;
            permissionStatus = result;
            applyPermissionState(result.state);
            if (typeof result.addEventListener === 'function') {
              handleChange = () => applyPermissionState(result.state);
              result.addEventListener('change', handleChange);
            }
          })
          .catch(() => {});
      } else if (
        typeof window !== 'undefined' &&
        typeof window.plugins?.speechRecognition?.hasPermission === 'function'
      ) {
        try {
          window.plugins.speechRecognition.hasPermission(
            hasPermission => {
              applyPermissionState(hasPermission ? 'granted' : 'prompt');
            },
            () => {}
          );
        } catch (error) {
          // Ignore Cordova plugin check errors.
        }
      }

      return () => {
        alive = false;
        if (
          permissionStatus &&
          handleChange &&
          typeof permissionStatus.removeEventListener === 'function'
        ) {
          permissionStatus.removeEventListener('change', handleChange);
        }
      };
    },
    [syncMicPermission]
  );

  const {
    isAvailable,
    isListening,
    interimText,
    audioLevel,
    error: speechError,
    startListening,
    stopListening,
    cancelListening,
    microphoneOmniAvailable
  } = useCommunicationSpeechRecognition(language, { accountId });

  const clearTimers = useCallback(() => {
    if (promptCooldownTimer.current) {
      clearTimeout(promptCooldownTimer.current);
      promptCooldownTimer.current = null;
    }
    if (inactivityTimer.current) {
      clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    }
  }, []);

  const releasePromptAudio = useCallback(() => {
    const player = audioPlayer.current;
    audioPlayer.current = null;
    player?.stop();
    const context = prewarmedContext.current;
    prewarmedContext.current = null;
    if (!context) return;
    if (window.__tuyujiaReleaseSenseVoiceAudioContext) {
      window.__tuyujiaReleaseSenseVoiceAudioContext(context);
    } else if (context.state !== 'closed') {
      void context.close?.().catch?.(() => {});
    }
  }, []);

  const abortSession = useCallback(
    () => {
      activeSession.current = null;
      drainingSession.current = null;
      clearTimers();
      releasePromptAudio();
      if (typeof cancelListening === 'function') {
        cancelListening();
      } else {
        stopListening();
      }
    },
    [cancelListening, clearTimers, releasePromptAudio, stopListening]
  );

  const scheduleInactivityStop = useCallback(
    session => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      inactivityTimer.current = setTimeout(() => {
        inactivityTimer.current = null;
        if (activeSession.current !== session) return;
        abortSession();
        setStatus(session.heardNumbers ? 'success' : 'no-numbers');
      }, INACTIVITY_TIMEOUT_MS);
    },
    [abortSession]
  );

  const recordPromoSignatures = useCallback((signatures, now) => {
    if (!Array.isArray(signatures) || signatures.length === 0) return;
    const expiresAt = now + PROMO_MEMORY_TTL_MS;
    const active = promoMemoryRef.current.filter(
      entry => entry.expiresAt > now
    );
    const bySig = new Map(active.map(entry => [entry.signature, entry]));
    for (const signature of signatures) {
      bySig.set(signature, { signature, expiresAt });
    }
    promoMemoryRef.current = Array.from(bySig.values());
  }, []);

  const handleSpeechResult = useCallback(
    (session, finalText) => {
      const isActive = activeSession.current === session;
      const isDraining = drainingSession.current === session;
      if (!isActive && !isDraining) return;
      const text = (finalText || '').trim();
      if (!text) return;
      if (isActive) {
        scheduleInactivityStop(session);
      }
      setRawTranscript(previous => (previous ? `${previous}，${text}` : text));

      const now = Date.now();
      const activePromoMemory = promoMemoryRef.current.filter(
        entry => entry.expiresAt > now
      );
      promoMemoryRef.current = activePromoMemory;

      if (session.scene) {
        const reply = appendPriceReply(session.cards || [], text, {
          promoSignatures: activePromoMemory,
          now
        });
        if (reply.ignoredPromo) {
          recordPromoSignatures(reply.promoSignatures, now);
          setPromoIgnoredNotice('已忽略疑似促销广播，请靠近摊主听报价');
          return;
        }
        session.cards = reply.cards;
        session.heardNumbers = reply.cards.length > 0;
        latestQuote.current = session.heardNumbers
          ? { scene: session.scene, cards: reply.cards }
          : null;
        setRecognizedItems(reply.cards);
        if (reply.cards.length > 0) {
          setPromoIgnoredNotice(null);
          if (isDraining) setStatus('success');
        }
        if (reply.hasConflict) setHasConflict(true);
      } else {
        const promo = detectPromoBroadcast(text, {
          promoSignatures: activePromoMemory,
          now,
          isPriceQuestion: false
        });
        if (promo.isPromo) {
          recordPromoSignatures(promo.signatures, now);
          setPromoIgnoredNotice('已忽略疑似促销广播，请靠近摊主听报价');
          return;
        }
        const items = extractSpokenNumbers(text);
        if (items.hasConflict) setHasConflict(true);
        session.heardNumbers ||= items.length > 0;
        if (items.length) {
          setPromoIgnoredNotice(null);
          setRecognizedItems(previous => [...previous, ...items]);
          if (isDraining) setStatus('success');
        }
      }
    },
    [recordPromoSignatures, scheduleInactivityStop]
  );

  const clearResults = useCallback(() => {
    if (latestQuote.current) setLastQuote(latestQuote.current);
    latestQuote.current = null;
    setErrorType(null);
    setRecognizedItems([]);
    setRawTranscript('');
    setHasConflict(false);
    setPromoIgnoredNotice(null);
  }, []);

  const beginListening = useCallback(
    session => {
      if (!isAvailable) {
        abortSession();
        setStatus('error');
        setErrorType('当前设备无法收听。');
        return;
      }
      const startedAt = performance.now();
      let resumeCount = 0;
      const listen = () => {
        startListening(text => handleSpeechResult(session, text), {
          language,
          continuous: true,
          purpose: 'price',
          acceptsOmni: ({ text, purpose }) =>
            purpose === 'price' && extractSpokenNumbers(text).length > 0,
          onRecoverableEnd: () => {
            if (
              activeSession.current !== session ||
              document.hidden ||
              resumeCount >= 3 ||
              performance.now() - startedAt >= 60000
            )
              return false;
            resumeCount += 1;
            listen();
            return true;
          }
        });
      };
      listen();
      if (activeSession.current === session) {
        setStatus('listening');
        scheduleInactivityStop(session);
      }
    },
    [
      abortSession,
      handleSpeechResult,
      isAvailable,
      language,
      scheduleInactivityStop,
      startListening
    ]
  );

  const restartListening = useCallback(
    (scene = priceScene) => {
      if (!isAvailable) return;
      abortSession();
      clearResults();
      setPriceScene(scene);
      const session = { scene };
      activeSession.current = session;
      beginListening(session);
    },
    [abortSession, beginListening, clearResults, isAvailable, priceScene]
  );

  const askPrice = useCallback(
    scene => {
      if (!['item', 'total'].includes(scene) || audioPlayer.current) return;
      abortSession();
      if (typeof window !== 'undefined') {
        prewarmedContext.current = window.__tuyujiaUnlockSenseVoiceAudioContext?.();
      }
      clearResults();
      setPriceScene(scene);
      const session = { scene };
      activeSession.current = session;
      setStatus('playing');
      const player = createBrowserExpressionAudio();
      audioPlayer.current = player;
      void player
        .play(`${process.env.PUBLIC_URL || ''}/audio/ask-${scene}-price.wav`)
        .then(result => {
          if (
            activeSession.current !== session ||
            history.location.pathname !== '/listen-numbers' ||
            document.hidden
          )
            return;
          audioPlayer.current = null;
          if (!result.ok) {
            abortSession();
            setStatus('error');
            setErrorType('问价声音播放失败，请再点一次。');
            return;
          }
          promptCooldownTimer.current = setTimeout(() => {
            promptCooldownTimer.current = null;
            if (
              activeSession.current !== session ||
              history.location.pathname !== '/listen-numbers' ||
              document.hidden
            )
              return;
            beginListening(session);
          }, PROMPT_TAIL_COOLDOWN_MS);
        });
    },
    [abortSession, beginListening, clearResults, history]
  );

  const startAndNavigate = useCallback(
    () => {
      const canAutoStart = isAvailable && isMicAuthorized();
      history.push('/listen-numbers', { fromBoard: true });
      if (canAutoStart) {
        restartListening(null);
      } else {
        if (
          activeSession.current ||
          drainingSession.current ||
          audioPlayer.current
        ) {
          abortSession();
        }
        clearResults();
        setPriceScene(null);
        setStatus('idle');
      }
    },
    [
      abortSession,
      clearResults,
      history,
      isAvailable,
      isMicAuthorized,
      restartListening
    ]
  );

  const changeLanguage = useCallback(
    newLang => {
      if (newLang === language) return;
      abortSession();
      setLanguage(newLang);
      setStatus('idle');
      setRecognizedItems([]);
      setRawTranscript('');
      setErrorType(null);
      setHasConflict(false);
      setPromoIgnoredNotice(null);
    },
    [abortSession, language]
  );

  const stop = useCallback(
    () => {
      const session = activeSession.current;
      activeSession.current = null;
      drainingSession.current = session;
      clearTimers();
      releasePromptAudio();
      stopListening();
      setStatus(current => {
        if (current === 'listening' || current === 'playing') {
          if (session?.heardNumbers) return 'success';
          return 'no-numbers';
        }
        return current;
      });
    },
    [clearTimers, releasePromptAudio, stopListening]
  );

  useEffect(
    () => {
      const session = activeSession.current;
      if (status !== 'listening' || !session) return;
      if (speechError) {
        abortSession();
        setStatus('error');
        setErrorType(speechError);
        if (isMicPermissionError(speechError)) {
          storedAuthorizedRef.current = false;
          writeStoredMicAuthorization(false);
          if (browserPermissionRef.current === 'granted') {
            browserPermissionRef.current = 'denied';
          }
          syncMicPermission();
        }
      } else if (isListening) {
        session.started = true;
        storedAuthorizedRef.current = true;
        writeStoredMicAuthorization(true);
        if (browserPermissionRef.current !== 'granted') {
          browserPermissionRef.current = 'granted';
        }
        syncMicPermission();
      } else if (session.started) {
        clearTimers();
        activeSession.current = null;
        setStatus(session.heardNumbers ? 'success' : 'no-numbers');
      }
    },
    [
      abortSession,
      clearTimers,
      isListening,
      speechError,
      status,
      syncMicPermission
    ]
  );

  useEffect(
    () => {
      const onVisibilityChange = event => {
        if (
          history.location.pathname === '/listen-numbers' &&
          (event.type === 'pagehide' || document.visibilityState === 'hidden')
        )
          stop();
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('pagehide', onVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('pagehide', onVisibilityChange);
      };
    },
    [history, stop]
  );

  const prevPathRef = useRef(location.pathname);
  useEffect(
    () => {
      const prev = prevPathRef.current;
      const curr = location.pathname;
      prevPathRef.current = curr;
      if (prev === '/listen-numbers' && curr !== '/listen-numbers') {
        abortSession();
        latestQuote.current = null;
        promoMemoryRef.current = [];
        setLastQuote(null);
        setPriceScene(null);
        setStatus('idle');
        setRawTranscript('');
        setRecognizedItems([]);
        setErrorType(null);
        setPromoIgnoredNotice(null);
      }
    },
    [location.pathname, abortSession]
  );

  const abortOnUnmount = useRef(abortSession);
  abortOnUnmount.current = abortSession;
  useEffect(() => () => abortOnUnmount.current(), []);

  const value = {
    language,
    changeLanguage,
    status,
    errorType,
    recognizedItems,
    rawTranscript,
    interimText,
    audioLevel,
    isListening,
    isAvailable,
    microphoneOmniAvailable,
    priceMode: Boolean(priceScene),
    priceScene,
    lastQuote,
    hasConflict,
    promoIgnoredNotice,
    hasMicPermission,
    requestMicPermission,
    startAndNavigate,
    restartListening,
    askPrice,
    stopListening: stop
  };

  return (
    <ListenNumbersContext.Provider value={value}>
      {children}
    </ListenNumbersContext.Provider>
  );
}

export function useListenNumbers() {
  return useContext(ListenNumbersContext);
}
