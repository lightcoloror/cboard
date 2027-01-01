import localForage from 'localforage';
import { invalidateImageOperations } from './imageOperationEpoch';
import { clearSavedPhraseUndoSession } from './savedPhraseUse';
import { clearCommunicationPassport } from './communicationPassport';
import { clearAllCommunicationMethodPreferences } from './communicationMethodPreferences';

function resolveStorage(value) {
  try {
    return typeof value === 'function' ? value() : value;
  } catch (error) {
    return null;
  }
}

function clearStorage(storage) {
  if (!storage || typeof storage.clear !== 'function') return;
  storage.clear();
}

export function createBrowserLocalDeviceDataPort({
  indexedDbStorage = localForage,
  localStorage = () =>
    typeof window === 'undefined' ? null : window.localStorage,
  sessionStorage = () =>
    typeof window === 'undefined' ? null : window.sessionStorage,
  reload = () => {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      typeof window.location.reload === 'function'
    ) {
      window.location.reload();
    }
  }
} = {}) {
  return {
    async clearAllLocalData({ reloadAfterClear = true } = {}) {
      invalidateImageOperations();
      clearSavedPhraseUndoSession();
      try {
        if (!indexedDbStorage || typeof indexedDbStorage.clear !== 'function') {
          throw new TypeError('IndexedDB storage is unavailable');
        }
        await indexedDbStorage.clear();
        const resolvedLocal = resolveStorage(localStorage);
        clearCommunicationPassport({ storage: resolvedLocal, allScopes: true });
        clearAllCommunicationMethodPreferences({
          storage: resolvedLocal,
          allScopes: true
        });
        clearStorage(resolvedLocal);
        clearStorage(resolveStorage(sessionStorage));
        if (reloadAfterClear && typeof reload === 'function') reload();
        return {
          ok: true,
          message: '本机 CBoard 数据、图语家数据和登录信息已清除。'
        };
      } catch (error) {
        return {
          ok: false,
          message: '本机数据未能完整清除，请不要交接设备，并重试。'
        };
      }
    }
  };
}

const wipeUrlKey = 'tuyujia-local-wipe';
let pausePersistence;

export function configureBrowserLocalWipe(persistor) {
  pausePersistence = async () => {
    persistor.pause();
    await persistor.flush();
  };
}

export const isBrowserLocalWipePage = () =>
  new URL(window.location.href).searchParams.has(wipeUrlKey) &&
  window.sessionStorage.getItem(wipeUrlKey) === 'confirmed';

export const browserLocalDeviceDataPort = {
  async clearAllLocalData() {
    const dedicated = window.location.origin === 'https://app.tuyujia.com.cn' ||
      window.location.origin === process.env.REACT_APP_DEDICATED_STORAGE_ORIGIN;
    if (!dedicated || !navigator.serviceWorker?.controller || !pausePersistence) {
      return { ok: false, message: '当前页面无法安全清除全部本机资料。请从已安装的图语家专用站点打开。' };
    }
    try {
      await pausePersistence();
      invalidateImageOperations();
      clearSavedPhraseUndoSession();
      window.__activeSenseVoiceRecognition?.abort();
      window.sessionStorage.setItem(wipeUrlKey, 'confirmed');
      const target = new URL('/board/root', window.location.origin);
      target.searchParams.set(wipeUrlKey, '1');
      window.location.replace(target.href);
      return { ok: false, message: '正在打开本机清除页面。' };
    } catch {
      return { ok: false, message: '未能进入本机清除页面，请重新打开图语家后重试。' };
    }
  }
};
