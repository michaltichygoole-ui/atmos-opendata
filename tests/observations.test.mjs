import test from 'node:test';
import assert from 'node:assert/strict';
import {expandTimes,chmiURL,canadaTile,xyzMercatorBBox,intersects,coverage} from '../website/pocasi/observations.mjs';
test('observational time domains preserve spacing, limits and distinct actual timestamps',()=>{
  const values = expandTimes('2026-12-08T10:00:00Z/2026-12-08T11:00:00Z/PT6M',3);
  assert.deepEqual(values.map(time=>new Date(time).toISOString()),[
    '2026-12-08T10:48:00.000Z','2026-12-08T10:54:00.000Z','2026-12-08T11:00:00.000Z',
  ]);
  assert.match(chmiURL(Date.parse('2026-12-08T11:10:00Z')),/20261208\.1110\.0\.png$/);
  assert.equal(new URL(canadaTile(values[0])).searchParams.get('time'),'2026-12-08T10:48:00Z');
  assert.match(new URL(canadaTile(values[0])).searchParams.get('srs'),/3857/);
  assert.deepEqual(xyzMercatorBBox(0,0,1).split(',').map(Number),[-20037508.342789244,0,0,20037508.342789244]);
  assert.ok(intersects([13,49,15,51],coverage.chmi));
  assert.equal(intersects([-27,8,-20,17],coverage.canada),false);
});

test('optical satellite dates expand as UTC days and respect the frame cap',()=>{
  const domain='2026-12-03/2026-12-08/P1D';
  assert.deepEqual(expandTimes(domain,2).map(time=>new Date(time).toISOString().slice(0,10)),[
    '2026-12-07','2026-12-08',
  ]);
});
