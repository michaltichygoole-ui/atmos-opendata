const features = 'openmaptiles';

export function basemapStyle() {
  const dark = document.documentElement.dataset.theme ?
    document.documentElement.dataset.theme==='dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  return {version:8,
    glyphs:'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources:{[features]:{type:'vector',url:'https://tiles.openfreemap.org/planet',maxzoom:5,
      attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}},
    layers:[
      {id:'base-land',type:'background',paint:{'background-color':dark ? '#223334' : '#e3e9d8'}},
      {id:'base-water',type:'fill',source:features,'source-layer':'water',paint:{'fill-color':dark ? '#172e40' : '#acd2e1'}},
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
        paint:{'text-color':'#eaf9f4','text-halo-color':'#173037','text-halo-width':1.4}},
    ]};
}
