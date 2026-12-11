import {test} from 'node:test';
import assert from 'node:assert/strict';
import {relevant,routePoints} from '../website/pocasi/outdoor.mjs';
import {conditionLevel} from '../website/pocasi/outdoor-weather.mjs';

test('route sampling excludes gaps and honours member direction',()=>{
  const points=routePoints({segments:[
    {role:'',parts:[[[14,50],[14.01,50]]]},
    {role:'backward',parts:[[[15,50],[15.01,50]]]},
  ]});
  assert.equal(points.length,2);
  assert.ok(Math.abs(points[0].lon-14)<1e-8);
  assert.ok(Math.abs(points[1].lon-15)<1e-8);
  assert.ok(points[1].km<2);
});

test('coverage handles the wrapped map, and mountain levels use measured fields only',()=>{
  const bounds={getSouth:()=>-50,getNorth:()=>-25,getWest:()=>-185,getEast:()=>-155};
  assert.equal(relevant(bounds,[165,-48,179,-34]),true);
  assert.equal(relevant(bounds,[13,48,18,51]),false);
  assert.deepEqual(conditionLevel({gusts:{max:65}},true),[['gusts',65,2]]);
  assert.deepEqual(conditionLevel({gusts:{max:65}},false),[['gusts',65,1]]);
  assert.deepEqual(conditionLevel({},false),[]);
});
