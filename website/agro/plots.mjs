const radians = Math.PI/180;
const wrapped = delta => ((delta+540)%360)-180;

function ringArea(ring) {
  let sum=0;
  for (let i=1;i<ring.length;i++) {
    const [lon,lat]=ring[i-1], [nextLon,nextLat]=ring[i];
    sum+=wrapped(nextLon-lon)*radians*(Math.sin(lat*radians)+Math.sin(nextLat*radians));
  }
  return Math.abs(sum)*6371008.8**2/2;
}

export function plots(input) {
  if (input?.type!=='FeatureCollection' || !Array.isArray(input.features) || input.features.length>50) {
    throw new TypeError('Expected up to 50 GeoJSON polygons');
  }
  return input.features.map(({geometry,properties})=>{
    if (geometry?.type!=='Polygon' || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) {
      throw new TypeError('Polygon required');
    }
    const rings=geometry.coordinates.map(ring=>{
      if (!Array.isArray(ring) || ring.length<4 || ring.length>3000) throw new RangeError('Polygon ring size');
      const vertices=ring.map(point=>{
        if (!Array.isArray(point) || point.length<2 || !point.slice(0,2).every(Number.isFinite) ||
            Math.abs(point[0])>180 || Math.abs(point[1])>90) throw new TypeError('Position');
        return point.slice(0,2);
      });
      if (vertices[0][0]!==vertices.at(-1)[0] || vertices[0][1]!==vertices.at(-1)[1]) throw new TypeError('Open ring');
      return vertices;
    });
    const area=(ringArea(rings[0])-rings.slice(1).reduce((sum,ring)=>sum+ringArea(ring),0))/10000;
    if (!Number.isFinite(area) || area<=0) throw new RangeError('Polygon area');
    const name=typeof properties?.name==='string' ? properties.name.trim().slice(0,100) : '';
    return {type:'Feature',properties:{name:name || 'Pozemek',area},geometry:{type:'Polygon',coordinates:rings}};
  });
}
