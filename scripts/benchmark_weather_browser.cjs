const {chromium} = require('playwright');
const {performance} = require('node:perf_hooks');

const [before, after, profile] = process.argv.slice(2);
if (!before || !after) {
  console.error('Usage: node scripts/benchmark_weather_browser.cjs BEFORE_PAGE AFTER_PAGE [--mobile-network]');
  process.exit(2);
}

async function measure(browser, url, variant) {
  const page = await browser.newPage({viewport:{width:412,height:915},hasTouch:true,locale:'cs-CZ',serviceWorkers:'block'});
  try {
    await page.route('https://tiles.openfreemap.org/**', route => route.request().url().endsWith('/planet')
      ? route.fulfill({json:{tilejson:'3.0.0',tiles:['https://tiles.openfreemap.org/mock/{z}/{x}/{y}.pbf'],minzoom:0,maxzoom:14,vector_layers:[]}})
      : route.fulfill({body:Buffer.alloc(0),contentType:'application/x-protobuf'}));
    await page.route(/https:\/\/(photon\.komoot\.io|api\.open-meteo\.com)\//,route=>route.abort());

    let bytes = 0, responses = 0;
    page.on('response',response=>{
      if (response.ok() && /\/data\/(?:atlas\/|cities\.json)|\/api\/v2\/manifest/.test(response.url())) {
        bytes += Number(response.headers()['content-length'] || 0);
        responses++;
      }
    });
    const cdp = await page.context().newCDPSession(page);
    if (profile==='--mobile-network') {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:75,
        downloadThroughput:375000,uploadThroughput:187500,connectionType:'cellular4g'});
    }
    const target = new URL(url);
    Object.entries({lat:'50.08',lon:'14.43',zoom:'6',lang:'cs'}).forEach(([key,value])=>target.searchParams.set(key,value));
    const started = performance.now();
    await page.goto(target.href,{waitUntil:'domcontentloaded'});
    await page.locator('#atlas-status').getByText(/ECMWF/).waitFor();
    const ready = performance.now()-started;
    await page.locator('#city-weather button').first().waitFor();
    await page.locator('#atlas-library > summary').click();
    const switching = performance.now();
    await page.locator('#atlas-layer').selectOption('temperature');
    await page.locator('#atlas-legend').getByText(/°C/).first().waitFor();
    const switchMs = performance.now()-switching;
    await page.waitForTimeout(300);
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    return {variant,ready:Math.round(ready),switchMs:Math.round(switchMs),bytes,responses,heap:heap.usedSize};
  } finally {
    await page.close();
  }
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  try {
    const samples = [];
    for (let i=0;i<5;i++) {
      const pair = [[before,'before'],[after,'after']];
      if (i%2) pair.reverse();
      for (const [url,variant] of pair) samples.push(await measure(browser,url,variant));
    }
    console.log(JSON.stringify(samples,null,2));
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
