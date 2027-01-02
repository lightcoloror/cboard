import { browserTurnInterruptCoordinator as turns } from './turnInterruptCoordinator';

// Browser adapter for the existing CBoard Output Audio/onended contract.
// The shared coordinator owns sequence order, fallback and cancellation policy.
export function createBrowserExpressionAudio(createAudio = () => new Audio()) {
  let finishActive = null;
  const stop = () => {
    if (finishActive)
      finishActive({ ok: false, reason: 'stopped', message: '朗读已停止。' });
  };
  return {
    stop,
    play(source, { rate = 1, type } = {}) {
      stop();
      return new Promise(resolve => {
        const token = turns.playbackToken();
        const unregister = turns.registerPlayback(stop);
        if (!unregister) {
          resolve({ ok: false, reason: 'stopped', message: '朗读已停止。' });
          return;
        }
        let audio,
          timer,
          done = false;
        const finish = result => {
          if (done) return;
          done = true;
          unregister();
          clearTimeout(timer);
          if (finishActive === finish) finishActive = null;
          if (audio) {
            audio.onended = null;
            audio.onerror = null;
            try {
              audio.pause();
            } catch (_) {
              /* A failed audio device must still settle playback. */
            }
          }
          resolve(
            turns.accepts(token)
              ? result
              : { ok: false, reason: 'stopped', message: '朗读已停止。' }
          );
        };
        finishActive = finish;
        try {
          const attachAndPlay = created => {
            if (done) return;
            audio = created;
            audio.onended = () => finish({ ok: true, message: '录音已播报。' });
            audio.onerror = () =>
              finish({
                ok: false,
                reason: 'playback',
                message: '录音无法播放。'
              });
            audio.src = source;
            audio.playbackRate = rate;
            timer = setTimeout(
              () =>
                finish({
                  ok: false,
                  reason: 'timeout',
                  message: '录音播报超时。'
                }),
              60000
            );
            const playing = audio.play();
            if (playing?.catch) playing.catch(failPlayback);
          };
          // Let existing callers retain a format-specific decoder (CBoard's
          // Safari OGV path); ordinary Audio factories may ignore the source.
          const created = createAudio(source, type);
          if (created && typeof created.then === 'function') {
            created.then(attachAndPlay, failPlayback);
          } else {
            attachAndPlay(created);
          }
        } catch (error) {
          failPlayback(error);
        }

        function failPlayback(error) {
          finish({
            ok: false,
            reason: error?.name === 'NotAllowedError' ? 'autoplay_blocked' : 'playback',
            message: '录音无法播放。'
          });
        }
      });
    }
  };
}
