import {currentFrame,generationState} from './freshness.mjs';
import {areasAtZoom,automaticQuality,binaryGrid,firstFrame,nearestValue,regionalTiles,timelinePosition,validateAtlas} from './atlas-data.mjs';
import {layerLibrary} from './layer-library.mjs';
import {windAnimation} from './atlas-wind.mjs';
import {getJSON} from './forecast.mjs';
import {locale,t} from './i18n.mjs';
import {formatMeasure,readStorage,writeStorage} from './units.mjs';
import {coverage,imageReady,intersects,observationCredits,observationFrames} from './observations.mjs';

const map = window.atmosMap;
const $ = id => document.getElementById('atlas-' + id);
const query = new URLSearchParams(location.search);
const step = $('step');
const layer = $('layer');
const opacity = $('opacity');
const play = $('play');
const particles = $('particles');
const base = new URL('./data/atlas/',location.href);
const formats = new Map();
let utc = readStorage('atmos-atlas-utc',false);
function timestamp(date) {
  if (!formats.has(utc)) formats.set(utc,new Intl.DateTimeFormat(locale,{
    month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZoneName:'short',...(utc ? {timeZone:'UTC'} : {}),
  }));
  return formats.get(utc).format(date);
}
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let config, manifest, library, atlasRequest, playback = false, timer, activeAreas = '';
let noCurrent = false;
let displayed, currentIndex = 0, forecastIndex = 0, observed = [], observationKey = '';
const observedLayers = new Set(['radar','precip-now','imerg','viirs']);
const layerFavorites = new Set((readStorage('atmos-layer-favorites',[]) ?? []).filter?.(id=>typeof id==='string') ?? []);
const quick = ['wind','temperature','radar','precip-now','rain','cloud','pressure'];
const layerIcons = {wind:'↝',temperature:'°',radar:'◉','precip-now':'☂',rain:'☔',cloud:'☁',pressure:'≋'};
function quickLayers() {
  $('chips').replaceChildren();
  const valid = new Set([...layer.options].map(option=>option.value));
  for (const id of new Set([...layerFavorites,...quick])) {
    if (!valid.has(id)) continue;
    const button=document.createElement('button');
    button.type='button';
    button.value=id;
    button.textContent=(layerIcons[id] ? layerIcons[id]+' ' : '')+t('atlas_'+id);
    button.addEventListener('click',()=>{layer.value=id;layer.dispatchEvent(new Event('change'));});
    $('chips').append(button);
  }
}
function drawCoverage() {
  const box = document.getElementById('radar-coverage');
  const areas = $('coverage').checked ? displayed?.observation?.images.map(tile=>tile.area) ?? [] : [];
  box.replaceChildren(...areas.filter(area=>coverage[area]).map(area=>{
    const [west,south,east,north]=coverage[area];
    const a=map.project(north,west), b=map.project(south,east);
    const outline=document.createElement('span');
    outline.style.cssText=`left:${a.x}px;top:${a.y}px;width:${b.x-a.x}px;height:${b.y-a.y}px`;
    outline.textContent=t('coverageEnvelope')+' · '+observationCredits[area].name;
    return outline;
  }));
}
const performance = $('performance');
const selectedPerformance = readStorage('atmos-atlas-performance','balanced');
performance.value = [...performance.options].some(option=>option.value===selectedPerformance) ? selectedPerformance : 'balanced';
const quality = () => performance.value === 'auto' ? automaticQuality({
  saveData:navigator.connection?.saveData, connection:navigator.connection?.effectiveType,
  memory:navigator.deviceMemory, cores:navigator.hardwareConcurrency, dpr:devicePixelRatio,
  width:innerWidth, height:innerHeight,
}) : performance.value;
const setMapQuality = () => map?.quality?.(quality());
setMapQuality();
window.addEventListener('resize',setMapQuality);
const flowSettings = () => ({quality:quality(), adaptive:['auto','balanced'].includes(performance.value),
  speed:Number($('flow-speed').value)/100,trail:Number($('trail').value)/100});
const isMarine = id => manifest?.marine?.layers.includes(id) ?? false;
const selectedAreas = () => isMarine(layer.value) ? ['world'] : areasAtZoom(map.zoom() + (quality()==='eco' ? -1.5 : quality()==='ultra' ? .6 : 0),map.bounds(),manifest.regions);
const frameCount = () => observedLayers.has(layer.value) ? observed.length : manifest?.times.length ?? 0;
const wind = map ? windAnimation(document.getElementById('wind-flow'),map) : () => {};

if (motion.matches || matchMedia('(pointer:coarse)').matches) particles.checked = false;

function formatStop(value,settings) {
  const end = settings.suffix ?? '';
  if (settings.kind) return formatMeasure(value,settings.kind,locale,end);
  return new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(value) + (settings.unit ? ' ' + settings.unit : '') + end;
}

function legend(id, overlay, isobars) {
  const stops = config[id]?.stops ?? [];
  const target = $('legend');
  target.classList.toggle('atlas-gradient',stops.length>0 && !overlay);
  target.style.setProperty('--legend-gradient','linear-gradient(to right,'+stops.map(([,color])=>color).join(',')+')');
  target.replaceChildren(...(config[id]?.stops ?? []).map(([value,color],index,stops) => {
    const label = document.createElement('span');
    label.style.setProperty('--swatch',color);
    const limit = index === 0 && !Object.hasOwn(config[id] ?? {},'threshold') ? '≤ ' : index === stops.length-1 ? '≥ ' : '';
    label.textContent = limit + formatStop(value,config[id]);
    return label;
  }));
  if (overlay || isobars) {
    const key = document.createElement('div');
    key.className = 'overlay-key';
    key.textContent = [overlay && t('atlas_'+overlay)+' · '+config[overlay].stops.map(([value])=>formatStop(value,config[overlay])).join(' / '),isobars && t('atlasIsobars')].filter(Boolean).join(' · ');
    target.append(key);
  }
}

function describe(data,selected,id=layer.value) {
  const now=Date.now();
  const old = Date.parse(data.times[selected]) < now-90*60000;
  const state = old ? 'stale' : generationState(data,now);
  return [isMarine(id) ? data.marine.model : data.model, t(old ? 'atlasPast' : 'atlasPrediction'), t('fresh_'+state),
    t('atlasSnapshot') + ' ' + timestamp(new Date(data.created)),
    isMarine(id) ? '10° · '+t('marineOffshore') : '10° · ' + t('atlasEurope') + ' 1° · ' + t('atlasCzechia') + ' 0.25°'].join(' · ');
}

function asset(area, id, index, ext) {
  return new URL(manifest.version + '-' + area + '-' + id + '-' + index + '.' + ext,base).href;
}

const readyImages = new Set();
function forecastTiles(id,index,areas=selectedAreas()) {
  const view=map.bounds();
  return areas.flatMap((area,i)=>{
    const field = i < areas.length-1 && (id==='isobars' || Object.hasOwn(config[id] ?? {},'threshold')) ? id + '-masked' : id;
    const {bounds} = manifest.regions[area];
    const ext = manifest.rasterFormat==='webp' ? 'webp' : 'png';
    const url = asset(area,field,index,ext);
    const chunks = manifest.regionalChunks && area!=='world' && map.zoom()>=7 ? regionalTiles(bounds,view) : [];
    if (!chunks.length || chunks.length===4) return [{area,bounds,url}];
    return chunks.map(({bounds,index})=>({area:area+'-q'+index,bounds,url:url.replace('.'+ext,'-q'+index+'.'+ext)}));
  });
}

async function preflight(tile,signal) {
  const url = tile.url + (tile.area === 'world' ? '?z=0' : '');
  if (readyImages.has(url)) {
    readyImages.delete(url);
  } else await imageReady(url,signal);
  readyImages.add(url);
  if (readyImages.size > 18) readyImages.delete(readyImages.values().next().value);
}

const utcDay = date => new Date(date).toISOString().slice(0,10)+' UTC';
function drawTimeline(times) {
  step.style.setProperty('--now',timelinePosition(times.map(time=>typeof time==='number' ? time : Date.parse(time)),Date.now())+'%');
  step.classList.toggle('has-time',times.length>1);
}
function showObservationFrame(frame) {
  drawCoverage();
  drawTimeline(observed.map(item=>item.time));
  const legend = $('legend');
  legend.classList.remove('atlas-gradient');
  legend.classList.add('atlas-provenance');
  legend.replaceChildren(...frame.images.map(tile=>{
    const provider = observationCredits[tile.area];
    const label = document.createElement('a');
    label.href = provider.url;
    const timeLabel = tile.area==='viirs' ? utcDay(tile.time) :
      timestamp(new Date(tile.time))+' · '+Math.max(0,Math.round((Date.now()-tile.time)/60000))+' min';
    label.textContent = t(provider.note)+' · '+provider.name+' · '+timeLabel;
    return label;
  }));
  const daily = frame.images[0]?.area==='viirs';
  $('valid').textContent = daily ? utcDay(frame.time) : timestamp(new Date(frame.time));
  step.setAttribute('aria-valuetext',$('valid').textContent);
  const fresh = frame.images.some(tile=>currentFrame([tile.time],
    tile.area==='chmi' || tile.area==='canada' ? 'radar' : tile.area)>=0);
  $('status').textContent = t(daily ? 'opticalSatelliteTime' : 'observationTime')+
    (fresh ? '' : ' · '+t('fresh_stale'));
}
function observationView() {
  if (layer.value==='viirs') return 'daily';
  const view = map.bounds();
  return [...Object.keys(coverage).filter(area=>intersects(view,coverage[area])),
    ...(layer.value==='imerg' ? ['imerg'] : [])].join(',');
}

async function observe(id, requestedTime, controller, live) {
  const {signal} = controller;
  const key = id + ':' + observationView();
  if (observationKey!==key || !observed.length) {
    $('status').textContent = t('atlasLoading');
    const view = id==='imerg' ? [0,0,0,0] : map.bounds();
    const frames = await observationFrames(id,view);
    if (signal.aborted) return;
    observed = frames;
    observationKey = key;
    currentIndex = observed.findIndex(frame=>frame.time===requestedTime);
    if (currentIndex<0) currentIndex=observed.length-1;
  }
  step.max = Math.max(0,observed.length-1);
  step.value = Math.max(0,currentIndex);
  $('speed').disabled = play.disabled = step.disabled = observed.length<2;
  if (live) {
    const now = Date.now();
    const eligible = observed.map(frame=>frame.images.some(tile=>
      currentFrame([tile.time],tile.area==='chmi' || tile.area==='canada' ? 'radar' : tile.area,now)>=0)
        ? frame.time : NaN);
    const kind = id==='viirs' ? 'viirs' : id==='radar' ? 'radar' : 'imerg';
    const match = currentFrame(eligible,kind,now);
    if (match<0) { showMissingNow(observed.at(-1)?.time); return; }
    currentIndex = match;
    step.value = match;
  }
  const frame = observed[currentIndex];
  if (!frame) {
    if (displayed?.id !== id) {map.setWeather([],0); displayed=undefined;}
    $('legend').replaceChildren();
    $('valid').textContent = '';
    step.classList.remove('has-time');
    $('status').textContent = t('observationUnavailable');
    return;
  }
  // The regional PNG's timestamp is shown only once the real file loads.
  const assets = await Promise.allSettled(frame.images.map(async tile=>{
    if (tile.externalImage) await preflight(tile,signal);
    return {...tile,attribution:observationCredits[tile.area].name,
      opacityScale:id==='precip-now' && tile.area==='imerg' ? Number($('satellite-opacity').value)/100 : 1};
  }));
  if (signal.aborted) return;
  const tiles = assets.filter(item=>item.status==='fulfilled').map(item=>item.value);
  if (!tiles.length) throw new Error('Empty observation frame');
  map.setWeather(tiles,Number(opacity.value)/100);
  displayed = {id,index:currentIndex,observation:{...frame,images:tiles}};
  showObservationFrame(displayed.observation);
  const next=observed[currentIndex+1];
  if (playback && quality()!=='eco' && next) {
    for (const tile of next.images.filter(tile=>tile.externalImage).slice(0,1)) {
      preflight(tile,signal).catch(()=>{});
    }
  }
  if (tiles.length < frame.images.length) $('status').textContent += ' · ' + t('observationGap');
}

function syncControls(id) {
  $('satellite-control').hidden = id!=='precip-now';
  $('favorite').disabled = id==='none';
  $('favorite').setAttribute('aria-pressed',String(layerFavorites.has(id)));
  $('favorite').textContent=layerFavorites.has(id) ? '★' : '☆';
  particles.nextElementSibling.textContent=t(isMarine(id) ? 'currentsAnimation' : 'particles');
  particles.disabled = id === 'none' || observedLayers.has(id) || (isMarine(id) && id!==manifest.marine.vectorLayer) || motion.matches;
  $('isobars').disabled = id==='none' || observedLayers.has(id) || isMarine(id);
  $('now').disabled = id==='none';
  for (const button of $('chips').children) button.setAttribute('aria-pressed',String(button.value === id));
}

function showMissingNow(last) {
  noCurrent = true;
  atlasRequest?.abort();
  sampleRequest?.abort();
  displayed=undefined;
  map.setWeather([],0);
  wind();
  document.dispatchEvent(new CustomEvent('atmos:map-time',{detail:null}));
  document.dispatchEvent(new CustomEvent('atmos:atlas-frame',{detail:null}));
  $('legend').replaceChildren();
  $('valid').textContent='';
  document.getElementById('atlas-map-sample').textContent='';
  document.getElementById('probe-grid').textContent='';
  $('status').textContent=t('fresh_nowMissing')+(last ? ' · '+t('fresh_last')+' '+timestamp(new Date(last)) : '');
}

async function render(index = currentIndex, live = false) {
  const id = layer.value;
  if (!map || !config || (id!=='none' && !observedLayers.has(id) && !config[id])) return;
  noCurrent = false;
  atlasRequest?.abort();
  sampleRequest?.abort();
  const controller = new AbortController();
  atlasRequest = controller;
  const {signal} = controller;
  currentIndex = index;
  step.value = index;
  $('panel').classList.toggle('atlas-basemap-only',id==='none');
  document.getElementById('atlas-map-sample').textContent='';
  document.getElementById('probe-grid').textContent='';
  syncControls(id);
  const overlay = library.sync(id);
  if (!observedLayers.has(id)) document.getElementById('radar-coverage').replaceChildren();
  if (observedLayers.has(id)) {
    document.dispatchEvent(new CustomEvent('atmos:map-time',{detail:null}));
    document.dispatchEvent(new CustomEvent('atmos:atlas-frame',{detail:null}));
    wind();
    try {await observe(id,Date.parse(query.get('time')),controller,live);}
    catch {
      if (!signal.aborted) {
        pause();
        if (live) {showMissingNow(observed.at(-1)?.time);return;}
        if (displayed?.id===id) {currentIndex=displayed.index;step.value=currentIndex;}
        else {map.setWeather([],0);displayed=undefined;$('legend').replaceChildren();$('valid').textContent='';}
        $('status').textContent=t(displayed ? 'atlasRetained' : 'observationUnavailable');
      }
    }
    return;
  }
  if (!manifest && id!=='none') return;
  if (id === 'none') {
    document.dispatchEvent(new CustomEvent('atmos:map-time',{detail:null}));
    document.dispatchEvent(new CustomEvent('atmos:atlas-frame',{detail:null}));
    displayed = undefined;
    map.setWeather([],0);
    wind();
    $('legend').classList.remove('atlas-provenance');
    legend(id);
    $('valid').textContent = '';
    step.classList.remove('has-time');
    $('status').textContent = '';
    $('play').disabled = $('step').disabled = $('speed').disabled = true;
    return;
  }
  forecastIndex = index;
  drawTimeline(manifest.times);
  step.max = manifest.times.length-1;
  $('play').disabled = $('step').disabled = $('speed').disabled = false;
  const areas = selectedAreas();
  const tiles = forecastTiles(id,index,areas);
  const showIsobars = !isMarine(id) && manifest.isobars === true && $('isobars').checked;
  const extras = [
    ...(overlay ? [{...overlay,key:'overlay'}] : []),
    ...(showIsobars ? [{id:'isobars',opacity:.8,key:'isobars'}] : []),
  ].map(item=>forecastTiles(item.id,index,areas).map(tile=>({
    ...tile,fixedOpacity:item.opacity,sourceKey:item.key+'-'+tile.area,
  })));
  activeAreas = tiles.map(tile=>tile.area).join(',');
  $('status').textContent = t('atlasLoading')+(displayed ? ' · '+t('showingFrame')+' '+t('atlas_'+displayed.id)+' · '+$('valid').textContent : '');
  try {
    const baseTile = forecastTiles(id,index,['world'])[0];
    // Publish an unmasked global frame before waiting for regional tiles or optional layers.
    await preflight(baseTile,signal);
    if (signal.aborted) return;
    if (displayed?.id!==id || displayed?.index!==index) {
      map.setWeather([baseTile],Number(opacity.value)/100);
      displayed={id,index,areas:['world']};
      wind();
      legend(id);
      $('legend').classList.remove('atlas-provenance');
      $('valid').textContent=timestamp(new Date(manifest.times[index]));
      step.setAttribute('aria-valuetext',$('valid').textContent);
      $('status').textContent=describe(manifest,index)+' · '+t('baseResolution');
      document.dispatchEvent(new CustomEvent('atmos:map-time',{detail:isMarine(id) ? null : manifest.times[index]}));
      document.dispatchEvent(new CustomEvent('atmos:atlas-frame',{detail:null}));
      updateSample();
    }
    const supplementRequests = Promise.allSettled(extras.map(group=>Promise.all(group.map(tile=>preflight(tile,signal)))));
    await Promise.all(tiles.map(tile=>preflight(tile,signal)));
    if (signal.aborted) return;
    if (areas.length>1) {
      map.setWeather(tiles,Number(opacity.value)/100);
      displayed={id,index,areas};
      legend(id);
      $('status').textContent=describe(manifest,index);
      updateSample();
    }
    const supplements = await supplementRequests;
    if (signal.aborted) return;
    const overlayMissing = supplements.some(result=>result.status==='rejected');
    map.setWeather([...tiles,...extras.flatMap((group,i)=>supplements[i].status==='fulfilled' ? group : [])],Number(opacity.value)/100);
    displayed = {id,index,areas,overlay:overlay && supplements[0].status==='fulfilled' ? overlay.id : undefined,
      isobars:showIsobars && supplements.at(-1).status==='fulfilled'};
    library.sync(id,overlayMissing);
    document.dispatchEvent(new CustomEvent('atmos:map-time',{detail:isMarine(id) ? null : manifest.times[index]}));
    $('legend').classList.remove('atlas-provenance');
    legend(id,displayed.overlay,displayed.isobars);
    $('valid').textContent = timestamp(new Date(manifest.times[index]));
    step.setAttribute('aria-valuetext',$('valid').textContent);
    $('status').textContent = describe(manifest,index);
    document.dispatchEvent(new CustomEvent('atmos:atlas-frame',{detail:manifest.cityWeather && !isMarine(id) ? {
      url:new URL(manifest.version+'-cities-'+index+'.json',base).href,
      prefix:new URL(manifest.version+'-'+index+'-city-',base).href,
      cells:manifest.cityCells,time:manifest.times[index],model:manifest.model,quality:quality(),
    } : null}));
    updateSample();
    if (particles.checked && !particles.disabled) {
      const current = isMarine(id);
      const responses = await Promise.allSettled(areas.map(area=>{
        const grid=manifest.regions[area];
        if (manifest.vectorFormat==='int16le') {
          return getGrid(asset(area,current ? 'current-vectors' : 'vectors',index,'bin'),grid.width*grid.height*2,signal);
        }
        return getJSON(asset(area,'vectors',index,'json'),signal);
      }));
      if (signal.aborted) return;
      const vectors = Object.fromEntries(areas.map((area,i) => [area,responses[i].value]).filter(([area,data]) =>
        data?.length === manifest.regions[area].width*manifest.regions[area].height*(data instanceof Int16Array ? 2 : 1)));
      wind(manifest.regions,vectors,flowSettings());
    } else wind();
  } catch {
    if (signal.aborted) return;
    pause();
    if (live && (displayed?.id!==id || displayed?.index!==index)) {showMissingNow(manifest.times.at(-1));return;}
    $('status').textContent = displayed && !displayed.observation ? describe(manifest,displayed.index,displayed.id)+' · '+t('atlasRetained') : t(displayed ? 'atlasRetained' : 'atlasUnavailable');
    if (displayed) {
      currentIndex = displayed.index;
      step.value = displayed.index;
      layer.value = displayed.id;
      syncControls(displayed.id);
      library.sync(displayed.id);
    }
  }
}

async function getGrid(url, length, signal) {
  const response = await fetch(url,{signal});
  if (!response.ok) throw new Error('Grid unavailable');
  return binaryGrid(await response.arrayBuffer(),length);
}

let point = window.atmosInitialPlace, sampleRequest;
async function updateSample() {
  sampleRequest?.abort();
  const result = document.getElementById('atlas-map-sample');
  const probe = document.getElementById('probe-grid');
  result.textContent=probe.textContent='';
  const id = displayed?.id;
  if (!point || (document.getElementById('detail').hidden && document.getElementById('weather-probe').hidden) || displayed?.observation ||
      !id || !(isMarine(id) || manifest?.numericLayers?.includes(id))) return;
  const controller = new AbortController();
  sampleRequest = controller;
  for (const area of [...(displayed.areas ?? selectedAreas())].reverse()) {
    const grid=manifest.regions[area];
    const {latitude,longitude}=point;
    const [west,south,east,north]=grid.bounds;
    if (latitude<south || latitude>north || (area!=='world' && (longitude<west || longitude>east))) continue;
    try {
      const values = await getGrid(asset(area,id+'-values',displayed.index,'bin'),grid.width*grid.height,controller.signal);
      if (controller.signal.aborted) return;
      const value = nearestValue(grid,values,latitude,longitude,area==='world');
      if (value===null) continue;
      result.textContent=probe.textContent=t('atlasGridValue')+' · '+t('atlas_'+id)+' '+formatStop(value,config[id])+
        ' · '+grid.spacing+'° · '+timestamp(new Date(manifest.times[displayed.index]))+' · '+(isMarine(id) ? manifest.marine.model : manifest.model);
      return;
    } catch {if (controller.signal.aborted) return;}
  }
}
document.addEventListener('atmos:place',event=>{point=event.detail;updateSample();});
document.addEventListener('atmos:open-detail',()=>requestAnimationFrame(updateSample));
document.addEventListener('atmos:probe',updateSample);
document.querySelector('.open-forecast')?.addEventListener('click',()=>requestAnimationFrame(updateSample));

function pause() {
  playback = false;
  clearTimeout(timer);
  play.textContent = t('play');
}
async function advance() {
  if (frameCount()) await render((currentIndex+1)%frameCount());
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
let scrub;
function seek() {
  pause();
  const index=Number(step.value);
  const time=observedLayers.has(layer.value) ? observed[index]?.time : manifest?.times[index];
  if (time) $('valid').dataset.requested=timestamp(new Date(time));
  cancelAnimationFrame(scrub);
  scrub=requestAnimationFrame(()=>{
    render(index).finally(()=>{if (Number(step.value)===index) delete $('valid').dataset.requested;});
  });
}
step.addEventListener('input',seek);
step.addEventListener('change',seek);
layer.addEventListener('change',() => {
  cancelAnimationFrame(scrub);
  delete $('valid').dataset.requested;
  pause();
  wind();
  if (!observedLayers.has(layer.value)) render(forecastIndex);
  else {observationKey=''; render();}
});
$('favorite').addEventListener('click',()=>{
  const id=layer.value;
  if (layerFavorites.has(id)) layerFavorites.delete(id);
  else layerFavorites.add(id);
  writeStorage('atmos-layer-favorites',[...layerFavorites]);
  quickLayers();
  syncControls(id);
});
$('now').addEventListener('click',async ()=>{
  cancelAnimationFrame(scrub);
  delete $('valid').dataset.requested;
  pause();
  if (observedLayers.has(layer.value)) render(Math.max(0,observed.length-1),true);
  else if (manifest && layer.value!=='none') {
    const index = currentFrame(manifest.times,'forecast');
    if (index>=0) {render(index,true);return;}
    const currentLayer=layer.value;
    showMissingNow(manifest.times.at(-1));
    try {
      const url=new URL('../api/v2/manifest.json',location.href);
      url.searchParams.set('check',String(Math.floor(Date.now()/60000)));
      const latest=await getJSON(url,undefined,{cache:'no-cache'});
      if (!noCurrent || layer.value!==currentLayer || latest.schemaVersion!==2 ||
          latest.generation<=manifest.version ||
          currentFrame(latest.atlasSnapshot?.times ?? [],'forecast')<0) return;
      const view=new URL(location.href);
      view.searchParams.delete('time');
      view.searchParams.set('layer',currentLayer);
      if (point) {
        view.searchParams.set('lat',point.latitude);
        view.searchParams.set('lon',point.longitude);
      }
      view.searchParams.set('zoom',map.zoom());
      location.replace(view);
    } catch { /* The public status remains visible when the provider is unavailable. */ }
  }
});
$('isobars').addEventListener('change',()=>{pause();render();});
$('coverage').addEventListener('change',drawCoverage);
$('satellite-opacity').addEventListener('change',()=>render());
map?.on('move',()=>{if ($('coverage').checked) drawCoverage();});
document.addEventListener('atmos:observation-error',event=>{
  if (displayed?.observation?.images.some(tile=>tile.area===event.detail) &&
      !$('status').textContent.includes(t('observationGap'))) $('status').textContent+=' · '+t('observationGap');
});
opacity.addEventListener('input',() => map?.setWeatherOpacity(Number(opacity.value)/100));
particles.addEventListener('change',() => {wind(); render();});
motion.addEventListener('change',() => {if (manifest) {wind(); render();}});
performance.addEventListener('change',() => {writeStorage('atmos-atlas-performance',performance.value);setMapQuality();pause();render();});
for (const id of ['flow-speed','trail']) $(id).addEventListener('change',()=>render());
$('utc').setAttribute('aria-pressed',String(utc));
$('utc').addEventListener('click',()=>{
  utc=!utc;
  writeStorage('atmos-atlas-utc',utc);
  $('utc').setAttribute('aria-pressed',String(utc));
  if (displayed?.observation) showObservationFrame(displayed.observation);
  else if (displayed) {
    $('valid').textContent=timestamp(new Date(manifest.times[displayed.index]));
    $('status').textContent=describe(manifest,displayed.index);
  }
});
setInterval(()=>{
  if (noCurrent || document.hidden || playback || layer.value==='viirs' || !observedLayers.has(layer.value) ||
      (observed.length && currentIndex!==observed.length-1)) return;
  observationKey='';
  query.delete('time');
  render();
},5*60000);
document.addEventListener('visibilitychange',() => {if (document.hidden) pause();});
document.addEventListener('atmos:units',() => {if (displayed && !displayed.observation) legend(displayed.id,displayed.overlay,displayed.isobars);});
map?.on('moveend',() => {
  if (noCurrent) return;
  if (observedLayers.has(layer.value)) {
    if (observationKey!==layer.value+':'+observationView()) {pause();render();}
  } else if (manifest && config?.[layer.value] && forecastTiles(layer.value,currentIndex).map(tile=>tile.area).join(',') !== activeAreas) {pause();render();}
});
document.addEventListener('atmos:share-view',event => {
  if (displayed) {
    event.detail.set('layer',displayed.id);
    event.detail.set('time',displayed.observation ? new Date(displayed.observation.time).toISOString() : manifest.times[displayed.index]);
  }
});

async function init() {
  if (!map) return;
  try {
    const controller = new AbortController();
    async function atlasManifest() {
      const directory = new URL('../api/v2/',location.href);
      try {
        const index = await getJSON(new URL('manifest.json',directory),controller.signal,{cache:'no-cache'});
        const remote = new URL(index.atlas,directory);
        if (index.schemaVersion!==2 || remote.href!==new URL('manifest.json',base).href ||
            !/^\d{8}T\d{6}Z$/.test(index.generation)) throw new Error('Invalid central catalogue');
        const result = index.atlasSnapshot ?? await getJSON(remote,controller.signal);
        if (result.version!==index.generation) throw new Error('Mismatched central generation');
        return result;
      } catch {
        return getJSON(new URL('manifest.json',base),controller.signal,{cache:'no-cache'});
      }
    }
    const [colors,data] = await Promise.allSettled([
      getJSON(new URL('./atlas-config.json',location.href),controller.signal),atlasManifest(),
    ]);
    config = colors.value || {};
    if (data.status==='fulfilled') {
      try {
        manifest = validateAtlas(data.value,config);
        if (manifest.marine) {
          const palette = manifest.marine.palette ??
            await getJSON(new URL('marine-config.json',location.href),controller.signal).catch(()=>({}));
          const layers = Array.isArray(manifest.marine.layers) ?
            manifest.marine.layers.filter(id=>/^[a-z-]+$/.test(id) && Object.hasOwn(palette,id)) : [];
          manifest.marine = {...manifest.marine,layers};
          Object.assign(config,palette);
        }
      } catch {}
    }
    const forecastLayers = [...(manifest?.layers ?? []),...(manifest?.marine?.layers ?? [])];
    $('isobars-control').hidden = manifest?.isobars !== true;
    library = layerLibrary(forecastLayers,observedLayers,query.has('layer') || query.get('embed')==='true',isMarine);
    quickLayers();
    const requested = query.get('layer');
    layer.value = forecastLayers.includes(requested) || observedLayers.has(requested) || requested === 'none' ? requested :
      query.get('mode')==='outdoor' ? 'none' : library.initialBase;
    const requestedIndex = manifest?.times.findIndex(time => Date.parse(time) === Date.parse(query.get('time')));
    currentIndex = !manifest ? 0 : requestedIndex < 0 ? firstFrame(manifest.times,Date.now()) : requestedIndex;
    if (document.documentElement.classList.contains('embedded')) {
      // Flutter can call the local page API after loading the verified Atmos URL.
      window.AtmosEarth = Object.freeze({setView(view) {
        if (!view || typeof view!=='object') return false;
        const {lat,lon,zoom,layer:id,time} = view;
        if (id!==undefined && ![...layer.options].some(option=>option.value===id)) return false;
        if (lat!==undefined || lon!==undefined) {
          if (!Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lon) || Math.abs(lon)>180) return false;
          window.atmosSelectPlace(lat,lon);
        }
        if (Number.isFinite(zoom)) map.setZoom(Math.max(0,Math.min(18,zoom)));
        if (time && Number.isFinite(Date.parse(time))) query.set('time',time);
        else query.delete('time');
        if (id!==undefined) layer.value=id;
        const index = manifest?.times.findIndex(value=>Date.parse(value)===Date.parse(time));
        if (index>=0) forecastIndex=index;
        layer.dispatchEvent(new Event('change'));
        return true;
      }});
    }
    forecastIndex=currentIndex;
    step.max = manifest ? manifest.times.length-1 : 0;
    $('layers').hidden = false;
    $('panel').hidden = false;
    document.querySelector('.earth-view').classList.add('weather-atlas');
    await render();
    if (!manifest && layer.value==='none') $('status').textContent = t('atlasUnavailable');
  } catch {
    $('panel').hidden = false;
    $('panel').classList.add('atlas-offline');
    $('status').textContent = t('atlasUnavailable');
  }
}
init();

// Outdoor samples the existing regional grids. A route shares each requested grid across its vertices.
export async function sampleOutdoorWeather(points, start, speed, signal, horizon=0) {
  if (!manifest || !points.length || generationState(manifest)==='stale') return null;
  const ids = ['temperature','wind','gusts','rain','snow','snow-cover','visibility','uv','cape'];
  const metrics = ids.filter(id=>manifest.numericLayers?.includes(id) && config[id]);
  const frames = new Map();
  const hour = 3600000;
  const times = manifest.times.map(time=>Date.parse(time));
  const places = points.map(point=>({
    point,
    areas:Object.entries(manifest.regions).filter(([id,{bounds:[w,s,e,n]}])=>
      point.lat>=s && point.lat<=n && (id==='world' || point.lon>=w && point.lon<=e))
      .sort((a,b)=>a[1].spacing-b[1].spacing),
  }));
  async function sample(id,{point,index,areas}) {
    if (index<0) return null;
    for (const [area,grid] of areas) {
      const url = asset(area,id+'-values',index,'bin');
      if (!frames.has(url)) frames.set(url,getGrid(url,grid.width*grid.height,signal).catch(()=>null));
      const values = await frames.get(url);
      const value = values && nearestValue(grid,values,point.lat,point.lon,area==='world');
      if (value!==null) return value;
    }
    return null;
  }
  async function readings(group) {
    const result = {};
    for (const id of metrics) {
      if (signal.aborted) return {};
      const values = (await Promise.all(group.map(item=>sample(id,item)))).filter(Number.isFinite);
      if (values.length) result[id]={min:Math.min(...values),max:Math.max(...values),count:values.length,
                                    unit:config[id].unit, kind:config[id].kind,suffix:config[id].suffix};
    }
    return result;
  }
  const base = {model:manifest.model, points:points.length, created:manifest.created};
  if (horizon>0) {
    const series = [];
    for (const [index,time] of times.entries()) {
      if (time<start || time>start+horizon*hour) continue;
      const result = await readings(places.map(item=>({...item,index})));
      if (signal.aborted) return null;
      if (Object.keys(result).length) series.push({time,result});
    }
    return {...base,series};
  }
  const grouped = places.map(item=>({...item,index:currentFrame(times,'forecast',start+(speed?item.point.km/speed*hour:0))}));
  const result = await readings(grouped);
  if (signal.aborted) return null;
  const availableTimes = grouped.filter(item=>item.index>=0).map(item=>times[item.index]);
  return {...base,result,valid:availableTimes.length ? [Math.min(...availableTimes),Math.max(...availableTimes)] : []};
}
