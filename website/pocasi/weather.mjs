import {basemapStyle} from './basemap.mjs';
import {xyzMercatorBBox} from './observations.mjs';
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
  if (selected.name || document.documentElement.classList.contains('embedded')) return;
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
const embedded = ['1','true'].includes(query.get('embed'));
const canRestore = !embedded && !query.has('lat') && !query.has('lon') &&
  Number.isFinite(previous?.latitude) && Number.isFinite(previous?.longitude) &&
  Math.abs(previous.latitude) <= 90 && Math.abs(previous.longitude) <= 180;
const initial = canRestore ? previous : point;
const latitude = option('lat', -90, 90, initial.latitude);
const longitude = option('lon', -180, 180, initial.longitude);
const zoom = option('zoom', 1, 18, 3.5);
if (embedded) document.documentElement.classList.add('embedded');

let mapView;
try {
  if (window.maplibregl && document.createElement('canvas').getContext('webgl2')) {
    mapView = new maplibregl.Map({
    container:'map', center:[longitude, Math.max(-85, Math.min(85, latitude))], zoom, maxZoom:19, maxPitch:0, dragRotate:false,
    style:basemapStyle(),
  });
  }
} catch {
  document.getElementById('map').replaceChildren();
}
if (mapView) {
  const pin = new maplibregl.Marker({color:'#159c80',className:'weather-location'}).setLngLat([longitude, latitude]).addTo(mapView);
  mapView.addControl(new maplibregl.NavigationControl(), 'top-right');
  mapView.addControl(new maplibregl.ScaleControl(), 'bottom-left');
  if (document.fullscreenEnabled) mapView.addControl(new maplibregl.FullscreenControl({container:byId('map').parentElement}), 'top-right');
  mapView.touchZoomRotate.disableRotation();
  mapView.on('click', event => {
    if (!mapView.outdoorPick?.(event)) {
      selectPlace(event.lngLat.lat,event.lngLat.lng);
      document.dispatchEvent(new Event('atmos:probe'));
    }
  });
  let rasterRevision = 0;
  let rasterOpacity = .65;
  const sources = new Map();
  const overlays = byId('observation-images');
  let external = [];
  function positionExternal() {
    for (const [image,[west,south,east,north]] of external) {
      const first = mapView.project([west,north]), last = mapView.project([east,south]);
      image.style.cssText = `left:${first.x}px; top:${first.y}px; width:${last.x-first.x}px; height:${last.y-first.y}px`;
    }
  }
  mapView.on('move',positionExternal);
  function refreshBasemap() {
    for (const layer of basemapStyle().layers) {
      if (mapView.getLayer(layer.id)) for (const [key,value] of Object.entries(layer.paint)) {
        mapView.setPaintProperty(layer.id,key,value);
      }
    }
  }
  new MutationObserver(refreshBasemap).observe(document.documentElement,{attributeFilter:['data-theme']});
  mapView.on('error',event=>{
    const area = event.sourceId?.replace(/^atlas-/,'');
    if (['canada','imerg','viirs'].includes(area)) document.dispatchEvent(new CustomEvent('atmos:observation-error',{detail:area}));
  });
  map = {
    select(lat, lon) {pin.setLngLat([lon, lat]); mapView.easeTo({center:[lon, Math.max(-85, Math.min(85, lat))], duration:180});},
    quality(value) {
      const ratio=Math.min(window.devicePixelRatio || 1,value==='eco' ? 1 : value==='ultra' ? 2 : 1.5);
      if (ratio!==mapView.getPixelRatio()) mapView.setPixelRatio(ratio);
    },
    zoom:() => mapView.getZoom(),
    setZoom:value=>mapView.setZoom(value),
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
        const active = new Set(tiles.filter(tile=>!tile.externalImage).map(tile=>'atlas-'+(tile.sourceKey ?? tile.area)));
        for (const id of sources.keys()) if (!active.has(id)) {
          mapView.removeLayer(id);
          mapView.removeSource(id);
          sources.delete(id);
        }
        overlays.style.opacity = opacity;
        external = tiles.filter(tile=>tile.externalImage).map(tile=>{
          const image = new Image();
          image.src = tile.url;
          return [image,tile.bounds];
        });
        overlays.replaceChildren(...external.map(([image])=>image));
        positionExternal();
        for (const tile of tiles) {
          if (tile.externalImage) continue;
          const id = 'atlas-' + (tile.sourceKey ?? tile.area);
          const options = tile.template || tile.area === 'world' ? {
            type:'raster',tiles:[tile.template || tile.url + '?z={z}'],tileSize:tile.template ? 256 : 512,
            maxzoom:tile.maxzoom ?? 0,bounds:tile.template ? tile.bounds : undefined,attribution:tile.attribution,
          } : {
            type:'image',url:tile.url,coordinates:[
              [tile.bounds[0],tile.bounds[3]],[tile.bounds[2],tile.bounds[3]],
              [tile.bounds[2],tile.bounds[1]],[tile.bounds[0],tile.bounds[1]],
            ],
          };
          const prior = mapView.getSource(id);
          if (prior) {
            const previous = sources.get(id);
            if (previous?.url!==tile.url || previous?.template!==tile.template) {
              if (options.type==='raster') prior.setTiles(options.tiles);
              else prior.updateImage({url:options.url,coordinates:options.coordinates});
            }
            mapView.setPaintProperty(id,'raster-opacity',tile.fixedOpacity ?? rasterOpacity * (tile.opacityScale ?? 1));
          } else {
            mapView.addSource(id,options);
            mapView.addLayer({id,source:id,type:'raster',paint:{'raster-fade-duration':matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160,'raster-resampling':tile.template && tile.area!=='viirs' ? 'nearest' : 'linear','raster-opacity':tile.fixedOpacity ?? rasterOpacity * (tile.opacityScale ?? 1)}},'base-shore');
          }
          sources.set(id,tile);
          mapView.moveLayer(id,'base-shore');
        }
      };
      if (mapView.getLayer('base-borders')) apply();
      else mapView.once('load',apply);
    },
    setSupplementOpacity(prefix,opacity) {
      for (const [id,tile] of sources) if (tile.sourceKey?.startsWith(prefix) && mapView.getLayer(id)) {
        sources.set(id,{...tile,fixedOpacity:opacity});
        mapView.setPaintProperty(id,'raster-opacity',opacity);
      }
    },
    setWeatherOpacity(opacity) {
      rasterOpacity = opacity;
      overlays.style.opacity = opacity;
      for (const id of sources.keys()) {
        if (mapView.getLayer(id)) mapView.setPaintProperty(id,'raster-opacity',sources.get(id).fixedOpacity ?? opacity * (sources.get(id).opacityScale ?? 1));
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
  mapView.on('click', ({latlng}) => {
    selectPlace(latlng.lat,latlng.lng);
    document.dispatchEvent(new Event('atmos:probe'));
  });
  let weather = [];
  const WMSTiles = L.TileLayer.extend({getTileUrl(coords) {
    return this._url.replace('{bbox-epsg-3857}',xyzMercatorBBox(coords.x,coords.y,coords.z));
  }});
  map = {
    select(lat, lon) {marker.setLatLng([lat, lon]); mapView.panTo([lat, lon]);},
    zoom:() => mapView.getZoom(),
    setZoom:value=>mapView.setZoom(value),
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
        const bounds = tile.bounds ? [[tile.bounds[1],tile.bounds[0]],[tile.bounds[3],tile.bounds[2]]] : undefined;
        if (tile.template) {
          const Tile = tile.template.includes('{bbox-epsg-3857}') ? WMSTiles : L.TileLayer;
          return new Tile(tile.template,{opacity:tile.fixedOpacity ?? opacity * (tile.opacityScale ?? 1),maxNativeZoom:tile.maxzoom,maxZoom:19,bounds,atlasOpacityScale:tile.opacityScale,
            attribution:tile.attribution}).on('tileerror',()=>document.dispatchEvent(new CustomEvent('atmos:observation-error',{detail:tile.area}))).addTo(mapView);
        }
        const [west,south,east,north] = tile.bounds;
        return L.imageOverlay(tile.url,[[south,west],[north,east]],{opacity:tile.fixedOpacity ?? opacity * (tile.opacityScale ?? 1),interactive:false,atlasOpacityScale:tile.opacityScale,atlasSourceKey:tile.sourceKey,atlasFixedOpacity:tile.fixedOpacity}).addTo(mapView);
      });
    },
    setSupplementOpacity(prefix,opacity) {
      for (const overlay of weather) if (overlay.options.atlasSourceKey?.startsWith(prefix)) {
        overlay.options.atlasFixedOpacity=opacity;
        overlay.setOpacity(opacity);
      }
    },
    setWeatherOpacity(opacity) {weather.forEach(overlay => overlay.setOpacity(overlay.options.atlasFixedOpacity ?? opacity * (overlay.options.atlasOpacityScale ?? 1)));},
  };
}
window.atmosMap = map;
window.atmosSelectPlace = selectPlace;
window.atmosInitialPlace = {...((query.has('lat') || query.has('lon')) ? {} : initial),latitude,longitude};
selectPlace(latitude, longitude, window.atmosInitialPlace);

const outdoorButton = byId('outdoor-mode');
let outdoorLoad;
function toggleOutdoor() {
  const active = outdoorButton.getAttribute('aria-pressed')!=='true';
  outdoorButton.setAttribute('aria-pressed',String(active));
  document.documentElement.classList.toggle('outdoor-active',active);
  const updated = new URL(location.href);
  if (active) updated.searchParams.set('mode','outdoor');
  else updated.searchParams.delete('mode');
  history.replaceState(history.state,'',updated);
  if (active && !outdoorLoad) {
    outdoorLoad = import('./outdoor.mjs').then(({activateOutdoor})=>activateOutdoor(mapView,outdoorButton))
      .catch(()=>{outdoorLoad=undefined;});
  }
}
outdoorButton.addEventListener('click',toggleOutdoor);
if (query.get('mode')==='outdoor') toggleOutdoor();
