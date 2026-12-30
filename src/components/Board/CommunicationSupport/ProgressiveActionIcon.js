import React, { useEffect, useState } from 'react';
import ActionPictogramIcon from './ActionPictogramIcon';
import { FULL, readRuntimeTier, subscribeRuntimeTier } from '../../../common/communicationSupport/runtimeTier';

const readySources = new Set();
export function clearProgressiveIconCache() { readySources.clear(); }

export default function ProgressiveActionIcon({ kind, size = 28, animatedSrc }) {
  const [readySource, setReadySource] = useState('');
  const [tier, setTier] = useState(readRuntimeTier);
  useEffect(() => subscribeRuntimeTier(next => setTier(next)), []);
  const ready = tier === FULL && Boolean(animatedSrc && readySource === animatedSrc);
  useEffect(() => {
    setReadySource('');
    if (!animatedSrc || tier !== FULL) return undefined;
    const motion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion?.matches) return undefined;
    if (readySources.has(animatedSrc)) { setReadySource(animatedSrc); return undefined; }
    let cancelled = false;
    let timeout, expired = false;
    const image = new Image();
    const load = () => {
      if (cancelled || readRuntimeTier() !== FULL) return;
      timeout = window.setTimeout(() => { expired = true; image.onload = null; image.onerror = null; }, 8000);
      image.onload = async () => {
        try { if (image.decode) await image.decode(); } catch (_) { return; }
        window.clearTimeout(timeout);
        if (!cancelled && !expired && readRuntimeTier() === FULL) { readySources.add(animatedSrc); setReadySource(animatedSrc); }
      };
      image.onerror = () => window.clearTimeout(timeout);
      image.src = animatedSrc;
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(load) : window.setTimeout(load, 1);
    return () => {
      cancelled = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle); else window.clearTimeout(idle);
      window.clearTimeout(timeout);
      image.onload = null; image.onerror = null;
    };
  }, [animatedSrc, tier]);
  return <span className="ProgressiveActionIcon" data-icon-layer={ready ? 'animated' : 'static'} data-icon-kind={kind} style={{ display: 'inline-grid', placeItems: 'center' }}>
    <span style={{ gridArea: '1 / 1', visibility: ready ? 'hidden' : 'visible' }}><ActionPictogramIcon kind={kind} size={size} /></span>
    {ready && <img data-progressive-animated="true" src={animatedSrc} alt="" style={{ gridArea: '1 / 1', width: size * 1.5, height: size, objectFit: 'contain' }} />}
  </span>;
}
