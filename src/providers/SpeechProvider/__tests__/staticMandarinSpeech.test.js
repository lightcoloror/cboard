test('a watchdog fallback reuses the element primed in the gesture for every clip', async () => {
  const originalAudio = window.Audio;
  const originalContext = window.AudioContext;
  const originalFetch = global.fetch;
  const cleanups = [];
  const played = [];
  let inGesture = true;
  let unlockedElement;
  let playback;
  jest.useFakeTimers();
  window.Audio = jest.fn(() => ({
    play() {
      if (inGesture && this.src.startsWith('data:audio/wav')) {
        expect(this.muted).not.toBe(true);
        unlockedElement = this;
        return Promise.resolve();
      }
      if (this !== unlockedElement)
        return Promise.reject(Object.assign(new Error(), { name: 'NotAllowedError' }));
      played.push(this.src);
      expect(this.defaultPlaybackRate).toBe(1.25);
      expect(this.playbackRate).toBe(1.25);
      expect(this.volume).toBe(0.75);
      return Promise.resolve();
    },
    pause: jest.fn(),
    removeAttribute: jest.fn(),
    load: jest.fn()
  }));
  window.AudioContext = jest.fn(() => ({ state: 'running' }));
  global.fetch = jest.fn(async () => { throw new Error('No complete response'); });

  try {
    let speech;
    jest.isolateModules(() => { speech = require('../staticMandarinSpeech'); });
    const plan = speech.planStaticMandarin('我，你，水');
    const context = speech.unlockStaticMandarin();
    expect(unlockedElement).toBeDefined();
    expect(window.Audio).toHaveBeenCalledTimes(1);
    inGesture = false;

    setTimeout(() => {
      playback = speech.playStaticMandarin(plan, context, { rate: 1.25, volume: 0.75 }, {
        onCleanup: cleanup => cleanups.push(cleanup),
        isCurrent: () => true
      });
    }, 1200);
    await Promise.resolve();
    expect(played).toEqual([]);
    jest.advanceTimersByTime(1200);
    for (let i = 0; i < 12; i++) await Promise.resolve();

    for (const clip of plan) {
      expect(played[played.length - 1]).toBe(clip);
      unlockedElement.onended();
      await Promise.resolve();
    }
    expect(played).toEqual(plan);
    expect(window.Audio).toHaveBeenCalledTimes(1);
    await expect(playback).resolves.toEqual({ ok: true });
  } finally {
    cleanups.forEach(cleanup => cleanup());
    jest.useRealTimers();
    window.Audio = originalAudio;
    window.AudioContext = originalContext;
    global.fetch = originalFetch;
  }
});
