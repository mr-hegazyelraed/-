/* ============================================================
   الرائد — service worker
   بيخزّن هيكل الموقع بس. أي حاجة لـ Supabase (دخول/بيانات)
   بتعدي على الشبكة مباشرة وما بتتخزنش أبدًا.
   ============================================================ */
const VERSION = 'v1';
const CACHE = 'alraed-' + VERSION;

const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

const abs = (p) => new URL(p, self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((p) =>
      cache.add(new Request(abs(p), { cache: 'reload' })).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('alraed-') && k !== CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

const isSupabase = (url) => /(^|\.)supabase\.(co|in)$/.test(url.hostname);
const isFont = (url) => /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
const isStatic = (url) => /\.(png|jpe?g|webp|svg|ico|json)$/i.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                       // أي كتابة بتعدي زي ما هي

  const url = new URL(req.url);

  // Supabase: ممنوع يتخزن — الدخول والبيانات لازم يبقوا طازة
  if (isSupabase(url)) return;

  // نطاق تاني: خطوط جوجل بس، وأي حاجة تانية تعدي على الشبكة
  if (url.origin !== self.location.origin) {
    if (isFont(url)) event.respondWith(cacheFirst(req, true));
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(cacheFirst(req, false));
    return;
  }
  event.respondWith(staleWhileRevalidate(req));
});

async function networkFirst(req) {
  try {
    const fresh = await fetch(req);
    if (fresh && fresh.ok) {
      const cache = await caches.open(CACHE);
      cache.put(abs('./index.html'), fresh.clone()).catch(() => {});
    }
    return fresh;
  } catch (err) {
    const cache = await caches.open(CACHE);
    const hit = (await cache.match(abs('./index.html'))) || (await cache.match(abs('./')));
    if (hit) return hit;
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

async function cacheFirst(req, opaqueOk) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || (opaqueOk && res.type === 'opaque'))) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    return new Response('', { status: 504, statusText: 'offline' });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => {
    if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  return hit || (await net) || new Response('', { status: 504, statusText: 'offline' });
}
