// Offline support: the whole app (JS, CSS, static files) is cached at install, pages as they are visited.
// Only same-origin GETs are handled; user files are blob: URLs and never pass through here.
import { self as sw } from '$app/service-worker';
import { immutable, assets } from '$app/manifest';
import { version } from '$app/env';

const CACHE = 'lacikit-' + version;
const path = (p: string) => '/' + p.replace(/^\//, '');
const APP = new Set([...immutable, ...assets].map(entry => path(entry.path)));
// 200.html is the empty app shell: it renders whatever route the URL names.
const SHELLS = ['/id/', '/en/', '/200.html'];

sw.addEventListener('install', event => {
  // The app itself must be complete; a page that fails to download is simply fetched later.
  event.waitUntil(caches.open(CACHE).then(async cache => {
    await cache.addAll([...APP]);
    await Promise.allSettled(SHELLS.map(page => cache.add(page)));
  }));
});

sw.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('lacikit-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => sw.clients.claim()));
});

sw.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== sw.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Hashed build files never change: serve them from the cache.
    if (APP.has(url.pathname)) return (await cache.match(url.pathname)) ?? fetch(request);
    try {
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      // An unvisited page opens from the app shell; the app routes from the URL.
      if (request.mode === 'navigate') {
        const shell = await cache.match('/200.html');
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
