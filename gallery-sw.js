const scope = new URL(self.registration.scope);
const version = new URL(self.location.href).searchParams.get('build') || 'app';
const cacheName = 'pickart-shell:' + version;
const artworkIds = [27992, 13192, 16568, 20684, 25865, 16539];
const localAssets = [
  ...artworkIds.map((id) => 'fallback-art/' + id + '.jpg'),
  'audio/gallery-piano.ogg', 'audio/gallery-piano.mp3',
].map((path) => new URL(path, scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const response = await fetch(scope, { cache: 'reload' });
    if (!response.ok) throw new Error('Could not cache the gallery shell');
    const html = await response.clone().text();
    const bundles = [...html.matchAll(/(?:src|href)="([^"]+\/assets\/[^"]+|\/assets\/[^"]+)"/g)]
      .map(([, path]) => new URL(path, scope).href);
    await cache.addAll([...new Set([...localAssets, ...bundles])]);
    await cache.put(scope.href, response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('pickart-shell:') && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function localResponse(request) {
  const cache = await caches.open(cacheName);
  const response = await cache.match(request, { ignoreVary: true });
  if (!response) return fetch(request);
  const range = request.headers.get('range');
  if (!range) return response;
  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  if (!match) return fetch(request);
  const blob = await response.blob();
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
  if (start > end) return new Response(null, {
    status: 416, headers: { 'Content-Range': 'bytes */' + blob.size },
  });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': blob.type,
      'Content-Length': String(end - start + 1),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
      'Accept-Ranges': 'bytes',
    },
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(scope.href)));
  } else if (localAssets.includes(url.href) || url.pathname.startsWith(scope.pathname + 'assets/')) {
    event.respondWith(localResponse(request));
  }
});
