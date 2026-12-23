// The full site build embeds the exact assets for this release.
const BUILD = /* PWA_BUILD */ null;
const scope = new URL(self.registration.scope);
const cachePrefix = `positionlab-shell:${scope.pathname}:`;
const cacheName = `${cachePrefix}${BUILD?.version}`;
const assets = new Set(BUILD?.assets);

self.addEventListener('install', event => {
  if (!BUILD) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(BUILD.assets.map(path => new Request(new URL(path, scope), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  if (!BUILD) return;
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (!BUILD || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;

  const path = url.pathname.slice(scope.pathname.length);
  if (event.request.mode === 'navigate' && (path === 'beta' || path === 'screener')) {
    const canonical = new URL(path + '/', scope);
    canonical.search = url.search;
    event.respondWith(Response.redirect(canonical, 302));
    return;
  }

  const asset = path === '' || path.endsWith('/') ? path + 'index.html' : path;
  if (!assets.has(asset)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(new URL(asset, scope)) || fetch(event.request);
  })());
});

self.addEventListener('message', event => {
  if (!BUILD || event.data !== 'positionlab:offline-status') return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const files = await cache.keys();
    if (files.length === assets.size) event.source?.postMessage('positionlab:offline-ready');
  })());
});
