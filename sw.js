// Sube la versión cada vez que cambies index.html o cualquier asset
const CACHE_NAME = 'tunevoice-pwa-v1.0.1';

// Imprescindibles: si falla alguno, el SW no se instala
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json'
];

// Opcionales: si falta alguno NO rompe la instalación
const OPTIONAL_ASSETS = [
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './icon.svg'
];

// CDN externos (idealmente aloja estos recursos en local, ver README)
const EXTERNAL_ASSETS = [
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700;800&display=swap'
];

// Estos hosts SIEMPRE van a red: el SW no debe servir datos de nube desde caché
const NETWORK_ONLY_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseio.com',
  'firebaseapp.com',
  'firebase.googleapis.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // 1) Núcleo local: obligatorio
      await cache.addAll(CORE_ASSETS);

      // 2) Opcionales locales (iconos): tolerante a fallos
      await Promise.allSettled(OPTIONAL_ASSETS.map((u) => cache.add(u)));

      // 3) CDN externos: no-cors, tolerante a fallos
      await Promise.allSettled(
        EXTERNAL_ASSETS.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { mode: 'no-cors' }));
            if (res) await cache.put(url, res);
          } catch (e) {
            console.warn('[Tunevoice SW] No se pudo precachear:', url);
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Solo http(s); fuera extensiones y esquemas raros
  if (!url.protocol.startsWith('http')) return;

  // Nube / APIs: siempre red, nunca caché del SW
  if (
    url.pathname.includes('/api/') ||
    NETWORK_ONLY_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith('.' + h))
  ) {
    return;
  }

  // Navegación: caché primero (arranque offline instantáneo) + actualización en segundo plano
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html', { ignoreSearch: true }).then((cached) => {
        const network = fetch(request)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
            }
            return res;
          })
          .catch(() => cached || caches.match('./') || Response.error());

        return cached || network;
      })
    );
    return;
  }

  // Resto de assets: caché primero + revalidación en segundo plano
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(() => cached || Response.error());

      return cached || network;
    })
  );
});
