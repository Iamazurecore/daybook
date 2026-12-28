// Offline shell. The deploy workflow replaces __VERSION__, which makes each release a new cache.
const CACHE = 'daybook-__VERSION__';
const VOICE = 'daybook-voice'; // the speech model, kept across releases
const SHELL = ['./', 'index.html', 'app.js', 'notes.js', 'dictate.js', 'dictate-mic.js', 'wish.js', 'manifest.webmanifest', 'icons/bell-192.png', 'icons/bell-apple-180.png', 'icons/bell-48.png', 'fonts/inter-latin-opsz-normal.woff2', 'fonts/inter-latin-ext-opsz-normal.woff2', 'vendor/editor.js', 'vendor/fonts.css', 'vendor/pdf/pdf.min.mjs', 'vendor/pdf/pdf.worker.min.mjs',
  ...['lora', 'source-serif-4', 'nunito-sans', 'jetbrains-mono', 'atkinson-hyperlegible-next'].flatMap((f) => ['latin', 'latin-ext'].flatMap((s) => ['normal', 'italic'].map((i) => `vendor/${f}-${s}-wght-${i}.woff2`)))];

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's HTTP cache, so a release never mixes old and new files.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  // Other sites on the same github.io address share this storage: delete only our own caches.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('daybook-') && k !== CACHE && k !== VOICE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  if (url.pathname.includes('/voice/voice.js')) { // newest version online, last one used offline
    e.respondWith(fetch(e.request).then(async (r) => { if (r.ok) await (await caches.open(VOICE)).put(e.request, r.clone()); return r; }, async () => (await caches.match(e.request)) || Response.error()));
    return;
  }
  const home = url.origin + url.pathname === self.registration.scope || url.pathname.endsWith('/index.html');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(home ? 'index.html' : e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok && url.pathname.includes('/vendor/pdf/')) await cache.put(e.request, res.clone()); // fonts and decoders a PDF asked for
      return res;
    } catch (err) {
      if (e.request.mode === 'navigate') return cache.match('index.html');
      throw err;
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const scope = self.registration.scope;
  let target = scope;
  try {
    const url = new URL(e.notification.data?.path || './', scope).href;
    if (url.startsWith(scope)) target = url;
  } catch { /* open the start page */ }
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(scope));
    if (open) {
      try {
        await open.focus();
        if (await open.navigate(target)) return;
      } catch { /* open a new window instead */ }
    }
    await self.clients.openWindow(target);
  })());
});
