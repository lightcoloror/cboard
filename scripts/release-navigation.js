/* global cacheName, urlsToCacheKeys */
'use strict';

// Controlled safe activation: a newly installed worker remains in `waiting`
// until the client explicitly sends SKIP_WAITING at a non-disruptive moment.
self.addEventListener('message', event => {
  if (
    event &&
    event.origin &&
    self.location &&
    event.origin !== self.location.origin
  ) {
    return;
  }
  const data = event && event.data;
  const type = typeof data === 'string' ? data : data && data.type;
  if (type !== 'SKIP_WAITING' || typeof self.skipWaiting !== 'function') {
    return;
  }
  const activation = self.skipWaiting();
  if (
    activation &&
    typeof activation.then === 'function' &&
    typeof event.waitUntil === 'function'
  ) {
    event.waitUntil(activation);
  }
});

// Registered before sw-precache. Same-origin HTML navigations use Network-First
// with a short timeout (so WeChat X5 never gets stuck on a stale cached shell)
// and fall back to the precached /index.html when offline or slow.
const NAVIGATION_TIMEOUT_MS = 2800;

function fetchNavigationWithTimeout(request, cacheMode, timeoutMs) {
  return new Promise((resolve, reject) => {
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (controller) {
        try {
          controller.abort();
        } catch (_) {}
      }
      reject(new Error('Navigation fetch timed out'));
    }, timeoutMs);

    const init = controller
      ? { cache: cacheMode, signal: controller.signal }
      : { cache: cacheMode };

    Promise.resolve()
      .then(() => fetch(request, init))
      .then(
        response => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (
            !response ||
            response.ok === false ||
            (typeof response.status === 'number' && response.status >= 500)
          ) {
            reject(new Error('Navigation response unusable'));
            return;
          }
          resolve(response);
        },
        error => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(error);
        }
      );
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/version.json' || url.pathname === '/service-worker.js') {
    return;
  }

  const cacheMode = url.searchParams.has('tuyujia-refresh')
    ? 'reload'
    : 'no-cache';

  event.respondWith(
    fetchNavigationWithTimeout(request, cacheMode, NAVIGATION_TIMEOUT_MS).catch(
      async error => {
        const indexUrl = new URL('/index.html', self.location).href;
        const cache = await caches.open(cacheName);
        const cachedPage = await cache.match(urlsToCacheKeys.get(indexUrl));
        if (cachedPage) return cachedPage;
        throw error;
      }
    )
  );
});
