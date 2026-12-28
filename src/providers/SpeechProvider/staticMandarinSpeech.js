import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';
import entries from './staticMandarinEntries.json';

const clips = new Map(Object.entries(entries));
const longestClip = Math.max(...Array.from(clips.keys(), key => key.length));
const publicPath = new URL(process.env.PUBLIC_URL || '/', window.location.href).pathname;
const assetRoot = window.location.protocol === 'file:'
  ? new URL('audio/zh-CN/', window.location.href).href
  : publicPath.replace(/\/$/, '') + '/audio/zh-CN/';
const stopped = { ok: false, reason: 'stopped' };

// Use the full recording first. For unspaced Mandarin, choose the longest
// available prefix that still allows the remainder to be played in full.
export function planStaticMandarin(text) {
  const normalized = String(text || '').normalize('NFKC').trim()
    .replace(/[\s。!?.,、;:]+$/, '');
  const exact = clips.get(normalized);
  if (exact) return [assetRoot + exact];
  if (!normalized || normalized.length > 300) return null;

  const parts = normalized.split(/[\s。!?.,、;:]+/).filter(Boolean);
  const plan = [];
  for (const part of parts) {
    const steps = new Array(part.length + 1);
    steps[part.length] = { end: part.length };
    for (let start = part.length - 1; start >= 0; start--) {
      for (let end = Math.min(start + longestClip, part.length); end > start; end--) {
        const clip = clips.get(part.slice(start, end));
        if (clip && steps[end]) {
          steps[start] = { clip, end };
          break;
        }
      }
    }
    if (!steps[0]) return null;
    for (let start = 0; start < part.length; start = steps[start].end) {
      plan.push(assetRoot + steps[start].clip);
    }
  }
  return plan.length ? plan : null;
}

// Two milliseconds of zero-valued PCM. Play it unmuted so the browser
// exercises the same gesture policy as it will for the Mandarin clips.
const SILENT_WAV = 'data:audio/wav;base64,UklGRkQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
const UNLOCK_TIMEOUT_MS = 300;
let sharedContext;
let sharedAudio;
let audioUnlocked = false;
let audioWarmup;
let releaseActiveAudio;

function waitForUnlock(operation) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), UNLOCK_TIMEOUT_MS);
    const finish = unlocked => {
      clearTimeout(timer);
      resolve(unlocked);
    };
    Promise.resolve(operation).then(() => finish(true), () => finish(false));
  });
}

function warmUpAudio() {
  if (audioUnlocked || audioWarmup || releaseActiveAudio || typeof Audio !== 'function') return;
  try {
    if (!sharedAudio) sharedAudio = new Audio();
    sharedAudio.src = SILENT_WAV;
    audioWarmup = waitForUnlock(sharedAudio.play()).then(unlocked => {
      audioWarmup = null;
      audioUnlocked = unlocked;
      sharedAudio.pause();
    }).catch(() => {});
  } catch (_) {
    // A later gesture can retry.
  }
}

// Call synchronously under the original button gesture. Playback may begin
// after a native watchdog fires, when the gesture is no longer available.
export function unlockStaticMandarin() {
  warmUpAudio();
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  try {
    if (!sharedContext || sharedContext.state === 'closed') sharedContext = new AudioContext();
    const context = sharedContext;
    if (context.state === 'running') return { context };
    const resume = waitForUnlock(context.resume());
    // Older mobile implementations also require a source started in the gesture.
    try {
      const silent = context.createBufferSource();
      silent.buffer = context.createBuffer(1, 1, 22050);
      silent.onended = () => silent.disconnect();
      silent.connect(context.destination);
      silent.start(0);
    } catch (_) {
      // The resume promise still determines whether decoded playback can start.
    }
    return { context, resume };
  } catch (_) {
    return null;
  }
}

// sw-precache uses a revision query. Match only the static dictionary paths,
// even before a newly installed worker controls this page.
export async function cachedMandarinClips(plan) {
  // Cache lookup is an optimization. A stuck read must not hold the
  // first tap or emergency speech indefinitely. Budget the whole plan once.
  const hits = new Map();
  let timer;
  try {
    const lookups = [...new Set(plan)].map(async url => {
      const response = await window.caches.match(url, { ignoreSearch: true });
      if (response?.status === 200) hits.set(url, response);
    });
    await Promise.race([
      Promise.all(lookups),
      new Promise(resolve => { timer = setTimeout(resolve, 200); })
    ]);
  } catch (_) {
    // Private browsing may deny CacheStorage access.
  } finally {
    clearTimeout(timer);
  }
  // Late cache results cannot alter a playback request already in progress.
  return new Map(hits);
}

function decodeClip(context, url, signal, cached) {
  // Fetch the complete precached response without an Audio element's Range
  // request. The callback form also supports older WebKit implementations.
  return (cached ? Promise.resolve(cached) : fetch(url, { signal })).then(response => {
    if (!response.ok) throw new Error('Offline clip unavailable');
    return response.arrayBuffer();
  }).then(data => new Promise((resolve, reject) => {
    context.decodeAudioData(data, resolve, reject);
  }));
}

function playDecoded(plan, { context, resume }, { rate, volume, request, cachedClips }) {
  return new Promise(resolve => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const nodes = [];
    let timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), 5000);
    let gain;
    let settled = false;
    let scheduled = false;
    function finish(result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      controller?.abort();
      for (const node of nodes) {
        node.onended = null;
        try { node.stop(); } catch (_) { /* Already ended. */ }
        node.disconnect();
      }
      gain?.disconnect();
      resolve({ ...result, scheduled });
    }

    request.onCleanup(() => finish(stopped));
    if (settled) return;
    const decoded = new Map();
    const getBuffer = url => {
      if (!decoded.has(url)) decoded.set(url, decodeClip(context, url, controller?.signal, cachedClips?.get(url)));
      return decoded.get(url);
    };
    Promise.all(plan.map(getBuffer)).then(async buffers => {
      if (context.state !== 'running' && resume) await resume;
      if (settled || !request.isCurrent()) return finish(stopped);
      if (context.state !== 'running') {
        return finish({ ok: false, reason: 'autoplay_blocked' });
      }
      gain = context.createGain();
      gain.gain.value = volume;
      gain.connect(context.destination);
      let nextStart = context.currentTime + 0.02;
      for (const buffer of buffers) {
        const node = context.createBufferSource();
        nodes.push(node);
        node.buffer = buffer;
        node.playbackRate.value = rate;
        node.connect(gain);
        node.start(nextStart);
        scheduled = true;
        nextStart += buffer.duration / rate;
      }
      nodes[nodes.length - 1].onended = () => finish({ ok: true });
      clearTimeout(timer);
      timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }),
        5000 + (nextStart - context.currentTime) * 1000);
    }).catch(() => finish({ ok: false, reason: 'playback' }));
  });
}

export async function playStaticMandarin(plan, unlockedContext, options, request) {
  const rate = Math.min(2, Math.max(0.5, Number(options.rate) || 1));
  const requestedVolume = Number(options.volume);
  const volume = Number.isFinite(requestedVolume) ? Math.min(1, Math.max(0, requestedVolume)) : 1;
  if (unlockedContext) {
    const result = await playDecoded(plan, unlockedContext, { rate, volume, request, cachedClips: options.cachedClips });
    if (result.ok || result.scheduled || !request.isCurrent()) return result;
  }

  if (audioWarmup) await audioWarmup;
  if (!request.isCurrent()) return stopped;
  const audio = sharedAudio;
  if (!audio) return { ok: false, reason: 'playback' };

  releaseActiveAudio?.();
  audio.volume = volume;
  audio.defaultPlaybackRate = rate;
  const player = createBrowserExpressionAudio(() => audio);
  const release = () => {
    if (releaseActiveAudio !== release) return;
    releaseActiveAudio = null;
    player.stop();
    audio.removeAttribute?.('src');
    audio.load?.();
  };
  releaseActiveAudio = release;
  request.onCleanup(release);
  for (const url of plan) {
    if (!request.isCurrent() || releaseActiveAudio !== release) return stopped;
    const result = await player.play(url, { rate });
    if (releaseActiveAudio !== release) return stopped;
    if (result.reason === 'autoplay_blocked') audioUnlocked = false;
    if (!result.ok) return result;
  }
  return { ok: true };
}
