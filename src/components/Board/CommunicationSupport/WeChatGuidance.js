import { boardSessionStorage } from '../../../demoMode';
import ActionScene from '../ActionScene';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import React, { useEffect, useState } from 'react';
import ActionPictogramIcon from './ActionPictogramIcon';
import BrowserSteps from '../BoardTour/BrowserSteps';
import { useGuideVoice } from '../BoardTour/guideVoice';
import prompts from '../BoardTour/prompts.json';
import ExpressImeIcon from '../ExpressImeIcons';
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
    setStatus(await copyCurrentLink() ? '已复制' : '复制失败，请手动复制地址')}><span className="GuideActionIcon"><ActionPictogramIcon kind="copy" size={40} /></span><span>复制链接</span></button>
    {status && <span role="status">{status === '已复制' ? <CheckCircleIcon aria-hidden="true" /> : <ActionScene kind="stop" width={24} />}{status}</span>}</>;
}

export function WeChatBanner({ compact = false, narrate = false, volume = 1 }) {
  const [dismissed, setDismissed] = useState(() => {
    try { return boardSessionStorage().getItem(sessionKey) === '1'; } catch (_) { return false; }
  });
  const visible = isWeChatBrowser() && !dismissed;
  const { play, stop } = useGuideVoice(volume);
  useEffect(() => {
    if (narrate && visible) play(prompts.wechat);
    return stop;
  }, [visible, narrate, play, stop]);
  if (!visible) return null;
  return (
    <div className={'WeChatGuidance__banner' + (compact ? ' is-compact' : '')} role="note">
      {!compact && <>
        <strong>点右上角的三个点</strong>
        <BrowserSteps />
        <strong>选「在浏览器打开」</strong>
        <span>微信内语音功能可能受限。可用 {browserNames()}。</span>
      </>}
      {compact && <span>点右上角「在浏览器打开」，可添加到桌面，缓存后离线使用</span>}
      <div className="WeChatGuidance__buttons">
        {!compact && <CopyLink />}
        {!compact && <button type="button" onClick={() => play(prompts.wechat)}>
          <span className="GuideActionIcon GuideActionIcon--sound"><ActionScene kind="sound" width={42} /></span><span>再听一遍</span>
        </button>}
        <button type="button" className="WeChatGuidance__close" aria-label="关闭微信提示"
          onClick={() => {
            try { boardSessionStorage().setItem(sessionKey, '1'); } catch (_) { /* still dismiss here */ }
            setDismissed(true);
          }}>
          <span className="GuideActionIcon"><ExpressImeIcon kind="handStop" size={42} /></span><span>先不用了</span>
        </button>
      </div>
    </div>
  );
}

export function WeChatSpeechHint({ action = '播报' }) {
  if (!isWeChatBrowser()) return null;
  return <span className="WeChatGuidance__speechHint"> 点右上角 ··· 用 {browserNames()} 打开后可重试{action} <CopyLink /></span>;
}
