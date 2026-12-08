import {areasAtZoom,firstFrame,validateAtlas} from './atlas-data.mjs';
import {windAnimation} from './atlas-wind.mjs';
import {getJSON} from './forecast.mjs';
import {locale,t} from './i18n.mjs';
import {formatMeasure} from './units.mjs';

const map = window.atmosMap;
const $ = id => document.getElementById('atlas-' + id);
const query = new URLSearchParams(location.search);
const step = $('step');
const layer = $('layer');
const opacity = $('opacity');
const play = $('play');
const particles = $('particles');
const base = new URL('./data/atlas/',location.href);
const timestamp = new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let config, manifest, atlasRequest, playback = false, timer, activeAreas = '';
let displayed, currentIndex = 0;
const wind = map ? windAnimation(document.getElementById('wind-flow'),map) : () => {};

if (motion.matches || matchMedia('(pointer:coarse)').matches) particles.checked = false;

function formatStop(value,settings) {
  const end = settings.suffix ?? '';
  if (settings.kind) return formatMeasure(value,settings.kind,locale,end);
  return new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(value) + (settings.unit ? ' ' + settings.unit : '') + end;
}

function legend(id) {
  $('legend').replaceChildren(...(config[id]?.stops ?? []).map(([value,color],index,stops) => {
    const label = document.createElement('span');
    label.style.setProperty('--swatch',color);
    const limit = index === 0 && !Object.hasOwn(config[id],'threshold') ? '≤ ' : index === stops.length-1 ? '≥ ' : '';
    label.textContent = limit + formatStop(value,config[id]);
    return label;
  }));
}

function describe(data,selected) {
  const age = Date.now()-Date.parse(data.created);
  const old = age > 12*3600000 || Date.parse(data.times[selected]) < Date.now();
  return [data.model, t(old ? 'atlasPast' : 'atlasPrediction'),
    t('atlasSnapshot') + ' ' + timestamp.format(new Date(data.created)),
    '10° · ' + t('atlasEurope') + ' 1° · ' + t('atlasCzechia') + ' 0.25°'].join(' · ');
}

function asset(area, id, index, ext) {
  return new URL(manifest.version + '-' + area + '-' + id + '-' + index + '.' + ext,base).href;
}

async function preflight(tile, signal) {
  const image = new Image();
  if (signal.aborted) throw new Error('Cancelled overlay');
  // Preflight the same URL used by the map. Superseded frames cannot change the active layer.
  image.src = tile.url + (tile.area === 'world' ? '?z=0' : '');
  await image.decode();
}

function syncControls(id) {
  particles.disabled = id !== 'wind' || motion.matches;
  for (const button of $('chips').children) button.setAttribute('aria-pressed',String(button.value === id));
}

async function render(index = currentIndex) {
  if (!manifest || !map) return;
  atlasRequest?.abort();
  const controller = new AbortController();
  atlasRequest = controller;
  const {signal} = controller;
  currentIndex = index;
  step.value = index;
  const id = layer.value;
  syncControls(id);
  if (id === 'none') {
    displayed = undefined;
    map.setWeather([],0);
    wind();
    legend(id);
    $('valid').textContent = '';
    $('status').textContent = '';
    $('play').disabled = $('step').disabled = $('speed').disabled = true;
    return;
  }
  $('play').disabled = $('step').disabled = $('speed').disabled = false;
  const areas = areasAtZoom(map.zoom(),map.bounds(),manifest.regions);
  activeAreas = areas.join(',');
  const tiles = areas.map((area,i) => {
    const field = i < areas.length-1 && Object.hasOwn(config[id],'threshold') ? id + '-masked' : id;
    return {area,bounds:manifest.regions[area].bounds,url:asset(area,field,index,'png')};
  });
  $('status').textContent = t('atlasLoading');
  try {
    await Promise.all(tiles.map(tile => preflight(tile,signal)));
    if (signal.aborted) return;
    map.setWeather(tiles,Number(opacity.value)/100);
    displayed = {id,index};
    legend(id);
    $('valid').textContent = timestamp.format(new Date(manifest.times[index]));
    step.setAttribute('aria-valuetext',$('valid').textContent);
    $('status').textContent = describe(manifest,index);
    if (id === 'wind' && particles.checked && !motion.matches) {
      // Global data are sufficient for animation if the finer grid is unavailable.
      const responses = await Promise.allSettled(areas.map(area => getJSON(asset(area,'vectors',index,'json'),signal)));
      if (signal.aborted) return;
      const vectors = Object.fromEntries(areas.map((area,i) => [area,responses[i].value]).filter(([area,data]) =>
        Array.isArray(data) && data.length === manifest.regions[area].width*manifest.regions[area].height));
      wind(manifest.regions,vectors);
    } else wind();
  } catch {
    if (signal.aborted) return;
    pause();
    $('status').textContent = t(displayed ? 'atlasRetained' : 'atlasUnavailable');
    if (displayed) {
      currentIndex = displayed.index;
      step.value = displayed.index;
      layer.value = displayed.id;
      syncControls(displayed.id);
    }
  }
}

function pause() {
  playback = false;
  clearTimeout(timer);
  play.textContent = t('play');
}
async function advance() {
  await render((currentIndex+1)%manifest.times.length);
  if (playback) timer = setTimeout(advance,Number($('speed').value));
}
play.addEventListener('click',() => {
  if (playback) pause();
  else {
    playback = true;
    play.textContent = t('pause');
    advance();
  }
});
$('speed').addEventListener('change',() => {
  if (playback) {pause(); play.click();}
});
step.addEventListener('change',() => {pause(); render(Number(step.value));});
layer.addEventListener('change',() => {pause(); wind(); render();});
opacity.addEventListener('input',() => map?.setWeatherOpacity(Number(opacity.value)/100));
particles.addEventListener('change',() => {wind(); render();});
motion.addEventListener('change',() => {if (manifest) {wind(); render();}});
document.addEventListener('visibilitychange',() => {if (document.hidden) pause();});
document.addEventListener('atmos:units',() => {if (displayed) legend(displayed.id);});
map?.on('moveend',() => {
  if (manifest && layer.value !== 'none' && areasAtZoom(map.zoom(),map.bounds(),manifest.regions).join(',') !== activeAreas) {pause(); render();}
});
document.addEventListener('atmos:share-view',event => {
  if (manifest && displayed) {
    event.detail.set('layer',displayed.id);
    event.detail.set('time',manifest.times[displayed.index]);
  }
});

async function init() {
  if (!map) return;
  try {
    const controller = new AbortController();
    const [colors,data] = await Promise.all([
      getJSON(new URL('./atlas-config.json',location.href),controller.signal),
      getJSON(new URL('manifest.json',base),controller.signal),
    ]);
    config = colors;
    manifest = validateAtlas(data,config);
    layer.replaceChildren(...manifest.layers.map(id => new Option(t('atlas_' + id),id)),new Option(t('basemap'),'none'));
    for (const id of ['wind','temperature','rain','cloud','pressure'].filter(id => manifest.layers.includes(id))) {
      const button = document.createElement('button');
      button.type = 'button';
      button.value = id;
      button.textContent = t('atlas_' + id);
      button.addEventListener('click',() => {layer.value = id; layer.dispatchEvent(new Event('change'));});
      $('chips').append(button);
    }
    const requested = query.get('layer');
    layer.value = manifest.layers.includes(requested) || requested === 'none' ? requested :
      (manifest.layers.includes('wind') ? 'wind' : manifest.layers[0]);
    const requestedIndex = manifest.times.findIndex(time => Date.parse(time) === Date.parse(query.get('time')));
    currentIndex = requestedIndex < 0 ? firstFrame(manifest.times,Date.now()) : requestedIndex;
    step.max = manifest.times.length-1;
    $('layers').hidden = false;
    $('panel').hidden = false;
    document.querySelector('.earth-view').classList.add('weather-atlas');
    render();
  } catch {
    $('panel').hidden = false;
    $('panel').classList.add('atlas-offline');
    $('status').textContent = t('atlasUnavailable');
  }
}
init();
