const shell = 'atmos-earth-shell-v8';
const scope = new URL(self.registration.scope);
const assets = ['./', '../style.css', 'weather.css', 'earth2.css', 'liquid-glass.css', 'layer-library.mjs', 'basemap.mjs', 'city-weather.mjs', 'observations.mjs', 'weather.mjs', 'forecast.mjs', 'dashboard.mjs',
  'weather-products.mjs', 'products.mjs', 'atlas-config.json', 'freshness.mjs', 'marine-config.json', 'atlas.mjs', 'atlas-data.mjs', 'atlas-wind.mjs', 'i18n.mjs', 'units.mjs', 'favorites.mjs', 'earth.mjs',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'vendor/leaflet.css', 'vendor/leaflet.js',
  'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/maplibre-gl.js'];
const staticURLs = new Set(assets.map(path => new URL(path, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(shell).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('atmos-earth-') && key !== shell)
    .map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  if (request.mode === 'navigate' && url.pathname === scope.pathname) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shell)).match('./')));
  } else if (staticURLs.has(url.href)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shell)).match(request)));
  }
});
