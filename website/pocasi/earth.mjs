import {getFavorites,samePlace,toggleFavorite} from './favorites.mjs';
import {t,language} from './i18n.mjs';

const element = id => document.getElementById(id);
const map = window.atmosMap;
let selected = window.atmosInitialPlace;
element('map-place').textContent = selected.name || t('selected');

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
  element('map-place').textContent = selected.name || t('selected');
  renderFavorites();
}
document.addEventListener('atmos:place', showSelection);
document.addEventListener('atmos:place-name', showSelection);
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
