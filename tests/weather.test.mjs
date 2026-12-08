import test from 'node:test';
import assert from 'node:assert/strict';
import {conditionKey,forecastURL,loadForecast,normalizeForecast,parsePlace} from '../website/pocasi/forecast.mjs';
import {convert,systemUnits} from '../website/pocasi/units.mjs';
import {getFavorites,toggleFavorite} from '../website/pocasi/favorites.mjs';
import {productURL,productRows,products,distanceToGrid} from '../website/pocasi/products.mjs';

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
test('product queries use only Open-Meteo and bound archive length and climate years', () => {
  const place = {latitude:50,longitude:14}, now=Date.UTC(2026,11,8);
  for (const id of Object.keys(products)) {
    const url = productURL(id,place,id === 'projections' ? '2040' : '2026-11-25',now);
    assert.ok(url.hostname.endsWith('.open-meteo.com'));
    assert.equal(url.searchParams.get('latitude'),'50.00000');
  }
  assert.equal(productURL('archive',place,'2026-11-25',now).searchParams.get('end_date'),'2026-12-01');
  assert.throws(() => productURL('archive',place,'2026-12-07',now));
  assert.equal(productURL('projections',place,'1950',now).searchParams.get('start_date'),'1950-01-01');
  assert.throws(() => productURL('projections',place,'2200',now));
});

test('product tables preserve zero and drop unavailable columns', () => {
  const {columns,rows} = productRows({hourly:{time:['x'],pm2_5:[0],grass_pollen:[null]},
    hourly_units:{pm2_5:'μg/m³'}},products.air);
  assert.deepEqual(columns,[{field:'pm2_5',unit:'μg/m³'}]);
  assert.deepEqual(rows,[['x',0]]);
  assert.equal(distanceToGrid({latitude:0,longitude:0},{latitude:0,longitude:0}),0);
});

test('ensemble statistics omit the control and missing members', () => {
  const data = {hourly:{time:['x'],temperature_2m:[100],temperature_2m_member01:[2],
    temperature_2m_member02:[4],temperature_2m_member03:[null]},hourly_units:{temperature_2m_member01:'°C'}};
  const {columns,rows} = productRows(data,products.ensemble);
  assert.deepEqual(columns.map(c=>c.stat),['ensembleMin','ensembleMedian','ensembleMax','ensembleCount']);
  assert.deepEqual(rows,[['x',2,3,4,2]]);
});

test('climate summaries calculate monthly average and sum', () => {
  const {rows} = productRows({daily:{time:['2040-01-01','2040-01-02','2040-02-01'],
    temperature_2m_mean:[4,6,9],precipitation_sum:[1,3,0]}},products.projections);
  assert.deepEqual(rows,[['2040-01',5,4],['2040-02',9,0]]);
});
