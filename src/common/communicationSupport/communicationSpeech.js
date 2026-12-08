import { useCallback, useEffect, useState } from 'react';
import API from '../../api';
import { useBrowserSpeechRecognition } from './browserSpeech';
import { useCordovaSpeechRecognition } from './cordovaSpeech';

const PRICE_OMNI_TIMEOUT_MS = 2400;

export async function recognizeCommunicationAudio(
  audio,
  { signal, recognizeOmni, transcribe, vocabulary = [], purpose, acceptsOmni }
) {
  if (signal?.aborted) return null;
  if (recognizeOmni) {
    try {
      const result = await recognizeOmni(audio, vocabulary, signal, {
        purpose,
        ...(purpose === 'price' && { timeout: PRICE_OMNI_TIMEOUT_MS })
      });
      if (signal?.aborted) return null;
      const text = typeof result?.transcript === 'string'
        ? result.transcript.trim()
        : '';
      const concepts = Array.isArray(result?.concepts)
        ? result.concepts.filter(concept => typeof concept === 'string' && concept.trim())
        : [];
      const reply = { text, concepts, purpose: result?.purpose };
      if (text && !result.needClarify && (!acceptsOmni || acceptsOmni(reply))) {
        return reply;
      }
    } catch (_) {
      // Transcribe the same recording if the primary provider fails.
    }
  }
  return signal?.aborted ? null : transcribe(audio, signal);
}

export function useCommunicationSpeechRecognition(
  language = 'zh-CN',
  { accountId = '' } = {}
) {
  const cordovaSpeech = useCordovaSpeechRecognition(language);
  const browserSpeech = useBrowserSpeechRecognition(language, {
    enabled: !cordovaSpeech.isPluginPresent
  });
  const speech = cordovaSpeech.isPluginPresent ? cordovaSpeech : browserSpeech;
  const [authorizedAccountId, setAuthorizedAccountId] = useState('');
  useEffect(() => {
    setAuthorizedAccountId('');
    if (!accountId) return undefined;
    const controller = new AbortController();
    API.getCommunicationAiHealth({ signal: controller.signal })
      .then(health => {
        if (!controller.signal.aborted && health?.omniAudioConfigured === true) {
          setAuthorizedAccountId(accountId);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [accountId]);

  const { startListening } = speech;
  const cancelListening = speech.cancelListening || speech.stopListening;
  useEffect(() => () => cancelListening?.(), [accountId, cancelListening]);
  const omniAudioAvailable = Boolean(accountId && authorizedAccountId === accountId);
  const recognizeAudioFile = useCallback(
    (audio, options) => recognizeCommunicationAudio(audio, {
      ...options,
      recognizeOmni: omniAudioAvailable
        ? (...args) => API.understandCommunicationOmniAudio(...args)
        : null
    }),
    [omniAudioAvailable]
  );

  const startRoutedListening = useCallback(
    (onResult, { vocabulary, acceptsOmni, purpose, ...options } = {}) =>
      startListening(onResult, {
        ...options,
        vocabulary,
        ...(omniAudioAvailable && !options.processLocally && {
          omniTimeoutMs: purpose === 'price' ? PRICE_OMNI_TIMEOUT_MS : 0,
          recognizeAudio: (audio, signal, transcribe) => recognizeAudioFile(
            audio, { signal, transcribe, vocabulary, acceptsOmni, purpose }
          )
        })
      }),
    [omniAudioAvailable, recognizeAudioFile, startListening]
  );

  return {
    ...speech,
    startListening: startRoutedListening,
    recognizeAudioFile,
    omniAudioAvailable,
    microphoneOmniAvailable: omniAudioAvailable && speech.isSenseVoice
  };
}
