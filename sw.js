'use strict';

// The build fills these placeholders with a digest and the public asset list.
const prefix = 'codex-changelog-tracker:';
const cacheName = prefix + /*BUILD_ID*/'dev';
const files = /*SHELL_FILES*/[];
const base = self.registration.scope;
const resources = new Set(files.map(path => new URL(path, base).href));

self.addEventListener('install', event => {
  if (!files.length) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...resources].map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  const path = url.href === base ? new URL('index.html', base).href : url.href;
  if (!resources.has(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(path) || fetch(event.request);
  })());
});
