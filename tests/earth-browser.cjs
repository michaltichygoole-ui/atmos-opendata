const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');
const server = spawn('python3',['-m','http.server','3969','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined, args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try {
  for (const width of [390,1440]) {
   const page=await browser.newPage({viewport:{width,height:850}});
   const errors=[];
   page.setDefaultTimeout(12000);
   page.on('pageerror', err=>errors.push(err.message));
   await page.route('https://tile.openstreetmap.org/**', route=>route.fulfill({status:404}));
   await page.route('https://api.open-meteo.com/**',route=>route.fulfill({json:{timezone:'Europe/Prague',current:{time:1796666400,temperature_2m:5,weather_code:3},hourly:{time:[1796666400],temperature_2m:[5]}}}));
   await page.goto('http://127.0.0.1:3969/pocasi/?lat=50&lon=14&layer=wind');
   await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor({timeout:20000}).catch(async e=>{throw new Error((await page.locator('#grid-status').innerText())+' '+errors.join(';')+' '+e.message);});
   await page.locator('.maplibregl-map').waitFor({timeout:8000}).catch(async e=>{throw new Error(errors.join(';')+' '+e.message);});
   await page.getByText('Zataženo').waitFor();
   const painted = id => page.locator('#'+id).evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,i)=>i%4===3 && x>0));
   await page.waitForFunction(()=>document.querySelector('#flow').getContext('2d').getImageData(0,0,500,500).data.some((x,i)=>i%4===3 && x>0));
   assert.equal(await painted('field'),true);
   await page.locator('#layer').selectOption('temperature');
   await page.waitForFunction(()=>document.querySelector('#grid-point').textContent.includes('Teplota'));
   assert.equal(await painted('flow'),false);
   await page.locator('#step').fill('0');
   await page.locator('#grid-status').getByText(/NOAA GFS/).waitFor();
   await page.getByRole('button',{name:'Uložit místo'}).click();
   await page.getByRole('button',{name:'Odebrat místo'}).waitFor();
   await page.locator('#layer').selectOption('rain');
   await page.waitForFunction(()=>document.querySelector('#grid-point').textContent.includes('Úhrn'));
   await page.getByRole('button',{name:'Přehrát'}).click();
   await page.getByRole('button',{name:'Pozastavit'}).click();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), true);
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
  await page.goto('http://127.0.0.1:3969/pocasi/');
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
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.kill());
