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

function apply() {
  pending = undefined;
  if (!map || !toggle.checked || !data || !frame) {layer.replaceChildren();labels.clear();return;}
  const zoom = map.zoom();
  const bounds = map.bounds();
  const width = layer.clientWidth,height = layer.clientHeight;
  const boxes = [];
  const visible = new Set();
  for (const [i,[name,local,lat,lon,minZoom]] of cities.entries()) {
    if (zoom+.4 < minZoom || !data[i] || lat<bounds[1] || lat>bounds[3]) continue;
    const wrapped = lon+360*Math.round(((bounds[0]+bounds[2])/2-lon)/360);
    if (wrapped<bounds[0] || wrapped>bounds[2]) continue;
    const point = map.project(lat,wrapped);
    if (point.x<66 || point.x>width-66 || point.y<70 || point.y>height-95) continue;
    if (boxes.some(box=>Math.abs(box.x-point.x)<136 && Math.abs(box.y-point.y)<37)) continue;
    boxes.push(point);
    visible.add(i);
    const [temperature,wind,direction,code] = data[i];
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
        t('windFrom')+' '+compass[from]+' → '+compass[toward],frame.model,clock.format(Date.parse(frame.time))].filter(Boolean).join(' · ');
      button.dataset.frame=key;
    }
    button.style.left=point.x+'px';
    button.style.top=point.y+'px';
    if (visible.size >= (count[frame.quality] ?? count.balanced)) break;
  }
  for (const [i,button] of labels) if (!visible.has(i)) {button.remove(); labels.delete(i);}
}
function schedule() {if (!pending) pending=requestAnimationFrame(apply);}

async function load(detail) {
  selectedFrame=detail;
  request?.abort();
  const latest = ++generation;
  if (!toggle.checked || !detail?.url) {frame=null;data=null;schedule();return;}
  try {
    const controller = new AbortController();
    request=controller;
    cities ??= await getJSON(new URL('cities.json',root),controller.signal);
    if (generation!==latest) return;
    if (!frames.has(detail.url)) {
      const result = await getJSON(detail.url,controller.signal);
      if (!Array.isArray(result) || result.length!==cities.length) throw new Error('Invalid city frame');
      frames.set(detail.url,result);
      if (frames.size>3) frames.delete(frames.keys().next().value);
    }
    if (generation!==latest) return;
    frame=detail;
    data=frames.get(detail.url);
  } catch {if (generation===latest) {frame=null;data=null;}}
  schedule();
}

document.addEventListener('atmos:atlas-frame',event=>load(event.detail));
document.addEventListener('atmos:units',()=>{unitRevision++;schedule();});
toggle.addEventListener('change',()=>{writeStorage('atmos-city-weather',toggle.checked);load(selectedFrame);});
map?.on('move resize moveend',schedule);
