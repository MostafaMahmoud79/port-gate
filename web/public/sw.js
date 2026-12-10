/* Port Gate service worker.
   The shell and its assets are cached first, the API is network-first so a
   booking status is never served stale while the network is up. The cache
   name carries the build stamp written by scripts/stamp-sw.mjs, so every
   deploy gets a fresh cache and the old ones are dropped on activate. */

const BUILD = '__BUILD__';
const VERSION = 'pg-' + BUILD;
const SHELL = VERSION + '-shell';
const ASSETS = VERSION + '-assets';
const API = VERSION + '-api';

const PRECACHE = [
  '/',
  '/offline.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // One missing file must not fail the whole install.
    await Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { credentials: 'include' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
    // Tell every open page the new version is in charge, so it can reload once.
    const pages = await self.clients.matchAll({ type: 'window' });
    pages.forEach((page) => page.postMessage({ type: 'pg-activated', version: VERSION }));
  })());
});

// A page can ask the waiting worker to take over immediately.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'skip-waiting') self.skipWaiting();
});

async function networkFirstApi(request) {
  const cache = await caches.open(API);
  try {
    const res = await fetch(request);
    if (res && res.ok && request.method === 'GET') cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) {
      const headers = new Headers(hit.headers);
      headers.set('X-PG-Offline', '1');
      return new Response(await hit.blob(), { status: hit.status, statusText: hit.statusText, headers });
    }
    return new Response(JSON.stringify({ error: 'offline', message: 'No connection and no saved copy' }), {
      status: 503, headers: { 'Content-Type': 'application/json', 'X-PG-Offline': '1' }
    });
  }
}

async function networkFirstPage(request) {
  const cache = await caches.open(SHELL);
  try {
    // no-store: the browser's HTTP cache must never hand back an older shell,
    // which is what leaves someone stuck on a previous build.
    const res = await Promise.race([
      fetch(request, { cache: 'no-store' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 6000))
    ]);
    if (res && res.ok) cache.put(request, res.clone());
    return res;
  } catch {
    const hit = await cache.match(request);
    if (hit) return hit;
    const root = await cache.match('/');
    if (root) return root;
    const offline = await cache.match('/offline.html');
    if (offline) return offline;
    return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && res.ok) cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirstApi(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});
