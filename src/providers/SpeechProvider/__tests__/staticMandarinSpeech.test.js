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

test('U3-T05 plans offline static Mandarin MP3 clips on disk for all pain-scale phrases and body+pain combinations', () => {
  const fs = require('fs');
  const path = require('path');
  const { planStaticMandarin } = require('../staticMandarinSpeech');
  const publicDir = path.resolve(__dirname, '../../../../public');

  const requiredPhrases = [
    '不疼',
    '有一点疼',
    '有些疼',
    '很疼',
    '非常疼',
    '我说不清有多疼',
    '说不清',
    '头 很疼',
    '肚子 不疼'
  ];

  for (const phrase of requiredPhrases) {
    const plan = planStaticMandarin(phrase);
    expect(Array.isArray(plan)).toBe(true);
    expect(plan.length).toBeGreaterThanOrEqual(1);
    for (const clipUrl of plan) {
      expect(clipUrl).toMatch(/^\/audio\/zh-CN\/[a-z0-9-]+\.mp3$/);
      const diskPath = path.join(publicDir, clipUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(200);
    }
  }
});

test('a stuck CacheStorage read cannot block speech or change the settled clip set', async () => {
  const previous = Object.getOwnPropertyDescriptor(window, 'caches');
  let release;
  const late = new Promise(resolve => { release = resolve; });
  const hit = { status: 200 };
  const match = jest.fn(url => url === '/slow' ? late : Promise.resolve(hit));
  jest.useFakeTimers();
  Object.defineProperty(window, 'caches', { configurable: true, value: { match } });
  try {
    const { cachedMandarinClips } = require('../staticMandarinSpeech');
    let settled;
    const read = cachedMandarinClips(['/first', '/slow', '/first']).then(clips => {
      settled = clips;
    });
    await Promise.resolve();
    jest.advanceTimersByTime(300);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(settled).toEqual(new Map([['/first', hit]]));
    expect(match).toHaveBeenCalledTimes(2);
    release({ status: 200 });
    await read;
    await Promise.resolve();
    expect(settled.has('/slow')).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
  } finally {
    release({ status: 200 });
    jest.useRealTimers();
    if (previous) Object.defineProperty(window, 'caches', previous);
    else delete window.caches;
  }
});
