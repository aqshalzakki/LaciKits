// Offline support: the whole app (JS, CSS, static files) is cached at install, pages as they are visited.
// Only same-origin GETs are handled; user files are blob: URLs and never pass through here.
import { self as sw } from '$app/service-worker';
import { immutable, assets } from '$app/manifest';
import { version } from '$app/env';

const CACHE = 'lacikit-' + version;
const path = (p: string) => '/' + p.replace(/^\//, '');
// Models and WebAssembly are tens of megabytes: fetched only when a tool needs them, then kept in a
// cache that survives new versions.
const HEAVY = /\.(onnx|wasm)$/;
const MODELS = 'models-v1';
const APP = new Set([...immutable, ...assets].map(entry => path(entry.path)).filter(p => !HEAVY.test(p)));
// 200.html is the empty app shell: it renders whatever route the URL names.
const SHELLS = ['/id/', '/en/', '/200.html'];

sw.addEventListener('install', event => {
  // The app itself must be complete; a page that fails to download is simply fetched later.
  event.waitUntil(caches.open(CACHE).then(async cache => {
    await cache.addAll([...APP]);
    await Promise.allSettled(SHELLS.map(page => cache.add(page)));
  }));
});

// Update.svelte asks for this when the user chooses to switch now.
sw.addEventListener('message', event => { if (event.data === 'skip-waiting') sw.skipWaiting(); });

sw.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    // The previous version stays: other open tabs still run it and load its files until they reload.
    .then(keys => Promise.all(keys.filter(k => k.startsWith('lacikit-') && k !== CACHE).slice(0, -1).map(k => caches.delete(k))))
    .then(() => sw.clients.claim()));
});

sw.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== sw.location.origin) return;
  event.respondWith((async () => {
    if (HEAVY.test(url.pathname)) {
      const kept = await caches.open(MODELS), hit = await kept.match(url.pathname);
      if (hit) return hit;
      const response = await fetch(request);
      if (response.ok) kept.put(url.pathname, response.clone()).catch(() => {});
      return response;
    }
    // A hashed file from the previous version, asked for by a tab that has not reloaded yet.
    if (url.pathname.startsWith('/_app/immutable/') && !APP.has(url.pathname)) {
      const older = await caches.match(url.pathname);
      if (older) return older;
    }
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
