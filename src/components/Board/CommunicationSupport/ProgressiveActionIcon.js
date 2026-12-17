import React, { useEffect, useState } from 'react';
import ActionPictogramIcon from './ActionPictogramIcon';

const readySources = new Set();
export function clearProgressiveIconCache() { readySources.clear(); }

export default function ProgressiveActionIcon({ kind, size = 28, animatedSrc }) {
  const [readySource, setReadySource] = useState('');
  const ready = Boolean(animatedSrc && readySource === animatedSrc);
  useEffect(() => {
    setReadySource('');
    if (!animatedSrc) return undefined;
    const motion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = navigator.connection || {};
    if (motion?.matches || connection.saveData) return undefined;
    if (readySources.has(animatedSrc)) { setReadySource(animatedSrc); return undefined; }
    if (['slow-2g', '2g'].includes(connection.effectiveType)) return undefined;
    let cancelled = false;
    let timeout, expired = false;
    const image = new Image();
    const load = () => {
      timeout = window.setTimeout(() => { expired = true; image.onload = null; image.onerror = null; }, 8000);
      image.onload = async () => {
        try { if (image.decode) await image.decode(); } catch (_) { return; }
        window.clearTimeout(timeout);
        if (!cancelled && !expired) { readySources.add(animatedSrc); setReadySource(animatedSrc); }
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
  }, [animatedSrc]);
  return <span className="ProgressiveActionIcon" data-icon-layer={ready ? 'animated' : 'static'} data-icon-kind={kind} style={{ display: 'inline-grid', placeItems: 'center' }}>
    <span style={{ gridArea: '1 / 1', visibility: ready ? 'hidden' : 'visible' }}><ActionPictogramIcon kind={kind} size={size} /></span>
    {ready && <img data-progressive-animated="true" src={animatedSrc} alt="" style={{ gridArea: '1 / 1', width: size * 1.5, height: size, objectFit: 'contain' }} />}
  </span>;
}
