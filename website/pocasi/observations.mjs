const chmi = 'https://opendata.chmi.cz/meteorology/weather/radar/composite/maxz/png_masked/';
const canada = 'https://geo.weather.gc.ca/geomet';
const nasa = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
const satelliteId = 'IMERG_Precipitation_Rate_30min';
const matrix = 'GoogleMapsCompatible_Level6';
const dailySatelliteId = 'VIIRS_NOAA20_CorrectedReflectance_TrueColor';
const dailyMatrix = 'GoogleMapsCompatible_Level9';
const minute = 60000;

export const coverage = {
  chmi:[11.267,48.047,19.624,51.458],
  canada:[-170.32,16.93,-50,67.19],
};

const minuteISO = time => new Date(time).toISOString().replace('.000Z','Z');
const day = time => new Date(time).toISOString().slice(0,10);

export function expandTimes(value,limit=60) {
  const values = [];
  for (const token of (value || '').trim().split(',')) {
    const [start,end,interval] = token.trim().split('/');
    const finish = Date.parse(end || start);
    if (!Number.isFinite(finish)) continue;
    const minutes = /^PT(\d+)M$/.exec(interval)?.[1];
    const days = /^P(\d+)D$/.exec(interval)?.[1];
    const step = Number(minutes || 0)*minute + Number(days || 0)*86400000;
    if (!step) {values.push(finish); continue;}
    const earliest = Date.parse(start);
    for (let i=0,time=finish;i<limit && time>=earliest;i++,time=finish-i*step) values.push(time);
  }
  return [...new Set(values)].sort((a,b)=>a-b).slice(-limit);
}

export function intersects(view, bounds) {
  return view[2]>=bounds[0] && view[0]<=bounds[2] && view[3]>=bounds[1] && view[1]<=bounds[3];
}

export function chmiURL(time) {
  const compact = minuteISO(time).replace(/[-:]/g,'');
  return chmi + 'pacz2gmaps3.z_max3d.' + compact.slice(0,8) + '.' + compact.slice(9,13) + '.0.png';
}

export function canadaTile(time) {
  const params = new URLSearchParams({service:'WMS',request:'GetMap',version:'1.1.1',
    layers:'RADAR_1KM_RRAI',styles:'',srs:'EPSG:3857',format:'image/png',transparent:'true',
    width:256,height:256,time:minuteISO(time)});
  return canada+'?'+params+'&bbox={bbox-epsg-3857}';
}

export function xyzMercatorBBox(x,y,z) {
  const half = 20037508.342789244;
  const step = half*2/2**z;
  return [x*step-half,half-(y+1)*step,(x+1)*step-half,half-y*step].join(',');
}

async function xml(url) {
  const response = await fetch(url,{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Observation metadata HTTP '+response.status);
  const doc = new DOMParser().parseFromString(await response.text(),'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Invalid observation XML');
  return doc;
}

export function imageReady(url, signal) {
  return new Promise((resolve,reject) => {
    if (signal?.aborted) {reject(signal.reason);return;}
    const image = new Image();
    const timer = setTimeout(()=>finish(new Error('Image timeout')),8500);
    const abort = ()=>finish(signal.reason);
    function finish(error) {
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      image.onload=image.onerror=null;
      if (error) {
        image.removeAttribute('src');
        reject(error);
      } else resolve();
    }
    image.onload=()=>finish();
    image.onerror=()=>finish(new Error('Image unavailable'));
    signal?.addEventListener('abort',abort,{once:true});
    image.src=url;
  });
}

async function chmiTimes(now) {
  const last = Math.floor((now-10*minute)/(5*minute))*5*minute;
  // The documented public PNGs are checked individually before displaying each frame.
  for (let i=0;i<4;i++) {
    const time = last-i*5*minute;
    try {
      await imageReady(chmiURL(time));
      return Array.from({length:25},(_,j)=>time-(24-j)*5*minute);
    } catch {}
  }
  return [];
}

const cache = new Map();
async function timesFor(source,now) {
  const old = cache.get(source);
  if (old && now-old.time<(source==='viirs' ? 60 : 5)*minute) return old.values;
  let values;
  if (source==='chmi') values = await chmiTimes(now);
  if (source==='canada') {
    const doc = await xml(canada+'?service=WMS&version=1.3.0&request=GetCapabilities&layers=RADAR_1KM_RRAI');
    values = expandTimes([...doc.querySelectorAll('Dimension')].find(el=>el.getAttribute('name')==='time')?.textContent);
  }
  if (source==='imerg') {
    const from = day(now-2*86400000), to = day(now+86400000);
    const doc = await xml(nasa+'1.0.0/'+satelliteId+'/default/'+matrix+'/all/'+from+'--'+to+'.xml');
    values = expandTimes(doc.querySelector('Domain')?.textContent,49);
  }
  if (source==='viirs') {
    const from = day(now-7*86400000), to = day(now);
    const doc = await xml(nasa+'1.0.0/'+dailySatelliteId+'/default/'+dailyMatrix+'/all/'+from+'--'+to+'.xml');
    values = expandTimes(doc.querySelector('Domain')?.textContent,8);
  }
  cache.set(source,{time:now,values});
  return values;
}

export async function observationFrames(id,view,now=Date.now()) {
  if (id==='viirs') return (await timesFor(id,now)).filter(time=>time<=now).map(time=>({
    time,images:[{area:id,time,maxzoom:9,
      template:nasa+dailySatelliteId+'/default/'+day(time)+'/'+dailyMatrix+'/{z}/{y}/{x}.jpeg'}],
  }));
  const sources = [...(id==='radar' ? [] : ['imerg']),
    ...(intersects(view,coverage.chmi) ? ['chmi'] : []),
    ...(intersects(view,coverage.canada) ? ['canada'] : [])];
  const result = await Promise.allSettled(sources.map(source=>timesFor(source,now)));
  const available = Object.fromEntries(sources.map((source,i)=>[source,result[i].value ?? []]));
  const radar = [...new Set([...available.chmi??[],...available.canada??[]])].sort((a,b)=>a-b);
  const timeline = radar.length ? radar.slice(-31) : available.imerg ?? [];
  return timeline.filter(time=>time<=now).map(time=>{
    const images = [];
    const nearest = (source,age) => available[source]?.findLast(value=>value<=time && time-value<=age);
    const satellite = nearest('imerg',12*60*minute);
    const north = nearest('canada',9*minute);
    const czech = nearest('chmi',9*minute);
    if (satellite) images.push({area:'imerg',time:satellite,maxzoom:6,
      template:nasa+satelliteId+'/default/'+minuteISO(satellite)+'/'+matrix+'/{z}/{y}/{x}.png'});
    if (north) images.push({area:'canada',time:north,maxzoom:8,bounds:coverage.canada,template:canadaTile(north)});
    if (czech) images.push({area:'chmi',time:czech,bounds:[11.267,48.047,20.770,52.167],url:chmiURL(czech),externalImage:true});
    return {time,images};
  }).filter(frame=>frame.images.length);
}

export const observationCredits = {
  viirs:{name:'NASA EOSDIS GIBS · NOAA-20 VIIRS',note:'opticalSatelliteType',
    url:'https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_CorrectedReflectance_TrueColor'},
  imerg:{name:'NASA EOSDIS GIBS · GPM IMERG',note:'satelliteType',
    url:'https://gibs.earthdata.nasa.gov/legends/GPM_Precipitation_Rate_H.png'},
  canada:{name:'Environment and Climate Change Canada · GeoMet',note:'radarType',
    url:canada+'?service=WMS&version=1.3.0&request=GetLegendGraphic&format=image/png&layer=RADAR_1KM_RRAI'},
  chmi:{name:'ČHMÚ · CZRAD MAX_Z',note:'reflectivityType',
    url:'https://opendata.chmi.cz/meteorology/weather/radar/scl/scl-dbz-mmh.png'},
};
