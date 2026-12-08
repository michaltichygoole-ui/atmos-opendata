import {t, locale, language, translateDocument} from './i18n.mjs';
import {automaticProviders, conditionKey, getJSON, loadForecast, providers} from './forecast.mjs';
import {changeUnits, formatMeasure, readStorage, unitOptions, unitSettings, writeStorage} from './units.mjs';

const el = id => document.getElementById(id);
const number = new Intl.NumberFormat(locale,{maximumFractionDigits:1});
const format = (value, unit = '') => Number.isFinite(value) ? number.format(value) + (unit ? ' ' + unit : '') : '—';
const dateLabel = day => new Intl.DateTimeFormat(locale,{weekday:'short', day:'numeric', month:'short', timeZone:'UTC'})
  .format(new Date(day + 'T12:00Z'));
const describe = row => row.description || t(conditionKey(row.weather_code));
const measures = {
  temperature_2m:['temperature','temperature'], apparent_temperature:['apparent','temperature'],
  relative_humidity_2m:['humidity','%'], dew_point_2m:['dew','temperature'],
  precipitation_probability:['probability','%'], precipitation:['precipitation','precipitation'],
  rain:['rain','precipitation'], showers:['showers','precipitation'],
  wind_speed_10m:['wind','wind'], wind_gusts_10m:['gusts','wind'], wind_direction_10m:['direction','°'],
  pressure_msl:['pressure','pressure'], surface_pressure:['surfacePressure','pressure'],
  uv_index:['uv',''], visibility:['visibility','distance',.001], cloud_cover:['cloud','%'],
  cloud_cover_low:['lowCloud','%'], cloud_cover_mid:['midCloud','%'], cloud_cover_high:['highCloud','%'],
  snowfall:['snowfall','cm'], snow_depth:['snowDepth','m'], cape:['cape','J/kg'],
  freezing_level_height:['freezing','m'], sunshine_duration:['sun','min',1/60],
};
const metrics = Object.keys(measures);
const chartOptions = ['temperature_2m','precipitation','precipitation_probability','wind_speed_10m'];
const available = (rows, key) => rows.some(row => Number.isFinite(row[key]));
const value = (row, key) => {
  const [,kind,scale = 1] = measures[key];
  const raw = row[key];
  if (!Number.isFinite(raw)) return '—';
  return unitOptions[kind] ? formatMeasure(raw * scale, kind, locale) : format(raw * scale, kind);
};
const b = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const cacheKey = 'atmos-weather-last-v1';
let place, selection, result, day, compareResult, airResult;
let preference = readStorage('atmos-weather-provider','auto');
if (!['auto',...Object.keys(providers)].includes(preference)) preference = 'auto';
const cache = new Map();
const source = el('forecast-source');
source.replaceChildren(new Option(t('auto'),'auto'), ...Object.entries(providers).map(([id,p]) => new Option(p.name,id)));
source.value = preference;
source.addEventListener('change', () => {
  preference = source.value;
  writeStorage('atmos-weather-provider',preference);
  refresh();
});
translateDocument();

const mode = el('unit-mode');
mode.append(new Option(t('auto'),'auto'),new Option(t('custom'),'custom'));
mode.value = unitSettings.mode;
el('custom-units').hidden = mode.value === 'auto';
for (const [kind, units] of Object.entries(unitOptions)) {
  const input = b('select');
  input.append(...units.map(unit => new Option(unit,unit)));
  input.value = unitSettings.custom[kind];
  input.addEventListener('change', () => {unitSettings.custom[kind] = input.value; changeUnits();});
  const label = b('label',t(kind));
  label.append(input);
  el('custom-units').append(label);
}
mode.addEventListener('change', () => {
  unitSettings.mode = mode.value;
  el('custom-units').hidden = mode.value === 'auto';
  changeUnits();
});
document.addEventListener('atmos:units', () => {if (result) render();});
const clock = (time, date = false) => Number.isFinite(time) ?
  new Intl.DateTimeFormat(locale,{timeZone:result.forecast.zone, ...(date ? {dateStyle:'medium',timeStyle:'short'} :
    {hour:'2-digit',minute:'2-digit'})}).format(time * 1000) : '—';

function facts(container, pairs) {
  container.replaceChildren(...pairs.map(([label, reading]) => {
    const card = b('div');
    card.append(b('dt',label),b('dd',reading));
    return card;
  }));
}
function table(container, rows) {
  const fields = metrics.filter(key => available(rows,key));
  const table = b('table');
  const header = b('tr');
  for (const label of ['time','condition',...fields.map(key => measures[key][0])]) {
    const th = b('th',t(label));
    th.scope = 'col';
    header.append(th);
  }
  table.append(b('thead'));
  table.tHead.append(header);
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    const time = b('th',clock(row.time,true));
    time.scope = 'row';
    tr.append(time);
    for (const reading of [describe(row),...fields.map(key => value(row,key))]) tr.append(b('td',reading));
  }
  container.replaceChildren(table);
}

function chart(container, rows, selected) {
  const options = chartOptions.filter(key => available(rows,key));
  if (!options.length) {container.replaceChildren(b('p',t('noHours'))); return;}
  const select = b('select');
  select.setAttribute('aria-label',t('chart'));
  select.append(...options.map(key => new Option(t(measures[key][0]),key)));
  select.value = options.includes(selected) ? selected : options[0];
  const output = b('output');
  const plot = b('div',undefined,'hour-chart');
  plot.tabIndex = 0;
  plot.setAttribute('aria-label',t('chart'));
  function draw() {
    const key = select.value;
    const values = rows.map(row => row[key]).filter(Number.isFinite);
    const min = key === 'temperature_2m' ? Math.min(...values) : 0;
    const max = Math.max(...values);
    const explain = row => clock(row.time,true) + ' · ' + value(row,key);
    output.textContent = explain(rows[0]);
    plot.replaceChildren(...rows.map((row,index) => {
      const button = b('button');
      button.type = 'button';
      button.tabIndex = index === 0 ? 0 : -1;
      button.setAttribute('aria-label',explain(row));
      const height = Number.isFinite(row[key]) ? 12 + 84 * ((row[key] - min) / (max - min || 1)) : 0;
      const bar = b('span',undefined,'bar');
      bar.style.height = height + '%';
      button.append(bar,b('small',clock(row.time)));
      button.addEventListener('click', () => {output.textContent = explain(row);});
      button.addEventListener('focus', () => {output.textContent = explain(row);});
      return button;
    }));
  }
  plot.addEventListener('keydown',event => {
    const buttons = [...plot.children];
    const current = buttons.indexOf(event.target);
    if (current < 0 || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
      Math.max(0,Math.min(buttons.length - 1,current + (event.key === 'ArrowLeft' ? -1 : 1)));
    buttons[current].tabIndex = -1;
    buttons[next].tabIndex = 0;
    buttons[next].focus();
  });
  select.addEventListener('change',draw);
  draw();
  container.replaceChildren(select,output,plot);
}

function showPlace() {
  const {latitude, longitude, name, street, city, region, country} = place;
  el('place').textContent = name || t('selected');
  for (const link of document.querySelectorAll('[data-language]')) {
    const url = new URL(location.href);
    url.searchParams.set('lang',link.dataset.language);
    url.searchParams.set('lat',latitude);
    url.searchParams.set('lon',longitude);
    link.href = url.href;
  }
  el('place-address').textContent = [...new Set([street, city, region, country].filter(part => part && part !== name))].join(' · ');
  const elevation = result?.forecast.elevation;
  el('place-meta').textContent = [
    Math.abs(latitude).toFixed(4) + '° ' + (latitude < 0 ? 'S' : 'N'),
    Math.abs(longitude).toFixed(4) + '° ' + (longitude < 0 ? 'W' : 'E'),
    Number.isFinite(elevation) ? format(elevation,'m') : null, result?.forecast.zone,
  ].filter(Boolean).join(' · ');
}

function renderDay() {
  const {forecast} = result;
  const item = forecast.days.find(item => item.day === day);
  el('day-title').textContent = dateLabel(item.day) + ' · ' + describe(item);
  const fields = [
    ['temperature',range(item)], ['apparent',range(item,'apparent_temperature')],
    ['dawn',clock(item.sunrise)], ['dusk',clock(item.sunset)], ['daylight',format(item.daylight_duration / 3600,'h')],
    ['sun',format(item.sunshine_duration / 3600,'h')], ['uv',format(item.uv_index_max)],
    ['precipitation',formatMeasure(item.precipitation_sum,'precipitation',locale)],
    ['rain',formatMeasure(item.rain_sum,'precipitation',locale)], ['showers',formatMeasure(item.showers_sum,'precipitation',locale)],
    ['snowfall',format(item.snowfall_sum,'cm')], ['probability',format(item.precipitation_probability_max,'%')],
    ['wind',formatMeasure(item.wind_speed_10m_max,'wind',locale)], ['gusts',formatMeasure(item.wind_gusts_10m_max,'wind',locale)],
    ['direction',format(item.wind_direction_10m_dominant,'°')],
  ];
  facts(el('day-facts'),fields.filter(([,v]) => v !== '—' && v !== '— / —').map(([key,v]) => [t(key),v]));
  const rows = forecast.hours.filter(hour => hour.day === day);
  chart(el('day-chart'),rows);
  table(el('day-hours'),rows);
  for (const button of el('daily-cards').children) button.setAttribute('aria-pressed',String(button.dataset.day === day));
}

function range(item, prefix = 'temperature_2m') {
  return ['min','max'].map(end => formatMeasure(item[prefix + '_' + end],'temperature',locale)).join(' / ');
}
function render() {
  const {forecast, fetched, cached} = result;
  showPlace();
  const current = forecast.current;
  el('current-card').hidden = !current;
  el('current-meta').textContent = current ? t('model') + ' · ' + clock(current.time,true) : t('estimate');
  if (current) {
    const nearest = forecast.hours.reduce((best,hour) => Math.abs(hour.time-current.time) < Math.abs(best.time-current.time) ? hour : best);
    const instant = {...current};
    for (const key of ['visibility','uv_index','dew_point_2m','precipitation_probability']) instant[key] = nearest[key];
    el('temperature').textContent = value(instant,'temperature_2m');
    el('condition').textContent = describe(instant);
    el('today-range').textContent = range(forecast.days[0]);
    facts(el('current-facts'), metrics.filter(key => key !== 'temperature_2m' && Number.isFinite(instant[key]))
      .map(key => [t(measures[key][0]),value(instant,key)]));
  }
  const timestamp = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:forecast.zone}).format(fetched);
  el('place-time').textContent = t('localClock') + ' ' + clock(Date.now()/1000);
  el('local-time').textContent = [providers[forecast.source].name, t('fetched') + ' ' + timestamp, forecast.zone,
    forecast.issued ? t('issued') + ' ' + clock(Date.parse(forecast.issued)/1000,true) : '',
    forecast.source === 'nws' ? t('partial') : ''].filter(Boolean).join(' · ');
  el('forecast-status').textContent = cached ? t('cached') + ' · ' + timestamp :
    preference !== 'auto' && forecast.source !== preference ? t('fallback') : '';
  const hours = forecast.hours.filter(hour => hour.time >= (current?.time ?? -Infinity)).slice(0,48);
  chart(el('overview-chart'),hours);
  table(el('overview-hours'),hours);
  if (!forecast.days.some(item => item.day === day)) day = forecast.days[0].day;
  el('daily-cards').replaceChildren(...forecast.days.map(item => {
    const button = b('button',undefined,'day-card');
    button.type = 'button';
    button.dataset.day = item.day;
    button.append(b('strong',dateLabel(item.day)),b('span',range(item)),b('small',describe(item)));
    button.addEventListener('click', () => {
      day = item.day;
      renderDay();
      el('day-title').focus();
    });
    return button;
  }));
  renderDay();
  el('forecast').hidden = false;
  updateComparison();
}

function updateComparison() {

  const match = compareResult;
  if (!match) return;
  const {hour, second, base, other} = match;
  const readings = [clock(hour.time,true)];
  for (const key of ['temperature_2m','wind_speed_10m','precipitation']) {
    if (!Number.isFinite(hour[key]) || !Number.isFinite(second[key])) continue;
    const label = t(measures[key][0]);
    const gap = Math.abs(hour[key]-second[key]);
    const reading = value({[key]:gap},key);
    const delta = key === 'temperature_2m' && reading.includes('°F') ? format(gap * 1.8,'°F') :
      key === 'temperature_2m' ? format(gap,'°C') : reading;
    readings.push(label + ' · ' + providers[base].name + ' ' + value(hour,key) + ' · ' +
      providers[other].name + ' ' + value(second,key) + ' · ' + t('spread') + ' ' + delta);
  }
  el('compare-result').replaceChildren(...readings.map(text => b('p',text)));
}
el('compare').addEventListener('click', async () => {
  const active = selection.signal, forecast = result.forecast;
  const other = forecast.source === 'nws' || forecast.source === 'ecmwf' ? 'openMeteo' :
    (automaticProviders(place).includes('nws') ? 'nws' : 'ecmwf');
  el('compare').disabled = true;
  el('compare-result').textContent = t('loading');
  try {
    let second = await loadForecast(place,other,active);
    if (second.source === forecast.source && other === 'nws') second = await loadForecast(place,'ecmwf',active);
    if (active.aborted) return;
    if (second.source === forecast.source) throw new Error('No independent data');
    const lookup = new Map(second.hours.map(hour => [hour.time,hour]));
    const hour = forecast.hours.find(hour => hour.time >= Date.now()/1000 && Number.isFinite(hour.temperature_2m) &&
      Number.isFinite(lookup.get(hour.time)?.temperature_2m));
    if (!hour) throw new Error('No aligned hours');
    compareResult = {hour, second:lookup.get(hour.time), base:forecast.source, other:second.source};
    updateComparison();
  } catch {if (!active.aborted) el('compare-result').textContent = t('unavailable');}
  finally {if (!active.aborted) el('compare').disabled = false;}
});

el('load-air').addEventListener('click', async () => {
  if (airResult) return;
  const signal = selection.signal;
  const button = el('load-air');
  button.disabled = true;
  el('air-status').textContent = t('loading');
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  url.search = new URLSearchParams({latitude:place.latitude.toFixed(5),longitude:place.longitude.toFixed(5),
    timezone:'auto',forecast_days:1,current:'european_aqi,us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,dust,aerosol_optical_depth'});
  try {
    const response = await getJSON(url,signal);
    if (signal.aborted) return;
    airResult = response;
    const {current,current_units:units} = airResult;
    if (!current) throw new Error('Invalid AQ response');
    const names = {european_aqi:'EU AQI',us_aqi:'US AQI',pm2_5:'PM2.5',pm10:'PM10',nitrogen_dioxide:'NO₂',
      ozone:'O₃',carbon_monoxide:'CO',dust:language === 'cs' ? 'Prach' : 'Dust',aerosol_optical_depth:'AOD'};
    facts(el('air-facts'),Object.entries(names).filter(([key]) => Number.isFinite(current[key])).map(([key,name]) =>
      [name,format(current[key],units?.[key] === 'dimensionless' ? '' : units?.[key])]));
    el('air-status').textContent = current.time?.replace('T',' ') + ' · ' + airResult.timezone;
  } catch {if (!signal.aborted) {airResult = undefined; el('air-status').textContent = t('unavailable'); button.disabled = false;}}
});

async function refresh() {
  selection?.abort();
  selection = new AbortController();
  const {signal} = selection;
  const key = [place.latitude.toFixed(4),place.longitude.toFixed(4),preference].join('/');
  result = null;
  el('place-time').textContent = '';
  el('current-meta').textContent = '';
  airResult = compareResult = undefined;
  el('compare').disabled = el('load-air').disabled = false;
  for (const id of ['compare-result','air-status','air-facts']) el(id).replaceChildren();
  el('forecast').hidden = true;
  el('forecast-status').textContent = t('loading');
  showPlace();
  const previous = cache.get(key);
  if (previous && Date.now() - previous.fetched < 10 * 60000) {
    result = previous;
    render();
    return;
  }
  try {
    const forecast = await loadForecast({...place, latitude:Number(place.latitude.toFixed(5)),
      longitude:Number(place.longitude.toFixed(5))},preference,signal);
    if (signal.aborted) return;
    result = {forecast,fetched:Date.now()};
    cache.delete(key);
    cache.set(key,result);
    if (cache.size > 6) cache.delete(cache.keys().next().value);
    writeStorage(cacheKey,{key,...result});
    render();
  } catch {
    if (signal.aborted) return;
    const saved = readStorage(cacheKey,null);
    const backup = previous ?? (saved?.key === key ? saved : null);
    if (backup?.forecast?.days?.length) {
      result = {...backup,cached:true};
      render();
    } else {
      el('forecast-status').textContent = t('unavailable');
    }
  }
}

document.addEventListener('atmos:place', event => {
  place = event.detail;
  day = undefined;
  refresh();
});
document.addEventListener('atmos:place-name', event => {place = event.detail; showPlace();});

const compact = matchMedia('(max-width:900px)');
const openForecast = document.querySelector('.open-forecast');
const closeForecast = el('close-forecast');
const detail = el('detail');
function closeSheet(restoreFocus = true) {
  document.documentElement.classList.remove('forecast-sheet-open');
  closeForecast.hidden = true;
  if (restoreFocus) openForecast.focus();
}
openForecast.addEventListener('click', event => {
  if (!compact.matches) return;
  event.preventDefault();
  document.documentElement.classList.add('forecast-sheet-open');
  detail.scrollTop = 0;
  closeForecast.hidden = false;
  closeForecast.focus();
});
closeForecast.addEventListener('click', () => closeSheet());
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !closeForecast.hidden) closeSheet();
});
compact.addEventListener('change', () => closeSheet(false));
