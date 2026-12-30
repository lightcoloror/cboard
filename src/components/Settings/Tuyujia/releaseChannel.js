const REFRESH_PARAM = 'tuyujia-refresh';
const RELEASE_CHANNELS = ['stable', 'beta'];
const MANIFEST_TIMEOUT_MS = 10000;
const runtimeManifestCache = new Map();

export const UPDATE_STATUS_MESSAGES = {
  checking: '正在检查更新…',
  switching: '发现新版本，正在切换…',
  'up-to-date': '当前已是最新版本',
  offline: '当前离线，联网后再试',
  error: '更新未完成，稍后可重试'
};

export const RELEASE_SETTINGS_PATH = '/settings/tuyujia/version';

export function normalizeReleaseChannel(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return RELEASE_CHANNELS.includes(normalized) ? normalized : null;
}

function getCurrentOrigin(origin) {
  if (typeof origin === 'string' && origin) return origin;
  if (typeof window !== 'undefined' && window.location) {
    return window.location.origin;
  }
  return '';
}

function otherOriginUrl(value, currentOrigin) {
  if (!value || typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (
      !['https:', 'http:'].includes(url.protocol) ||
      url.origin === currentOrigin ||
      url.username ||
      url.password
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

export function isReleaseCommit(commit) {
  return (
    typeof commit === 'string' &&
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commit)
  );
}

export function parseReleaseManifest(manifest, origin) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return null;
  }
  const channel = normalizeReleaseChannel(manifest.channel);
  if (!channel) return null;
  const currentOrigin = getCurrentOrigin(origin);
  const commit = isReleaseCommit(manifest.commit)
    ? manifest.commit.toLowerCase()
    : '';
  const stableUrl = otherOriginUrl(manifest.stableUrl, currentOrigin);
  const betaUrl = otherOriginUrl(manifest.betaUrl, currentOrigin);
  return {
    channel,
    commit,
    builtAt: typeof manifest.builtAt === 'string' ? manifest.builtAt : '',
    stableUrl,
    betaUrl,
    alternateUrl: channel === 'beta' ? stableUrl : betaUrl
  };
}

export function resolveReleaseChannel({
  manifest = null,
  env = process.env,
  origin
} = {}) {
  const currentOrigin = getCurrentOrigin(origin);
  const pinnedChannel = normalizeReleaseChannel(env.REACT_APP_RELEASE_CHANNEL);
  const envCommit =
    typeof env.REACT_APP_RELEASE_COMMIT === 'string'
      ? env.REACT_APP_RELEASE_COMMIT
      : '';
  const parsedManifest = parseReleaseManifest(manifest, currentOrigin);
  const envAlternateFor = channel =>
    otherOriginUrl(
      channel === 'beta' ? env.REACT_APP_STABLE_URL : env.REACT_APP_BETA_URL,
      currentOrigin
    );

  if (parsedManifest) {
    if (pinnedChannel && parsedManifest.channel !== pinnedChannel) {
      return {
        channel: pinnedChannel,
        alternateUrl: envAlternateFor(pinnedChannel),
        commit: envCommit,
        source: 'build',
        hasRuntimeManifest: false,
        channelMismatch: true
      };
    }
    const channel = parsedManifest.channel;
    return {
      channel,
      alternateUrl: parsedManifest.alternateUrl || envAlternateFor(channel),
      commit: envCommit || parsedManifest.commit,
      source: 'runtime',
      hasRuntimeManifest: true,
      channelMismatch: false
    };
  }

  if (pinnedChannel) {
    return {
      channel: pinnedChannel,
      alternateUrl: envAlternateFor(pinnedChannel),
      commit: envCommit,
      source: 'build',
      hasRuntimeManifest: false,
      channelMismatch: false
    };
  }

  return {
    channel: 'stable',
    alternateUrl: envAlternateFor('stable'),
    commit: envCommit,
    source: 'default',
    hasRuntimeManifest: false,
    channelMismatch: false
  };
}

export function getReleaseChannel(
  env = process.env,
  origin = getCurrentOrigin()
) {
  const { channel, alternateUrl, commit } = resolveReleaseChannel({
    env,
    origin
  });
  return { channel, alternateUrl, commit };
}

export function isReleaseUpdateAvailable({
  currentCommit,
  currentChannel,
  latestManifest,
  origin
} = {}) {
  const normalizedChannel = normalizeReleaseChannel(currentChannel);
  if (!normalizedChannel || !isReleaseCommit(currentCommit)) return false;
  const parsed = parseReleaseManifest(latestManifest, origin);
  if (!parsed || parsed.channel !== normalizedChannel) return false;
  if (!isReleaseCommit(parsed.commit)) return false;
  return parsed.commit.toLowerCase() !== currentCommit.toLowerCase();
}

export function getReleaseChannelCacheKey(baseKey, channel) {
  const normalized = normalizeReleaseChannel(channel);
  if (!normalized || typeof baseKey !== 'string' || !baseKey.trim()) {
    throw new Error('Invalid cache key or release channel.');
  }
  return `tuyujia:${normalized}:${baseKey.trim()}`;
}

export function resetReleaseChannelCache() {
  runtimeManifestCache.clear();
}

export async function fetchReleaseManifest({
  fetchImpl = typeof fetch === 'function' ? fetch : null,
  signal,
  origin,
  cacheBust = false,
  timeoutMs = MANIFEST_TIMEOUT_MS
} = {}) {
  if (typeof fetchImpl !== 'function') return null;
  const controller =
    typeof AbortController === 'function'
      ? new AbortController()
      : null;
  const effectiveSignal = controller?.signal || signal;
  const cancel = () => controller?.abort();
  if (signal?.aborted) return null;
  signal?.addEventListener('abort', cancel);
  const timeout =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    const url = cacheBust ? '/version.json?ts=' + Date.now() : '/version.json';
    const response = await fetchImpl(url, {
      cache: 'no-store',
      redirect: 'error',
      ...(effectiveSignal ? { signal: effectiveSignal } : {})
    });
    if (!response || !response.ok) return null;
    const raw = await response.json();
    return parseReleaseManifest(raw, origin);
  } catch {
    return null;
  } finally {
    signal?.removeEventListener('abort', cancel);
    if (timeout) clearTimeout(timeout);
  }
}

export async function loadRuntimeReleaseChannel({
  env = process.env,
  origin,
  fetchImpl,
  signal,
  force = false
} = {}) {
  const currentOrigin = getCurrentOrigin(origin);
  if (!force && runtimeManifestCache.has(currentOrigin)) {
    const cachedManifest = runtimeManifestCache.get(currentOrigin);
    return {
      manifest: cachedManifest,
      release: resolveReleaseChannel({
        manifest: cachedManifest,
        env,
        origin: currentOrigin
      })
    };
  }
  const manifest = await fetchReleaseManifest({
    fetchImpl,
    signal,
    origin: currentOrigin
  });
  if (manifest) {
    runtimeManifestCache.set(currentOrigin, manifest);
  } else if (force) {
    runtimeManifestCache.delete(currentOrigin);
  }
  return {
    manifest,
    release: resolveReleaseChannel({
      manifest,
      env,
      origin: currentOrigin
    })
  };
}

export function refreshRelease() {
  const url = new URL(window.location.href);
  url.searchParams.set(REFRESH_PARAM, String(Date.now()));
  window.location.replace(url.href);
}

export function clearReleaseRefreshParam() {
  const url = new URL(window.location.href);
  if (url.searchParams.has(REFRESH_PARAM)) {
    url.searchParams.delete(REFRESH_PARAM);
    window.history.replaceState(window.history.state, '', url.href);
  }
}
