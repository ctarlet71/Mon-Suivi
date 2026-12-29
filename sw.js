// Mon Suivi : ouverture hors ligne.
// Réseau d'abord (vous avez toujours la dernière version), copie locale sinon.
// Google Sheets et Gemini ne passent jamais par ce cache.
const CACHE = 'mon-suivi-v1';
const PAGE = new URL('./', self.registration.scope).href;

async function fetchPage() {
  // « no-cache » demande toujours à GitHub s'il y a du nouveau : sinon, rien n'est téléchargé (0 octet au lieu de 460 Ko)
  const res = await fetch(PAGE, { cache: 'no-cache' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const cache = await caches.open(CACHE);
  await cache.put(PAGE, res.clone());
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil(fetchPage().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (k.startsWith('mon-suivi-') && k !== CACHE) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // La page de l'application (et seulement elle)
  const isApp = req.mode === 'navigate' &&
    (url.origin + url.pathname === PAGE || url.origin + url.pathname === PAGE + 'index.html');
  if (isApp) {
    const network = fetchPage();
    e.waitUntil(network.catch(() => {}));
    e.respondWith((async () => {
      const cached = await caches.match(PAGE);
      if (!cached) return network;
      // Réseau lent : après 4 s, on ouvre la copie locale
      const slow = new Promise((ok) => setTimeout(() => ok(cached), 4000));
      return Promise.race([network.catch(() => cached), slow]);
    })());
    return;
  }

  // Police Figtree
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') await cache.put(req, res.clone());
      return res;
    })());
  }
});
