// Service Worker - JARVIS Web (offline-first)
const CACHE_NAME = 'jarvis-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/js/app.js',
  '/js/audio/capture.js',
  '/js/audio/wake-word.js',
  '/js/audio/playback.js',
  '/js/audio/worklets/aec-processor.js',
  '/js/ws/client.js',
  '/js/ui/orb.js',
  '/js/ui/transcript.js',
  '/js/ui/settings.js',
  '/js/utils/model-loader.js'
];

// Install - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

// Activate - clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch - network first for API, cache first for static
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET
  if (event.request.method !== 'GET') return;

  // WebSocket & API - never cache
  if (url.protocol === 'ws:' || url.protocol === 'wss:' || url.pathname.startsWith('/api/')) return;

  // HTML / racine / manifest - toujours network first pour voir immédiatement les mises à jour
  if (event.request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/manifest.json') {
    event.respondWith(networkFirst(event.request));
    return;
  }

  // Models - cache first (large, rarely change)
  if (url.pathname.includes('/models/')) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // Static JS/CSS assets - cache first (correspondance exacte, jamais chaîne vide !)
  if (STATIC_ASSETS.includes(url.pathname) && url.pathname !== '/' && url.pathname !== '/index.html') {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  // Default - network first with cache fallback
  event.respondWith(networkFirst(event.request));
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('Offline', { status: 503 });
  }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    return cached || new Response('Offline', { status: 503 });
  }
}

// Notifications Push natives (iOS 16.4+ PWA, macOS, Android)
self.addEventListener('push', (event) => {
  let data = { title: 'J.A.R.V.I.S.', body: 'Nouvelle notification.', url: '/', icon: '/icon-192.png', tag: 'jarvis' };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch {
    if (event.data) data.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'J.A.R.V.I.S.', {
      body: data.body || '',
      icon: data.icon || '/icon-192.png',
      badge: data.badge || '/icon-192.png',
      tag: data.tag || 'jarvis',
      renotify: true,
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});

// Background sync for pending messages (future)
self.addEventListener('sync', (event) => {
  if (event.tag === 'pending-messages') {
    event.waitUntil(syncPendingMessages());
  }
});

async function syncPendingMessages() {
  // TODO: implémenter sync messages offline
  console.log('[SW] Sync pending messages');
}