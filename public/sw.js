// Apex Karting PWA Service Worker — Offline-First & Online-Live Hybrid
// - App shell, scripts, icons, images, audio & CDN libraries (Three.js, Fonts, Firebase SDK)
//   are cached so the game loads and plays smoothly both WITH and WITHOUT internet.
// - Live mutations, WebSockets, Range audio streams, voice chat, and Firebase Auth/Firestore
//   traffic always bypass cache.

const STATIC_CACHE = 'apex-karting-static-v14';
const ASSETS_CACHE = 'apex-karting-assets-v3';
const CDN_CACHE = 'apex-karting-cdn-v3';
const API_CACHE = 'apex-karting-api-v3';
const VALID_CACHES = new Set([STATIC_CACHE, ASSETS_CACHE, CDN_CACHE, API_CACHE]);

const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/favicon.ico',
  '/icon-512.png',
  '/firebase-applet-config.json',
  '/apex-firebase.js',
  '/apex-ui-sfx.js',
  '/apex-gamepad.js',
  '/apex-quality.js',
  '/apex-story-globe.js',
  '/apex-enhancements.js',
  '/fondo-menu.jpg',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
];

const CDN_PRECACHE = [
  'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js',
  'https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js',
];

const LIVE_FIREBASE_HOSTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'firebase.googleapis.com',
  'apis.google.com',
  'www.googletagmanager.com',
  'accounts.google.com',
];

function isCacheableCdnUrl(url) {
  const h = url.hostname;
  if (h === 'cdn.jsdelivr.net') return true;
  if (h === 'fonts.googleapis.com' || h === 'fonts.gstatic.com') return true;
  if (h === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) return true;
  if (h === 'raw.githubusercontent.com' && url.pathname.includes('/Karting-assetes/')) return true;
  return false;
}

function isLiveBypassHost(url) {
  const h = url.hostname;
  if (LIVE_FIREBASE_HOSTS.includes(h)) return true;
  if (h === 'www.google.com' && url.pathname.startsWith('/recaptcha')) return true;
  return false;
}

function isReadCacheableApi(pathname) {
  return pathname === '/api/tracks' || pathname === '/api/records';
}

function isHardBypassPath(pathname) {
  return (
    pathname === '/sw.js' ||
    pathname === '/ws' ||
    pathname.startsWith('/ws/') ||
    (pathname.startsWith('/api/') && !isReadCacheableApi(pathname))
  );
}

function isCacheableResponse(res, allowOpaque = false) {
  if (!res) return false;
  if (allowOpaque && res.type === 'opaque') return true;
  // Strictly avoid caching 206 Partial Content (Range requests) or error responses
  return res.status === 200;
}

function fetchWithTimeout(request, timeoutMs) {
  if (!timeoutMs || typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    try {
      ctrl.abort();
    } catch (_err) {}
  }, timeoutMs);
  return fetch(request, { signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

async function cacheUrlBestEffort(cache, url) {
  try {
    const req = new Request(url, { mode: 'cors', credentials: 'omit' });
    const res = await fetchWithTimeout(req, 6000);
    if (isCacheableResponse(res, true)) {
      await cache.put(url, res);
    }
  } catch (_err) {
    // Ignore individual CDN/optional asset fetch failures during install
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const staticCache = await caches.open(STATIC_CACHE);
        await Promise.allSettled(
          CORE_ASSETS.map(async (assetUrl) => {
            try {
              const res = await fetchWithTimeout(new Request(assetUrl, { cache: 'reload' }), 6000);
              if (isCacheableResponse(res)) {
                await staticCache.put(assetUrl, res);
              }
            } catch (_err) {
              // Keep install resilient even on spotty connections
            }
          })
        );
      } catch (_err) {}

      try {
        const cdnCache = await caches.open(CDN_CACHE);
        await Promise.allSettled(CDN_PRECACHE.map((url) => cacheUrlBestEffort(cdnCache, url)));
      } catch (_err) {}

      self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => !VALID_CACHES.has(k)).map((k) => caches.delete(k)));
      } catch (_err) {}
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function networkFirst(request, cacheName, options = {}) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetchWithTimeout(request, options.timeoutMs || 4500);
    if (isCacheableResponse(res)) {
      try {
        await cache.put(request, res.clone());
      } catch (_err) {}
    }
    return res;
  } catch (_err) {
    const cached = await cache.match(request, { ignoreSearch: Boolean(options.ignoreSearch) });
    if (cached) return cached;
    if (options.fallback) return options.fallback();
    return Response.error();
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (isCacheableResponse(res, true)) {
      try {
        await cache.put(request, res.clone());
      } catch (_err) {}
    }
    return res;
  } catch (_err) {
    return Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const fetchPromise = fetch(request)
    .then((res) => {
      if (isCacheableResponse(res)) {
        try {
          cache.put(request, res.clone());
        } catch (_err) {}
      }
      return res;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }
  const networkRes = await fetchPromise;
  return networkRes || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  // Never intercept Range requests (e.g. MP3 audio streaming returns 206 Partial Content)
  if (request.headers.has('range')) return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_err) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Cross-origin traffic
  if (url.origin !== self.location.origin) {
    if (isLiveBypassHost(url)) return;
    if (isCacheableCdnUrl(url)) {
      event.respondWith(cacheFirst(request, CDN_CACHE));
    }
    return;
  }

  if (isHardBypassPath(url.pathname)) return;

  if (isReadCacheableApi(url.pathname)) {
    event.respondWith(
      networkFirst(request, API_CACHE, {
        timeoutMs: 3500,
        fallback: () =>
          new Response(
            JSON.stringify(
              url.pathname === '/api/tracks'
                ? { tracks: [], offline: true }
                : { offline: true, global: [], leaderboard: [] }
            ),
            {
              status: 503,
              headers: { 'Content-Type': 'application/json; charset=utf-8' },
            }
          ),
      })
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      networkFirst(request, STATIC_CACHE, {
        timeoutMs: 4500,
        ignoreSearch: true,
        fallback: async () => {
          const cache = await caches.open(STATIC_CACHE);
          return (
            (await cache.match('/')) ||
            (await cache.match('/index.html')) ||
            new Response(
              `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b0e14"><title>Apex Karting 3D</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0e14;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}main{max-width:360px}h1{font-size:1.4rem;margin:0 0 8px}p{color:#94a3b8;font-size:.95rem;line-height:1.5;margin:0 0 20px}button{background:#dc2626;color:#fff;border:0;border-radius:10px;padding:12px 24px;font-weight:700;font-size:.95rem;cursor:pointer}</style></head><body><main><h1>Primera carga sin conexión</h1><p>Conéctate una vez a internet para guardar Apex Karting en tu dispositivo y luego podrás jugar siempre sin conexión.</p><button onclick="location.reload()">Reintentar</button></main></body></html>`,
              {
                status: 503,
                headers: { 'Content-Type': 'text/html; charset=utf-8' },
              }
            )
          );
        },
      })
    );
    return;
  }

  if (url.pathname === '/firebase-applet-config.json') {
    event.respondWith(networkFirst(request, STATIC_CACHE, { timeoutMs: 3000 }));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSETS_CACHE));
    return;
  }

  if (/\.(js|mjs|html|json|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(networkFirst(request, STATIC_CACHE, { timeoutMs: 2500, ignoreSearch: true }));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, STATIC_CACHE));
});
