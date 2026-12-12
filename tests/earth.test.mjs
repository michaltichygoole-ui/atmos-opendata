import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FRAME_BYTES, validateManifest, sample, advance} from '../website/pocasi/grid.mjs';

const data = new URL('../website/pocasi/data/', import.meta.url);

test('published GFS snapshot has valid frame lengths, checksums and geography', () => {
  const manifest = validateManifest(JSON.parse(readFileSync(new URL('manifest.json', data))));
  for (const frame of manifest.frames) {
    const bytes = readFileSync(new URL(frame.file, data));
    assert.equal(bytes.length, FRAME_BYTES);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), frame.sha256);
    const grid = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (const [lat, lon] of [[50,14],[-33,151],[0,-179.9],[80,20]]) {
      const wind = Math.hypot(sample(grid,0,lat,lon),sample(grid,1,lat,lon));
      const temperature = sample(grid,2,lat,lon);
      assert.ok(wind >= 0 && wind < 100);
      assert.ok(temperature > -95 && temperature < 60);
      assert.ok(sample(grid,3,lat,lon) >= 0);
    }
    assert.equal(sample(grid,0,20,-.5),sample(grid,0,20,359.5));
    assert.ok(Number.isNaN(sample(grid,0,91,0)));
  }
});

test('bilinear sampling crosses Greenwich and rejects missing neighbors', () => {
  const view = new DataView(new ArrayBuffer(FRAME_BYTES));
  view.setInt16(2 * 359, 200, true);
  view.setInt16(2 * 360, 400, true);
  view.setInt16(2 * 719, 600, true);
  assert.equal(sample(view, 0, 89.5, -.5), 3);
  view.setInt16(2 * 719, -32768, true);
  assert.ok(Number.isNaN(sample(view, 0, 89.5, -.5)));
});

test('positive U goes east and positive V goes north', () => {
  const [lat,lon] = advance(50,14,10,5,600);
  assert.ok(lat > 50 && lon > 14 && lon - 14 > lat - 50);
  assert.equal(advance(90,14,10,5,600), null);
});

test('manifest rejects arbitrary paths and incompatible forecast timestamps', () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', data)));
  for (const patch of [{file:'../weather.js'}, {valid:manifest.run}, {bytes:FRAME_BYTES + 1}]) {
    const frames = [{...manifest.frames[0], ...patch}, ...manifest.frames.slice(1)];
    assert.throws(() => validateManifest({...manifest,frames}), /Invalid GFS frame/);
  }
});

test('timeline uses the actual interval between available frames', async () => {
  const {timelinePosition}=await import('../website/pocasi/atlas-data.mjs');
  assert.equal(timelinePosition([0,10,30],20),75);
  assert.equal(timelinePosition([0,10,30],-1),0);
  assert.equal(timelinePosition([0,10,30],30),100);
});

test('automatic quality respects constrained devices and HiDPI headroom', async () => {
  const {automaticQuality}=await import('../website/pocasi/atlas-data.mjs');
  assert.equal(automaticQuality({saveData:true,dpr:3,memory:8,cores:8,width:390,height:844}),'eco');
  assert.equal(automaticQuality({dpr:2,memory:8,cores:8,width:390,height:844}),'ultra');
  assert.equal(automaticQuality({dpr:2,cores:8,width:390,height:844}),'balanced');
});
