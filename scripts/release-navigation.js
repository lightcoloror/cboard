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

// Registered before sw-precache. Only the user's refresh action bypasses its
// cached shell. The active worker can keep serving other open pages until they close.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    !url.searchParams.has('tuyujia-refresh')
  )
    return;

  event.respondWith(
    fetch(request, { cache: 'reload' }).catch(async error => {
      const indexUrl = new URL('/index.html', self.location).href;
      const cache = await caches.open(cacheName);
      const cachedPage = await cache.match(urlsToCacheKeys.get(indexUrl));
      if (cachedPage) return cachedPage;
      throw error;
    })
  );
});
