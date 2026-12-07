'use strict';

const byId = id => document.getElementById(id);
const number = new Intl.NumberFormat('cs-CZ', {maximumFractionDigits: 1});
const formatValue = (value, unit) => Number.isFinite(value) ? `${number.format(value)} ${unit}` : '—';
const point = {latitude:50.0755, longitude:14.4378, name:'Praha'};
let map, marker, forecastRequest, searchRequest;

function describe(code) {
  if (code === 0) return 'Jasno';
  if (code === 1 || code === 2) return 'Polojasno';
  if (code === 3) return 'Zataženo';
  if (code === 45 || code === 48) return 'Mlha';
  if (code >= 51 && code <= 57) return 'Mrholení';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Déšť';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Sněžení';
  if (code >= 95 && code <= 99) return 'Bouřky';
  return '—';
}

async function getJSON(endpoint, query, signal) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams(query);
  const response = await fetch(url, {signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}

function showForecast(data) {
  const {current, hourly, timezone} = data;
  if (!Number.isFinite(current?.temperature_2m) || !Array.isArray(hourly?.time)) throw new Error('Invalid forecast');
  const clock = new Intl.DateTimeFormat('cs-CZ', {hour:'2-digit', minute:'2-digit', timeZone:timezone});
  const rows = [];
  for (const [index, time] of hourly.time.entries()) {
    if (!Number.isFinite(time) || time < current.time) continue;
    const row = document.createElement('tr');
    for (const value of [
      clock.format(new Date(time * 1000)), formatValue(hourly.temperature_2m?.[index], '°C'),
      formatValue(hourly.precipitation_probability?.[index], '%'), formatValue(hourly.wind_speed_10m?.[index], 'km/h'),
    ]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    rows.push(row);
    if (rows.length === 12) break;
  }
  byId('hours').replaceChildren(...rows);
  byId('temperature').textContent = formatValue(current.temperature_2m, '°C');
  byId('condition').textContent = describe(current.weather_code);
  byId('apparent').textContent = formatValue(current.apparent_temperature, '°C');
  byId('wind').textContent = formatValue(current.wind_speed_10m, 'km/h');
  byId('humidity').textContent = formatValue(current.relative_humidity_2m, '%');
  byId('local-time').textContent = 'Časy jsou místní pro vybrané místo.';
  byId('forecast').hidden = false;
  byId('forecast-status').textContent = '';
}

async function selectPlace(latitude, longitude, name) {
  longitude = ((longitude + 180) % 360 + 360) % 360 - 180;
  const coordinates = byId('coordinates').elements;
  coordinates.latitude.value = latitude.toFixed(5);
  coordinates.longitude.value = longitude.toFixed(5);
  if (map) {
    marker.setLatLng([latitude, longitude]);
    map.panTo([latitude, longitude]);
  }
  byId('place').textContent = name ?? `${latitude.toFixed(3)}°, ${longitude.toFixed(3)}°`;
  byId('forecast').hidden = true;
  byId('forecast-status').textContent = 'Načítám předpověď…';
  forecastRequest?.abort();
  const controller = new AbortController();
  forecastRequest = controller;
  try {
    const data = await getJSON('https://api.open-meteo.com/v1/forecast', {
      latitude:latitude.toFixed(5), longitude:longitude.toFixed(5), timezone:'auto', timeformat:'unixtime',
      current:'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
      hourly:'temperature_2m,precipitation_probability,wind_speed_10m', forecast_days:2,
    }, controller.signal);
    if (!controller.signal.aborted) showForecast(data);
  } catch {
    if (!controller.signal.aborted) byId('forecast-status').textContent = 'Předpověď se nepodařilo načíst. Zkus vybrat místo znovu.';
  }
}

byId('coordinates').addEventListener('submit', event => {
  event.preventDefault();
  const values = new FormData(event.currentTarget);
  selectPlace(Number(values.get('latitude')), Number(values.get('longitude')));
});

byId('search').addEventListener('submit', async event => {
  event.preventDefault();
  const query = byId('city').value.trim();
  if (query.length < 2) return;
  const list = byId('search-results');
  list.hidden = true;
  list.replaceChildren();
  byId('search-status').textContent = 'Hledám města…';
  searchRequest?.abort();
  const controller = new AbortController();
  searchRequest = controller;
  try {
    const data = await getJSON('https://geocoding-api.open-meteo.com/v1/search',
      {name:query, count:5, language:'cs'}, controller.signal);
    if (controller.signal.aborted) return;
    for (const city of data.results ?? []) {
      if (!Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) continue;
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = [city.name, city.admin1, city.country].filter(Boolean).join(', ');
      button.addEventListener('click', () => {
        list.hidden = true;
        byId('city').focus();
        selectPlace(city.latitude, city.longitude, city.name);
      });
      item.append(button);
      list.append(item);
    }
    list.hidden = !list.children.length;
    byId('search-status').textContent = list.hidden ? 'Žádné město nenalezeno.' : '';
  } catch {
    if (!controller.signal.aborted) byId('search-status').textContent = 'Vyhledávání se nepodařilo. Místo lze vybrat na mapě.';
  }
});

if (window.L) {
  map = L.map('map').setView([point.latitude, point.longitude], 6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  marker = L.circleMarker([point.latitude, point.longitude], {radius:9, color:'#10212a', fillColor:'#46e2b9', fillOpacity:1}).addTo(map);
  map.on('click', ({latlng}) => selectPlace(latlng.lat, latlng.lng));
}
selectPlace(point.latitude, point.longitude, point.name);
