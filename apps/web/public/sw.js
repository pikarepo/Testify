/*
 * Offline support for the student workspace.
 *
 * - Public catalog/quiz GET responses are cached network-first, so a class the
 *   student already browsed keeps working without a connection.
 * - Same-origin documents and static assets use stale-while-revalidate.
 * - Guest attempts, reports and downloads never pass through here: they live in
 *   IndexedDB and no student activity is ever POSTed by the app while offline.
 */
const CACHE = 'go-quiz-offline-v1';

const OFFLINE_API_PREFIXES = [
  '/api/catalog/',
  '/api/quiz/blueprint',
  '/api/quiz/practice',
  '/api/enrollment/verify',
];

function isCacheableApi(url) {
  if (!url.pathname.startsWith('/api/')) return false;
  return OFFLINE_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never cache authenticated/admin responses; only public student reads.
  if (isCacheableApi(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }

  if (['script', 'style', 'image', 'font'].includes(request.destination)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
