import { compressPhoto } from '../../common/communicationSupport/photoCompressGuard';
import React from 'react';
import CarePanel from '../../common/communicationSupport/CarePanel';
import CareTrialApprovals from './CareTrialApprovals';
import CareTrialRequest from './CareTrialRequest';
import CareCommerce from './CareCommerce';
import { API_URL } from '../../constants';
import { ECONOMY, OFFLINE, readRuntimeTier } from '../../common/communicationSupport/runtimeTier';
import { getStore } from '../../store';
import history from '../../history';
import { logout } from '../Account/Login/Login.actions';
import { careBrowserStorage } from '../../common/communicationSupport/careBrowserStorage';
import { createCareSync } from '../../common/communicationSupport/careSync';
import { configureCareLocalAccount } from '../../common/communicationSupport/localData';
import { chooseCareBrowserFile } from '../../common/communicationSupport/careBrowserFile';
import { createCareBuiltinImages } from '../../common/communicationSupport/careBuiltinImages';
import boardsFixture from '../../api/boards.json';
import { careTextAiEnabled } from '../../common/communicationSupport/careAiAvailability';
import {
  speak,
  cancelSpeech,
  changeRate
} from '../../providers/SpeechProvider/SpeechProvider.actions';
import { playExpressionSentence } from '../../common/communicationSupport/expressionPlaybackCoordinator';
import { createBrowserExpressionAudio } from '../../common/communicationSupport/browserExpressionAudio';

const builtinImages = createCareBuiltinImages(boardsFixture.advanced || []);
let pendingSpeech = null;
const tileAudio = createBrowserExpressionAudio();
let expressionGeneration = 0;

const identity = () => {
  const u = getStore().getState().app.userData;
  return u && u.authToken && (u.id || u._id)
    ? { id: String(u.id || u._id), token: u.authToken }
    : null;
};
export const localCareIdentity = () =>
  identity() ||
  (localStorage.getItem('care-offline-selection-v1')
    ? { id: 'offline', offline: true }
    : null);
configureCareLocalAccount(() => identity()?.id);
export const runtime = {
  enabled: process.env.REACT_APP_CARE_COLLABORATION === 'true',
  trialEnabled: process.env.REACT_APP_CARE_PUBLIC_TRIAL === 'true',
  fundingEnabled: careTextAiEnabled(),
  identity,
  resolveBuiltinImage: reference => builtinImages.resolve(reference),
  openAccount: () => history.replace('/login-signup'),
  randomBytes: length => crypto.getRandomValues(new Uint8Array(length)),
  newId: () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), b =>
      b.toString(16).padStart(2, '0')
    ).join(''),
  storage: careBrowserStorage,
  funding(profileId) {
    const who = identity();
    return who
      ? localStorage.getItem(`care-funding-v1:${who.id}:${profileId}`)
      : null;
  },
  setFunding(profileId, fundingId) {
    const who = identity();
    if (who)
      localStorage.setItem(`care-funding-v1:${who.id}:${profileId}`, fundingId);
  },
  async selectProfile(profile) {
    const who = identity();
    if (!who) {
      const selected = JSON.parse(
        localStorage.getItem('care-offline-selection-v1') || 'null'
      );
      if (
        !selected ||
        selected.id !== profile.id ||
        selected.familyId !== profile.familyId
      )
        throw new Error('请先登录');
      return;
    }
    try {
      await runtime.request('/care/context', 'PUT', { profileId: profile.id });
    } catch (error) {
      if (error.status) throw error;
    }
    if (identity()?.id !== who.id || identity()?.token !== who.token)
      throw Object.assign(new Error('账号已切换，请重新选择档案'), {
        status: 401
      });
    localStorage.setItem(
      `care-selection-v1:${who.id}`,
      JSON.stringify(profile)
    );
    window.dispatchEvent(new Event('care-profile-selected'));
  },
  async restoreOffline(preview) {
    const old = JSON.parse(
      localStorage.getItem('care-offline-selection-v1') || 'null'
    );
    if (
      old &&
      (old.id !== preview.profileId || old.familyId !== preview.familyId)
    )
      throw new Error('本机已有另一患者资料，请使用独立设备空间。');
    const engine = createCareSync({
      accountId: 'offline',
      profileId: preview.profileId,
      familyId: preview.familyId,
      storage: runtime.storage,
      request: runtime.request,
      newId: runtime.newId,
      currentAccount: () => 'offline'
    });
    await engine.init();
    await engine.importPreview(preview);
    localStorage.setItem(
      'care-offline-selection-v1',
      JSON.stringify({
        id: preview.profileId,
        familyId: preview.familyId,
        name: '离线恢复的患者',
        relationship: preview.relationship || {
          role: 'patient',
          defaultMode: 'expression'
        }
      })
    );
    window.location.assign('/');
  },
  async saveArchive(bytes) {
    const url = URL.createObjectURL(
      new Blob([bytes], { type: 'application/zip' })
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tuyujia-device.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  async offlineArchive() {
    const selected = JSON.parse(
      localStorage.getItem('care-offline-selection-v1') || 'null'
    );
    if (!selected) throw new Error('本机尚未恢复患者备份');
    const engine = createCareSync({
      accountId: 'offline',
      profileId: selected.id,
      familyId: selected.familyId,
      storage: runtime.storage,
      request: runtime.request,
      newId: runtime.newId,
      currentAccount: () => 'offline'
    });
    await engine.init();
    return {
      identity: { profileId: selected.id, familyId: selected.familyId },
      snapshot: engine.archive()
    };
  },
  async request(path, method, body) {
    const who = identity();
    if (!who) {
      const e = new Error('请先登录');
      e.status = 401;
      throw e;
    }
    const tier = readRuntimeTier();
    if (tier === OFFLINE) throw Object.assign(new Error('设备已离线'), { code: 'OFFLINE' });
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const startup = path === '/care/context' ||
      (path === '/care/profiles' && (method || 'GET') === 'GET');
    const budget = startup && tier === ECONOMY ? 3000 : 20000;
    let timeout;
    try {
      // Both bootstrap reads must settle even if the network hint is stale
      // and this WebView's fetch silently ignores its AbortSignal.
      const deadline = startup || !controller ? new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(Object.assign(new Error('连接超时'), { code: 'ETIMEDOUT' }));
          controller?.abort();
        }, budget);
      }) : null;
      if (!deadline) timeout = setTimeout(() => controller.abort(), budget);
      const request = fetch(API_URL.replace(/\/$/, '') + path, {
        method,
        signal: controller?.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${who.token}`
        },
        ...(body ? { body: JSON.stringify(body) } : {})
      });
      const response = deadline ? await Promise.race([request, deadline]) : await request;
      // A 401 is conclusive as soon as the headers arrive. Waiting for a
      // stalled or invalid JSON body first can leave the revoked session active.
      if (response.status === 401) {
        const current = identity();
        if (current?.id === who.id && current?.token === who.token) {
          try {
            await runtime.logout();
          } catch (_) {
            // A local logout error is not a transport error eligible for
            // cached access. Keep the server's authoritative denial.
            throw Object.assign(new Error('登录状态已失效'), { status: 401 });
          }
          const active = identity();
          if (!active || (active.id === who.id && active.token === who.token))
            history.replace('/login-signup');
        }
      }
      let data;
      try {
        data = deadline ? await Promise.race([response.json(), deadline]) : await response.json();
      } catch (_) {
        const e = new Error('服务响应格式异常，请稍后重试');
        e.status = response.status;
        e.code = 'INVALID_RESPONSE';
        throw e;
      }
      if (!response.ok) {
        const e = new Error(data?.code || '连接失败');
        e.status = response.status;
        e.data = data;
        throw e;
      }
      return data;
    } finally {
      clearTimeout(timeout);
    }
  },
  watch(callback) {
    const session = () => {
      const who = identity();
      return JSON.stringify([who?.id, who?.token]);
    };
    let prior = session();
    const unsubscribe = getStore().subscribe(() => {
      const next = session();
      if (next !== prior) {
        prior = next;
        callback();
      }
    });
    const foreground = () => {
      if (!document.hidden) callback();
    };
    window.addEventListener('online', foreground);
    document.addEventListener('visibilitychange', foreground);
    const timer = setInterval(foreground, 30000);
    return () => {
      unsubscribe();
      clearInterval(timer);
      window.removeEventListener('online', foreground);
      document.removeEventListener('visibilitychange', foreground);
    };
  },
  async chooseImage() {
    const file = await chooseCareBrowserFile('image/png,image/jpeg,image/webp');
    if (!file) return null;
    const identity = localCareIdentity()?.id;
    const compressed = await compressPhoto(file, {
      isCurrent: () => identity === localCareIdentity()?.id
    });
    const bytes = new Uint8Array(await compressed.arrayBuffer());
    const sha256 = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
      b => b.toString(16).padStart(2, '0')
    ).join('');
    const data = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = reject;
      r.onload = () => resolve(String(r.result).split(',')[1]);
      r.readAsDataURL(compressed);
    });
    return { data, type: compressed.type, sha256, localOnly: true };
  },
  async chooseArchive() {
    const file = await chooseCareBrowserFile('.zip');
    if (!file) return null;
    if (file.size > 20 * 1024 * 1024)
      throw new Error('请选择不超过20 MiB的图库备份');
    return new Uint8Array(await file.arrayBuffer());
  },
  speechSettings: () => ({
    ...(getStore().getState().speech?.options || {}),
    rate: getStore().getState().speech?.options?.rate || 1
  }),
  changeSpeechRate: rate => getStore().dispatch(changeRate(rate)),
  cancelSpeech: () => {
    expressionGeneration += 1;
    tileAudio.stop();
    if (pendingSpeech)
      pendingSpeech(
        Object.assign(new Error('播报已取消'), { name: 'AbortError' })
      );
    getStore().dispatch(cancelSpeech());
  },
  speak: (text, rate) => {
    if (pendingSpeech) runtime.cancelSpeech();
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true;
        if (pendingSpeech === finish) pendingSpeech = null;
        if (error) reject(error);
        else resolve();
      };
      pendingSpeech = finish;
      try {
        getStore().dispatch(
          speak(
            text,
            event => {
              finish(
                event?.error
                  ? new Error('播报失败，请使用文字与图片表达。')
                  : null
              );
            },
            Number.isFinite(rate) ? { rate } : {}
          )
        );
      } catch (error) {
        finish(error);
      }
    });
  },
  async speakExpression(text, output, rate) {
    runtime.cancelSpeech();
    const generation = expressionGeneration;
    const stopped = () => ({
      ok: false,
      reason: 'stopped',
      message: '朗读已停止。'
    });
    const result = await playExpressionSentence({
      sentence: text,
      output,
      rate,
      speechPort: {
        stop: runtime.cancelSpeech,
        speak: async (value, options) => {
          if (generation !== expressionGeneration) return stopped();
          try {
            await runtime.speak(value, options?.rate);
            return { ok: true, message: '播报完成' };
          } catch (error) {
            return error?.name === 'AbortError'
              ? stopped()
              : { ok: false, reason: 'provider', message: error?.message || '播报失败' };
          }
        }
      },
      audioPort: {
        stop: tileAudio.stop,
        play: (source, options) =>
          generation !== expressionGeneration
            ? Promise.resolve(stopped())
            : tileAudio.play(source, options)
      }
    });
    if (!result.ok)
      throw Object.assign(new Error(result.message), {
        name: result.reason === 'stopped' ? 'AbortError' : 'Error'
      });
  },
  confirm: message => Promise.resolve(window.confirm(message)),
  copy: text => navigator.clipboard.writeText(text),
  logout: () => getStore().dispatch(logout())
};
const ui = {
  Box: props => (
    <div
      style={{
        padding: 10,
        margin: '8px 0',
        border: '1px solid #d1ded9',
        borderRadius: 8
      }}
      {...props}
    />
  ),
  Text: props => <p {...props} />,
  Button: props => (
    <button
      style={{ minHeight: 44, margin: 4, padding: '8px 14px', fontSize: 16 }}
      {...props}
    />
  ),
  Input: ({ onValue, ...props }) => (
    <input
      style={{ minHeight: 44, width: '95%', fontSize: 16 }}
      onChange={e => onValue(e.target.value)}
      {...props}
    />
  ),
  Image: props => (
    <img
      alt="个人沟通图片"
      style={{ width: 150, height: 150, objectFit: 'contain' }}
      {...props}
    />
  )
};
export default function Care() {
  return (
    <main style={{ maxWidth: 900, margin: 'auto', padding: 16 }}>
      <a href="/settings">返回设置</a>
      {runtime.enabled && runtime.trialEnabled && (
        <>
          <CareTrialRequest runtime={runtime} ui={ui} />
          <CareTrialApprovals runtime={runtime} ui={ui} />
        </>
      )}
      {runtime.enabled && process.env.REACT_APP_CARE_COMMERCE_SIMULATED === 'true' && (
        <CareCommerce runtime={runtime} ui={ui} />
      )}
      <div id="care-family-workspace">
        <CarePanel runtime={runtime} ui={ui} />
      </div>
    </main>
  );
}
