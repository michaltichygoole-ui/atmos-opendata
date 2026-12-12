const shell = 'atmos-earth-shell-v11';
const scope = new URL(self.registration.scope);
const assets = ['./', '../style.css', 'weather.css', 'earth2.css', 'liquid-glass.css', 'layer-library.mjs', 'basemap.mjs', 'city-weather.mjs', 'observations.mjs', 'weather.mjs', 'forecast.mjs', 'dashboard.mjs',
  'weather-products.mjs', 'products.mjs', 'atlas-config.json', 'freshness.mjs', 'marine-config.json', 'atlas.mjs', 'atlas-data.mjs', 'atlas-wind.mjs', 'i18n.mjs', 'units.mjs', 'favorites.mjs', 'earth.mjs', 'outdoor.css', 'next-generation.css', 'outdoor.mjs', 'outdoor-strings.mjs', 'outdoor-weather.mjs',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'vendor/leaflet.css', 'vendor/leaflet.js',
  'vendor/maplibre/maplibre-gl.css', 'vendor/maplibre/maplibre-gl.js'];
const outdoorCache = 'atmos-outdoor-visited-v1';
const outdoorBase = new URL('../outdoor/v1/',scope);
const atlasBase = new URL('data/atlas/',scope);
let cacheWrites = Promise.resolve();
async function remember(cache,request,response) {
  // Moving an entry to the end of Cache Storage gives a bounded LRU for the visited assets.
  const write = cacheWrites.catch(()=>{}).then(async ()=>{
    await cache.delete(request);
    await cache.put(request,response);
    const keys = await cache.keys();
    for (const key of keys.slice(0,Math.max(0,keys.length-240))) await cache.delete(key);
  });
  cacheWrites = write;
  return write;
}
async function visited(request,immutable) {
  const cache=await caches.open(outdoorCache);
  const old=await cache.match(request);
  if (immutable && old) {
    await remember(cache,request,old.clone()).catch(()=>{});
    return old;
  }
  try {
    const response=await fetch(request);
    const length=Number(response.headers.get('Content-Length'));
    if (response.ok && response.status===200 && length>0 && length<=512*1024) {
      await remember(cache,request,response.clone()).catch(()=>{});
    }
    return response;
  } catch (error) {
    if (old) return old;
    throw error;
  }
}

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
  } else if (url.pathname.startsWith(outdoorBase.pathname) || url.pathname.startsWith(atlasBase.pathname)) {
    event.respondWith(visited(request,/\.(?:pbf|gz|bin|webp|png)$/.test(url.pathname) || url.pathname.includes('/v1/data/')));
  } else if (staticURLs.has(url.href)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(shell)).match(request)));
  }
});
