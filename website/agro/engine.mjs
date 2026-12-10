const bounded = (value,min,max) => Number.isFinite(value) && value>=min && value<=max;

export function coordinates(latitude,longitude) {
  if (!bounded(latitude,-90,90) || !bounded(longitude,-180,180)) throw new RangeError('Coordinates');
  return {latitude,longitude};
}

export function gdd(min,max,base,cap=Infinity) {
  if (![min,max,base].every(Number.isFinite) || min>max || !(cap>=base)) return null;
  return Math.max(0,(Math.min(min,cap)+Math.min(max,cap))/2-base);
}

export function thi(temperature,humidity) {
  if (!bounded(temperature,-90,65) || !bounded(humidity,0,100)) return null;
  return (1.8*temperature+32)-(.55-.0055*humidity)*(1.8*temperature-26);
}

export function waterBalance(rain,eto) {
  return Number.isFinite(rain) && Number.isFinite(eto) && rain>=0 && eto>=0 ? rain-eto : null;
}

export function waterVolume(depth,hectares) {
  return Number.isFinite(depth) && Number.isFinite(hectares) && hectares>0 ? depth*hectares*10 : null;
}

export function total(values) {
  return values.length && values.every(Number.isFinite) ? values.reduce((a,b)=>a+b,0) : null;
}

export function windows(series,limits) {
  const result=[];
  let start=null,last=null;
  function finish() {
    if (start!==null && (last-start)/3600+1>=limits.minHours) result.push([start,last+3600]);
    start=last=null;
  }
  for (const [index,time] of series.time.entries()) {
    const data=[series.temperature_2m[index],series.wind_speed_10m[index],series.wind_gusts_10m[index],series.precipitation[index]];
    const [temperature,wind,gust,rain]=data;
    if (last!==null && time-last!==3600) finish();
    if (time<limits.after || !data.every(Number.isFinite) || temperature<limits.minTemperature ||
        wind>limits.maxWind || gust>limits.maxGust || rain>limits.maxRain ||
        (limits.daylight && series.is_day[index]!==1)) {finish();continue;}
    start ??= time;
    last=time;
  }
  finish();
  return result;
}

export function readPlaces(value) {
  if (!Array.isArray(value) || value.length>50) throw new RangeError('Place list');
  return value.map(({name,latitude,longitude})=>{
    if (typeof name!=='string' || !name.trim() || name.length>100) throw new RangeError('Name');
    return {name,...coordinates(latitude,longitude)};
  });
}
