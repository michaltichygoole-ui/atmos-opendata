export const currentFields = 'temperature_2m apparent_temperature weather_code precipitation rain showers snowfall relative_humidity_2m pressure_msl surface_pressure cloud_cover wind_speed_10m wind_direction_10m wind_gusts_10m'.split(' ');
export const hourlyFields = 'temperature_2m apparent_temperature relative_humidity_2m dew_point_2m precipitation_probability precipitation rain showers snowfall snow_depth weather_code pressure_msl surface_pressure cloud_cover cloud_cover_low cloud_cover_mid cloud_cover_high visibility wind_speed_10m wind_direction_10m wind_gusts_10m uv_index cape freezing_level_height sunshine_duration'.split(' ');
export const dailyFields = 'weather_code temperature_2m_max temperature_2m_min apparent_temperature_max apparent_temperature_min sunrise sunset daylight_duration sunshine_duration uv_index_max precipitation_sum rain_sum showers_sum snowfall_sum precipitation_probability_max wind_speed_10m_max wind_gusts_10m_max wind_direction_10m_dominant'.split(' ');

export const providers = {
  openMeteo:{name:'Open-Meteo', url:'https://api.open-meteo.com/v1/forecast', days:14, coverage:'global'},
  ecmwf:{name:'ECMWF IFS · Open-Meteo', model:'ecmwf_ifs025', days:14, coverage:'global'},
  icon:{name:'DWD ICON · Open-Meteo', model:'icon_global', days:7, coverage:'global'},
  nws:{name:'NOAA / NWS', url:'https://api.weather.gov/points/', days:7, coverage:'US'},
};
export function forecastURL(latitude, longitude, model) {
  const url = new URL(providers.openMeteo.url);
  url.search = new URLSearchParams({latitude, longitude, timezone:'auto', timeformat:'unixtime',
    forecast_days:providers.openMeteo.days, current:currentFields.join(','), hourly:hourlyFields.join(','),
    daily:dailyFields.join(','), ...(model && {models:model})});
  return url;
}

export async function getJSON(url, signal) {
  const request = new AbortController();
  const cancel = () => request.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, {once:true});
  const timer = setTimeout(cancel, 10000);
  try {
    const response = await fetch(url, {signal:request.signal});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

function series(data, field) {
  const values = data?.[field];
  return Array.isArray(values) ? values : [];
}
export function normalizeForecast(data) {
  const zone = data.timezone;
  new Intl.DateTimeFormat('en', {timeZone:zone});
  const {current, hourly, daily} = data;
  if (!zone || !Number.isFinite(current?.time) || !Number.isFinite(current.temperature_2m) ||
      !series(hourly,'time').length || !series(daily,'time').length) throw new Error('Invalid forecast');
  // Open-Meteo represents daily UNIX dates relative to local midnight. Use the
  // supplied offset for date labels, and the IANA zone for hourly instants.
  const dayKey = new Intl.DateTimeFormat('sv-SE', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit'});
  const hours = series(hourly,'time').map((time, index) => ({time, day:dayKey.format(time * 1000),
    ...Object.fromEntries(hourlyFields.map(key => [key, series(hourly,key)[index]]))}));
  const days = series(daily,'time').map((time, index) => ({
    time, day:new Date((time + (data.utc_offset_seconds ?? 0)) * 1000).toISOString().slice(0,10),
    ...Object.fromEntries(dailyFields.map(key => [key, series(daily,key)[index]])),
  })).filter(item => Number.isFinite(item.temperature_2m_min) || Number.isFinite(item.temperature_2m_max));
  if (!days.length || !hours.some(hour => Number.isFinite(hour.temperature_2m))) throw new Error('Empty forecast');
  return {current, hours, days, zone, elevation:data.elevation, source:'openMeteo'};
}
export function automaticProviders({latitude, longitude, countryCode}) {
  const us = countryCode?.toLowerCase() === 'us' ||
    (latitude >= 24 && latitude <= 50 && longitude >= -125 && longitude <= -66) ||
    (latitude >= 18 && latitude <= 23 && longitude >= -161 && longitude <= -154) ||
    (latitude >= 51 && latitude <= 72 && longitude >= -180 && longitude <= -129);
  return us ? ['openMeteo','nws'] : ['openMeteo'];
}
export async function loadForecast(place, preference, signal, request = getJSON) {
  const order = automaticProviders(place);
  if (preference !== 'auto' && Object.hasOwn(providers, preference)) {
    order.splice(0, order.length, preference, ...order.filter(id => id !== preference));
  }
  for (const id of order) {
    try {
      if (id === 'nws') return await loadNws(place, signal, request);
      const forecast = normalizeForecast(await request(forecastURL(place.latitude, place.longitude,providers[id].model),signal));
      return {...forecast,source:id};
    } catch (error) {
      if (signal?.aborted || id === order.at(-1)) throw error;
    }
  }
}

async function loadNws(place, signal, request) {
  const root = providers.nws.url + place.latitude.toFixed(4) + ',' + place.longitude.toFixed(4);
  const {properties} = await request(root, signal);
  const endpoint = new URL(properties.forecastHourly);
  if (endpoint.origin !== 'https://api.weather.gov') throw new Error('Invalid NWS endpoint');
  const data = (await request(endpoint, signal)).properties;
  const zone = properties.timeZone;
  if (!zone) throw new Error('Missing NWS timezone');
  const dayKey = new Intl.DateTimeFormat('sv-SE', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit'});
  const bearings = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
  const hours = data.periods.map(p => {
    const time = Date.parse(p.startTime) / 1000;
    const bearing = bearings.indexOf(p.windDirection);
    const speed = /^(\d+) mph$/.exec(p.windSpeed);
    return {time, day:dayKey.format(time * 1000), description:p.shortForecast,
      temperature_2m:Number.isFinite(p.temperature) ? (p.temperatureUnit === 'F' ? (p.temperature - 32) * 5 / 9 : p.temperature) : undefined,
      wind_speed_10m:speed ? Number(speed[1]) * 1.609344 : undefined,
      wind_direction_10m:bearing < 0 ? undefined : bearing * 22.5,
      relative_humidity_2m:p.relativeHumidity?.value, dew_point_2m:p.dewpoint?.value,
      precipitation_probability:p.probabilityOfPrecipitation?.value};
  });
  const grouped = new Map();
  for (const hour of hours) {
    if (!grouped.has(hour.day)) grouped.set(hour.day,[]);
    grouped.get(hour.day).push(hour);
  }
  const days = [...grouped].map(([day, entries]) => {
    const temperatures = entries.map(h => h.temperature_2m).filter(Number.isFinite);
    return {day, description:entries[Math.floor(entries.length / 2)].description,
      temperature_2m_min:temperatures.length ? Math.min(...temperatures) : undefined,
      temperature_2m_max:temperatures.length ? Math.max(...temperatures) : undefined};
  });
  if (!hours.length || !Number.isFinite(hours[0].temperature_2m)) throw new Error('Invalid NWS forecast');
  return {hours, days, zone, elevation:data.elevation?.value, source:'nws', issued:data.updateTime};
}

export const conditionKey = code => ({
  0:'clear', 1:'mostlyClear', 2:'partlyCloudy', 3:'overcast', 45:'fog', 48:'fog',
  51:'drizzle', 53:'drizzle', 55:'drizzle', 56:'freezingDrizzle', 57:'freezingDrizzle',
  61:'rain', 63:'rain', 65:'rain', 66:'freezingRain', 67:'freezingRain', 71:'snow', 73:'snow',
  75:'snow', 77:'snow', 80:'showers', 81:'showers', 82:'showers', 85:'snow', 86:'snow',
  95:'thunder', 96:'hail', 99:'hail',
})[code];

export function parsePlace(feature) {
  const p = feature?.properties;
  const [longitude, latitude] = feature?.geometry?.coordinates ?? [];
  if (!p || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const street = [p.street, p.housenumber].filter(Boolean).join(' ');
  return {latitude, longitude, name:[...new Set([p.district, p.locality ?? p.suburb].filter(Boolean))].join(' · ') ||
    p.name || p.city || p.county || p.state || p.country, street, city:p.city, region:p.state, country:p.country,
    countryCode:p.countrycode};
}
