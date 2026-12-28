import ActionScene from '../ActionScene';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import React, { useState } from 'react';
import ActionPictogramIcon from './ActionPictogramIcon';
import FileCopyOutlinedIcon from '@material-ui/icons/FileCopyOutlined';
import CloseIcon from '@material-ui/icons/Close';
import { isWeChatWebView } from '../../../common/communicationSupport/browserSpeech';

export const isWeChatBrowser = (userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent) =>
  isWeChatWebView(userAgent);

const sessionKey = 'tuyujia-wechat-guidance-dismissed';
const browserNames = () => /iPhone|iPad/i.test(navigator.userAgent || '') ? 'Safari / Chrome / Edge' : 'Chrome / Edge';

export async function copyCurrentLink() {
  const text = window.location.href;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* try legacy copy */ }
  }
  const input = document.createElement('textarea');
  input.value = text;
  input.setAttribute('readonly', '');
  input.style.cssText = 'position:fixed;left:-9999px;top:0';
  const previous = document.activeElement;
  document.body.appendChild(input);
  input.select();
  let copied = false;
  try { copied = document.execCommand('copy'); } catch (_) { /* show failure */ }
  input.remove();
  if (previous && typeof previous.focus === 'function') previous.focus();
  return copied;
}

function CopyLink() {
  const [status, setStatus] = useState('');
  return <><button type="button" className="WeChatGuidance__copy" onClick={async () =>
    setStatus(await copyCurrentLink() ? '已复制' : '复制失败，请手动复制地址')}><ActionPictogramIcon kind="copy" size={24} />复制链接</button>
    {status && <span role="status">{status === '已复制' ? <CheckCircleIcon aria-hidden="true" /> : <ActionScene kind="stop" width={24} />}{status}</span>}</>;
}

export function WeChatBanner({ compact = false }) {
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(sessionKey) === '1'; } catch (_) { return false; }
  });
  if (!isWeChatBrowser() || dismissed) return null;
  return <div className="WeChatGuidance__banner" role="note">
    <ActionScene kind="web" width={302} className="WeChatGuidance__steps" />
    {compact ? <span>点右上角「在浏览器打开」，可添加到桌面，缓存后离线使用</span> : <>
    <span>微信内语音功能可能受限，点右上角 ··· → 在浏览器打开（推荐 {browserNames()}），可添加到桌面，缓存后离线使用</span>
    <CopyLink /></>}
    <button type="button" className="WeChatGuidance__close" aria-label="关闭微信提示" onClick={() => {
      try { sessionStorage.setItem(sessionKey, '1'); } catch (_) { /* still dismiss for this view */ }
      setDismissed(true);
    }}><CloseIcon aria-hidden="true" /></button>
  </div>;
}

export function WeChatSpeechHint({ action = '播报' }) {
  if (!isWeChatBrowser()) return null;
  return <span className="WeChatGuidance__speechHint"> 点右上角 ··· 用 {browserNames()} 打开后可重试{action} <CopyLink /></span>;
}
