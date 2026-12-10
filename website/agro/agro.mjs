import {plots} from './plots.mjs';
import {coordinates,gdd,thi,waterBalance,waterVolume,total,windows,readPlaces} from './engine.mjs';
import {getJSON} from '../pocasi/forecast.mjs';
import {readStorage,writeStorage} from '../pocasi/units.mjs';

const $ = id=>document.getElementById(id);
const dailyFields='temperature_2m_min,temperature_2m_max,precipitation_sum,et0_fao_evapotranspiration,daylight_duration';
const hourlyFields='temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m,soil_temperature_0cm,soil_temperature_18cm,soil_moisture_0_to_1cm,soil_moisture_9_to_27cm,dew_point_2m,cloud_cover,shortwave_radiation,vapour_pressure_deficit,is_day';
const limitKeys=['minTemperature','maxWind','maxGust','maxRain','minHours'];
const fmt=new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:2});
const n=(value,unit='')=>Number.isFinite(value) ? fmt.format(value)+(unit ? ' '+unit : '') : '—';
const formValues=form=>Object.fromEntries(new FormData(form));
const storage='atmos-agro-places';
let places=[], data, point, request, lookup, catalog, history, radiation;
const pointCache = new Map(), radiationCache = new Map();
try {places=readPlaces(readStorage(storage,[]));} catch {}

function node(type,value) {
  const item=document.createElement(type);
  if (value!==undefined) item.textContent=value;
  return item;
}

function clock(value,withTime=true) {
  return new Intl.DateTimeFormat('cs-CZ',{dateStyle:'short',...(withTime ? {timeStyle:'short'} : {}),
    timeZone:data.timezone}).format(value*1000);
}

function table(target,headers,rows) {
  const el=node('table');
  el.createTHead().insertRow().append(...headers.map(title=>{
    const cell=node('th',title);
    cell.scope='col';
    return cell;
  }));
  const body=el.createTBody();
  for (const row of rows) body.insertRow().append(...row.map(value=>node('td',value)));
  $(target).replaceChildren(el);
}

function render() {
  const {hourly,daily,current}=data;
  const settings=formValues($('indices'));
  const frost=Number(settings.frost);
  const dailyRows=daily.time.map((time,i)=>{
    const min=daily.temperature_2m_min[i], max=daily.temperature_2m_max[i];
    const rain=daily.precipitation_sum[i], eto=daily.et0_fao_evapotranspiration[i];
    const balance=waterBalance(rain,eto);
    const growth=gdd(min,max,Number(settings.base),settings.cap==='' ? Infinity : Number(settings.cap));
    return {time,min,max,rain,eto,balance,growth,light:daily.daylight_duration[i]};
  });
  const hourIndex=Math.max(0,hourly.time.findIndex(time=>time>=(current?.time ?? Date.now()/1000)-3599));
  const indices=hourly.time.slice(hourIndex,hourIndex+48).map((_,i)=>i+hourIndex);
  const air=indices.map(i=>hourly.temperature_2m[i]);
  const frostHours=air.some(Number.isFinite) ? air.filter(value=>Number.isFinite(value)&&value<=frost).length : null;
  const balance=total(dailyRows.map(row=>row.balance));
  const day=dailyRows[0];
  const dew=hourly.dew_point_2m[hourIndex];
  const heat=thi(current?.temperature_2m,current?.relative_humidity_2m);
  const soil=hourly.soil_moisture_9_to_27cm[hourIndex];
  const cards={
    water:['Bilance P − ET₀',n(balance,'mm'),n(waterVolume(balance,Number(settings.hectares)),'m³')+' za 14 dní na zadané ploše'],
    frost:['Pod hranicí ve 2 m',n(frostHours,'h'),n(frost,'°C')+' · '+air.filter(Number.isFinite).length+' dostupných hodin ze 48'],
    growth:['Teplotní suma GDD',n(total(dailyRows.map(row=>row.growth)),'°C·d'),'Předpověď na 14 dní'],
    heat:['Index THI pro skot',n(heat),'Vzduch ve 2 m · bez vlivu větru a záření'],
    bee:['Denní světlo',n(Number.isFinite(day?.light) ? day.light/3600 : null,'h'),'Meteorologická okna jsou níže v plánovači'],
    work:['Nárazy větru',n(current?.wind_gusts_10m,'km/h'),'Aktuální modelová hodnota'],
    air:['Teplota vzduchu',n(current?.temperature_2m,'°C'),'Rosný bod '+n(dew,'°C')],
    soil:['Objemová vlhkost půdy',n(soil,'m³/m³'),'Modelová vrstva 9–27 cm'],
    surface:['Teplota půdy',n(hourly.soil_temperature_0cm[hourIndex],'°C'),'Modelový povrch půdy']
  };
  const focus=catalog.profiles.find(item=>item.id===$('profile').value)?.focus ?? 'water';
  $('metrics').replaceChildren(...[...new Set([focus,...['air','soil','surface','water','frost','growth']])].map(key=>{
    const [title,value,detail]=cards[key];
    const card=node('article');
    card.append(node('h3',title),node('strong',value),node('small',detail));
    return card;
  }));
  table('daily',['Datum','Min (°C)','Max (°C)','Srážky (mm)','ET₀ (mm)','P − ET₀ (mm)','GDD (°C·d)'],
    dailyRows.map(row=>[clock(row.time,false),...[row.min,row.max,row.rain,row.eto,row.balance,row.growth].map(value=>n(value))]));
  table('hourly',['Čas','Vzduch (°C)','Vlhkost (%)','Srážky (mm)','Vítr (km/h)','Nárazy (km/h)','Půda 18 cm (°C)','Půda 9–27 cm (m³/m³)','VPD (kPa)'],
    indices.map(i=>[clock(hourly.time[i]),...['temperature_2m','relative_humidity_2m','precipitation','wind_speed_10m','wind_gusts_10m',
      'soil_temperature_18cm','soil_moisture_9_to_27cm','vapour_pressure_deficit'].map(key=>n(hourly[key][i]))]));
  const limits=Object.fromEntries(Object.entries(formValues($('limits'))).map(([key,value])=>[key,Number(value)]));
  const found=windows(hourly,{...limits,after:Math.floor(Date.now()/3600000)*3600,daylight:$('activity').value==='hives'});
  $('windows').replaceChildren(...(found.length ? found.map(([from,to])=>node('li',clock(from)+' – '+clock(to))) :
    [node('li','Žádné okno se zadanými mezemi a úplnými vstupy.')]));
}

async function load(place) {
  point=place;
  request?.abort();
  history?.abort();
  radiation?.abort();
  $('radiation').replaceChildren();
  $('radiation-status').textContent='';
  $('history-result').textContent='';
  const controller=new AbortController();
  request=controller;
  $('status').textContent='Načítám předpověď…';
  $('dashboard').hidden=true;
  const url=new URL('https://api.open-meteo.com/v1/forecast');
  url.search=new URLSearchParams({latitude:place.latitude,longitude:place.longitude,timezone:'auto',timeformat:'unixtime',
    forecast_days:14,current:'temperature_2m,relative_humidity_2m,wind_gusts_10m',daily:dailyFields,hourly:hourlyFields});
  try {
    const result=await cachedPoint(pointCache,url,controller.signal,30*60000);
    if (controller.signal.aborted) return;
    if (!result.daily?.time?.length || !result.hourly?.time?.length) throw new Error('Empty forecast');
    for (const [type,fields] of [['hourly',hourlyFields],['daily',dailyFields]]) {
      for (const key of fields.split(',')) {
        if (!Array.isArray(result[type][key])) result[type][key]=[];
      }
    }
    data=result;
    $('location').textContent=place.name || n(place.latitude)+'°, '+n(place.longitude)+'°';
    $('provenance').textContent='Modelová předpověď Open-Meteo Best Match · '+data.timezone+
      (data.current?.time ? ' · modelový stav v '+clock(data.current.time) : '');
    render();
    $('dashboard').hidden=false;
    $('status').textContent='';
  } catch { if (!controller.signal.aborted) $('status').textContent='Předpověď se nepodařilo načíst. Zkuste to znovu.'; }
}

function selectPlace(place) {
  $('point').elements.latitude.value=place.latitude;
  $('point').elements.longitude.value=place.longitude;
  $('point').dataset.name=place.name || '';
  load(place);
}

$('point').addEventListener('input',()=>{delete $('point').dataset.name;});
$('point').addEventListener('submit',event=>{
  event.preventDefault();
  const values=formValues(event.currentTarget);
  load({...coordinates(Number(values.latitude),Number(values.longitude)),name:$('point').dataset.name});
});
$('search').addEventListener('submit',async event=>{
  event.preventDefault();
  lookup?.abort();
  const controller=new AbortController();
  lookup=controller;
  const url=new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search=new URLSearchParams({name:formValues(event.currentTarget).name,count:6,language:'cs'});
  try {
    const result=await getJSON(url,controller.signal);
    const buttons=(result.results ?? []).map(place=>{
      const button=node('button',[place.name,place.admin1,place.country].filter(Boolean).join(', '));
      button.onclick=()=>{$('matches').replaceChildren();selectPlace(place);};
      return button;
    });
    $('matches').replaceChildren(...(buttons.length ? buttons : [node('span','Žádné výsledky.')]));
  } catch {if (!controller.signal.aborted) $('matches').textContent='Vyhledávání není dostupné.';}
});

$('history').addEventListener('submit',async event=>{
  event.preventDefault();
  history?.abort();
  const controller=new AbortController();
  history=controller;
  const target=$('history-result');
  target.textContent='Načítám archiv…';
  const date=offset=>new Date(Date.now()-offset*86400000).toISOString().slice(0,10);
  const days=Number(formValues(event.currentTarget).days);
  const url=new URL('https://archive-api.open-meteo.com/v1/archive');
  url.search=new URLSearchParams({latitude:point.latitude,longitude:point.longitude,timezone:'auto',
    start_date:date(days+5),end_date:date(6),daily:'precipitation_sum,et0_fao_evapotranspiration'});
  try {
    const {daily}=await getJSON(url,controller.signal);
    if (controller.signal.aborted) return;
    const value=total(daily.time.map((_,i)=>waterBalance(daily.precipitation_sum[i],daily.et0_fao_evapotranspiration[i])));
    target.textContent=daily.time[0]+' – '+daily.time.at(-1)+' · modelová reanalýza · P − ET₀ '+n(value,'mm');
  } catch {if (!controller.signal.aborted) target.textContent='Archiv je nedostupný.';}
});

async function cachedPoint(cache,url,signal,ttl) {
  const prior=cache.get(url.href);
  if (prior && Date.now()-prior.time<ttl) return prior.data;
  const data=await getJSON(url,signal);
  if (data?.hourly?.time?.length) {
    cache.set(url.href,{data,time:Date.now()});
    if (cache.size>10) cache.delete(cache.keys().next().value);
  }
  return data;
}

$('radiation-load').addEventListener('click',async ()=>{
  if (!point) return;
  const button=$('radiation-load');
  radiation?.abort();
  const controller=new AbortController();
  radiation=controller;
  button.disabled=true;
  const state=$('radiation-status');
  state.textContent='Načítám satelitní odhady…';
  const date=offset=>new Date(Date.now()-offset*86400000).toISOString().slice(0,10);
  const fields=['shortwave_radiation','direct_radiation','diffuse_radiation','direct_normal_irradiance',
    'global_tilted_irradiance','shortwave_radiation_clear_sky','sunshine_duration'];
  const url=new URL('https://satellite-api.open-meteo.com/v1/archive');
  url.search=new URLSearchParams({latitude:point.latitude,longitude:point.longitude,timezone:'GMT',
    start_date:date(2),end_date:date(1),hourly:fields.join(','),tilt:0});
  try {
    const {hourly,hourly_units}=await cachedPoint(radiationCache,url,controller.signal,3600000);
    if (controller.signal.aborted) return;
    if (!Array.isArray(hourly?.time) || !hourly.shortwave_radiation?.some(Number.isFinite) ||
        hourly_units?.shortwave_radiation!=='W/m²') throw new Error('Radiation unavailable');
    const daily=new Map();
    hourly.time.forEach((time,index)=>{
      const day=time.slice(0,10);
      if (!daily.has(day)) daily.set(day,[]);
      daily.get(day).push(hourly.shortwave_radiation[index]);
    });
    state.textContent='Družicový odhad · denní globální záření '+[...daily].map(([day,values])=>{
      const sum=values.length===24 ? total(values) : null;
      return day+' '+n(sum===null ? null : sum/1000,'kWh/m²');
    }).join(' · ');
    table('radiation',['Čas UTC','Globální','Přímé','Difuzní','Přímé normálové','Sklon 0°','Jasná obloha','Svit (min)'],
      hourly.time.map((time,i)=>[time.replace('T',' '),...fields.map(key=>{
        const unit=key==='sunshine_duration' ? 's' : 'W/m²';
        const value=hourly_units?.[key]===unit ? hourly[key]?.[i] : null;
        return key==='sunshine_duration' ? n(Number.isFinite(value) ? value/60 : null) : n(value,'W/m²');
      })]));
  } catch {
    if (!controller.signal.aborted) {
      $('radiation').replaceChildren();
      state.textContent='Družicový odhad pro polohu a termín není dostupný.';
    }
  } finally {if (radiation===controller) button.disabled=false;}
});

function defaults() {
  const activity=catalog.activities.find(item=>item.id===$('activity').value);
  for (const key of limitKeys) $('limits').elements[key].value=activity[key];
}

for (const id of ['limits','indices']) $(id).addEventListener('submit',event=>{
  event.preventDefault();
  const values=formValues($('indices'));
  if (values.cap!=='' && Number(values.cap)<Number(values.base)) {
    $('indices').elements.cap.setCustomValidity('Horní mez musí být alespoň rovna základu GDD.');
    $('indices').elements.cap.reportValidity();
    return;
  }
  writeStorage('atmos-agro-settings',{indices:values,limits:formValues($('limits')),activity:$('activity').value,profile:$('profile').value});
  if (data) render();
});
$('indices').elements.cap.addEventListener('input',event=>event.target.setCustomValidity(''));
$('indices').elements.base.addEventListener('input',()=>$('indices').elements.cap.setCustomValidity(''));

function savePlaces(next) {
  if (!writeStorage(storage,next)) {
    $('storage-status').textContent='Místa se nepodařilo uložit.';
    return;
  }
  places=next;
  showPlaces();
}

function showPlaces() {
  $('places').replaceChildren(...places.map((place,index)=>{
    const item=node('li'), open=node('button',place.name), remove=node('button','Odebrat');
    open.onclick=()=>selectPlace(place);
    remove.onclick=()=>savePlaces(places.filter((_,i)=>i!==index));
    remove.setAttribute('aria-label','Odebrat '+place.name);
    item.append(open,' ',remove);
    return item;
  }));
}

$('save').addEventListener('submit',event=>{
  event.preventDefault();
  const values=formValues($('point'));
  try {
    savePlaces(readPlaces([...places,{name:formValues(event.currentTarget).name,
      ...coordinates(Number(values.latitude),Number(values.longitude))}]));
  } catch {$('storage-status').textContent='Zkontrolujte souřadnice, název a limit 50 míst.';}
});
$('backup').onclick=()=>{
  const link=node('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify({schemaVersion:1,places})],{type:'application/json'}));
  link.download='atmos-agro-zaloha.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
$('import').addEventListener('change',async event=>{
  const file=event.target.files[0];
  if (!file) return;
  try {
    if (file.size>128000) throw new Error('Backup size');
    const backup=JSON.parse(await file.text());
    if (backup.schemaVersion!==1) throw new Error('Backup version');
    savePlaces(readPlaces([...places,...readPlaces(backup.places)]));
  } catch {$('storage-status').textContent='Záloha má neplatný formát nebo je příliš velká.';}
  event.target.value='';
});

try {
  catalog=await getJSON(new URL('../api/v2/agro/catalog.json',location.href));
  $('profile').replaceChildren(...catalog.profiles.map(({cs,id})=>new Option(cs,id)));
  $('activity').replaceChildren(...catalog.activities.map(({cs,id})=>new Option(cs,id)));
  const saved=readStorage('atmos-agro-settings',{});
  if (catalog.profiles.some(item=>item.id===saved.profile)) $('profile').value=saved.profile;
  if (catalog.activities.some(item=>item.id===saved.activity)) $('activity').value=saved.activity;
  defaults();
  for (const [form,settings] of [['indices',saved.indices],['limits',saved.limits]]) {
    for (const [key,value] of Object.entries(settings ?? {})) {
      if ($(form).elements[key]?.type==='number') $(form).elements[key].value=value;
    }
  }
  $('activity').onchange=()=>{defaults();if (data) render();};
  $('profile').onchange=()=>{
    if ($('profile').value==='bees') {$('activity').value='hives';defaults();}
    if (data) render();
  };
  showPlaces();
  load({latitude:48.81,longitude:16.64,name:'Mikulov'});
} catch {$('status').textContent='Katalog Atmos Agro je nedostupný.';}

function displayPlots() {
  $('plots').replaceChildren(...farmPlots.map((feature,index)=>{
    const item=node('li',feature.properties.name+' · přibližně '+n(feature.properties.area,'ha')+' ');
    const remove=node('button','Odebrat');
    remove.onclick=()=>savePlots(farmPlots.filter((_,i)=>i!==index));
    remove.setAttribute('aria-label','Odebrat '+feature.properties.name);
    item.append(remove);
    return item;
  }));
}
function savePlots(features) {
  if (!writeStorage('atmos-agro-plots',features)) {
    $('plots-status').textContent='Pozemky se nepodařilo uložit.';
    return;
  }
  farmPlots=features;
  displayPlots();
  $('plots-status').textContent='';
}
$('plot-import').addEventListener('change',async event=>{
  const file=event.target.files[0];
  if (!file) return;
  try {
    if (file.size>400000) throw new RangeError('GeoJSON file');
    const features=plots(JSON.parse(await file.text()));
    savePlots(plots({type:'FeatureCollection',features:[...farmPlots,...features]}));
  } catch {$('plots-status').textContent='Soubor musí obsahovat GeoJSON FeatureCollection uzavřených polygonů do 400 kB a celkem nejvýše 50 pozemků.';}
  event.target.value='';
});
$('plot-export').onclick=()=>{
  const link=node('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify({type:'FeatureCollection',features:farmPlots})],{type:'application/geo+json'}));
  link.download='atmos-pozemky.geojson';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
let farmPlots=[];
try {farmPlots=plots({type:'FeatureCollection',features:readStorage('atmos-agro-plots',[])});} catch {}
displayPlots();
