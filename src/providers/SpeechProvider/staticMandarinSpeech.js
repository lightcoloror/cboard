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

let sharedContext;

// Call synchronously under the original button gesture. Playback may begin
// after a native watchdog fires, when the gesture is no longer available.
export function unlockStaticMandarin() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  try {
    if (!sharedContext || sharedContext.state === 'closed') sharedContext = new AudioContext();
    const context = sharedContext;
    if (context.state !== 'running') Promise.resolve(context.resume()).catch(() => {});
    return context;
  } catch (_) {
    return null;
  }
}

function decodeClip(context, url, signal) {
  // Fetch the complete precached response without an Audio element's Range
  // request. The callback form also supports older WebKit implementations.
  return fetch(url, { signal }).then(response => {
    if (!response.ok) throw new Error('Offline clip unavailable');
    return response.arrayBuffer();
  }).then(data => new Promise((resolve, reject) => {
    context.decodeAudioData(data, resolve, reject);
  }));
}

function playDecoded(plan, context, { rate, volume, request }) {
  return new Promise(resolve => {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const nodes = [];
    const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), 5000);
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
      if (!decoded.has(url)) decoded.set(url, decodeClip(context, url, controller?.signal));
      return decoded.get(url);
    };
    Promise.all(plan.map(getBuffer)).then(buffers => {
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
    }).catch(() => finish({ ok: false, reason: 'playback' }));
  });
}

export async function playStaticMandarin(plan, context, options, request) {
  const rate = Math.min(2, Math.max(0.5, Number(options.rate) || 1));
  const requestedVolume = Number(options.volume);
  const volume = Number.isFinite(requestedVolume) ? Math.min(1, Math.max(0, requestedVolume)) : 1;
  if (context) {
    const result = await playDecoded(plan, context, { rate, volume, request });
    if (result.ok || result.scheduled || !request.isCurrent()) return result;
  }

  const audio = new Audio();
  audio.volume = volume;
  const player = createBrowserExpressionAudio(() => audio);
  request.onCleanup(() => {
    player.stop();
    audio.removeAttribute?.('src');
    audio.load?.();
  });
  for (const url of plan) {
    if (!request.isCurrent()) return stopped;
    const result = await player.play(url, { rate });
    if (!result.ok) return result;
  }
  return { ok: true };
}
