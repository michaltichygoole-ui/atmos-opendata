import {getFavorites,samePlace,toggleFavorite} from './favorites.mjs';
import {t,language} from './i18n.mjs';

const element = id => document.getElementById(id);
const map = window.atmosMap;
let selected = window.atmosInitialPlace;
element('map-place').textContent = selected.name || t('selected');

const probe = element('weather-probe');
function positionProbe() {
  if (!map || !selected || probe.hidden) return;
  const {x,y}=map.project(selected.latitude,selected.longitude);
  const {clientWidth:width,clientHeight:height}=element('map');
  const half=probe.offsetWidth/2+8;
  probe.style.left=Math.max(half,Math.min(width-half,x))+'px';
  probe.style.top=Math.max(probe.offsetHeight+55,Math.min(height-8,y))+'px';
  probe.style.visibility=x<0||y<0||x>width||y>height?'hidden':'';
}
function closeProbe() {probe.hidden=true;}
map?.on('move moveend resize',positionProbe);
document.addEventListener('atmos:probe',()=>{
  probe.hidden=false;
  positionProbe();
});
element('probe-close').addEventListener('click',closeProbe);
element('probe-detail').addEventListener('click',()=>document.querySelector('.open-forecast')?.click());
document.addEventListener('keydown',event=>{if (event.key==='Escape' && element('detail').hidden) closeProbe();});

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
function showSelection(event) {
  selected = event.detail;
  element('map-place').textContent = element('probe-place').textContent = selected.name || t('selected');
  positionProbe();
  renderFavorites();
}
document.addEventListener('atmos:place', showSelection);
document.addEventListener('atmos:place-name', showSelection);
element('favorite').addEventListener('click', () => {
  if (!selected) return;
  if (toggleFavorite(selected)) {renderFavorites();document.dispatchEvent(new Event('atmos:favorites'));}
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
  const outdoor = document.getElementById('outdoor-mode')?.getAttribute('aria-pressed')==='true';
  url.search = new URLSearchParams({lang:language,lat:selected.latitude.toFixed(5), lon:selected.longitude.toFixed(5),
    zoom:Math.min(18, map?.zoom() ?? 3.5).toFixed(2)});
  if (outdoor) url.searchParams.set('mode','outdoor');
  document.dispatchEvent(new CustomEvent('atmos:share-view',{detail:url.searchParams}));
  try {
    if (navigator.share) await navigator.share({title:outdoor?'Atmos Outdoor':'Atmos Earth', url:url.href});
    else {await navigator.clipboard.writeText(url.href); element('action-status').textContent = t('copied');}
  } catch (error) {
    if (error.name !== 'AbortError') element('action-status').textContent = t('shareError');
  }
});
renderFavorites();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
