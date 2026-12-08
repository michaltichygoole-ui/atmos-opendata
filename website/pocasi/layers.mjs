export const dwdCapabilities = 'https://maps.dwd.de/geoserver/wms?service=WMS&version=1.1.1&request=GetCapabilities';
const dwdEndpoint = dwdCapabilities.split('?')[0];
const radarEndpoint = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0q-t.cgi';
export const radarBounds = [-127,23,-65,51];

export function wmtsURL(layer,time) {
  return layer.template.replace('{Time}',time).replace('{TileMatrixSet}',layer.matrix)
    .replace('{TileMatrix}','{z}').replace('{TileRow}','{y}').replace('{TileCol}','{x}');
}
export function wmsURL(time, layer = 'nexrad-n0q-wmst', endpoint = radarEndpoint, dimensions = {}) {
  const params = new URLSearchParams({service:'WMS', version:'1.1.1', request:'GetMap', layers:layer,
    styles:'', format:'image/png', transparent:'true', srs:'EPSG:3857', width:256, height:256, time,...dimensions});
  return endpoint + '?' + params + '&bbox={bbox-epsg-3857}';
}
export function radarTimes(now) {
  // Leave time for mosaic publication; only request discrete archived five-minute intervals.
  const latest = Math.floor((now - 20 * 60000) / 300000) * 300000;
  return Array.from({length:9},(_,i) => new Date(latest - (8-i)*15*60000).toISOString().replace('.000Z','Z'));
}

export function mercatorTileURL(url,x,y,z) {
  const half = 20037508.342789244;
  const size = 2 * half / (2 ** z);
  return url.replace('{bbox-epsg-3857}',[
    x * size - half, half - (y + 1) * size, (x + 1) * size - half, half - y * size,
  ].join(','));
}

export function dwdTimes(interval, now, kind) {
  const [start,end] = interval.map(Date.parse);
  const step = /^P(T?)(\d+)(D|H|M)$/.exec(interval[2]);
  if (!step || !Number.isFinite(start) || !Number.isFinite(end) || end < start || Number(step[2]) < 1) return [];
  const delta = Number(step[2]) * ({D:86400000,H:3600000,M:60000})[step[3]];
  const numberOfFrames = Math.floor((end-start)/delta);
  const find = value => Math.max(0,Math.min(numberOfFrames,Math.floor((value-start)/delta)));
  const last = find(kind === 'forecast' ? now + 48*3600000 : now);
  const first = kind === 'forecast' && end >= now ? find(now) : Math.max(0,last-(kind === 'radar' ? 24 : 7));
  const stride = kind === 'forecast' ? Math.max(1,Math.ceil((last-first)/16)) : 1;
  return Array.from({length:Math.floor((last-first)/stride)+1},(_,i) =>
    new Date(start + (first+i*stride)*delta).toISOString().replace('.000Z','Z'));
}

export const weatherLayerProviders = {
  gfs:{
    frames:manifest => manifest?.frames.map(frame => frame.valid) ?? [],
    tile(frame,id) {
      // Static world raster, generated from the same hashed frame used for point inspection.
      return {url:new URL('data/' + frame.file.replace('.bin','-' + id + '.png') + '?tile={z}',location.href).href,
        maxzoom:0, attribution:'NOAA GFS'};
    },
  },
  nasa:{
    frames:layer => layer.times,
    tile:(layer,time) => ({url:wmtsURL(layer,time),maxzoom:layer.zoom,attribution:'NASA EOSDIS GIBS'}),
  },
  dwd:{
    frames:layer => dwdTimes(layer.interval,Date.now(),layer.kind),
    tile:(layer,time) => ({url:wmsURL(time,'dwd:' + layer.id,dwdEndpoint,layer.dimensions),maxzoom:layer.maxzoom,
      bounds:layer.bounds.map((value,i) => Math.max(i % 2 ? -85.051129 : -180,Math.min(i % 2 ? 85.051129 : 180,value))),
      attribution:'Deutscher Wetterdienst · GeoNutzV'}),
  },
  radar:{
    frames:radarTimes,
    tile:time => ({url:wmsURL(time),maxzoom:8,bounds:radarBounds,
      attribution:'NOAA NEXRAD · Iowa Environmental Mesonet'}),
  },
};
