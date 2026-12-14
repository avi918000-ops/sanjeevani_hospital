const STATIC_CACHE = 'sanjeevani-static-v1';
const RUNTIME_CACHE = 'sanjeevani-runtime-v1';

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const BYPASS_HOSTS = new Set([
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'www.googleapis.com',
]);

const STATIC_ASSET_EXT = /\.(?:js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|woff|woff2|ttf|webmanifest)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shouldBypassUrl(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (BYPASS_HOSTS.has(url.hostname)) return true;

  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (
      p.startsWith('/api/') ||
      p.startsWith('/@vite/') ||
      p.startsWith('/@react-refresh') ||
      p.startsWith('/@fs/') ||
      p.startsWith('/@id/') ||
      p.startsWith('/node_modules/') ||
      p.startsWith('/src/') ||
      p === '/sw.js'
    ) {
      return true;
    }
  }
  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypassUrl(url)) return;

  // Navigation requests: Network-first with cached shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cachedPage = (await caches.match(request)) || (await caches.match('/'));
          return (
            cachedPage ||
            new Response('Offline — please reconnect to load Sanjeevani.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        }),
    );
    return;
  }

  const isFontAsset =
    url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  const isSameOriginStatic =
    url.origin === self.location.origin && STATIC_ASSET_EXT.test(url.pathname);

  if (!isFontAsset && !isSameOriginStatic) return;

  // Static files & Google Fonts: Cache-first / stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            const copy = response.clone();
            caches
              .open(RUNTIME_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
