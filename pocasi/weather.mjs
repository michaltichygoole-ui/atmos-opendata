import {getJSON, parsePlace} from './forecast.mjs';
import {language, t} from './i18n.mjs';
import {readStorage, writeStorage} from './units.mjs';

const byId = id => document.getElementById(id);
const point = {latitude:50.0755, longitude:14.4378, name:'Praha', country:language === 'cs' ? 'Česko' : 'Czechia', countryCode:'CZ'};
const geocoder = 'https://photon.komoot.io/';
let map, marker, reverseRequest, searchRequest, lastGeocode = -Infinity;
const places = new Map();

async function geocode(path, params, signal) {
  const url = new URL(path,geocoder);
  url.search = new URLSearchParams(params);
  const key = url.href;
  if (places.has(key)) return places.get(key);
  // Public geocoder: submit only, delay rapid map taps, and share one request rate limit.
  const wait = Math.max(0,lastGeocode + 1100 - performance.now());
  lastGeocode = performance.now() + wait;
  if (wait) await new Promise(resolve => setTimeout(resolve,wait));
  if (signal.aborted) return [];
  if (places.has(key)) return places.get(key);
  const data = await getJSON(url,signal);
  const items = (data.features ?? []).map(parsePlace).filter(place => place?.name);
  places.set(key,items);
  if (places.size > 30) places.delete(places.keys().next().value);
  return items;
}

async function selectPlace(latitude, longitude, details) {
  longitude = ((longitude + 180) % 360 + 360) % 360 - 180;
  const coordinates = byId('coordinates').elements;
  coordinates.latitude.value = latitude.toFixed(5);
  coordinates.longitude.value = longitude.toFixed(5);
  map?.select(latitude, longitude);
  reverseRequest?.abort();
  reverseRequest = new AbortController();
  const {signal} = reverseRequest;
  const supplied = (typeof details === 'string' ? {name:details} : details) ?? {};
  const selected = {...supplied,latitude,longitude};
  const key = [latitude.toFixed(4),longitude.toFixed(4)].join('/');
  const saved = readStorage('atmos-weather-last-place',null);
  if (!selected.name && saved?.key === key) Object.assign(selected,saved.place,{latitude,longitude});
  writeStorage('atmos-weather-last-place',{key,place:selected});
  document.dispatchEvent(new CustomEvent('atmos:place', {detail:selected}));
  if (selected.name) return;
  try {
    await new Promise(resolve => setTimeout(resolve,450));
    if (signal.aborted) return;
    const [found] = await geocode('reverse/',{lat:latitude.toFixed(5),lon:longitude.toFixed(5),limit:1},signal);
    if (!found || signal.aborted) return;
    const named = {...found,latitude,longitude};
    writeStorage('atmos-weather-last-place',{key,place:named});
    document.dispatchEvent(new CustomEvent('atmos:place-name',{detail:named}));
  } catch {
    // The forecast and coordinates remain available if the geocoder is offline.
  }
}

byId('coordinates').addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(event.currentTarget);
  selectPlace(Number(values.get('latitude')), Number(values.get('longitude')));
});
byId('add-place').addEventListener('click', () => byId('city').focus());
byId('menu-locate').addEventListener('click', () => byId('locate').click());
byId('search').querySelector('label').textContent = t('search');
byId('search').addEventListener('submit', async event => {
  event.preventDefault();
  const query = byId('city').value.trim();
  if (query.length < 2) return;
  const list = byId('search-results');
  list.hidden = true;
  list.replaceChildren();
  byId('search-status').textContent = t('searching');
  searchRequest?.abort();
  searchRequest = new AbortController();
  const {signal} = searchRequest;
  try {
    let places = await geocode('api/',{q:query,limit:5},signal).catch(() => []);
    if (!places.length && !signal.aborted) {
      const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
      url.search = new URLSearchParams({name:query,count:5,language});
      const data = await getJSON(url,signal);
      places = (data.results ?? []).filter(city => Number.isFinite(city.latitude) && Number.isFinite(city.longitude))
        .map(city => ({name:city.name,latitude:city.latitude,longitude:city.longitude,
          region:city.admin1,country:city.country,countryCode:city.country_code}));
    }
    if (signal.aborted) return;
    for (const place of places) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = [...new Set([place.street,place.name,place.city,place.region,place.country].filter(Boolean))].join(', ');
      button.addEventListener('click', () => {
        list.hidden = true;
        byId('city').focus();
        selectPlace(place.latitude, place.longitude, place);
      });
      item.append(button);
      list.append(item);
    }
    list.hidden = !list.children.length;
    byId('search-status').textContent = list.hidden ? t('noResults') : '';
  } catch {
    if (!signal.aborted) byId('search-status').textContent = t('searchError');
  }
});

const query = new URLSearchParams(location.search);
function option(key, minimum, maximum, fallback) {
  const value = Number(query.get(key));
  return query.has(key) && query.get(key).trim() && Number.isFinite(value) && value >= minimum && value <= maximum
    ? value : fallback;
}
const previous = readStorage('atmos-weather-last-place',null)?.place;
const canRestore = query.get('embed') !== '1' && !query.has('lat') && !query.has('lon') &&
  Number.isFinite(previous?.latitude) && Number.isFinite(previous?.longitude) &&
  Math.abs(previous.latitude) <= 90 && Math.abs(previous.longitude) <= 180;
const initial = canRestore ? previous : point;
const latitude = option('lat', -90, 90, initial.latitude);
const longitude = option('lon', -180, 180, initial.longitude);
const zoom = option('zoom', 1, 18, 3.5);
if (query.get('embed') === '1') document.documentElement.classList.add('embedded');

let mapView;
try {
  if (window.maplibregl && document.createElement('canvas').getContext('webgl2')) {
    mapView = new maplibregl.Map({
    container:'map', center:[longitude, Math.max(-85, Math.min(85, latitude))], zoom, maxZoom:19, maxPitch:60,
    style:{version:8, sources:{osm:{type:'raster', tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize:256, maxzoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}},
      layers:[{id:'osm', type:'raster', source:'osm', paint:{'raster-saturation':-0.7,'raster-brightness-max':0.82}}]},
  });
  }
} catch {
  document.getElementById('map').replaceChildren();
}
if (mapView) {
  const pin = new maplibregl.Marker({color:'#159c80'}).setLngLat([longitude, latitude]).addTo(mapView);
  mapView.addControl(new maplibregl.NavigationControl(), 'top-right');
  mapView.addControl(new maplibregl.ScaleControl(), 'bottom-left');
  if (document.fullscreenEnabled) mapView.addControl(new maplibregl.FullscreenControl({container:byId('map').parentElement}), 'top-right');
  mapView.on('click', ({lngLat}) => selectPlace(lngLat.lat, lngLat.lng));
  let rasterRevision = 0;
  let rasterOpacity = .65;
  map = {
    select(lat, lon) {pin.setLngLat([lon, lat]); mapView.easeTo({center:[lon, Math.max(-85, Math.min(85, lat))], duration:180});},
    zoom:() => mapView.getZoom(),
    bounds() {
      const area = mapView.getBounds();
      return [area.getWest(),area.getSouth(),area.getEast(),area.getNorth()];
    },
    project:(lat,lon) => mapView.project([lon,lat]),
    unproject:(x,y) => mapView.unproject([x,y]),
    on:(events,handler) => events.split(' ').forEach(event => mapView.on(event,handler)),
    setWeather(tiles, opacity) {
      const revision = ++rasterRevision;
      rasterOpacity = opacity;
      const apply = () => {
        if (revision !== rasterRevision) return;
        for (const id of ['atlas-world','atlas-europe','atlas-czechia']) {
          if (mapView.getLayer(id)) mapView.removeLayer(id);
          if (mapView.getSource(id)) mapView.removeSource(id);
        }
        for (const tile of tiles) {
          const id = 'atlas-' + tile.area;
          const [west,south,east,north] = tile.bounds;
          mapView.addSource(id,tile.area === 'world' ? {
            type:'raster',tiles:[tile.url + '?z={z}'],tileSize:512,maxzoom:0,
          } : {
            type:'image',url:tile.url,coordinates:[[west,north],[east,north],[east,south],[west,south]],
          });
          mapView.addLayer({id,source:id,type:'raster',paint:{'raster-fade-duration':0,'raster-opacity':rasterOpacity}});
        }
      };
      if (mapView.getLayer('osm')) apply();
      else mapView.once('load',apply);
    },
    setWeatherOpacity(opacity) {
      rasterOpacity = opacity;
      for (const id of ['atlas-world','atlas-europe','atlas-czechia']) {
        if (mapView.getLayer(id)) mapView.setPaintProperty(id,'raster-opacity',opacity);
      }
    },
  };
} else if (window.L) {
  const mapView = L.map('map', {zoomControl:false}).setView([latitude, longitude], zoom);
  L.control.zoom({position:'topright'}).addTo(mapView);
  L.control.scale({position:'bottomleft', imperial:false}).addTo(mapView);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(mapView);
  marker = L.circleMarker([latitude, longitude], {radius:9, color:'#10212a', fillColor:'#46e2b9', fillOpacity:1}).addTo(mapView);
  mapView.on('click', ({latlng}) => selectPlace(latlng.lat, latlng.lng));
  let weather = [];
  map = {
    select(lat, lon) {marker.setLatLng([lat, lon]); mapView.panTo([lat, lon]);},
    zoom:() => mapView.getZoom(),
    bounds() {
      const area = mapView.getBounds();
      return [area.getWest(),area.getSouth(),area.getEast(),area.getNorth()];
    },
    project:(lat,lon) => mapView.latLngToContainerPoint([lat,lon]),
    unproject:(x,y) => mapView.containerPointToLatLng([x,y]),
    on:(events,handler) => mapView.on(events,handler),
    setWeather(tiles,opacity) {
      weather.forEach(overlay => overlay.remove());
      weather = tiles.map(tile => {
        const [west,south,east,north] = tile.bounds;
        return L.imageOverlay(tile.url,[[south,west],[north,east]],{opacity,interactive:false}).addTo(mapView);
      });
    },
    setWeatherOpacity(opacity) {weather.forEach(overlay => overlay.setOpacity(opacity));},
  };
}
window.atmosMap = map;
window.atmosSelectPlace = selectPlace;
window.atmosInitialPlace = {...((query.has('lat') || query.has('lon')) ? {} : initial),latitude,longitude};
selectPlace(latitude, longitude, window.atmosInitialPlace);
