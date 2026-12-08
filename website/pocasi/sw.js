const shell = 'atmos-earth-shell-v2';
const data = 'atmos-earth-data-v1';
const scope = new URL(self.registration.scope);
const assets = ['./', '../style.css', 'weather.css', 'weather.mjs', 'forecast.mjs', 'dashboard.mjs', 'i18n.mjs', 'units.mjs', 'layers.mjs', 'favorites.mjs', 'data/map-layers.json', 'data/gibs.json', 'data/dwd.json', 'earth.mjs', 'grid.mjs',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'vendor/leaflet.css', 'vendor/leaflet.js',
  'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/maplibre-gl.js'];
const staticURLs = new Set(assets.map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('atmos-earth-') && key !== shell && key !== data)
    .map(key => caches.delete(key)))));
});

let updates = Promise.resolve();
async function dataRequest(request, kind) {
  const cache = await caches.open(data);
  try {
    const response = await fetch(request);
    if (!response.ok) return await cache.match(request) ?? response;
    const length = Number(response.headers.get('Content-Length'));
    if (kind === 'frame' ? length === 521280 : length > 0 && length <= (kind === 'raster' ? 350000 : 16384)) {
      const copy = response.clone();
      const update = updates.then(async () => {
        await cache.delete(request);
        await cache.put(request, copy);
        const frames = (await cache.keys()).filter(key => /\.(?:bin|png)$/.test(new URL(key.url).pathname));
        while (frames.length > 5) await cache.delete(frames.shift());
      });
      updates = update.catch(() => {});
      await update.catch(() => {});
    }
    return response;
  } catch {
    return await cache.match(request) ?? Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  const path = url.pathname.slice(scope.pathname.length);
  const frame = /^data\/gfs-[0-9]{10}-[0-9]{3}-[a-f0-9]{12}\.bin$/.test(path);
  const raster = /^data\/gfs-[0-9]{10}-[0-9]{3}-[a-f0-9]{12}-(?:wind|temperature|rain)\.png$/.test(path) && url.search === '?tile=0';
  if (url.pathname.startsWith(scope.pathname) && (raster || (!url.search && (frame || path === 'data/manifest.json')))) {
    event.respondWith(dataRequest(request, raster ? 'raster' : frame ? 'frame' : 'manifest'));
  } else if (request.mode === 'navigate' && url.pathname === scope.pathname) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shell)).match('./')));
  } else if (staticURLs.has(url.href)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shell)).match(request)));
  }
});
