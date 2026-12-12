const assert = require('node:assert/strict');
const {mkdtempSync, symlinkSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {resolve, join} = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = mkdtempSync(join(tmpdir(),'atmos-pages-'));
symlinkSync(resolve(process.env.ATMOS_SITE_ROOT || 'dist'),join(root,'atmos-opendata'),'dir');
const server = spawn('python3',['-u','-m','http.server','0','--bind','127.0.0.1','--directory',root],
  {stdio:['ignore','pipe','ignore']});
const ready = new Promise((resolve,reject) => {
  server.stdout.on('data', buffer => {
    const port = /port (\d+)/.exec(buffer.toString())?.[1];
    if (port) resolve(Number(port));
  });
  server.once('error',reject);
  server.once('exit',code => reject(new Error('Preview test server exited: ' + code)));
});
const start = Date.UTC(2026,11,8)/1000;
const times = Array.from({length:336},(_,i)=>start+i*3600);
const forecast = {timezone:'UTC',current:{time:start,temperature_2m:5,weather_code:3},
  hourly:{time:times,temperature_2m:times.map(()=>5)},
  daily:{time:times.filter((_,i)=>i%24===0),temperature_2m_max:Array(14).fill(6)}};
const settings = {executablePath:process.env.CHROMIUM_PATH || undefined};

const overlay = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFklEQVR4nGO8ZWP/nwEPYMInOXwUAABp+wJkMpQJXAAAAABJRU5ErkJggg==','base64');
const transparent = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAD0lEQVR4nGNgGAUMDAwMAAEIAAGRKR9tAAAAAElFTkSuQmCC','base64');

const cities = require('../website/pocasi/data/cities.json');
async function interceptObserved(page) {
  const now = new Date(Date.now() - 3*3600000);
  const end = now.toISOString().slice(0,16) + ':00Z';
  const start = new Date(now.getTime() - 12*3600000).toISOString().slice(0,16) + ':00Z';
  await page.route('https://opendata.chmi.cz/**',route=>route.fulfill({body:overlay,contentType:'image/png'}));
  await page.route('https://geo.weather.gc.ca/**',route=>route.request().url().includes('GetCapabilities')
    ? route.fulfill({body:`<WMS><Dimension name="time">${start}/${end}/PT6M</Dimension></WMS>`,contentType:'application/xml'})
    : route.fulfill({body:overlay,contentType:'image/png'}));
  await page.route('https://gibs.earthdata.nasa.gov/**',route=>route.request().url().endsWith('.xml')
    ? route.fulfill({body:`<Domains><Domain>${start}/${end}/PT30M</Domain></Domains>`,contentType:'application/xml'})
    : route.fulfill({body:overlay,contentType:'image/png'}));
}

async function interceptAtlas(page,central=false,stale=false) {
  const now = Date.now() - (stale ? 48*3600000 : 0);
  if (process.env.ATMOS_LIVE_ATLAS === '1') return;
  await page.route('**/api/v2/manifest.json*',route=>route.fulfill({status:404}));
  await page.route('**/data/atlas/**',route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('manifest.json')) return route.fulfill({json:{
      ...(central ? {marine:{model:'Open-Meteo Marine',layers:['sea-temperature','wave-height']},
        vectorFormat:'int16le',numericLayers:['temperature'],cityCells:['world','4-6']} : {}),
      version:'20261208T080000Z',created:new Date().toISOString(),model:'ECMWF IFS 0.25° · Open-Meteo',
      layers:['wind','temperature','rain','cloud','pressure'],cityWeather:true,isobars:true,
      times:Array.from({length:9},(_,i)=>new Date(now - now%10800000 + i*10800000).toISOString()),
      regions:{
        world:{bounds:[-180,-85.05112878,180,85.05112878],width:4,height:3,spacing:90,lons:[-180,90],lats:[90,-90]},
        europe:{bounds:[-9,42,23,60],width:33,height:19,spacing:1,lons:[-9,23],lats:[60,42]},
        czechia:{bounds:[11.5,48.5,19.5,51.5],width:33,height:13,spacing:.25,lons:[11.5,19.5],lats:[51.5,48.5]},
      },
    }});
    if (path.endsWith('-city-4-6.json')) return route.fulfill({json:[[0,'Prague','Praha',50,14,1,[5,14,270,3,18]]]});
    if (path.endsWith('.bin')) {
      const length = path.includes('czechia') ? 33*13 : path.includes('europe') ? 33*19 : 12;
      const isVector = path.includes('-vectors-');
      const body = Buffer.alloc(length*(isVector ? 4 : 2));
      for (let i=0;i<body.length;i+=2) body.writeInt16LE(60,i);
      return route.fulfill({body,contentType:'application/octet-stream'});
    }
    if (path.includes('-cities-')) return route.fulfill({json:cities.map(city=>city[0]==='Prague' ? [5,14,270,3] : null)});
    if (path.endsWith('.png')) return route.fulfill({body:overlay,contentType:'image/png'});
    const length = path.includes('czechia') ? 33*13 : path.includes('europe') ? 33*19 : 12;
    return route.fulfill({json:Array.from({length},()=>[7,1])});
  });
}

async function intercept(page) {
  await page.route('https://tiles.openfreemap.org/**',route=>route.request().url().endsWith('/planet')
    ? route.fulfill({json:{tilejson:'3.0.0',tiles:['https://tiles.openfreemap.org/mock/{z}/{x}/{y}.pbf'],minzoom:0,maxzoom:14,vector_layers:[]}})
    : route.fulfill({body:Buffer.alloc(0),contentType:'application/x-protobuf'}));
  await page.route('https://tile.openstreetmap.org/**', route=>route.fulfill({body:transparent,contentType:'image/png'}));
  await page.route('https://photon.komoot.io/**',route=>route.fulfill({json:{features:[{
    properties:{locality:'Smíchov',district:'Praha 5',city:'Praha',country:'Česko'},
    geometry:{coordinates:[14,50]},
  }]}}));
}
(async()=>{
  const port = await ready;
  const url = `http://127.0.0.1:${port}/atmos-opendata/pocasi/?lat=50&lon=14&lang=cs`;
  const browser = await chromium.launch({...settings,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try {
    for (const width of [390,1440]) {
      const page = await browser.newPage({viewport:{width,height:850},locale:'cs-CZ'});
      const errors = [];
      const obsolete = [];
      page.setDefaultTimeout(14000);
      page.on('pageerror',error=>errors.push(error.message));
      page.on('request',request=>{if (/maps\.dwd\.de|weather\.gov|mesonet\.agron/.test(request.url())) obsolete.push(request.url());});
      await intercept(page);
      await interceptAtlas(page);
      await interceptObserved(page);
      await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      await page.route('https://air-quality-api.open-meteo.com/**',route=>route.fulfill({json:{
        timezone:'UTC',hourly_units:{pm2_5:'μg/m³'},hourly:{time:['2026-12-08T00:00'],pm2_5:[0],grass_pollen:[null]},
      }}));
      await page.route('https://marine-api.open-meteo.com/**',route=>route.fulfill({json:{hourly:{time:['2026-12-08T00:00'],wave_height:[null]}}}));
      await page.route('**/outdoor/v1/manifest.json',route=>route.fulfill({json:{schema_version:1,regions:[]}}));
      const world = page.waitForResponse(response => /-world-wind-\d+\.png\?z=0/.test(response.url()) && response.ok());
      await page.goto(url+'&zoom=6');
      await page.locator('.maplibregl-map').waitFor();
      await world;
      await page.locator('#atlas-status').getByText(/ECMWF IFS/).waitFor();
      const mode=page.getByRole('button',{name:'Outdoor',exact:true});
      await mode.click();
      await page.locator('#outdoor-coverage').getByText(/zatím nejsou připravena/).waitFor();
      const controls=page.locator('#outdoor-controls');
      if (await controls.getAttribute('open')===null) await controls.locator('summary').click();
      const hikes=page.getByRole('checkbox',{name:'Turistické trasy'});
      await hikes.uncheck();
      await page.locator('#outdoor-reset').click();
      assert.equal(await hikes.isChecked(),true);
      await mode.click();
      assert.equal(await page.locator('#outdoor-panel').isVisible(),false);
      if (process.env.ATMOS_LIVE_ATLAS !== '1') {
        // Confirm that the colored raster actually reaches the browser WebGL canvas.
        let rgb;
        for (let i=0;i<8;i++) {
          const png = await page.locator('.maplibregl-canvas').screenshot();
          rgb = await page.evaluate(async base64 => {
            const image = new Image();
            image.src = 'data:image/png;base64,' + base64;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const context = canvas.getContext('2d');
            context.drawImage(image,Math.floor(image.width*.77),Math.floor(image.height*.52),1,1,0,0,1,1);
            return [...context.getImageData(0,0,1,1).data];
          },png.toString('base64'));
          if (rgb[0] > rgb[1]+35) break;
        }
        assert.ok(rgb[0] > rgb[1]+35,'The colored raster must be visible: ' + rgb);
      }
      await page.waitForFunction(()=>document.querySelector('#wind-flow').getContext('2d').getImageData(0,0,400,400).data.some((x,i)=>i%4===3 && x>0));
      const rain = page.waitForResponse(response => /-world-rain-(?:masked-)?\d+\.png/.test(response.url()) && response.ok());
      await page.locator('#atlas-library > summary').click();
      await page.locator('#atlas-layer').selectOption('rain');
      await rain;
      await page.locator('#atlas-legend').getByText(/mm \/ 3 h/).first().waitFor();
      const last = await page.locator('#atlas-step').getAttribute('max');
      await page.locator('#atlas-step').evaluate((node,value)=>{node.value = value; node.dispatchEvent(new Event('change'));},last);
      await page.locator('#atlas-status').getByText(/ECMWF IFS/).waitFor();
      if (process.env.ATMOS_LIVE_ATLAS !== '1') {
        await page.route(/-world-rain-(?:masked-)?3\.png/,route=>route.abort());
        await page.locator('#atlas-step').evaluate(node=>{node.value = '3'; node.dispatchEvent(new Event('change'));});
        await page.locator('#atlas-status').getByText(/Zůstává poslední/).waitFor().catch(async error => {
          throw new Error(await page.locator('#atlas-status').innerText() + ': ' + error.message);
        });
        assert.equal(await page.locator('#atlas-step').inputValue(),last);
        await page.unroute(/-world-rain-(?:masked-)?3\.png/);
      }
      const played = page.waitForResponse(response => /-world-rain-(?:masked-)?0\.png/.test(response.url()) && response.ok());
      await page.locator('#atlas-play').click();
      await played;
      await page.getByRole('button',{name:'Pozastavit'}).click();
      await page.locator('#atlas-layer').selectOption('temperature');
      await page.locator('#atlas-legend').getByText(/°C/).first().waitFor();
      await page.locator('#city-weather button').first().waitFor();
      await page.locator('#atlas-layer').selectOption('radar');
      await page.locator('#atlas-legend').getByText(/ČHMÚ/).waitFor();
      await page.locator('#observation-images img').waitFor();
      await page.locator('#atlas-layer').selectOption('precip-now');
      await page.locator('#atlas-legend').getByText(/NASA/).waitFor();
      await page.locator('#atlas-legend').getByText(/ČHMÚ/).waitFor();
      await page.locator('#atlas-layer').selectOption('temperature');
      await page.locator('#atlas-legend').getByText(/°C/).first().waitFor();
      await page.locator('#atlas-library > summary').click();
      if (process.env.ATMOS_LIVE_ATLAS !== '1') {
        await page.locator('#atlas-composer > summary').click();
        await page.locator('#atlas-preset').selectOption('composerSynoptic');
        await page.locator('#atlas-legend').getByText(/Oblačnost.*4 hPa/).waitFor();
        await page.locator('#atlas-composer > summary').click();
        await page.locator('#atlas-library > summary').click();
        await page.locator('#atlas-search').fill('teplota');
        await page.locator('#atlas-search-results').getByRole('button',{name:'Teplota',exact:true}).click();
        await page.locator('#atlas-legend').getByText(/°C/).first().waitFor();
      }
      await page.locator('.open-forecast').click();
      await page.locator('#condition').getByText(/Zataženo/).waitFor();
      await page.locator('#place').getByText('Praha 5 · Smíchov').waitFor();
      assert.equal(await page.locator('.day-card').count(),14);
      assert.equal(await page.locator('#overview-chart .bar').count(),48);
      await page.locator('.day-card').last().click();
      assert.equal(await page.locator('#day-hours tbody tr').count(),24);
      await page.locator('.settings summary').click();
      await page.locator('#unit-mode').selectOption('custom');
      await page.locator('#custom-units select').first().selectOption('°F');
      assert.match(await page.locator('#temperature').innerText(),/°F/);
      await page.locator('.settings summary').click();
      await page.locator('#atlas-legend').getByText(/°F/).first().waitFor();
      await page.locator('#close-forecast').click();
      await page.getByRole('button',{name:'Uložit místo'}).click();
      await page.getByRole('button',{name:'Odebrat místo'}).waitFor();
      await page.locator('.open-forecast').click();
      const air = page.locator('.product').filter({has:page.getByText('Kvalita ovzduší a pyl',{exact:true})});
      await air.locator('summary').click();
      await air.getByRole('button',{name:'Načíst data'}).click();
      await air.getByText('0 μg/m³',{exact:true}).waitFor();
      assert.equal(await air.getByText('Pyl trav',{exact:true}).count(),0);
      const marine = page.locator('.product').filter({has:page.getByText('Vlny, proudy a teplota moře',{exact:true})});
      await marine.locator('summary').click();
      await marine.getByRole('button',{name:'Načíst data'}).click();
      await marine.getByText(/hodnoty k dispozici/).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
      await page.evaluate(()=>navigator.serviceWorker.ready);
      await page.reload();
      await page.locator('.open-forecast').click();
      await page.locator('#forecast').waitFor();
      await page.unroute('https://api.open-meteo.com/**');
      await page.route('https://api.open-meteo.com/**',route=>route.abort());
      await page.context().setOffline(true);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('.open-forecast').click();
      await page.locator('#forecast-status').getByText(/Uložená předpověď/).waitFor();
      assert.deepEqual(errors,[]);
      assert.deepEqual(obsolete,[]);
      await page.close();
      console.log(width+'px: weather rasters, timeline, animated wind, 14 days, units, favorites, product success and no data, forecast offline');
    }
    if (process.env.ATMOS_LIVE_ATLAS !== '1') {
      const page = await browser.newPage({viewport:{width:1366,height:850},locale:'cs-CZ'});
      await intercept(page);
      await interceptAtlas(page,true);
      await page.route('**/api/v2/manifest.json',route=>route.fulfill({json:{
        schemaVersion:2,generation:'20261208T080000Z',atlas:'../../pocasi/data/atlas/manifest.json',
      }}));
      await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      await page.goto(url+'&zoom=6&layer=temperature');
      await page.locator('#city-weather button').getByText(/Praha/).waitFor();
      assert.match(await page.locator('#city-weather button').getAttribute('title'),/náraz.*18/);
      await page.locator('.open-forecast').click();
      await page.locator('#atlas-map-sample').getByText(/Hodnota v buňce mapy.*6/).waitFor();
      await page.locator('#close-forecast').click();
      await page.locator('#atlas-library > summary').click();
      await page.locator('#atlas-layer').selectOption('wave-height');
      await page.locator('#atlas-status').getByText(/Open-Meteo Marine/).waitFor();
      await page.locator('#city-weather button').first().waitFor({state:'detached'});
      await page.close();
      console.log('Central catalogue, binary point values, regional cities and marine map passed');
      const next = await browser.newPage({viewport:{width:1366,height:850},locale:'cs-CZ',
        serviceWorkers:'block',colorScheme:'dark'});
      const errors = [];
      next.on('pageerror',error=>errors.push(String(error)));
      await intercept(next);
      await interceptAtlas(next,true);
      await next.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      let releaseRegion;
      const waitForRegion = new Promise(resolve=>{releaseRegion=resolve;});
      await next.route(/-europe-temperature-\d+\.png$/,async route=>{
        await waitForRegion;
        await route.fulfill({body:overlay,contentType:'image/png'}).catch(()=>{});
      });
      try {
        await next.goto(url+'&zoom=6&layer=temperature');
        await next.locator('#atlas-status').getByText(/Globální náhled/).waitFor();
        const time=await next.locator('#atlas-valid').textContent();
        await next.locator('#theme').click();
        assert.equal(await next.locator('html').getAttribute('data-theme'),'light');
        assert.equal(await next.locator('#atlas-layer').inputValue(),'temperature');
        assert.equal(await next.locator('#atlas-valid').textContent(),time);
        releaseRegion();
        await next.waitForFunction(()=>!document.getElementById('atlas-status').textContent.includes('Globální náhled'));
        await next.mouse.click(680,390);
        await next.locator('#weather-probe').waitFor();
        await next.locator('#probe-grid').getByText(/Hodnota v buňce mapy/).waitFor();
        await next.locator('#probe-point').getByText(/Bodová předpověď/).waitFor();
        await next.locator('#probe-close').click();
        assert.equal(await next.locator('#weather-probe').isVisible(),false);
        assert.deepEqual(errors,[]);
      } finally {releaseRegion();await next.close();}
      console.log('Progressive global preview, preserved same-frame theme and weather probe passed');
      const expired = await browser.newPage({viewport:{width:1366,height:850},locale:'cs-CZ',serviceWorkers:'block'});
      await intercept(expired);
      await interceptAtlas(expired,false,true);
      await expired.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      await expired.goto(url+'&layer=temperature');
      await expired.locator('#atlas-status').getByText(/Zastaralá data/).waitFor();
      await expired.locator('#atlas-now').click();
      await expired.locator('#atlas-status').getByText(/Aktuální mapová vrstva zatím není dostupná/).waitFor();
      assert.equal(await expired.locator('#atlas-valid').textContent(),'');
      await expired.locator('#atlas-step').evaluate(node=>{
        node.value='1';
        node.dispatchEvent(new Event('change'));
      });
      await expired.locator('#atlas-status').getByText(/Zastaralá data/).waitFor();
      await expired.close();
      console.log('Expired Now selection clears the raster and leaves historical frames browseable');
    }
    if (process.env.ATMOS_OUTDOOR_REAL === '1') {
      const context=await browser.newContext({viewport:{width:390,height:850},locale:'cs-CZ'});
      const page=await context.newPage();
      await intercept(page);
      await interceptAtlas(page,true);
      await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      const realTile=page.waitForResponse(response=>response.ok() && response.url().includes('/data/czech-republic/') &&
        response.url().endsWith('.pbf.gz'));
      await page.goto(`http://127.0.0.1:${port}/atmos-opendata/pocasi/?mode=outdoor&lang=cs&lat=50.530489&lon=15.1610305&zoom=13&layer=temperature`);
      await realTile;
      await page.waitForFunction(()=>navigator.serviceWorker.ready);
      await page.locator('#outdoor-coverage').getByText(/Czech/).waitFor();
      const canvas=page.locator('.maplibregl-canvas');
      await canvas.focus();
      const drawer=page.locator('#outdoor-detail');
      for (let attempt=0;attempt<6 && !await drawer.isVisible();attempt++) {
        await canvas.press('Enter');
        await page.waitForTimeout(200);
      }
      await drawer.waitFor();
      assert.match(await drawer.locator('a[href*="openstreetmap"]').getAttribute('href'),/\/relation\/\d+$/);
      await page.locator('#outdoor-close').click();
      assert.equal(await drawer.isVisible(),false);
      await page.reload();
      await page.waitForFunction(()=>navigator.serviceWorker.controller);
      await page.locator('#outdoor-coverage').getByText(/Czech/).waitFor();
      await context.setOffline(true);
      await page.reload();
      await page.locator('#outdoor-coverage').getByText(/Uložená data/).waitFor();
      await context.close();
      console.log('Outdoor real MVT, keyboard selection and visited-area offline cache passed');
    }
  } finally {await browser.close();}
  const fallback = await chromium.launch({...settings,args:['--no-sandbox','--disable-webgl']});
  try {
    const page = await fallback.newPage();
    await intercept(page);
    await interceptAtlas(page);
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(url);
    await page.locator('.leaflet-container').waitFor();
    await page.locator('img.leaflet-image-layer').first().waitFor();
    await page.locator('.open-forecast').click();
    await page.locator('#forecast-status').getByText(/nepodařilo načíst/).waitFor();
    console.log('Leaflet fallback and forecast outage passed');
  } finally {await fallback.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{server.kill();rmSync(root,{recursive:true,force:true});});
