/* global globalThis */
import React, { useEffect, useState } from 'react';
import './LocalSnapshotImage.css';
import { classifyImageReference } from '../../../common/communicationSupport/imageAvailability';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import {
  DEFAULT_IMAGE_CACHE_TIMEOUT_MS,
  findLocalImageResponse,
  watchPackagedImage,
  withCacheTimeout
} from '../../../common/communicationSupport/browserImageVerification';

// Render persisted snapshots from local bytes only. A remote URL in an old
// snapshot is not permission to download it again on restore.
export default function LocalSnapshotImage({
  src,
  alt = '',
  allowPackaged = false,
  allowEmbeddedSvg = false,
  caption,
  fallback,
  className,
  style,
  width,
  height,
  cacheTimeoutMs = DEFAULT_IMAGE_CACHE_TIMEOUT_MS,
  ...props
}) {
  const [local, setLocal] = useState(null);
  const [cacheRevision, setCacheRevision] = useState(0);
  useEffect(() => {
    let alive = true, objectUrl;
    const controller =
      typeof globalThis.AbortController === 'function'
        ? new globalThis.AbortController()
        : null;
    const signal = controller ? controller.signal : null;
    const epoch = currentImageOperationEpoch();
    // Imported animated SVG remains in image context. Do not open it as a document.
    const kind = allowEmbeddedSvg && /^data:image\/svg\+xml;base64,/i.test(src)
      ? 'embedded' : classifyImageReference(src);
    setLocal(null);
    const isCurrent = () => alive && epoch === currentImageOperationEpoch();
    const finish = source => {
      if (alive) setLocal({ original: src, allowPackaged, epoch, source: isCurrent() ? source : null });
    };
    const unsubscribe = kind === 'packaged' && watchPackagedImage(src, () => {
      if (isCurrent()) setCacheRevision(value => value + 1);
    });
    // Only the explicit allowPackaged boundary may use a bundled path.
    const finishWithPackagedFallback = () => {
      if (!alive) return;
      const usePackaged = allowPackaged && kind === 'packaged' &&
        /^\/?(?:symbols|assets|static)\//u.test(src);
      finish(usePackaged ? (src.startsWith('/') ? src : `/${src}`) : null);
    };
    if (kind === 'embedded') finish(src);
    else if ((kind === 'packaged' || kind === 'remote-only') && globalThis.caches) {
      // Reuse the strict read-only local lookup (direct CacheStorage match
      // first, then the project's sw-precache revision key). No fetch, write or
      // delete happens here, and a present-but-corrupt direct entry is never
      // replaced by another cached version. Bound slow CacheStorage reads so
      // contended storage never blocks expression or snapshot fallbacks.
      findLocalImageResponse(src, { cacheTimeoutMs, signal }).then(response => (
        response && response.ok !== false
          ? withCacheTimeout(
              () => response.blob(),
              cacheTimeoutMs,
              'Image cache blob timed out',
              signal
            )
          : null
      )).then(blob => {
        if (!isCurrent()) { finish(null); return; }
        if (!blob || !blob.size) { finishWithPackagedFallback(); return; }
        objectUrl = URL.createObjectURL(blob);
        finish(objectUrl);
      }).catch(finishWithPackagedFallback);
    } else finishWithPackagedFallback();
    return () => {
      alive = false;
      if (unsubscribe) unsubscribe();
      if (controller) controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, allowPackaged, allowEmbeddedSvg, cacheTimeoutMs, cacheRevision]);
  const resolved = local && local.original === src && local.allowPackaged === allowPackaged;
  const checking = (
    <>
      <svg
        className={['LocalSnapshotImage__placeholder', className].filter(Boolean).join(' ')}
        style={style}
        width={width ?? 44}
        height={height ?? 44}
        viewBox="0 0 44 44"
        role="status"
        aria-label="正在加载图片"
        aria-busy="true"
      >
        <g className="LocalSnapshotImage__pulse" aria-hidden="true">
          <rect width="44" height="44" rx="8" fill="#e3f2ee" />
          <rect x="11" y="13" width="22" height="18" rx="3" fill="none" stroke="#749c92" strokeWidth="1.5" />
          <circle cx="26" cy="19" r="2" fill="#749c92" />
          <path d="m12 27 6-6 6 7 4-4 4 4v2H12z" fill="#749c92" />
        </g>
      </svg>
      {caption && (
        <span aria-hidden="true" style={{ display: 'contents', visibility: 'hidden' }}>
          {caption}
        </span>
      )}
    </>
  );
  const unavailableText = alt
    ? `${alt} · 本机图片暂不可用，请重新检查或选择图片`
    : '本机图片暂不可用，请重新检查或选择图片';
  const unavailable = fallback || <span role="status">{unavailableText}</span>;
  if (!resolved) return checking;
  if (!local.source || local.epoch !== currentImageOperationEpoch()) return unavailable;
  return <>
    <img {...props} key={local.source} src={local.source} alt={alt}
      className={className} width={width} height={height}
      style={local.loaded ? style : { ...style, display: 'none' }}
      data-local-snapshot-ready={local.loaded ? '' : undefined}
      onLoad={() => setLocal(current => current === local ? { ...local, loaded: true } : current)}
      onError={() => setLocal(current => current === local ? { ...local, source: null } : current)} />
    {local.loaded ? caption : checking}
  </>;
}
