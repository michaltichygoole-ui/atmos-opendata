const assert = require('node:assert/strict');
const {mkdtempSync, symlinkSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {resolve, join} = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const root = mkdtempSync(join(tmpdir(),'atmos-pages-'));
symlinkSync(resolve('dist'),join(root,'atmos-opendata'),'dir');
const server = spawn('python3',['-m','http.server','3969','--bind','127.0.0.1','--directory',root],{stdio:'ignore'});
const url = 'http://127.0.0.1:3969/atmos-opendata/pocasi/?lat=50&lon=14&lang=cs';
const start = Date.UTC(2026,11,8)/1000;
const times = Array.from({length:336},(_,i)=>start+i*3600);
const forecast = {timezone:'UTC',current:{time:start,temperature_2m:5,weather_code:3},
  hourly:{time:times,temperature_2m:times.map(()=>5)},
  daily:{time:times.filter((_,i)=>i%24===0),temperature_2m_max:Array(14).fill(6)}};
const settings = {executablePath:process.env.CHROMIUM_PATH || undefined};
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+V0AAAAASUVORK5CYII=','base64');

async function intercept(page) {
  await page.route('https://tile.openstreetmap.org/**', route=>route.fulfill({body:pixel,contentType:'image/png'}));
  await page.route('https://photon.komoot.io/**',route=>route.fulfill({json:{features:[{
    properties:{locality:'Smíchov',district:'Praha 5',city:'Praha',country:'Česko'},
    geometry:{coordinates:[14,50]},
  }]}}));
}
(async()=>{
  const browser = await chromium.launch({...settings,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try {
    for (const width of [390,1440]) {
      const page = await browser.newPage({viewport:{width,height:850}});
      const errors = [];
      const obsolete = [];
      page.setDefaultTimeout(14000);
      page.on('pageerror',error=>errors.push(error.message));
      page.on('request',request=>{if (/maps\.dwd\.de|gibs\.earthdata|weather\.gov|mesonet\.agron/.test(request.url())) obsolete.push(request.url());});
      await intercept(page);
      await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:forecast}));
      await page.route('https://air-quality-api.open-meteo.com/**',route=>route.fulfill({json:{
        timezone:'UTC',hourly_units:{pm2_5:'μg/m³'},hourly:{time:['2026-12-08T00:00'],pm2_5:[0],grass_pollen:[null]},
      }}));
      await page.route('https://marine-api.open-meteo.com/**',route=>route.fulfill({json:{hourly:{time:['2026-12-08T00:00'],wave_height:[null]}}}));
      await page.goto(url);
      await page.locator('.maplibregl-map').waitFor();
      await page.locator('#map-weather').getByText(/Zataženo/).waitFor();
      await page.locator('#place').getByText('Praha 5 · Smíchov').waitFor();
      assert.equal(await page.locator('.day-card').count(),14);
      assert.equal(await page.locator('#overview-chart .bar').count(),48);
      await page.locator('.day-card').last().click();
      assert.equal(await page.locator('#day-hours tbody tr').count(),24);
      await page.locator('.settings summary').click();
      await page.locator('#unit-mode').selectOption('custom');
      await page.locator('#custom-units select').first().selectOption('°F');
      assert.match(await page.locator('#map-weather').innerText(),/°F/);
      await page.locator('.settings summary').click();
      await page.getByRole('button',{name:'Uložit místo'}).click();
      await page.getByRole('button',{name:'Odebrat místo'}).waitFor();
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
      await page.locator('#forecast').waitFor();
      await page.unroute('https://api.open-meteo.com/**');
      await page.route('https://api.open-meteo.com/**',route=>route.abort());
      await page.context().setOffline(true);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('#forecast-status').getByText(/Uložená předpověď/).waitFor();
      assert.deepEqual(errors,[]);
      assert.deepEqual(obsolete,[]);
      await page.close();
      console.log(width+'px: map, 14 days, units, favorites, product success and no data, forecast offline');
    }
  } finally {await browser.close();}
  const fallback = await chromium.launch({...settings,args:['--no-sandbox','--disable-webgl']});
  try {
    const page = await fallback.newPage();
    await intercept(page);
    await page.route('https://api.open-meteo.com/**',route=>route.abort());
    await page.goto(url);
    await page.locator('.leaflet-container').waitFor();
    await page.locator('#forecast-status').getByText(/nepodařilo načíst/).waitFor();
    console.log('Leaflet fallback and forecast outage passed');
  } finally {await fallback.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{server.kill();rmSync(root,{recursive:true,force:true});});
