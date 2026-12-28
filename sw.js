// Apex Karting PWA Service Worker
// Network-only policy: server, API, WebSocket, voice chat, and online requests
// always go straight to the internet and are never served from cache.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch (_err) {
        // Ignore cache cleanup errors in restricted browsing contexts.
      }
      await self.clients.claim();
    })()
  );
});

function isBypassPath(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname === '/ws' ||
    pathname.startsWith('/ws/') ||
    pathname === '/firebase-applet-config.json' ||
    pathname === '/sw.js'
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST/PUT/DELETE, beacons, etc.)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (_err) {
    return;
  }

  // Never intercept cross-origin traffic (Firebase, WebRTC/TURN, CDN, fonts)
  if (url.origin !== self.location.origin) return;

  // Never intercept server APIs, WebSocket endpoints, or live config
  if (isBypassPath(url.pathname)) return;

  // Strictly network-only for everything else as well — never serve from cache
  event.respondWith(
    fetch(request).catch(() => {
      if (request.mode === 'navigate') {
        return new Response(
          `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b0e14"><title>Sin conexión — Apex Karting</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0e14;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}main{max-width:360px}h1{font-size:1.5rem;margin:0 0 8px}p{color:#94a3b8;font-size:.95rem;line-height:1.5;margin:0 0 20px}button{background:#dc2626;color:#fff;border:0;border-radius:10px;padding:12px 24px;font-weight:700;font-size:.95rem;cursor:pointer}</style></head><body><main><h1>Sin conexión a internet</h1><p>Apex Karting necesita conexión para cargar el juego, el modo online y el chat de voz.</p><button onclick="location.reload()">Reintentar</button></main></body></html>`,
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }
        );
      }
      return Response.error();
    })
  );
});
