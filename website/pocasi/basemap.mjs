import {language} from './i18n.mjs';

const features = 'openmaptiles';
const name = ['coalesce',['get','name:'+language],['get','name_'+language],['get','name'],['get','name:latin'],''];
const primaryRoads = ['trunk','primary','secondary','tertiary'];
const localRoads = ['minor','service','track','path'];
const food = ['restaurant','cafe','fast_food','pub','bar','biergarten'];
const amenities = [...food,'hotel','hostel','shelter','drinking_water','toilets','supermarket','convenience','pharmacy'];

function roadNames(id,classes,minzoom,paint) {
  return {id,type:'symbol',source:features,'source-layer':'transportation_name',minzoom,
    filter:['all',['match',['get','class'],classes,true,false],['!=',name,'']],
    layout:{'symbol-placement':'line','symbol-spacing':230,'text-field':name,'text-font':['Noto Sans Regular'],
      'text-size':11,'text-padding':4,'text-max-angle':40},paint};
}

function pointNames(id,classes,minzoom,paint) {
  return {id,type:'symbol',source:features,'source-layer':'poi',minzoom,
    filter:['all',['!=',name,''],['any',['match',['get','class'],classes,true,false],
      ['match',['get','subclass'],classes,true,false]]],
    layout:{'text-field':['concat','• ',name],'text-font':['Noto Sans Regular'],'text-size':11,'text-padding':5,
      'text-variable-anchor':['top','bottom','left','right'],'text-radial-offset':.35,
      'symbol-sort-key':['coalesce',['get','rank'],99]},paint};
}

export function basemapStyle() {
  const dark = document.documentElement.dataset.theme ?
    document.documentElement.dataset.theme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const roadPaint={'text-color':dark ? '#e5eceb' : '#263f43',
    'text-halo-color':dark ? '#213236' : '#f6f7ee','text-halo-width':1.4};
  const poiPaint={...roadPaint,'text-color':dark ? '#ffddab' : '#673c1f'};
  return {version:8,transition:{duration:matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160,delay:0},
    glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources:{[features]:{type:'vector',url:'https://tiles.openfreemap.org/planet',
      attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},
    layers:[
      {id:'base-land',type:'background',paint:{'background-color':dark ? '#35423e' : '#ebece2'}},
      {id:'base-water',type:'fill',source:features,'source-layer':'water',paint:{'fill-color':dark ? '#081e36' : '#add2e7'}},
      {id:'base-shore',type:'line',source:features,'source-layer':'water',
        paint:{'line-color':dark ? '#7898ab' : '#557e94','line-opacity':.78,
          'line-width':['interpolate',['linear'],['zoom'],0,.35,6,.85,12,1.35]}},
      {id:'base-roads',type:'line',source:features,'source-layer':'transportation',minzoom:8,
        paint:{'line-color':dark ? '#677a78' : '#aeb7a6','line-opacity':.52,'line-width':['interpolate',['linear'],['zoom'],8,.25,15,2]}},
      {id:'base-borders',type:'line',source:features,'source-layer':'boundary',
        filter:['<=',['get','admin_level'],4],
        paint:{'line-color':'#edf5e6','line-opacity':.52,'line-width':['interpolate',['linear'],['zoom'],3,.65,9,1.15]}},
      {id:'base-places',type:'symbol',source:features,'source-layer':'place',
        filter:['match',['get','class'],['country','city','town','village'],true,false],
        layout:{'text-field':['coalesce',['get','name:latin'],['get','name']], 'text-font':['Noto Sans Regular'],
          'text-size':['interpolate',['linear'],['zoom'],3,11,11,13], 'text-padding':4,
          'symbol-sort-key':['coalesce',['get','rank'],9]},
        paint:{'text-color':dark ? '#eaf9f4' : '#263f43','text-halo-color':dark ? '#173037' : '#eef6f5','text-halo-width':1.4}},
      roadNames('base-major-names',primaryRoads,13,roadPaint),
      roadNames('base-local-names',localRoads,15,roadPaint),
      pointNames('base-food',food,15,poiPaint),
      pointNames('base-amenities',amenities.filter(kind=>!food.includes(kind)),16,poiPaint),
    ]};
}
