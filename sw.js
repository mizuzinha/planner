// Guarda o Planner no aparelho para abrir sem internet.
// Com internet, a versão publicada sempre vem primeiro; a cópia só entra quando a rede falha ou demora.
const PREFIX = 'planner-app-';
const CACHE = PREFIX + 'v1';
const PAGE = new URL('index.html', self.registration.scope).href;
const EXTRAS = ['manifest.webmanifest', 'icon.png', 'bg-day.jpg', 'bg-night.jpg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.add(new Request(PAGE, { cache: 'reload' }));
    // Uma imagem que falte não impede o app de funcionar sem internet
    await Promise.all(EXTRAS.map((f) => cache.add(new URL(f, self.registration.scope).href).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  if (url.searchParams.has('_chk')) return; // verificação de versão: sempre na rede

  const isPage = req.mode === 'navigate' && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'));
  const known = isPage || EXTRAS.some((f) => url.pathname.endsWith('/' + f));
  if (!known) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = isPage ? PAGE : url.origin + url.pathname;
    const saved = await cache.match(key);
    const fresh = fetch(isPage ? url.href : req, isPage ? { cache: 'no-store' } : undefined).then(async (res) => {
      if (res.ok) await cache.put(key, res.clone());
      return res;
    });
    if (!saved) return fresh;
    const late = new Promise((resolve) => setTimeout(() => resolve(null), 4000));
    try {
      const res = await Promise.race([fresh, late]);
      return res && res.ok ? res : saved;
    } catch {
      return saved;
    } finally {
      fresh.catch(() => {});
    }
  })());
});
