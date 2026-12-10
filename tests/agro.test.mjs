import test from 'node:test';
import assert from 'node:assert/strict';
import {currentFrame,generationState} from '../website/pocasi/freshness.mjs';
import {coordinates,gdd,readPlaces,thi,total,waterBalance,waterVolume,windows} from '../website/agro/engine.mjs';

test('10 December incident keeps the 9 December 22:00 CET frame historical',()=>{
  const now=Date.parse('2026-12-10T09:00:00+01:00');
  const times=['2026-12-09T18:00:00+01:00','2026-12-09T22:00:00+01:00'];
  assert.equal(currentFrame(times,'forecast',now),-1);
  assert.equal(generationState({times,created:times[0]},now),'stale');
  assert.equal(currentFrame(['2026-12-10T08:30:00+01:00','2026-12-10T09:15:00+01:00'],'forecast',now),1);
  assert.equal(currentFrame([now-40*60000,now-10*60000,now+60000],'radar',now),1);
  assert.equal(currentFrame([now-40*60000],'radar',now),-1);
});

test('agro indices distinguish missing data and legitimate zero',()=>{
  assert.equal(gdd(4,22,10),3);
  assert.equal(gdd(4,22,10,16),0);
  assert.equal(gdd(20,15,10),null);
  assert.equal(gdd(2,null,10),null);
  assert.equal(waterBalance(0,5),-5);
  assert.equal(waterVolume(-5,2),-100);
  assert.equal(waterBalance(null,5),null);
  assert.equal(total([0,null]),null);
  assert.equal(thi(30,60),79.84);
  assert.equal(thi(30,101),null);
  assert.deepEqual(coordinates(-33.4,-70.6),{latitude:-33.4,longitude:-70.6});
  assert.throws(()=>readPlaces([{name:'Pole',latitude:91,longitude:14}]));
});

test('working windows use elapsed UTC hours through DST and split on gaps and missing values',()=>{
  const start=Date.parse('2026-10-25T00:00:00Z')/1000;
  const time=[0,1,2,4,5,6].map(hour=>start+hour*3600);
  const series={time,temperature_2m:[15,15,15,15,null,15],wind_speed_10m:[4,4,4,4,4,4],
    wind_gusts_10m:[8,8,8,8,8,8],precipitation:[0,0,0,0,0,0],is_day:[0,1,1,1,1,1]};
  const limits={minTemperature:10,maxWind:10,maxGust:20,maxRain:0,minHours:2,after:start};
  assert.deepEqual(windows(series,limits),[[start,start+3*3600]]);
  assert.deepEqual(windows(series,{...limits,daylight:true}),[[start+3600,start+3*3600]]);
  assert.deepEqual(windows(series,{...limits,maxWind:3}),[]);
});

test('GeoJSON imports closed polygons across the antimeridian without retaining private metadata',async()=>{
  const {plots}=await import('../website/agro/plots.mjs');
  const ring=[[179.99,-10],[-179.99,-10],[-179.99,-10.01],[179.99,-10.01],[179.99,-10]];
  const feature={type:'Feature',properties:{name:'Pastvina',privateNote:'discard'},
    geometry:{type:'Polygon',coordinates:[ring]}};
  const [plot]=plots({type:'FeatureCollection',features:[feature]});
  assert.ok(plot.properties.area>200 && plot.properties.area<300);
  assert.deepEqual(Object.keys(plot.properties),['name','area']);
  assert.throws(()=>plots({type:'FeatureCollection',features:[{...feature,geometry:{type:'Polygon',coordinates:[ring.slice(0,4)]}}]}));
});
