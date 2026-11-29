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
import { appendPriceReply } from './priceQuote';

export const ListenNumbersContext = createContext(null);

export function ListenNumbersProvider({ children }) {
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
  const activeSession = useRef(null);
  const audioPlayer = useRef(null);

  const {
    isAvailable,
    isListening,
    interimText,
    audioLevel,
    error: speechError,
    startListening,
    stopListening
  } = useCommunicationSpeechRecognition(language);

  const abortSession = useCallback(
    () => {
      activeSession.current = null;
      audioPlayer.current?.stop();
      audioPlayer.current = null;
      stopListening();
    },
    [stopListening]
  );

  const handleSpeechResult = useCallback((session, finalText) => {
    if (activeSession.current !== session) return;
    const text = (finalText || '').trim();
    if (!text) return;
    setRawTranscript(previous => (previous ? `${previous}，${text}` : text));
    if (session.scene) {
      const reply = appendPriceReply(session.cards || [], text);
      session.cards = reply.cards;
      session.heardNumbers = reply.cards.length > 0;
      latestQuote.current = session.heardNumbers
        ? { scene: session.scene, cards: reply.cards }
        : null;
      setRecognizedItems(reply.cards);
      if (reply.hasConflict) setHasConflict(true);
    } else {
      const items = extractSpokenNumbers(text);
      if (items.hasConflict) setHasConflict(true);
      session.heardNumbers ||= items.length > 0;
      if (items.length) setRecognizedItems(previous => [...previous, ...items]);
    }
  }, []);

  const clearResults = useCallback(() => {
    if (latestQuote.current) setLastQuote(latestQuote.current);
    latestQuote.current = null;
    setErrorType(null);
    setRecognizedItems([]);
    setRawTranscript('');
    setHasConflict(false);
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
      if (activeSession.current === session) setStatus('listening');
    },
    [abortSession, handleSpeechResult, isAvailable, language, startListening]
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
          beginListening(session);
        });
    },
    [abortSession, beginListening, clearResults, history]
  );

  const startAndNavigate = useCallback(
    () => {
      restartListening(null);
      history.push('/listen-numbers', { fromBoard: true });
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
    },
    [abortSession, language]
  );

  const stop = useCallback(
    () => {
      const session = activeSession.current;
      abortSession();
      setStatus(current => {
        if (current === 'listening' || current === 'playing') {
          if (session?.heardNumbers) return 'success';
          return 'no-numbers';
        }
        return current;
      });
    },
    [abortSession]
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
        activeSession.current = null;
        setStatus(session.heardNumbers ? 'success' : 'no-numbers');
      }
    },
    [abortSession, isListening, speechError, status]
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
        setLastQuote(null);
        setPriceScene(null);
        setStatus('idle');
        setRawTranscript('');
        setRecognizedItems([]);
        setErrorType(null);
      }
    },
    [location.pathname, abortSession]
  );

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
    priceMode: Boolean(priceScene),
    priceScene,
    lastQuote,
    hasConflict,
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
