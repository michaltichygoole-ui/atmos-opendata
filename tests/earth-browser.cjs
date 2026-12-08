const assert = require('node:assert/strict');
const {mkdtempSync, symlinkSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {resolve, join} = require('node:path');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');
const root = mkdtempSync(join(tmpdir(),'atmos-pages-'));
symlinkSync(resolve('dist'),join(root,'atmos-opendata'),'dir');
const server = spawn('python3',['-m','http.server','3969','--bind','127.0.0.1','--directory',root],{stdio:'ignore'});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try {
  for (const width of [390,1440]) {
   const page=await browser.newPage({viewport:{width,height:850}});
   const errors=[];
   page.setDefaultTimeout(12000);
   page.on('pageerror', err=>errors.push(err.message));
   await page.route('https://tile.openstreetmap.org/**', route=>route.fulfill({status:404}));
   const start = Date.UTC(2026,11,8)/1000;
   const times = Array.from({length:336},(_,i)=>start+i*3600);
   await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{
     timezone:'UTC',current:{time:start,temperature_2m:5,weather_code:3},
     hourly:{time:times,temperature_2m:times.map(()=>5)},
     daily:{time:times.filter((_,i)=>i%24===0),temperature_2m_max:Array(14).fill(6)}
   }}));
   await page.route('https://photon.komoot.io/**',route=>route.fulfill({json:{features:[{
     properties:{locality:'Smíchov',district:'Praha 5',city:'Praha',country:'Česko'},
     geometry:{coordinates:[14,50]}
   }]}}));
   await page.route('https://gibs.earthdata.nasa.gov/**',route=>route.fulfill({
     path:'dist/pocasi/data/gfs-2026120712-012-420f82213484-rain.png',contentType:'image/png'
   }));
   await page.route('https://maps.dwd.de/**',route=>route.request().url().includes('GetCapabilities') ?
     route.abort() : route.fulfill({path:'dist/pocasi/data/gfs-2026120712-012-420f82213484-rain.png',contentType:'image/png'}));
   const raster = page.waitForResponse(response => /-wind\.png/.test(response.url()) && response.ok());
   await page.goto('http://127.0.0.1:3969/atmos-opendata/pocasi/?lat=50&lon=14&layer=wind&lang=cs');
   await raster;
   await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor({timeout:20000}).catch(async e=>{throw new Error((await page.locator('#grid-status').innerText())+' '+errors.join(';')+' '+e.message);});
   await page.locator('.maplibregl-map').waitFor({timeout:8000}).catch(async e=>{throw new Error(errors.join(';')+' '+e.message);});
   await page.getByText('Zataženo').waitFor();
   const painted = id => page.locator('#'+id).evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3 && x>0));
   await page.waitForFunction(()=>document.querySelector('#flow').getContext('2d').getImageData(0,0,500,500).data.some((x,i)=>i%4===3 && x>0));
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
   await page.locator('#layer').selectOption('temperature');
   await page.waitForFunction(()=>document.querySelector('#grid-point').textContent.includes('Teplota'));
   assert.equal(await painted('flow'),false);
   assert.match(await page.locator('#legend').innerText(),/°F/);
   await page.locator('#step').fill('0');
   await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor();
   await page.getByRole('button',{name:'Uložit místo'}).click();
   await page.getByRole('button',{name:'Odebrat místo'}).waitFor();
   await page.locator('#layer').selectOption('rain');
   await page.waitForFunction(()=>document.querySelector('#grid-point').textContent.includes('Srážky'));
   await page.getByRole('button',{name:'Přehrát'}).click();
   await page.getByRole('button',{name:'Pozastavit'}).click();
   const nasa = page.waitForResponse(response => response.url().includes('IMERG_Precipitation_Rate_30min/default') && response.ok());
   await page.locator('#layer').selectOption('IMERG_Precipitation_Rate_30min');
   await nasa;
   await page.locator('#grid-status').getByText(/NASA EOSDIS GIBS/).waitFor();
   const dwd = page.waitForResponse(response => response.url().includes('Icon_reg025_fd_sl_PMSL') && response.ok());
   await page.locator('#layer').selectOption('Icon_reg025_fd_sl_PMSL');
   await dwd;
   await page.locator('#grid-status').getByText(/DWD/).waitFor();
   await page.locator('#layer').selectOption('wind');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
   await page.evaluate(()=>navigator.serviceWorker.ready);
   await page.reload();
   await page.locator('#forecast').waitFor();
   await page.unroute('https://api.open-meteo.com/**');
   await page.route('https://api.open-meteo.com/**', route=>route.abort());
   await page.context().setOffline(true);
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('#forecast-status').getByText(/Uložená předpověď/).waitFor();
   assert.deepEqual(errors,[]);
   console.log(width+'px: WebGL map, real GFS grid, trajectories, layers, timeline, favorites, point forecast passed');
   await page.close();
  }
 } finally {await browser.close();}
 const fallback = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
   args:['--no-sandbox','--disable-webgl']});
 try {
  const page = await fallback.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  await page.route('https://tile.openstreetmap.org/**', route=>route.fulfill({status:404}));
  await page.route('https://api.open-meteo.com/**', route=>route.abort());
  await page.goto('http://127.0.0.1:3969/atmos-opendata/pocasi/?lang=cs');
  await page.locator('.leaflet-container').waitFor();
  await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor();
  await page.locator('#forecast-status').getByText(/nepodařilo načíst/).waitFor();
  assert.equal(await page.locator('#particles').isChecked(), false);
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await page.reload();
  await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor();
  await page.context().setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor();
  console.log('Leaflet fallback, reduced motion, point outage and cached offline global frame passed');
 } finally {await fallback.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>{server.kill(); rmSync(root,{recursive:true,force:true});});
