import React, { useEffect, useState } from 'react';
import { acquireAccountMedia, accountMediaStore, accountMediaUser, protectedAccountMediaUrl } from '../../common/accountMedia';
import { subscribeRuntimeTier } from '../../common/communicationSupport/runtimeTier';

export default function useAccountMediaSource(source, enabled = true) {
  const protectedUrl = protectedAccountMediaUrl(source);
  const [resolved, setResolved] = useState(null);
  useEffect(() => {
    if (!protectedUrl || !enabled) return undefined;
    const store = accountMediaStore();
    let lease;
    let user = accountMediaUser(store);
    const refresh = () => {
      lease?.release();
      setResolved(null);
      const next = acquireAccountMedia(protectedUrl);
      lease = next;
      next?.ready.then(media => {
        if (media && lease === next && next.current()) {
          setResolved({ source: protectedUrl, url: media.url, current: next.current });
        }
      });
    };
    const unsubscribe = store?.subscribe?.(() => {
      const nextUser = accountMediaUser(store);
      if (user === nextUser) return;
      user = nextUser;
      if (!lease?.current()) refresh();
    });
    const stopNetwork = subscribeRuntimeTier(() => {
      if (!lease?.current()) refresh();
    });
    refresh();
    return () => {
      unsubscribe?.();
      stopNetwork();
      lease?.release();
      lease = null;
    };
  }, [protectedUrl, enabled]);

  if (!protectedUrl) return source;
  return enabled && resolved?.source === protectedUrl && resolved.current()
    ? resolved.url : undefined;
}

function AccountMediaImage({ src, alt, ...props }) {
  return <img {...props} src={useAccountMediaSource(src)} alt={alt} />;
}

export function renderAccountMediaImage({ src, alt, ...props }) {
  return protectedAccountMediaUrl(src)
    ? <AccountMediaImage {...props} src={src} alt={alt} />
    : <img {...props} src={src} alt={alt} />;
}
