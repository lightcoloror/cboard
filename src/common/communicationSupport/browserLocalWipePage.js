import localForage from 'localforage';
import { createFullLocalDataWipe } from './fullLocalDataWipe';

async function reserveWorker() {
  const serviceWorker = navigator.serviceWorker;
  const worker = serviceWorker.controller;
  const registration = await serviceWorker.getRegistration();
  if (!worker || registration?.waiting || registration?.installing) return null;
  const channel = new MessageChannel();
  const reserved = await new Promise(resolve => {
    const timeout = setTimeout(() => resolve(false), 2000);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      resolve(event.data === true);
    };
    worker.postMessage({ type: 'TUYUJIA_LOCAL_WIPE' }, [channel.port2]);
  });
  channel.port1.close();
  return reserved ? { worker, registration } : null;
}

export function renderLocalWipePage() {
  const root = document.getElementById('root');
  const title = document.createElement('h1');
  title.textContent = '清除本机资料';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  const retry = document.createElement('button');
  retry.textContent = '重试清除';
  retry.hidden = true;
  const leave = document.createElement('a');
  leave.href = '/board/root';
  leave.textContent = '回到图板';
  leave.hidden = true;
  root.replaceChildren(title, status, retry, leave);

  const dedicated = window.location.origin === 'https://app.tuyujia.com.cn' ||
    window.location.origin === process.env.REACT_APP_DEDICATED_STORAGE_ORIGIN;
  const legacyStore = typeof window.openDatabase === 'function'
    ? localForage.createInstance({ name: 'cboard', storeName: 'cboard_store', driver: localForage.WEBSQL })
    : null;
  let reservation;
  const wipe = createFullLocalDataWipe({
    originIsDedicated: dedicated,
    prepareForWipe: async () => {
      reservation = reservation || await reserveWorker();
      return Boolean(reservation);
    },
    extraStores: legacyStore ? [{
      name: 'cboard-websql',
      clear: () => legacyStore.clear(),
      count: () => legacyStore.length()
    }] : []
  });

  async function clear() {
    retry.hidden = true;
    status.textContent = '正在清除并检查本机资料。';
    try {
      const result = await wipe();
      if (result.ok) {
        status.textContent = '已清除本机图板、照护档案、待传录音、登录信息及缓存。';
        leave.hidden = false;
      } else {
        status.textContent = result.errors.some(error => error.location === 'writers')
          ? '请关闭其他图语家页面，等应用更新结束，再重试清除。'
          : '清除尚未完成，请重试后再交接设备。';
        retry.hidden = false;
      }
    } catch {
      status.textContent = '清除尚未完成，请重试后再交接设备。';
      retry.hidden = false;
    } finally {
      reservation?.worker.postMessage({ type: 'TUYUJIA_LOCAL_WIPE_END' });
      reservation = null;
    }
  }
  retry.addEventListener('click', clear);
  void clear();
}
