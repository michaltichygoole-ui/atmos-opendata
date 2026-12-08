import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticProviders,conditionKey,forecastURL,loadForecast,normalizeForecast,parsePlace} from '../website/pocasi/forecast.mjs';
import {convert,systemUnits} from '../website/pocasi/units.mjs';
import {getFavorites,toggleFavorite} from '../website/pocasi/favorites.mjs';
import {dwdTimes,mercatorTileURL,radarTimes,wmsURL,wmtsURL} from '../website/pocasi/layers.mjs';

export function sampleForecast() {
  const start = Date.UTC(2026,11,8)/1000;
  const times = Array.from({length:336},(_,i) => start+i*3600);
  return {timezone:'UTC',elevation:200,current:{time:start,temperature_2m:5,weather_code:3},
    hourly:{time:times,temperature_2m:times.map(()=>5),precipitation_probability:times.map(()=>0)},
    daily:{time:times.filter((_,i)=>i%24===0),temperature_2m_max:Array(14).fill(6),temperature_2m_min:Array(14).fill(2)}};
}

test('regional units and exact conversions', () => {
  assert.equal(systemUnits('en-US').temperature,'°F');
  assert.equal(systemUnits('en-GB').wind,'mph');
  assert.equal(systemUnits('ru-RU').pressure,'mmHg');
  assert.equal(systemUnits('en-CA').pressure,'kPa');
  assert.equal(convert(-40,'temperature','°F'),-40);
  assert.equal(convert(3.6,'wind','m/s'),1);
  assert.ok(Math.abs(convert(25.4,'precipitation','in') - 1) < 1e-12);
});
test('WMO codes distinguish freezing rain, showers and hail', () => {
  assert.equal(conditionKey(66),'freezingRain');
  assert.equal(conditionKey(82),'showers');
  assert.equal(conditionKey(96),'hail');
  assert.equal(conditionKey(54),undefined);
});
test('global request and response provide 14 local days and 336 hourly timestamps', () => {
  const url = forecastURL(50,14);
  assert.equal(url.searchParams.get('forecast_days'),'14');
  assert.equal(url.searchParams.get('timezone'),'auto');
  assert.match(url.searchParams.get('hourly'),/visibility/);
  const input = sampleForecast();
  input.daily.temperature_2m_max[13] = null;
  const parsed = normalizeForecast(input);
  assert.equal(parsed.days.length,14);
  assert.equal(parsed.hours.length,336);
  assert.equal(parsed.days[13].temperature_2m_max,null);
  assert.equal(parsed.hours[0].precipitation_probability,0);
  assert.equal(parsed.hours[0].day,parsed.days[0].day);
  assert.throws(() => normalizeForecast({timezone:'UTC'}));
});
test('automatic provider order and fallback when an explicit model fails', async () => {
  assert.deepEqual(automaticProviders({latitude:50,longitude:14}),['openMeteo']);
  assert.deepEqual(automaticProviders({latitude:40.7,longitude:-74}),['openMeteo','nws']);
  const calls = [];
  const result = await loadForecast({latitude:50,longitude:14},'icon',undefined,async url => {
    const model = url.searchParams.get('models');
    calls.push(model);
    if (model) throw new Error('Outage');
    return sampleForecast();
  });
  assert.equal(result.source,'openMeteo');
  assert.deepEqual(calls,['icon_global',null]);
});
test('automatic NWS fallback separates forecast from current conditions', async () => {
  const place = {latitude:40.7,longitude:-74};
  const result = await loadForecast(place,'auto',undefined,async url => {
    if (String(url).includes('open-meteo')) throw new Error('Outage');
    if (String(url).includes('points')) return {properties:{timeZone:'America/New_York',forecastHourly:'https://api.weather.gov/test'}};
    return {properties:{periods:[{startTime:'2026-12-08T09:00:00-05:00',temperature:50,temperatureUnit:'F',
      shortForecast:'Cloudy',windSpeed:'10 mph',windDirection:'NE'}]}};
  });
  assert.equal(result.source,'nws');
  assert.equal(result.hours[0].temperature_2m,10);
  assert.equal(result.hours[0].wind_direction_10m,45);
  assert.equal(result.current,undefined);
});
test('reverse geocoding preserves district, neighborhood, country and coordinates', () => {
  assert.deepEqual(parsePlace({geometry:{coordinates:[14.4,50.07]},properties:{district:'Praha 5',
    locality:'Smíchov',city:'Praha',country:'Česko',countrycode:'CZ'}}),
  {latitude:50.07,longitude:14.4,name:'Praha 5 · Smíchov',city:'Praha',country:'Česko',countryCode:'CZ',street:'',region:undefined});
  assert.equal(parsePlace({}),null);
});
test('favorites round-trip, remove and handle corrupt storage', () => {
  const store = new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
  try {
    const place = {latitude:50,longitude:14,name:'Praha',country:'Česko'};
    assert.equal(toggleFavorite(place),true);
    assert.deepEqual(getFavorites(),[place]);
    toggleFavorite(place);
    assert.deepEqual(getFavorites(),[]);
    store.set('atmos-earth-favorites','<invalid>');
    assert.deepEqual(getFavorites(),[]);
  } finally {delete globalThis.localStorage;}
});
test('EPSG:3857 WMS and WMTS use provider timestamps and correct XYZ order', () => {
  const time = '2026-12-08T02:30:00Z';
  const wms = wmsURL(time);
  assert.equal(new URL(wms).searchParams.get('srs'),'EPSG:3857');
  assert.equal(new URL(wms).searchParams.get('time'),time);
  const bbox = new URL(mercatorTileURL(wms,0,0,1)).searchParams.get('bbox').split(',').map(Number);
  assert.deepEqual(bbox,[-20037508.342789244,0,0,20037508.342789244]);
  assert.equal(wmtsURL({template:'https://example.test/{Time}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}',
    matrix:'GoogleMapsCompatible_Level6'},time),'https://example.test/'+time+'/GoogleMapsCompatible_Level6/{z}/{y}/{x}');
  assert.equal(radarTimes(Date.parse('2026-12-08T02:52Z')).at(-1),time);
});

test('DWD overlays use advertised frame intervals and clip the future of observation products', () => {
  const interval = ['2026-12-08T06:00:00Z','2026-12-08T12:00:00Z','PT5M'];
  const now = Date.parse('2026-12-08T08:12:00Z');
  const times = dwdTimes(interval,now,'radar');
  assert.equal(times.at(-1),'2026-12-08T08:10:00Z');
  assert.equal(times.length,25);
  assert.deepEqual(dwdTimes([...interval.slice(0,2),'PT0M'],now,'radar'),[]);
  const daily = ['2026-12-08T00:00:00Z','2026-12-11T00:00:00Z','P1D'];
  assert.equal(dwdTimes(daily,now,'forecast')[0],daily[0]);
  assert.equal(new URL(wmsURL(daily[0],'dwd:sample','https://example.test',{dim_ensemble_product:'Percentiles:50%'}))
    .searchParams.get('dim_ensemble_product'),'Percentiles:50%');
});
