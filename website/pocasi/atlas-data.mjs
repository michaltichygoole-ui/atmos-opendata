const areaNames = ['world','europe','czechia'];

export function validateAtlas(data, config) {
  const adaptive = data?.timelineVersion===2;
  if (!data || !/^\d{8}T\d{6}Z$/.test(data.version) || !Number.isFinite(Date.parse(data.created)) ||
      !Array.isArray(data.times) || (adaptive ? data.times.length<2 || data.times.length>24 : data.times.length!==9) ||
      data.times.some((time,index) => typeof time !== 'string' || !Number.isFinite(Date.parse(time)) ||
        (adaptive ? index>0 && (Date.parse(time)<=Date.parse(data.times[index-1]) || Date.parse(time)-Date.parse(data.times[index-1])>21600000) :
          Date.parse(time)-Date.parse(data.times[0]) !== index*10800000)) ||
      !Array.isArray(data.layers) || !data.layers.length || data.layers.some(layer => !Object.hasOwn(config,layer))) {
    throw new Error('Invalid map snapshot');
  }
  for (const name of areaNames) {
    const grid = data.regions?.[name];
    if (!grid || !Number.isInteger(grid.width) || !Number.isInteger(grid.height) ||
      grid.width < 2 || grid.height < 2 || grid.width*grid.height > 10000 ||
      !Number.isFinite(grid.spacing) || grid.spacing <= 0 ||
      !Array.isArray(grid.bounds) || grid.bounds.length !== 4 || !grid.bounds.every(Number.isFinite) ||
      !Array.isArray(grid.lats) || grid.lats.length !== 2 || !grid.lats.every(Number.isFinite) ||
      !Array.isArray(grid.lons) || grid.lons.length !== 2 || !grid.lons.every(Number.isFinite)) {
      throw new Error('Invalid map grid');
    }
  }
  return data;
}

export function areasAtZoom(zoom,viewport,regions) {
  function intersects(area) {
    if (!viewport) return true;
    const [west,south,east,north] = regions[area].bounds;
    const [viewWest,viewSouth,viewEast,viewNorth] = viewport;
    return viewEast >= west && viewWest <= east && viewNorth >= south && viewSouth <= north;
  }
  return areaNames.filter((area,index) => index === 0 || (zoom >= (index === 1 ? 3.8 : 5.4) && intersects(area)));
}

export function firstFrame(times, now) {
  const next = times.findIndex(time => Date.parse(time) >= now);
  return next < 0 ? times.length-1 : next;
}

function bilinear(a,b,c,d,dx,dy) {
  return (a*(1-dx)+b*dx)*(1-dy)+(c*(1-dx)+d*dx)*dy;
}

export function windAt(grid, vectors, lat, lon, wrap) {
  const x = (lon-grid.lons[0])/grid.spacing;
  const y = (grid.lats[0]-lat)/grid.spacing;
  if (y < 0 || y > grid.height-1 || (!wrap && (x < 0 || x > grid.width-1))) return null;
  const horizontal = wrap ? (x%grid.width+grid.width)%grid.width : x;
  const left = Math.floor(horizontal), top = Math.floor(y);
  const right = wrap ? (left+1)%grid.width : Math.min(left+1,grid.width-1);
  const bottom = Math.min(top+1,grid.height-1);
  const a = top*grid.width+left, b = top*grid.width+right;
  const c = bottom*grid.width+left, d = bottom*grid.width+right;
  const dx = horizontal-left, dy = y-top;
  if (vectors instanceof Int16Array) {
    const ua=vectors[2*a],ub=vectors[2*b],uc=vectors[2*c],ud=vectors[2*d];
    const va=vectors[2*a+1],vb=vectors[2*b+1],vc=vectors[2*c+1],vd=vectors[2*d+1];
    if (Math.min(ua,ub,uc,ud,va,vb,vc,vd)===-32768) return null;
    return [.1*bilinear(ua,ub,uc,ud,dx,dy),.1*bilinear(va,vb,vc,vd,dx,dy)];
  }
  const points = [vectors[a],vectors[b],vectors[c],vectors[d]];
  if (points.some(point => !Array.isArray(point) || point.length !== 2 ||
      !point.every(Number.isFinite))) return null;
  return [0,1].map(k=>bilinear(points[0][k],points[1][k],points[2][k],points[3][k],dx,dy));
}

export function regionalTiles(bounds, view) {
  const [west,south,east,north] = bounds;
  const mercator = lat => Math.asinh(Math.tan(lat*Math.PI/180));
  const midY = (mercator(south)+mercator(north))/2;
  const midLat = Math.atan(Math.sinh(midY))*180/Math.PI;
  const midLon = (west+east)/2;
  return [[west,midLat,midLon,north],[midLon,midLat,east,north],
    [west,south,midLon,midLat],[midLon,south,east,midLat]].map((bounds,index)=>({bounds,index}))
      .filter(({bounds:[w,s,e,n]})=>view[0]<=e && view[2]>=w && view[1]<=n && view[3]>=s);
}

export function binaryGrid(buffer,length) {
  if (buffer.byteLength !== length*2) throw new Error('Invalid grid length');
  const view = new DataView(buffer);
  return Int16Array.from({length},(_,i)=>view.getInt16(i*2,true));
}

export function nearestValue(grid, values, lat, lon, wrap=false) {
  const x = (lon-grid.lons[0])/grid.spacing;
  const y = (grid.lats[0]-lat)/grid.spacing;
  if (y<0 || y>grid.height-1 || (!wrap && (x<0 || x>grid.width-1))) return null;
  const column = wrap ? (Math.round(x)%grid.width+grid.width)%grid.width : Math.round(x);
  const value = values[Math.round(y)*grid.width+column];
  return value===-32768 ? null : value*.1;
}

export function automaticQuality({saveData,connection,memory,cores,dpr,width,height}) {
  if (saveData || /(^|-)2g$/.test(connection) || memory<=2 || cores<=2) return 'eco';
  return memory>=6 && cores>=6 && dpr>=1.5 && width*height<=2400000 ? 'ultra' : 'balanced';
}

export function timelinePosition(times,now) {
  if (times.length<2) return 50;
  if (now<=times[0]) return 0;
  const next=times.findIndex(time=>time>now);
  if (next<0) return 100;
  const fraction=(now-times[next-1])/(times[next]-times[next-1]);
  return (next-1+fraction)/(times.length-1)*100;
}
