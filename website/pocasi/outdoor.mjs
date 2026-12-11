import {language,locale,t} from './i18n.mjs';
import {formatMeasure,readStorage,writeStorage} from './units.mjs';
import {out} from './outdoor-strings.mjs';

const root = new URL('../outdoor/v1/', import.meta.url);
const settingsKey = 'atmos-outdoor-v1';
const defaults = {hiking:true, signs:true, difficulty:false};
const validRegion = /^[a-z0-9]+(?:[/-][a-z0-9]+)*$/;
const validVersion = /^\d{8}T\d{6}Z$/;
const labels = new Intl.DateTimeFormat(locale, {dateStyle:'medium',timeStyle:'short'});
const coords = point => point.map(value=>value.toFixed(5)).join(', ');
const name = (properties, fallback) => properties['name:'+language] || properties.name || properties.ref || fallback;
const areaPath = region => 'data/'+region.region_id+'/'+region.dataset_version+'/';

function element(tag, value) {
  const result = document.createElement(tag);
  if (value) result.textContent = value;
  return result;
}

async function json(path, signal) {
  const timeout=AbortSignal.timeout(12000);
  const response = await fetch(new URL(path, root), {signal:signal ? AbortSignal.any([signal,timeout]) : timeout});
  if (!response.ok) throw new Error('Outdoor data unavailable');
  if (path.endsWith('.json.gz')) {
    const decoded = response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Response(decoded).json();
  }
  return response.json();
}

export function relevant(bounds, [west,south,east,north]) {
  if (bounds.getSouth()>north || bounds.getNorth()<south) return false;
  const left = bounds.getWest(), right = bounds.getEast();
  return [-360,0,360].some(shift=>left<=east+shift && right>=west+shift);
}

export function routePoints(detail, maximum=18) {
  // Sample existing member vertices interpolated within each way. Gaps add no travel distance.
  const groups = detail.segments.flatMap(segment=>segment.parts.map(part=>
    segment.role==='backward' || segment.role==='reverse' ? part.slice().reverse() : part));
  const edges = [];
  let distance = 0;
  for (const group of groups) {
    for (let i=1;i<group.length;i++) {
      const [a,b] = [group[i-1],group[i]];
      const dlon = ((b[0]-a[0]+540)%360)-180;
      const length = 111.195*Math.hypot(b[1]-a[1],dlon*Math.cos((a[1]+b[1])*Math.PI/360));
      if (length>0) edges.push({a,b,dlon,length,start:distance});
      distance += length;
    }
  }
  if (!edges.length) return [];
  const count = Math.min(maximum, Math.max(2, Math.ceil(distance/2)+1));
  let index = 0;
  return Array.from({length:count}, (_,i)=>{
    const km = i*distance/(count-1);
    while (index+1<edges.length && edges[index].start+edges[index].length<km) index++;
    const {a,b,dlon,length,start} = edges[index];
    const fraction = Math.max(0,Math.min(1,(km-start)/length));
    return {lon:((a[0]+dlon*fraction+540)%360)-180,lat:a[1]+(b[1]-a[1])*fraction,km};
  });
}

function routeMark(tags) {
  const tokens = (tags['osmc:symbol'] ?? '').split(':');
  if (tokens.length < 2) return null;
  const canvas = element('canvas');
  canvas.width=60; canvas.height=42;
  canvas.className='outdoor-mark';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',tags['osmc:symbol']);
  const context=canvas.getContext('2d');
  if (!context) return null;
  const color=value=>/^(?:red|blue|green|yellow|white|black|orange|purple|brown|gray|grey)$/i.test(value)
    ? value : null;
  const base=color(tokens[1].split('_')[0]);
  if (!base) return null;
  context.fillStyle=base;context.fillRect(0,0,60,42);
  let drawn=false;
  for (const token of tokens.slice(2,4)) {
    const [ink,shape]=token.split('_');
    if (!color(ink)) continue;
    context.fillStyle=ink;
    context.beginPath();
    if (shape==='bar' || shape==='stripe') context.rect(0,16,60,10);
    else if (shape==='circle' || shape==='dot') context.arc(30,21,shape==='dot'?6:12,0,Math.PI*2);
    else if (shape==='triangle') {
      context.moveTo(30,7);context.lineTo(45,34);context.lineTo(15,34);context.closePath();
    } else if (shape==='cross') {
      context.rect(25,6,10,30);context.rect(15,16,30,10);
    } else if (shape==='rectangle' || shape==='square') context.rect(18,9,24,24);
    else if (shape==='diamond') {
      context.moveTo(30,5);context.lineTo(45,21);context.lineTo(30,37);context.lineTo(15,21);context.closePath();
    } else if (shape==='shell') {
      context.moveTo(30,34);
      context.arc(30,24,16,Math.PI,0);
      context.closePath();
    } else continue;
    drawn=true;
    if (token.endsWith('_line')) {
      context.strokeStyle=ink;context.lineWidth=3;context.stroke();
    } else context.fill();
  }
  const text = tokens.find((token,index)=>index>=3 && /^[\p{L}\p{N}]{1,6}$/u.test(token)
    && color(tokens[index+1]));
  if (text) {
    context.fillStyle=color(tokens[tokens.indexOf(text)+1]);
    context.font='bold 15px sans-serif';context.textAlign='center';context.textBaseline='middle';
    context.fillText(text,30,21,54);
  }
  return drawn || text ? canvas : null;
}

function panelFields(fields) {
  const list = element('dl');
  for (const [label,value] of fields) {
    if (value===undefined || value===null || value==='') continue;
    list.append(element('dt',out(label)),element('dd',value));
  }
  return list;
}

export async function activateOutdoor(map, toggle) {
  const panel = document.getElementById('outdoor-panel');
  const status = document.getElementById('outdoor-coverage');
  panel.querySelector('a').href += '?lang='+language;
  const detail = document.getElementById('outdoor-detail');
  const view = document.getElementById('outdoor-content');
  const dock = document.querySelector('.atlas-dock');
  new ResizeObserver(()=>{
    detail.style.setProperty('--outdoor-dock-height',dock.getBoundingClientRect().height+'px');
  }).observe(dock);
  document.getElementById('outdoor-controls').open = matchMedia('(min-width:901px)').matches;
  const closeButton = document.getElementById('outdoor-close');
  const active = new Map(), interactive = new Map();
  if (map) maplibregl.addProtocol('atmos-outdoor',async ({url},controller)=>{
    const response=await fetch(url.replace(/^atmos-outdoor:/,location.protocol),{signal:controller.signal});
    if (response.status===404) return {data:new ArrayBuffer(0)};
    if (!response.ok) throw new Error('Outdoor tile unavailable');
    const decoded=response.body.pipeThrough(new DecompressionStream('gzip'));
    return {data:await new Response(decoded).arrayBuffer()};
  });
  let selected, controller, regions, style, earthOpacity;
  const opacity = document.getElementById('atlas-opacity');
  let prefs = {...defaults,...readStorage(settingsKey,{})};
  const inputs = new Map(Object.keys(defaults).map(key=>[key,document.getElementById('outdoor-'+key)]));
  const enabled = ()=>toggle.getAttribute('aria-pressed')==='true';
  const save = ()=>writeStorage(settingsKey,prefs);
  function close() {
    controller?.abort();
    detail.hidden=true;
    selected=undefined;
    highlight();
  }
  function applyPrefs() {
    for (const [key,input] of inputs) input.checked=prefs[key];
    for (const {id,group} of interactive.values()) {
      if (map.getLayer(id)) map.setLayoutProperty(id,'visibility',enabled() && prefs[group] ? 'visible':'none');
    }
    if (selected && !prefs[selected.sign?'signs':'hiking']) close();
  }
  for (const [key,input] of inputs) input.addEventListener('change',()=>{
    prefs[key]=input.checked; save(); applyPrefs();
  });
  function setOpacity(value) {
    opacity.value=String(value);
    opacity.dispatchEvent(new Event('input'));
  }
  opacity.addEventListener('input',()=>{
    if (enabled()) {prefs.opacity=opacity.valueAsNumber;save();}
  });
  document.getElementById('outdoor-reset').addEventListener('click',()=>{
    prefs={...defaults};setOpacity(65);save();applyPrefs();
  });
  closeButton.addEventListener('click',()=>{close();toggle.focus();});
  detail.addEventListener('keydown',event=>{
    if (event.key==='Escape') {event.stopPropagation();close();map?.getCanvas().focus();}
  });
  function highlight() {
    for (const id of active.keys()) {
      const layer = id+'-selection';
      if (map?.getLayer(layer)) map.setFilter(layer,['==',['get','osm_id'],selected?.sign?'':selected?.id ?? '']);
    }
  }
  function remove(id) {
    for (const [key,layer] of interactive) {
      if (layer.source!==id) continue;
      map.removeLayer(key);
      interactive.delete(key);
    }
    map.removeSource(id);
    active.delete(id);
  }
  function install(region) {
    const id = 'outdoor-'+region.region_id.replaceAll('/','--');
    if (active.has(id)) return;
    const url = new URL(areaPath(region),root).href.replace(/^https?:/,'atmos-outdoor:');
    map.addSource(id,{
      type:'vector',tiles:[url+'tiles/{z}/{x}/{y}.pbf.gz'],minzoom:region.minzoom,maxzoom:region.maxzoom,
      bounds:region.bounding_box.map((n,i)=>i%2 ? Math.max(-85.051,Math.min(85.051,n)) : n),
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    });
    active.set(id,region);
    for (const template of style.layers) {
      const {metadata,...spec} = template;
      const layer = {...spec,id:id+'-'+spec.id,source:id};
      if (layer.id.endsWith('-sign-labels')) layer.layout={...layer.layout,
        'text-field':['coalesce',['get','name:'+language],['get','name'],['get','ref'],'']};
      map.addLayer(layer,'base-places');
      interactive.set(layer.id,{id:layer.id,source:id,group:metadata.group,hit:metadata.hit,region});
    }
  }
  function sync() {
    if (!map || !regions || !map.getLayer('base-places')) return;
    const bounds = map.getBounds();
    const visible = regions.filter(region=>(region.coverage_bounds ?? [region.bounding_box]).some(box=>relevant(bounds,box)));
    const wanted = enabled() && map.getZoom()>=6 ? visible : [];
    for (const [id,region] of active) if (!wanted.includes(region)) remove(id);
    for (const region of wanted) install(region);
    applyPrefs();
    highlight();
    status.textContent = !visible.length ? out('unavailable') : [
      visible.map(region=>region.region_name).join(', '),
      map.getZoom()<6 ? out('zoom') : '',
      visible.some(region=>region.coverage_status==='stale' || Date.now()-Date.parse(region.source_updated_at) >
        (7+(region.interval_days ?? 30))*86400000) ? out('stale') : '',
      visible.some(region=>region.coverage_status==='partial') ? out('partial') : '',
      !navigator.onLine ? out('saved') : '',
    ].filter(Boolean).join(' · ');
  }
  function hits(point) {
    const layers = [...interactive.values()].filter(layer=>layer.hit && prefs[layer.group]).map(layer=>layer.id);
    if (!enabled() || !layers.length) return [];
    return map.queryRenderedFeatures([[point.x-7,point.y-7],[point.x+7,point.y+7]],{layers});
  }
  async function show(feature, nearby, location) {
    controller?.abort();
    controller = new AbortController();
    const {signal} = controller;
    const properties = feature.properties;
    const region = interactive.get(feature.layer.id).region;
    const sign = feature.sourceLayer==='signs';
    const id = properties.osm_id;
    const position = sign ? feature.geometry.coordinates : [location.lng,location.lat];
    selected={id,sign};
    highlight();
    detail.hidden=false;
    const title = document.getElementById('outdoor-title');
    title.textContent=name(properties,sign ? out(properties.information) : out('route'));
    const link = element('a',out('source'));
    link.href='https://www.openstreetmap.org/'+(sign?'node/':'relation/')+encodeURIComponent(id);
    link.target='_blank'; link.rel='noopener';
    const place = element('button',out('weather'));
    place.type='button';
    place.onclick=()=>{window.atmosSelectPlace(position[1],position[0],{name:title.textContent});
      document.querySelector('.open-forecast')?.click();};
    const updated = labels.format(new Date(region.source_updated_at));
    const routeFields = tags=>panelFields([
      ['ref',tags.ref],['network',tags.network && out(tags.network)],['symbol',tags['osmc:symbol'] ?? tags.symbol],
      ['operator',tags.operator],['distance',tags.distance],['ascent',tags.ascent],['descent',tags.descent],
      ['character',tags.pilgrimage ?? (tags.roundtrip==='yes' ? out('loop') : undefined)],
      ['updated',updated],
    ]);
    const fields = sign ? panelFields([
      ['signs',out(properties.information)],['ref',properties.ref],['elevation',properties.ele],
      ['destination',properties.destination],['direction',properties.direction],['operator',properties.operator],
      ['recorded',properties.relations],['positions',coords(position)],['updated',updated],
    ]) : routeFields(properties);
    const choices = element('div');
    choices.className='outdoor-choices';
    const routes = new Set([id]);
    for (const item of nearby) {
      const ref=item.properties.osm_id;
      if (item.sourceLayer!=='hiking' || routes.has(ref)) continue;
      routes.add(ref);
      const button=element('button',name(item.properties,out('route')+' '+ref));
      button.type='button';button.onclick=()=>show(item,nearby,location);
      choices.append(button);
    }
    if (choices.childElementCount) choices.prepend(element('small',out('routeSelection')));
    view.replaceChildren(fields,choices,link,place);
    if (sign) return;
    try {
      const record = await json(areaPath(region)+'routes/'+encodeURIComponent(id)+'.json.gz',signal);
      if (signal.aborted) return;
      const routeInfo=routeFields(record.tags);
      fields.replaceWith(routeInfo);
      const attributes=record.segments.find(segment=>String(segment.id)===properties.way_id)?.tags;
      if (attributes) {
        const segment=panelFields([
          ['difficulty',attributes.sac_scale],['visibility',attributes.trail_visibility],['surface',attributes.surface],
          ['smoothness',attributes.smoothness],['incline',attributes.incline],['access',attributes.access],
          ['foot',attributes.foot],['wheelchair',attributes.wheelchair],['seasonal',attributes.seasonal],
        ]);
        if (segment.childElementCount) routeInfo.after(element('h3',out('section')),segment);
      }
      const mark=routeMark(record.tags);
      if (mark) view.prepend(mark);
      if (record.missing.length) view.append(element('p',out('incomplete')));
      const conditions=element('details'); conditions.className='outdoor-conditions';
      conditions.append(element('summary',out('routeWeather')));
      view.append(conditions);
      conditions.addEventListener('toggle',async ()=>{
        if (!conditions.open || conditions.childElementCount>1 || signal.aborted) return;
        const {setupConditions} = await import('./outdoor-weather.mjs');
        if (!signal.aborted) setupConditions(conditions,routePoints(record),signal,element,out,t,formatMeasure);
      },{once:false});
    } catch {if (!signal.aborted) view.append(element('p',out('noDetail')));}
  }
  function change() {
    panel.hidden=!enabled();
    if (enabled()) {
      earthOpacity=opacity.valueAsNumber;
      if (Number.isFinite(prefs.opacity)) setOpacity(prefs.opacity);
    } else {
      if (Number.isFinite(earthOpacity)) setOpacity(earthOpacity);
      close();
      if (map) map.getCanvas().style.cursor='';
    }
    if (!map) status.textContent=out('unsupported');
    else sync();
  }
  toggle.addEventListener('click',change);
  change();
  if (!map) return;
  status.textContent=out('loading');
  try {
    const [manifest, spec] = await Promise.all([json('manifest.json'),json('styles/hiking.json')]);
    if (manifest.schema_version!==1) throw new Error('Unsupported manifest');
    regions=manifest.regions.filter(r=>validRegion.test(r.region_id) && validVersion.test(r.dataset_version) &&
      Array.isArray(r.bounding_box) && r.bounding_box.length===4 && r.bounding_box.every(Number.isFinite));
    style=spec;
  } catch {
    status.textContent=out('unavailable');
    return;
  }
  map.on('moveend',sync);
  map.on('load',sync);
  window.addEventListener('online',sync);
  window.addEventListener('offline',sync);
  map.on('mousemove',event=>{if (enabled()) map.getCanvas().style.cursor=hits(event.point).length?'pointer':'';});
  map.outdoorPick = event=>{
    const candidates=hits(event.point);
    if (!candidates.length) return false;
    show(candidates.find(item=>item.sourceLayer==='signs') ?? candidates[0],candidates,event.lngLat);
    return true;
  };
  map.getCanvas().addEventListener('keydown',event=>{
    if (event.key!=='Enter' || !enabled()) return;
    const canvas=map.getCanvas();
    const point=[canvas.clientWidth/2,canvas.clientHeight/2];
    if (map.outdoorPick({point:{x:point[0],y:point[1]},lngLat:map.unproject(point)})) {
      event.preventDefault();
      closeButton.focus();
    }
  });
  sync();
}
