import { OFFLINE, readRuntimeTier } from './communicationSupport/runtimeTier';

export function protectedAccountMediaUrl(source) {
  if (typeof source !== 'string' || !source) return '';
  try {
    const url = new URL(source, window.location.origin);
    return /^https?:$/.test(url.protocol) &&
      url.origin === window.location.origin &&
      !url.username && !url.password && !url.search && !url.hash &&
      /^\/api\/media\/[a-zA-Z0-9_-]+(?:\.[a-z0-9]+)?$/.test(url.pathname)
      ? url.href : '';
  } catch (_) {
    return '';
  }
}

export function mediaUploadLimitMessage(error) {
  if (error?.response?.status !== 413) return '';
  switch (error.response.data?.code) {
    case 'MEDIA_FILE_TOO_LARGE':
      return '单个文件不能超过 5 MB。';
    case 'MEDIA_QUOTA_EXCEEDED':
      return '此账号的媒体存储已达到 150 MB 上限。';
    default:
      return '媒体上传超出上限，请检查单个文件大小和账号剩余空间。';
  }
}

const entries = new Map();
// The browser store is initialized separately from packaged pictogram rendering.
export const accountMediaStore = () => require('../store').getStore();
export const accountMediaUser = store => store?.getState()?.app?.userData;

// Share a download only among current viewers in the same authenticated session.
export function acquireAccountMedia(source) {
  const url = protectedAccountMediaUrl(source);
  if (!url) return null;
  const store = accountMediaStore();
  const user = accountMediaUser(store);
  const token = user?.authToken;
  const account = user?.id || user?._id || user?.email;
  if (!token || readRuntimeTier() === OFFLINE) return null;

  let entry = entries.get(url);
  if (entry && !entry.current()) entry.dispose();
  entry = entries.get(url);
  if (!entry) {
    const controller = new AbortController();
    let objectUrl;
    const created = {
      viewers: 0,
      current() {
        const active = accountMediaUser(store);
        return !controller.signal.aborted && store === accountMediaStore() &&
          active?.authToken === token &&
          (active?.id || active?._id || active?.email) === account;
      },
      dispose() {
        if (entries.get(url) === created) entries.delete(url);
        unsubscribe();
        controller.abort();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = undefined;
      }
    };
    const unsubscribe = store.subscribe(() => {
      if (!created.current()) created.dispose();
    });
    created.ready = (async () => {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
        redirect: 'error',
        cache: 'no-store'
      });
      if (!response.ok) return null;
      const blob = await response.blob();
      if (!created.current()) return null;
      objectUrl = URL.createObjectURL(blob);
      return { url: objectUrl, type: blob.type };
    })().catch(() => null);
    entries.set(url, created);
    entry = created;
  }
  entry.viewers += 1;
  let released = false;
  return {
    ready: entry.ready,
    current: () => !released && entry.current(),
    release() {
      if (released) return;
      released = true;
      if (--entry.viewers === 0) entry.dispose();
    }
  };
}
