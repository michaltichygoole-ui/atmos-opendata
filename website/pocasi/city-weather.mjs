import {getFavorites} from './favorites.mjs';
import {conditionKey,getJSON} from './forecast.mjs';
import {locale,t,language} from './i18n.mjs';
import {formatMeasure,readStorage,writeStorage} from './units.mjs';

const map = window.atmosMap;
const layer = document.getElementById('city-weather');
const toggle = document.getElementById('atlas-cities');
const root = new URL('./data/',location.href);
const count = {eco:14,balanced:29,ultra:44};
const frames = new Map();
let cities, frame, data, generation = 0, pending, request, selectedFrame, unitRevision=0;
const labels = new Map();
let priorityData;
function prioritizeCities() {
  const favorites = getFavorites();
  if (!data || !favorites.length) {priorityData=data;return;}
  const ranks=new Set(data.filter(([, , ,lat,lon])=>favorites.some(place=>
    Math.abs(place.latitude-lat)<.026 && Math.abs(place.longitude-lon)<.026)).map(row=>row[0]));
  priorityData=data.slice().sort((a,b)=>Number(ranks.has(b[0]))-Number(ranks.has(a[0])));
}
document.addEventListener('atmos:favorites',()=>{prioritizeCities();schedule();});
toggle.checked = readStorage('atmos-city-weather',true)!==false;
layer.setAttribute('aria-label',t('cityWeather'));

const glyphs = {
  clear:'☀',mostlyClear:'🌤',partlyCloudy:'⛅',overcast:'☁',fog:'≋',drizzle:'☂',
  freezingDrizzle:'❄',rain:'☂',freezingRain:'❄',snow:'❄',showers:'☂',thunder:'⚡',hail:'⚡',
};
const arrows = ['↑','↗','→','↘','↓','↙','←','↖'];
const compass = language==='cs' ? ['S','SV','V','JV','J','JZ','Z','SZ'] : ['N','NE','E','SE','S','SW','W','NW'];
const clock = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'});

export function localNight(lat,lon,milliseconds) {
  const rad = Math.PI/180;
  const date = new Date(milliseconds);
  const day = (milliseconds-Date.UTC(date.getUTCFullYear(),0,1))/86400000;
  const declination = -.409*Math.cos(2*Math.PI*(day+10)/365.25);
  const hour = date.getUTCHours()+date.getUTCMinutes()/60+lon/15;
  return Math.sin(lat*rad)*Math.sin(declination)+Math.cos(lat*rad)*Math.cos(declination)*
    Math.cos((hour-12)*15*rad) < -.0145;
}

export function visibleCells(bounds, zoom, cells) {
  if (zoom+.4 < 5) return cells.includes('world') ? ['world'] : [];
  const [west,south,east,north]=bounds;
  const start = Math.floor((west+180)/30);
  const end = Math.min(start+11,Math.floor((east+180)/30));
  const result = [];
  for (let lat=Math.max(0,Math.floor((south+90)/30));lat<=Math.min(5,Math.floor((north+90)/30));lat++) {
    for (let lon=start;lon<=end;lon++) {
      const id = lat+'-'+((lon%12+12)%12);
      if (cells.includes(id)) result.push(id);
    }
  }
  return result;
}

function apply() {
  pending = undefined;
  if (!map || !toggle.checked || !data || !frame) {layer.replaceChildren();labels.clear();return;}
  const zoom = map.zoom();
  const bounds = map.bounds();
  const width = layer.clientWidth,height = layer.clientHeight;
  const boxes = [];
  const visible = new Set();
  for (const [i,name,local,lat,lon,minZoom,values] of priorityData ?? data) {
    if (zoom+.4 < minZoom || !values || lat<bounds[1] || lat>bounds[3]) continue;
    const wrapped = lon+360*Math.round(((bounds[0]+bounds[2])/2-lon)/360);
    if (wrapped<bounds[0] || wrapped>bounds[2]) continue;
    const point = map.project(lat,wrapped);
    if (point.x<66 || point.x>width-66 || point.y<70 || point.y>height-95) continue;
    if (boxes.some(box=>Math.abs(box.x-point.x)<136 && Math.abs(box.y-point.y)<37)) continue;
    boxes.push(point);
    visible.add(i);
    const [temperature,wind,direction,code,gust] = values;
    const title = language==='cs' && local ? local : name;
    let button = labels.get(i);
    if (!button) {
      button = document.createElement('button');
      button.type='button';
      button.className='city-label';
      button.addEventListener('click',()=>{
        window.atmosSelectPlace(lat,lon,{name:title});
        document.dispatchEvent(new Event('atmos:open-detail'));
      });
      labels.set(i,button);
      layer.append(button);
    }
    const key = frame.url+unitRevision;
    if (button.dataset.frame!==key) {
      const condition = conditionKey(code);
      const toward = Number.isFinite(direction) ? Math.round((direction+180)/45)%8 : null;
      const from = toward===null ? null : (toward+4)%8;
      const glyph = ['clear','mostlyClear','partlyCloudy'].includes(condition) &&
        localNight(lat,lon,Date.parse(frame.time)) ? '☾' : glyphs[condition] || '';
      const reading = document.createElement('span');
      reading.textContent = [glyph,formatMeasure(temperature,'temperature',locale),
        ...(toward===null ? [] : [arrows[toward],formatMeasure(wind,'wind',locale)])].filter(Boolean).join(' ');
      button.replaceChildren(document.createTextNode(title),reading);
      button.title = [title,condition ? t(condition) : '',toward===null ? '' :
        t('windFrom')+' '+compass[from]+' → '+compass[toward],
        Number.isFinite(gust) ? t('windGustReading')+' '+formatMeasure(gust,'wind',locale) : '',frame.model,clock.format(Date.parse(frame.time))].filter(Boolean).join(' · ');
      button.dataset.frame=key;
    }
    button.style.left=point.x+'px';
    button.style.top=point.y+'px';
    if (visible.size >= (count[frame.quality] ?? count.balanced)) break;
  }
  for (const [i,button] of labels) if (!visible.has(i)) {button.remove(); labels.delete(i);}
}
function schedule() {if (!pending) pending=requestAnimationFrame(apply);}

let selectionKey;
async function load(detail) {
  selectedFrame=detail;
  const local = map && Array.isArray(detail?.cells) ? visibleCells(map.bounds(),map.zoom(),detail.cells) : null;
  const key = detail?.url + '|' + (local?.join(',') ?? 'legacy');
  if (selectionKey===key && toggle.checked) return;
  selectionKey=toggle.checked ? key : null;
  request?.abort();
  const latest = ++generation;
  if (!toggle.checked || !detail?.url) {frame=null;data=null;schedule();return;}
  const controller = new AbortController();
  request=controller;
  async function cached(url) {
    if (!frames.has(url)) {
      const values = await getJSON(url,controller.signal);
      if (!Array.isArray(values)) throw new Error('Invalid city frame');
      frames.set(url,values);
      if (frames.size>(local ? 18 : 3)) frames.delete(frames.keys().next().value);
    }
    return frames.get(url);
  }
  try {
    let values;
    if (local) {
      const results = await Promise.allSettled(local.map(cell=>cached(detail.prefix+cell+'.json')));
      const loaded = results.filter(result=>result.status==='fulfilled');
      if (local.length && !loaded.length) throw new Error('Missing visible city cells');
      values=loaded.flatMap(result=>result.value).sort((a,b)=>a[0]-b[0]);
    } else {
      cities ??= await getJSON(new URL('cities.json',root),controller.signal);
      if (generation!==latest) return;
      const result = await cached(detail.url);
      if (result.length!==cities.length) throw new Error('Invalid city frame length');
      values=cities.map((city,i)=>[i,...city,result[i]]);
    }
    if (generation!==latest) return;
    frame=detail;
    data=values;
    prioritizeCities();
  } catch {if (generation===latest) {selectionKey=null;frame=null;data=null;}}
  schedule();
}

document.addEventListener('atmos:atlas-frame',event=>load(event.detail));
document.addEventListener('atmos:units',()=>{unitRevision++;schedule();});
toggle.addEventListener('change',()=>{writeStorage('atmos-city-weather',toggle.checked);load(selectedFrame);});
map?.on('move resize',schedule);
map?.on('moveend resize',()=>{if (selectedFrame?.cells) load(selectedFrame);});
