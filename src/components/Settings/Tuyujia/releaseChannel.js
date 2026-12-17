const REFRESH_PARAM = 'tuyujia-refresh';

export const RELEASE_SETTINGS_PATH = '/settings/tuyujia/version';

function otherOriginUrl(value, currentOrigin) {
  if (!value) return null;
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

export function getReleaseChannel(
  env = process.env,
  origin = window.location.origin
) {
  const channel = env.REACT_APP_RELEASE_CHANNEL === 'beta' ? 'beta' : 'stable';
  const alternateUrl = otherOriginUrl(
    channel === 'beta' ? env.REACT_APP_STABLE_URL : env.REACT_APP_BETA_URL,
    origin
  );
  return { channel, alternateUrl, commit: env.REACT_APP_RELEASE_COMMIT || '' };
}

export function isReleaseCommit(commit) {
  return (
    typeof commit === 'string' &&
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commit)
  );
}

export function refreshRelease() {
  const url = new URL(window.location.href);
  url.searchParams.set(REFRESH_PARAM, '1');
  window.location.replace(url.href);
}

export function clearReleaseRefreshParam() {
  const url = new URL(window.location.href);
  if (url.searchParams.has(REFRESH_PARAM)) {
    url.searchParams.delete(REFRESH_PARAM);
    window.history.replaceState(window.history.state, '', url.href);
  }
}
