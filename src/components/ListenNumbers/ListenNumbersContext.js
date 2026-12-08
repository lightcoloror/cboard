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
import { extractSpokenNumbers } from '../../common/communicationSupport/spokenNumbers';
import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';
import { appendPriceReply, detectPromoBroadcast } from './priceQuote';

const PROMPT_TAIL_COOLDOWN_MS = 200;
const PROMO_MEMORY_TTL_MS = 25000;
const INACTIVITY_TIMEOUT_MS = 90000;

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
  const promptCooldownTimer = useRef(null);
  const inactivityTimer = useRef(null);
  const promoMemoryRef = useRef([]);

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

  const abortSession = useCallback(
    () => {
      activeSession.current = null;
      drainingSession.current = null;
      clearTimers();
      audioPlayer.current?.stop();
      audioPlayer.current = null;
      if (typeof cancelListening === 'function') {
        cancelListening();
      } else {
        stopListening();
      }
    },
    [cancelListening, clearTimers, stopListening]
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
      if (typeof window !== 'undefined') {
        window.__tuyujiaUnlockSenseVoiceAudioContext?.();
      }
      abortSession();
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
      history.push('/listen-numbers', { fromBoard: true });
      restartListening(null);
    },
    [history, restartListening]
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
      audioPlayer.current?.stop();
      audioPlayer.current = null;
      stopListening();
      setStatus(current => {
        if (current === 'listening' || current === 'playing') {
          if (session?.heardNumbers) return 'success';
          return 'no-numbers';
        }
        return current;
      });
    },
    [clearTimers, stopListening]
  );

  useEffect(
    () => {
      const session = activeSession.current;
      if (status !== 'listening' || !session) return;
      if (speechError) {
        abortSession();
        setStatus('error');
        setErrorType(speechError);
      } else if (isListening) {
        session.started = true;
      } else if (session.started) {
        clearTimers();
        activeSession.current = null;
        setStatus(session.heardNumbers ? 'success' : 'no-numbers');
      }
    },
    [abortSession, clearTimers, isListening, speechError, status]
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

  useEffect(() => () => clearTimers(), [clearTimers]);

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
