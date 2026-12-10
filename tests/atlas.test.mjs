import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAtlas,firstFrame,areasAtZoom,binaryGrid,nearestValue,regionalTiles,windAt} from '../website/pocasi/atlas-data.mjs';

const world = {bounds:[-180,-85,180,85],spacing:90,width:4,height:2,lats:[45,-45],lons:[-180,90]};
const europe = {bounds:[0,40,1,41],spacing:1,width:2,height:2,lats:[41,40],lons:[0,1]};

test('forecast atlas rejects unknown layer paths and missing or out-of-order frames',() => {
  const snapshot = {version:'20261208T103000Z',created:'2026-12-08T10:30:00Z',layers:['wind'],
    regions:{world,europe,czechia:europe},times:Array.from({length:9},(_,i) => new Date(Date.UTC(2026,11,8,11+i*3)).toISOString())};
  assert.equal(validateAtlas(snapshot,{wind:{}}),snapshot);
  assert.throws(() => validateAtlas({...snapshot,layers:['../wind']},{wind:{}}));
  assert.throws(() => validateAtlas({...snapshot,times:snapshot.times.toReversed()},{wind:{}}));
  assert.equal(firstFrame(snapshot.times,Date.UTC(2026,11,8,15)),2);
  assert.equal(firstFrame(snapshot.times,Date.UTC(2026,11,10)),8);
  assert.deepEqual(areasAtZoom(3),['world']);
  assert.deepEqual(areasAtZoom(5),['world','europe']);
  assert.deepEqual(areasAtZoom(6),['world','europe','czechia']);
  assert.deepEqual(areasAtZoom(6,[100,50,101,51],snapshot.regions),['world']);
});

test('wind vectors interpolate across the dateline and preserve missing regions',() => {
  const uv = [[0,0],[1,1],[2,2],[4,4],[0,0],[1,1],[2,2],[4,4]];
  assert.deepEqual(windAt(world,uv,0,135,true),[2,2]);
  assert.deepEqual(windAt(world,uv,0,-225,true),[2,2]);
  assert.equal(windAt(europe,uv,80,40,false),null);
  assert.equal(windAt(europe,[null,[0,0],[0,0],[0,0]],40.5,.5,false),null);
});

test('regional chunks include only visible quadrants with a Web Mercator split',()=>{
  const northWest = regionalTiles([10,40,20,60],[11,56,12,59]);
  assert.deepEqual(northWest.map(tile=>tile.index),[0]);
  assert.ok(northWest[0].bounds[1]>50);
  assert.equal(regionalTiles([10,40,20,60],[9,39,21,61]).length,4);
});

test('little-endian grids preserve negative values, antimeridian and missing cells',()=>{
  const buffer = new ArrayBuffer(16);
  const bytes = new DataView(buffer);
  [10,20,-90,-32768,10,20,-90,-32768].forEach((value,i)=>bytes.setInt16(i*2,value,true));
  const values = binaryGrid(buffer,8);
  assert.throws(()=>binaryGrid(buffer,4));
  assert.equal(nearestValue(world,values,45,0,true),-9);
  assert.equal(nearestValue(world,values,45,179,true),1);
  assert.equal(nearestValue(world,values,45,90,true),null);
  assert.deepEqual(windAt(europe,values,40.5,.5,false),null);
  const uniform = Int16Array.from([20,-10,20,-10,20,-10,20,-10]);
  assert.deepEqual(windAt(europe,uniform,40.5,.5,false),[2,-1]);
});

test('versioned adaptive timelines permit irregular steps and reject duplicates and gaps',()=>{
  const times=[0,3,6,12,18,24].map(offset=>new Date(Date.UTC(2026,11,10,0)+offset*3600000).toISOString());
  const atlas={version:'20261210T093000Z',created:times[0],timelineVersion:2,layers:['wind'],
    regions:{world,europe,czechia:europe},times};
  assert.equal(validateAtlas(atlas,{wind:{}}),atlas);
  assert.throws(()=>validateAtlas({...atlas,timelineVersion:1},{wind:{}}));
  assert.throws(()=>validateAtlas({...atlas,times:[times[0],times[0]]},{wind:{}}));
  assert.throws(()=>validateAtlas({...atlas,times:[times[0],times[3]]},{wind:{}}));
});
