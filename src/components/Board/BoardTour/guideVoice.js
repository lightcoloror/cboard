import { useCallback, useEffect, useRef, useState } from 'react';
import {
  planStaticMandarin,
  playStaticMandarin,
  unlockStaticMandarin
} from '../../../providers/SpeechProvider/staticMandarinSpeech';

// Narration is separate from patient speech. It must never enter a draft,
// trigger cloud fallback or complete the real-tap exercise.
export function useGuideVoice(volume = 1) {
  const active = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const stop = useCallback(() => {
    const job = active.current;
    active.current = null;
    if (job) job.cleanups.forEach(cleanup => cleanup());
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [stop]);

  const play = useCallback(async (text, after) => {
    stop();
    const job = { cleanups: [] };
    active.current = job;
    const current = () => active.current === job;
    let ok = false;
    try {
      const plan = planStaticMandarin(text);
      if (plan?.length && volume > 0 && !document.hidden) {
        const result = await playStaticMandarin(
          plan, unlockStaticMandarin(), { rate: 1, volume },
          { isCurrent: current, onCleanup: fn => job.cleanups.push(fn) }
        );
        ok = result?.ok === true;
      }
    } catch (_) {
      // Mobile browsers can require a gesture. The replay button retries.
    }
    if (!current()) return;
    stop();
    setBlocked(!ok);
    after?.(ok);
  }, [stop, volume]);

  return { play, stop, blocked };
}
