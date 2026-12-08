import {getFavorites, samePlace, toggleFavorite} from './favorites.mjs';
import {t, locale, language} from './i18n.mjs';
import {formatMeasure} from './units.mjs';
import {dwdCapabilities, radarBounds, weatherLayerProviders} from './layers.mjs';
import {getJSON} from './forecast.mjs';
import {FRAME_BYTES, validateManifest, sample, advance, boundedFetch} from './grid.mjs';

const element = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const map = window.atmosMap;
const layer = element('layer');
const opacity = element('opacity');
const particles = element('particles');
const step = element('step');
const play = element('play');
const status = element('grid-status');
const flow = element('flow');
const trails = flow.getContext('2d');
const date = new Intl.DateTimeFormat(locale, {day:'numeric', month:'numeric', hour:'2-digit',
  minute:'2-digit', timeZone:'UTC', timeZoneName:'short'});
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let layers = {};
let catalog = {};
let nasa = new Map();
const dwd = new Map();
let dwdChecked = false;
let rasterRevision = 0;
const speed = element('playback-speed');
if (motion.matches || matchMedia('(pointer:coarse)').matches) particles.checked = false;

let manifest, view, request, animation, timer;
let selected = window.atmosInitialPlace;
let frameIndex = -1;
let timelineIndex = -1;
let activeTimes = [];
let moving = false;
let population = [];
const cache = new Map();

function pointValue(lat, lon) {
  if (!view) return NaN;
  return layer.value === 'wind' ? Math.hypot(sample(view, 0, lat, lon), sample(view, 1, lat, lon))
    : sample(view, layer.value === 'temperature' ? 2 : 3, lat, lon);
}

function updatePoint() {
  const config = layers[layer.value];
  const value = config && selected && pointValue(selected.latitude, selected.longitude);
  element('grid-point').textContent = Number.isFinite(value)
    ? `NOAA GFS · ${t(config.key)}: ${formatMeasure(value * config.scale,config.unit,locale,config.suffix)} · ${date.format(new Date(manifest.frames[frameIndex].valid))}`
    : '';
}

function updateLegend() {
  const id = layer.value;
  const config = layers[id];
  const legend = element('legend');
  legend.replaceChildren();
  const swatch = (value,hex,settings) => {
    const item = document.createElement('span');
    item.style.setProperty('--swatch',hex);
    item.textContent = settings.unit ? formatMeasure(value * (settings.scale ?? 1),settings.unit,locale,settings.suffix) :
      value + ' dBZ';
    return item;
  };
  if (config) legend.append(...config.stops.map(([value,hex]) => swatch(value,hex,config)));
  for (const group of catalog.gibsLegends?.[id] ?? []) {
    const row = document.createElement('div');
    row.className = 'legend-row';
    const title = document.createElement('b');
    title.textContent = t(({ 'Rain Rate':'rain','Snow Rate':'snow','Sea Surface Temperature':'seaShort' })[group.title]) || group.title;
    row.append(title,...group.stops.map(([value,hex]) => swatch(value,hex,group)));
    legend.append(row);
  }
  const link = nasa.get(id)?.legend || dwd.get(id)?.legend || (id === 'radar' ?
    'https://mesonet.agron.iastate.edu/docs/nexrad_composites/' : undefined);
  if (link) {
    const source = document.createElement('a');
    source.href = link;
    source.textContent = t(id === 'radar' ? 'radarLegend' : dwd.has(id) ? 'dwdLegend' : 'nasaLegend');
    legend.append(source);
  }
  particles.disabled = id !== 'wind' || motion.matches;
  updatePoint();
}

function setRaster(tile) {
  const revision = ++rasterRevision;
  map?.raster(tile,Number(opacity.value)/100,() => {
    if (revision !== rasterRevision) return;
    status.textContent += status.textContent.includes(' ⚠ ') ? '' :
      (' ⚠ ' + t('tileError'));
  });
}

function enabled() {
  return view && map && particles.checked && !motion.matches && !moving &&
    !document.hidden && layer.value === 'wind';
}

function spawn(width, height) {
  return {x:Math.random() * width, y:Math.random() * height, age:20 + Math.random() * 65};
}

let lastDraw = 0;
function draw(now) {
  animation = undefined;
  if (!enabled()) return;
  const width = flow.clientWidth, height = flow.clientHeight;
  if (width !== flow.width || height !== flow.height) {
    flow.width = width;
    flow.height = height;
    population = [];
  }
  if (now - lastDraw >= 28) {
    lastDraw = now;
    trails.globalCompositeOperation = 'destination-in';
    trails.fillStyle = 'rgba(0,0,0,.91)';
    trails.fillRect(0, 0, width, height);
    trails.globalCompositeOperation = 'source-over';
    trails.lineWidth = 1;
    const count = Math.min(850, Math.max(100, Math.round(width * height / 1500)));
    if (population.length !== count) population = Array.from({length:count}, () => spawn(width, height));
    const seconds = Math.min(16000, 3800 / 2 ** (map.zoom() - 3));
    for (const p of population) {
      const {lat,lng} = map.unproject(p.x, p.y);
      const u = sample(view, 0, lat, lng), v = sample(view, 1, lat, lng);
      const next = advance(lat, lng, u, v, seconds);
      if (!next || !Number.isFinite(u) || !Number.isFinite(v) || Math.abs(next[0]) > 85.05) {
        Object.assign(p, spawn(width,height));
        continue;
      }
      const q = map.project(...next);
      if (--p.age <= 0 || q.x < 0 || q.y < 0 || q.x >= width || q.y >= height ||
          Math.hypot(q.x - p.x, q.y - p.y) > 32) {
        Object.assign(p, spawn(width,height));
        continue;
      }
      trails.strokeStyle = Math.hypot(u,v) > 14 ? '#ffe4a0' : '#dcfff2';
      trails.beginPath();
      trails.moveTo(p.x,p.y);
      trails.lineTo(q.x,q.y);
      trails.stroke();
      p.x = q.x;
      p.y = q.y;
    }
  }
  animation = requestAnimationFrame(draw);
}

function resetParticles() {
  if (animation) cancelAnimationFrame(animation);
  animation = undefined;
  trails.clearRect(0, 0, flow.width, flow.height);
  population = [];
  if (enabled()) animation = requestAnimationFrame(draw);
}

async function changeFrame(index) {
  const time = activeTimes[index];
  if (!time) return;
  step.value = index;
  timelineIndex = index;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const id = layer.value;
  const source = nasa.get(id);
  const stamp = time.length === 10 ? time : date.format(new Date(time));
  element('valid').textContent = stamp;
  if (source) {
    status.textContent = 'NASA EOSDIS GIBS · ' + (catalog.gibs[id] ? t(catalog.gibs[id]) : source.title);
    setRaster(weatherLayerProviders.nasa.tile(source,time));
    return;
  }
  const german = dwd.get(id);
  if (german) {
    status.textContent = 'DWD · ' + t(german.label) + (Date.parse(time) < Date.now() - 3*3600000 && german.kind === 'forecast' ?
      ' · ' + t('pastModel') : '');
    setRaster(weatherLayerProviders.dwd.tile(german,time));
    return;
  }
  if (id === 'radar') {
    status.textContent = 'NOAA NEXRAD · Iowa Environmental Mesonet · ' + t('radar');
    setRaster(weatherLayerProviders.radar.tile(time));
    return;
  }
  const frame = manifest.frames[index];
  const stale = Date.parse(frame.valid) < Date.now() || Date.now() - Date.parse(manifest.run) > 24 * 3600000;
  status.textContent = `NOAA GFS · 1° · ${t('run')} ${date.format(new Date(manifest.run))} · ${t(stale ? 'pastModel' : 'model')}`;
  setRaster(weatherLayerProviders.gfs.tile(frame,id));
  view = undefined;
  updatePoint();
  resetParticles();
  try {
    let candidate = cache.get(index);
    if (!candidate) {
      const bytes = await boundedFetch(new URL('data/' + frame.file, location.href), FRAME_BYTES, controller.signal);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      if (bytes.length !== frame.bytes || hash !== frame.sha256) throw new Error('GFS checksum mismatch');
      candidate = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    if (controller.signal.aborted) return;
    cache.delete(index);
    cache.set(index, candidate);
    if (cache.size > 2) cache.delete(cache.keys().next().value);
    view = candidate;
    frameIndex = index;
    updatePoint();
    resetParticles();
  } catch {
    // The independently rendered raster remains visible if point vectors fail.
  }
}

function insideRadar(bounds = radarBounds) {
  const [west,south,east,north] = bounds;
  return selected && selected.longitude >= west && selected.longitude <= east &&
    selected.latitude >= south && selected.latitude <= north;
}
async function refreshDwdTimes() {
  if (dwdChecked) return;
  dwdChecked = true;
  try {
    const bytes = await boundedFetch(dwdCapabilities,3_000_000,new AbortController().signal);
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');
    for (const extent of xml.querySelectorAll('Layer > Extent[name="time"]')) {
      const id = extent.parentElement.querySelector(':scope > Name')?.textContent?.replace(/^dwd:/,'');
      const item = dwd.get(id);
      const interval = extent.textContent.trim().split('/');
      if (item && /^(?:PT\d+[HM]|P\d+D)$/.test(interval[2])) item.interval = interval;
    }
    const selected = dwd.get(layer.value);
    const recent = selected && weatherLayerProviders.dwd.frames(selected);
    if (recent?.length && recent.at(-1) !== activeTimes.at(-1)) activateLayer();
  } catch {
    // The small bundled catalogue still supports transparent timestamps offline.
  }
}

function syncLayerChips() {
  const selector = element('layer-chips');
  const radar = dwd.get('Radar_wn-analysis_1x1km_ger');
  const localRadar = insideRadar() ? 'radar' : radar && insideRadar(radar.bounds) ? radar.id : null;
  const imerg = 'IMERG_Precipitation_Rate_30min';
  const satellite = 'VIIRS_NOAA20_CorrectedReflectance_TrueColor';
  const items = [['wind','wind'],['temperature','temperature'],[localRadar ?? (nasa.has(imerg) ? imerg : 'rain'),
    localRadar ? 'radarShort' : 'precipitation'],[satellite,'satelliteShort']];
  selector.replaceChildren(...items.filter(([id]) => [...layer.options].some(option => option.value === id)).map(([id,label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = t(label);
    button.setAttribute('aria-pressed',String(id === layer.value));
    button.addEventListener('click',() => {
      layer.value = id;
      activateLayer();
      selector.querySelector('[aria-pressed="true"]')?.focus();
    });
    return button;
  }));
}

function activateLayer(requestedTime) {
  stopPlayback();
  syncLayerChips();
  request?.abort();
  resetParticles();
  const id = layer.value;
  const source = nasa.get(id);
  const german = dwd.get(id);
  if (german) refreshDwdTimes();
  activeTimes = source ? weatherLayerProviders.nasa.frames(source) : german ?
    weatherLayerProviders.dwd.frames(german) : id === 'radar' ?
    weatherLayerProviders.radar.frames(Date.now()) : layers[id] ? weatherLayerProviders.gfs.frames(manifest) : [];
  step.max = Math.max(0,activeTimes.length - 1);
  step.disabled = play.disabled = activeTimes.length < 2;
  speed.disabled = play.disabled;
  updateLegend();
  if (activeTimes.length) {
    const requested = activeTimes.findIndex(time => Date.parse(time) === Date.parse(requestedTime));
    const upcoming = german?.kind === 'forecast' && german.interval[2] === 'P1D' ? 0 :
      layers[id] || german?.kind === 'forecast' ? activeTimes.findIndex(time => Date.parse(time) >= Date.now()) : -1;
    changeFrame(requested >= 0 ? requested : upcoming >= 0 ? upcoming : activeTimes.length - 1);
  } else {
    timelineIndex = -1;
    element('valid').textContent = '';
    status.textContent = id === 'none' ? '' : t('unavailable');
    setRaster(undefined);
  }
}

function stopPlayback() {
  clearInterval(timer);
  timer = undefined;
  play.textContent = t('play');
}

play.addEventListener('click', () => {
  if (timer) {stopPlayback(); return;}
  play.textContent = t('pause');
  const next = () => changeFrame((Number(step.value) + 1) % activeTimes.length);
  next();
  timer = setInterval(next, Number(speed.value));
});
step.addEventListener('input', () => {stopPlayback(); changeFrame(Number(step.value));});
layer.addEventListener('change', () => activateLayer());
speed.addEventListener('change', () => {if (timer) {stopPlayback(); play.click();}});
opacity.addEventListener('input', () => map?.opacity(Number(opacity.value) / 100));
particles.addEventListener('change', resetParticles);
motion.addEventListener('change', () => {updateLegend(); resetParticles();});
document.addEventListener('atmos:units',updateLegend);
document.addEventListener('visibilitychange', () => {if (document.hidden) stopPlayback(); resetParticles();});
map?.on('movestart', () => {moving = true; resetParticles();});
map?.on('moveend resize', () => {moving = false; resetParticles();});

function renderFavorites() {
  const select = element('favorites');
  const favorites = getFavorites();
  select.replaceChildren(new Option(t('favorites'), ''), ...favorites.map((p,i) =>
    new Option(typeof p.name === 'string' ? p.name : `${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}`, i)));
  select.hidden = !favorites.length;
  const saved = favorites.some(p => samePlace(p, selected));
  element('favorite').setAttribute('aria-pressed', saved);
  element('favorite').textContent = saved ? t('remove') : t('favorite');
}
document.addEventListener('atmos:place', event => {
  selected = event.detail;
  updatePoint();
  renderFavorites();
  const active = dwd.get(layer.value);
  if ((layer.value === 'radar' && !insideRadar()) || (active?.kind === 'radar' && !insideRadar(active.bounds))) {
    layer.value = nasa.has('IMERG_Precipitation_Rate_30min') ? 'IMERG_Precipitation_Rate_30min' : 'none';
    activateLayer();
  }
  const radar = [...layer.options].find(option => option.value === 'radar');
  if (radar) radar.disabled = !insideRadar();
  for (const option of layer.options) {
    const item = dwd.get(option.value);
    if (item?.kind === 'radar') option.disabled = !insideRadar(item.bounds);
  }
  syncLayerChips();
});
document.addEventListener('atmos:place-name', event => {selected = event.detail; renderFavorites();});
element('favorite').addEventListener('click', () => {
  if (!selected) return;
  if (toggleFavorite(selected)) renderFavorites();
  else element('action-status').textContent = t('storageError');
});
element('favorites').addEventListener('change', event => {
  if (!event.target.value) return;
  const p = getFavorites()[Number(event.target.value)];
  if (p) {
    element('place-menu').open = false;
    window.atmosSelectPlace(p.latitude,p.longitude,p);
  }
});
element('locate').addEventListener('click', () => {
  if (!navigator.geolocation) {element('action-status').textContent = t('locationUnavailable'); return;}
  navigator.geolocation.getCurrentPosition(({coords}) => {
    element('action-status').textContent = '';
    window.atmosSelectPlace(coords.latitude,coords.longitude);
  }, () => {element('action-status').textContent = t('locationUnavailable');}, {timeout:8000});
});
element('share').addEventListener('click', async () => {
  if (!selected) return;
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({lang:language,lat:selected.latitude.toFixed(5), lon:selected.longitude.toFixed(5),
    zoom:Math.min(18, map?.zoom() ?? 3.5).toFixed(2), layer:layer.value, model:'gfs'});
  if (timelineIndex >= 0) url.searchParams.set('time',activeTimes[timelineIndex]);
  try {
    if (navigator.share) await navigator.share({title:'Atmos Earth', url:url.href});
    else {await navigator.clipboard.writeText(url.href); element('action-status').textContent = t('copied');}
  } catch (error) {
    if (error.name !== 'AbortError') element('action-status').textContent = t('shareError');
  }
});
renderFavorites();

async function start() {
  const controller = new AbortController();
  const local = file => new URL('./data/' + file,location.href);
  const [config, nasaCatalog, dwdCatalog, gfs] = await Promise.allSettled([
    getJSON(local('map-layers.json'),controller.signal),
    getJSON(local('gibs.json'),controller.signal),
    getJSON(local('dwd.json'),controller.signal),
    boundedFetch(local('manifest.json'),16384,controller.signal).then(bytes =>
      validateManifest(JSON.parse(new TextDecoder().decode(bytes)))),
  ]);
  if (config.status === 'fulfilled') {
    catalog = config.value;
    layers = catalog.gfs;
  }
  if (gfs.status === 'fulfilled') manifest = gfs.value;
  if (nasaCatalog.status === 'fulfilled') nasa = new Map(nasaCatalog.value.layers.map(item => [item.id,item]));
  if (dwdCatalog.status === 'fulfilled') for (const [id,settings] of Object.entries(catalog.dwd ?? {})) {
    const item = dwdCatalog.value.layers[id];
    if (item) dwd.set(id,{...settings,...item,id});
  }
  const requested = query.get('layer') || 'wind';
  const base = [...layer.options];
  const radar = new Option(t('radar'),'radar');
  radar.disabled = !insideRadar();
  base.push(radar);
  for (const [id,item] of dwd) {
    const option = new Option('DWD · ' + t(item.label),id);
    option.disabled = item.kind === 'radar' && !insideRadar(item.bounds);
    base.push(option);
  }
  for (const [id,label] of Object.entries(catalog.gibs ?? {})) {
    if (nasa.has(id)) base.push(new Option(t(label),id));
  }
  const refreshOptions = (term = '', chosen = layer.value) => {
    const list = [...base];
    const query = term.trim().toLowerCase();
    for (const item of nasa.values()) {
      if (list.some(option => option.value === item.id)) continue;
      if (item.id === chosen || (query && item.title.toLowerCase().includes(query) && list.length < 26)) {
        list.push(new Option('NASA · ' + item.title,item.id));
      }
    }
    layer.replaceChildren(...list);
    layer.value = list.some(option => option.value === chosen) ? chosen : 'none';
  };
  const requestedDwd = dwd.get(requested);
  refreshOptions('',((requested === 'radar' && !insideRadar()) ||
    (requestedDwd?.kind === 'radar' && !insideRadar(requestedDwd.bounds))) ?
    (nasa.has('IMERG_Precipitation_Rate_30min') ? 'IMERG_Precipitation_Rate_30min' : 'none') : requested);
  const search = element('nasa-search');
  search.placeholder = t('nasaSearch');
  search.setAttribute('aria-label',t('nasaSearch'));
  search.hidden = !nasa.size;
  search.addEventListener('input',() => refreshOptions(search.value));
  activateLayer(query.get('time'));
}
start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
