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
const field = element('field');
const flow = element('flow');
const raster = field.getContext('2d');
const trails = flow.getContext('2d');
const date = new Intl.DateTimeFormat('cs-CZ', {day:'numeric', month:'numeric', hour:'2-digit',
  minute:'2-digit', timeZone:'UTC', timeZoneName:'short'});
const number = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits:1});
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const layers = {
  wind:{unit:'m/s', title:'Vítr v 10 m', stops:[[0,'#1c4963'],[5,'#3692a2'],[10,'#78cab0'],[20,'#edc473'],[32,'#ec7568']]},
  temperature:{unit:'°C', title:'Teplota ve 2 m', stops:[[-40,'#674ab4'],[-20,'#466cca'],[0,'#90cccc'],[15,'#edcf73'],[30,'#eb8553'],[45,'#ad3665']]},
  rain:{unit:'mm / 6 h', title:'Úhrn srážek', stops:[[0,'#192a47'],[1,'#3774af'],[5,'#41bdbd'],[20,'#9bce64'],[50,'#efd375'],[100,'#e8826c']]},
};
for (const config of Object.values(layers)) {
  config.colors = config.stops.map(([, hex]) => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)));
}
if (Object.hasOwn(layers, query.get('layer')) || query.get('layer') === 'none') layer.value = query.get('layer');
if (motion.matches) particles.checked = false;

let manifest, view, request, redrawRequest, animation, timer;
let selected = window.atmosInitialPlace;
let frameIndex = -1;
let moving = false;
let population = [];
const cache = new Map();

function pointValue(lat, lon) {
  if (!view) return NaN;
  return layer.value === 'wind' ? Math.hypot(sample(view, 0, lat, lon), sample(view, 1, lat, lon))
    : sample(view, layer.value === 'temperature' ? 2 : 3, lat, lon);
}

function color(value, config) {
  const {stops, colors} = config;
  let index = 0;
  while (index < stops.length - 2 && value > stops[index + 1][0]) index++;
  const start = stops[index][0], end = stops[index + 1][0];
  const ratio = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return colors[index].map((component, k) => component + (colors[index + 1][k] - component) * ratio);
}

function updatePoint() {
  const config = layers[layer.value];
  const value = config && selected && pointValue(selected.latitude, selected.longitude);
  element('grid-point').textContent = Number.isFinite(value)
    ? `NOAA GFS · ${config.title}: ${number.format(value)} ${config.unit} · ${date.format(new Date(manifest.frames[frameIndex].valid))}`
    : '';
}

function updateLegend() {
  const config = layers[layer.value];
  element('legend').replaceChildren(...(config?.stops ?? []).map(([value, hex], index) => {
    const swatch = document.createElement('span');
    swatch.style.setProperty('--swatch', hex);
    swatch.textContent = `${index === config.stops.length - 1 ? '≥' : ''}${value} ${config.unit}`;
    return swatch;
  }));
  particles.disabled = layer.value !== 'wind' || motion.matches;
  updatePoint();
}

function paint() {
  redrawRequest = undefined;
  const width = field.clientWidth, height = field.clientHeight;
  if (!width || !height || !map) return;
  field.width = Math.ceil(width / 6);
  field.height = Math.ceil(height / 6);
  const config = layers[layer.value];
  field.style.opacity = opacity.value / 100;
  if (!view || !config || moving) return;
  const image = raster.createImageData(field.width, field.height);
  for (let y = 0; y < field.height; y++) {
    for (let x = 0; x < field.width; x++) {
      const {lat,lng} = map.unproject((x + .5) * width / field.width, (y + .5) * height / field.height);
      const value = pointValue(lat, lng);
      if (!Number.isFinite(value) || (layer.value === 'rain' && value < .1)) continue;
      const i = (y * field.width + x) * 4;
      image.data.set(color(value, config), i);
      image.data[i + 3] = 220;
    }
  }
  raster.putImageData(image, 0, 0);
}

function schedulePaint() {
  if (!redrawRequest) redrawRequest = requestAnimationFrame(paint);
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
    const count = Math.min(1600, Math.max(150, Math.round(width * height / 850)));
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
  if (!manifest || index < 0 || index >= manifest.frames.length) return;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const frame = manifest.frames[index];
  step.value = index;
  status.textContent = 'Načítám časový krok GFS…';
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
    element('valid').textContent = date.format(new Date(frame.valid));
    const stale = Date.parse(frame.valid) < Date.now() ||
      Date.now() - Date.parse(manifest.run) > 24 * 3600000;
    status.textContent = `NOAA GFS · 1° · běh ${date.format(new Date(manifest.run))} · ${stale ? 'Dřívější modelová předpověď' : 'Modelová předpověď'}`;
    updatePoint();
    schedulePaint();
    resetParticles();
  } catch {
    if (controller.signal.aborted) return;
    stopPlayback();
    if (frameIndex >= 0) step.value = frameIndex;
    status.textContent = frameIndex >= 0 ? 'Krok je nedostupný. Zůstává poslední načtená předpověď.' : 'Mřížku GFS se nepodařilo načíst.';
  }
}

function stopPlayback() {
  clearInterval(timer);
  timer = undefined;
  play.textContent = 'Přehrát';
}

play.addEventListener('click', () => {
  if (timer) {stopPlayback(); return;}
  play.textContent = 'Pozastavit';
  changeFrame((Number(step.value) + 1) % manifest.frames.length);
  timer = setInterval(() => changeFrame((Number(step.value) + 1) % manifest.frames.length), 3000);
});
step.addEventListener('input', () => {stopPlayback(); changeFrame(Number(step.value));});
layer.addEventListener('change', () => {updateLegend(); schedulePaint(); resetParticles();});
opacity.addEventListener('input', () => {field.style.opacity = opacity.value / 100;});
particles.addEventListener('change', resetParticles);
motion.addEventListener('change', () => {updateLegend(); resetParticles();});
document.addEventListener('visibilitychange', () => {if (document.hidden) stopPlayback(); resetParticles();});
map?.on('movestart', () => {moving = true; raster.clearRect(0,0,field.width,field.height); resetParticles();});
map?.on('moveend resize', () => {moving = false; schedulePaint(); resetParticles();});
new ResizeObserver(schedulePaint).observe(element('map'));
updateLegend();

const key = 'atmos-earth-favorites';
const getFavorites = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter(p => p && Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180).slice(0,12) : [];
  } catch {return [];}
};
function samePlace(a,b) {
  return a && b && Math.abs(a.latitude - b.latitude) < .001 && Math.abs(a.longitude - b.longitude) < .001;
}
function renderFavorites() {
  const select = element('favorites');
  const favorites = getFavorites();
  select.replaceChildren(new Option('Oblíbená místa', ''), ...favorites.map((p,i) =>
    new Option(typeof p.name === 'string' ? p.name : `${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}`, i)));
  select.hidden = !favorites.length;
  const saved = favorites.some(p => samePlace(p, selected));
  element('favorite').setAttribute('aria-pressed', saved);
  element('favorite').textContent = saved ? 'Odebrat místo' : 'Uložit místo';
}
document.addEventListener('atmos:place', event => {selected = event.detail; updatePoint(); renderFavorites();});
element('favorite').addEventListener('click', () => {
  if (!selected) return;
  const favorites = getFavorites();
  const next = favorites.some(p => samePlace(p, selected)) ?
    favorites.filter(p => !samePlace(p, selected)) : [selected, ...favorites].slice(0,12);
  try {localStorage.setItem(key, JSON.stringify(next)); renderFavorites();}
  catch {element('action-status').textContent = 'Místo se v prohlížeči nepodařilo uložit.';}
});
element('favorites').addEventListener('change', event => {
  if (!event.target.value) return;
  const p = getFavorites()[Number(event.target.value)];
  if (p) window.atmosSelectPlace(p.latitude,p.longitude,p.name);
});
element('locate').addEventListener('click', () => {
  if (!navigator.geolocation) {element('action-status').textContent = 'Poloha není dostupná.'; return;}
  navigator.geolocation.getCurrentPosition(({coords}) => {
    element('action-status').textContent = '';
    window.atmosSelectPlace(coords.latitude,coords.longitude,'Moje poloha');
  }, () => {element('action-status').textContent = 'Poloha není dostupná.';}, {timeout:8000});
});
element('share').addEventListener('click', async () => {
  if (!selected) return;
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams({lat:selected.latitude.toFixed(5), lon:selected.longitude.toFixed(5),
    zoom:Math.min(18, map?.zoom() ?? 3.5).toFixed(2), layer:layer.value, model:'gfs'});
  if (manifest && frameIndex >= 0) url.searchParams.set('time', manifest.frames[frameIndex].valid);
  try {
    if (navigator.share) await navigator.share({title:'Atmos Earth', url:url.href});
    else {await navigator.clipboard.writeText(url.href); element('action-status').textContent = 'Odkaz zkopírován.';}
  } catch (error) {
    if (error.name !== 'AbortError') element('action-status').textContent = 'Odkaz se nepodařilo sdílet.';
  }
});
renderFavorites();

async function start() {
  const controller = new AbortController();
  try {
    const bytes = await boundedFetch(new URL('data/manifest.json', location.href), 16384, controller.signal);
    manifest = validateManifest(JSON.parse(new TextDecoder().decode(bytes)));
    step.max = manifest.frames.length - 1;
    step.disabled = false;
    play.disabled = false;
    const requested = manifest.frames.findIndex(frame => Date.parse(frame.valid) === Date.parse(query.get('time')));
    const upcoming = manifest.frames.findIndex(frame => Date.parse(frame.valid) >= Date.now());
    await changeFrame(requested >= 0 ? requested : upcoming >= 0 ? upcoming : manifest.frames.length - 1);
  } catch {status.textContent = 'Globální data jsou nedostupná. Bodová předpověď je dostupná pod mapou.';}
}
start();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
