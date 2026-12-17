/* global cacheName, urlsToCacheKeys */
'use strict';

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
    fetch(request).catch(async error => {
      const indexUrl = new URL('/index.html', self.location).href;
      const cache = await caches.open(cacheName);
      const cachedPage = await cache.match(urlsToCacheKeys.get(indexUrl));
      if (cachedPage) return cachedPage;
      throw error;
    })
  );
});
