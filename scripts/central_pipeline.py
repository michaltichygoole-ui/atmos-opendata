"""Build and validate a complete immutable Atmos Pages generation."""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import shutil
import time
import urllib.request

import numpy as np
from PIL import Image

from refresh_atlas import GRID, HOURS, LAYERS, fetch_all, snapshots, transient_error
from refresh_marine import fetch_marine
from adaptive_weather import POLICY, recipe

SCHEMA = 2
MAX_SITE_BYTES = 120 * 1024**2
MAX_ASSET_BYTES = 4 * 1024**2
ARTIFACT = re.compile(r'^\d{8}T\d{6}Z-[\w-]+\.(?:png|webp|json|bin)$')
LICENSE = 'https://creativecommons.org/licenses/by/4.0/'


def write(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n')


def iso(date):
    return date.isoformat()


def input_fingerprint(stamps, weather, marine):
    digest = hashlib.sha256(np.asarray(stamps,dtype='<i8').tobytes())
    for values in (weather,marine):
        digest.update(np.asarray(values,dtype='<f4').tobytes())
    return digest.hexdigest()


def read_previous(url):
    if not url:
        return {}
    try:
        with urllib.request.urlopen(url,timeout=10) as stream:
            data = json.loads(stream.read(65536))
            return data if isinstance(data,dict) else {}
    except (OSError,ValueError):
        return {}


def inventory(directory):
    items = {}
    for path in sorted(directory.iterdir()):
        if path.name=='manifest.json':
            continue
        if not path.is_file() or not ARTIFACT.fullmatch(path.name):
            raise ValueError(f'Unexpected atlas artifact {path.name}')
        body = path.read_bytes()
        if not body or len(body)>MAX_ASSET_BYTES:
            raise ValueError(f'Invalid asset length: {path.name}')
        if path.suffix in {'.png','.webp'}:
            with Image.open(path) as image:
                image.verify()
        items[path.name] = {'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest(),
                            'format':path.suffix[1:]}
    return items


def validate_assets(atlas, items):
    for index,_ in enumerate(atlas['times']):
        for area,grid in atlas['regions'].items():
            prefix = f"{atlas['version']}-{area}"
            atmospheric = [*atlas['layers'],'isobars']
            fields = atmospheric + (atlas['marine']['layers'] if area=='world' else [])
            for layer in fields:
                variants = [layer]
                if area!='czechia' and (layer=='isobars' or LAYERS.get(layer,{}).get('threshold') is not None):
                    variants.append(layer+'-masked')
                for name in variants:
                    quadrants = ('',) if area=='world' else ('','-q0','-q1','-q2','-q3')
                    for suffix in ('png','webp'):
                        for quadrant in quadrants:
                            filename = f'{prefix}-{name}-{index}{quadrant}.{suffix}'
                            if filename not in items:
                                raise ValueError(f'Missing {filename}')
            for field in [*atlas['numericLayers'],'vectors',*(atlas['marine']['layers'] if area=='world' else [])]:
                field_name = field if field=='vectors' else field+'-values'
                expected = grid['width']*grid['height']*(4 if field=='vectors' else 2)
                if items.get(f'{prefix}-{field_name}-{index}.bin',{}).get('bytes')!=expected:
                    raise ValueError(f'Invalid binary shape for {area}/{field}/{index}')
        prefix = atlas['version']
        if f'{prefix}-cities-{index}.json' not in items:
            raise ValueError(f'Missing legacy city data at index {index}')
        if not all(f'{prefix}-{index}-city-{cell}.json' in items for cell in atlas['cityCells']):
            raise ValueError(f'Missing city data at index {index}')
        world = atlas['regions']['world']
        if items.get(f'{prefix}-world-current-vectors-{index}.bin',{}).get('bytes')!=world['width']*world['height']*4:
            raise ValueError(f'Invalid current vectors at index {index}')


def publish_catalog(site, fingerprint, adaptive=None, metrics=None):
    directory = site/'pocasi/data/atlas'
    atlas = json.loads((directory/'manifest.json').read_text())
    v1 = json.loads((site/'api/v1/map-layers.json').read_text())
    root = site/'api/v2'
    root.mkdir(parents=True,exist_ok=True)
    items = inventory(directory)
    validate_assets(atlas,items)
    created = dt.datetime.fromisoformat(atlas['created'])
    expiry = dt.datetime.fromisoformat(atlas['times'][-1])+dt.timedelta(hours=3)
    version = atlas['version']
    common = {'schemaVersion':SCHEMA,'generation':version,'processedAt':iso(created),'expiresAt':iso(expiry)}
    forecast = {'source':'Open-Meteo','id':'ecmwf_ifs025','model':atlas['model'],'modelRunAt':None,
                'license':LICENSE,'validAt':atlas['times'],'regions':atlas['regions']}
    path = '../../pocasi/data/atlas/'
    binary = {'format':'int16le','missing':-32768,'scale':0.1,'order':'north-to-south rows, west-to-east columns'}
    ocean = dict(forecast,id='open-meteo-marine',model=atlas['marine']['model'],regions={'world':atlas['regions']['world']},
        layers=atlas['marine']['layers'],
        attribution='Open-Meteo Marine · includes ECMWF and Météo-France / E.U. Copernicus Marine Service products',
        projection='EPSG:3857',gridProjection='EPSG:4326',config='../../pocasi/marine-config.json',
        rasterTemplate=path+'{generation}-world-{layer}-{index}.webp',
        numericTemplate=path+'{generation}-world-{layer}-values-{index}.bin',encoding=binary,
        currentVectorTemplate=path+'{generation}-world-current-vectors-{index}.bin',currentVectorUnit='m/s')
    docs = {
        'manifest': {'atlas':path+'manifest.json','atlasSnapshot':atlas,'inputSha256':fingerprint,
                    'adaptive':adaptive,'policy':'update-policy.json','endpoints':{name:name+'.json' for name in ('layers','models','radar','satellite','marine','cities','availability','health','licenses','inventory','operations')}},
        'layers': {'forecast':forecast,'layers':[ *atlas['layers'],'isobars'],'numericLayers':atlas['numericLayers'],
                   'config':'../../pocasi/atlas-config.json','projection':'EPSG:3857','gridProjection':'EPSG:4326','format':'webp',
                   'rasterTemplate':path+'{generation}-{area}-{layer}-{index}.webp',
                   'quadrantTemplate':path+'{generation}-{area}-{layer}-{index}-q{quadrant}.webp',
                   'numericTemplate':path+'{generation}-{area}-{layer}-values-{index}.bin',
                   'windTemplate':path+'{generation}-{area}-vectors-{index}.bin','windUnit':'m/s','encoding':binary},
        'models': {'items':[forecast,{k:ocean[k] for k in ('id','model','source','modelRunAt','license','validAt','regions')}]},
        'marine': ocean,
        'cities': {'model':forecast['id'],'license':LICENSE,'validAt':atlas['times'],'degreesPerCell':30,'cells':atlas['cityCells'],
                   'template':path+'{generation}-{index}-city-{cell}.json',
                   'columns':['id','name','localName','latitude','longitude','minZoom','weather'],
                   'weatherColumns':['temperature_c','wind_speed_kmh','wind_from_degrees','wmo_code','wind_gust_kmh']},
        'radar': {'mode':'provider-live','items':[o for o in v1['observations'] if o['kind'].startswith('radar')]},
        'satellite': {'mode':'provider-live','items':[o for o in v1['observations'] if not o['kind'].startswith('radar')]},
        'availability': {'forecast':'published','marine':'published','cities':'published','radar':'provider-live','satellite':'provider-live'},
        'health': {'status':'validated','forecastAndMarineValidUntil':iso(expiry),'observations':'provider-live'},
        'licenses': {'forecast':LICENSE,'marine':LICENSE,'terms':'https://open-meteo.com/en/terms',
                     'coastline':'https://www.naturalearthdata.com/about/terms-of-use/'},
        'operations': {'mode':(adaptive or {}).get('mode'),'metrics':metrics,'budgetMiB':(adaptive or {}).get('budgetMiB'),
                       'publishedProducts':len(atlas['layers'])+len(atlas['marine']['layers'])+1,
                       'availability':{'radar':'provider','satellite':'provider','nowcast':'unavailable','models':'atlas','agro':'point','static':'repository'}},
        'inventory': {'base':path,'assetCount':len(items),'assetBytes':sum(i['bytes'] for i in items.values()),'assets':items},
    }
    for key,value in docs.items():
        write(root/f'{key}.json',{**common,**value})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site',type=Path,required=True)
    parser.add_argument('--origin',default='https://github.com/michaltichygoole-ui/atmos-opendata')
    parser.add_argument('--previous')
    parser.add_argument('--profile-points',type=Path)
    parser.add_argument('--saved-weather',type=Path)
    parser.add_argument('--saved-marine',type=Path)
    parser.add_argument('--plan',type=Path)
    parser.add_argument('--encoding-cache',type=Path)
    args = parser.parse_args()
    adaptive = json.loads(args.plan.read_text()) if args.plan else {'mode':'balanced','budgetMiB':POLICY['budget']['siteMiB'],'recipe':recipe()}
    if not adaptive.get('mode'):
        parser.error('no mode fits the configured budget')
    counters={'forecastRequests':0,'marineRequests':0}
    mode = adaptive['mode']
    clock = time.perf_counter()
    if bool(args.saved_weather)!=bool(args.saved_marine):
        parser.error('both saved inputs are required for an offline profile')
    if args.saved_weather:
        with np.load(args.saved_weather) as weather, np.load(args.saved_marine) as ocean:
            stamps = weather['times'].tolist()
            rows = dict(zip(map(tuple,weather['points'].tolist()),weather['values']))
            ocean_values,marine_bytes = ocean['data'],int(ocean['source_bytes'])
            if ocean['times'].tolist()!=stamps:
                raise ValueError('Saved source clocks are incompatible')
            weather_bytes = int(weather['source_bytes']) if 'source_bytes' in weather else None
    else:
        start = dt.datetime.now(dt.timezone.utc).replace(minute=0,second=0,microsecond=0)
        stamps,rows,weather_bytes = fetch_all(args.origin,start,counters)
        time.sleep(10) # Preserve the shared request budget across provider endpoints.
        ocean_values,marine_bytes = fetch_marine(args.origin,start,HOURS,GRID['world'],retry=transient_error,counters=counters)
        if args.profile_points:
            args.profile_points.mkdir(parents=True,exist_ok=True)
            np.savez_compressed(args.profile_points/'weather.npz',times=stamps,points=list(rows),values=list(rows.values()),source_bytes=weather_bytes)
            np.savez_compressed(args.profile_points/'marine.npz',times=stamps,data=ocean_values,source_bytes=marine_bytes)
    fetched = time.perf_counter()
    fingerprint = input_fingerprint(stamps,list(rows.values()),ocean_values)
    previous = read_previous(args.previous)
    if previous.get('inputSha256')==fingerprint and (previous.get('adaptive') or {}).get('recipe')==adaptive['recipe'] and (previous.get('adaptive') or {}).get('mode')==mode:
        print('The validated normalized generation is already published.')
        return
    atlas = args.site/'pocasi/data/atlas'
    atlas.mkdir(parents=True,exist_ok=True)
    if any(atlas.iterdir()):
        raise ValueError('Central processing requires a fresh deployment directory')
    cap = min(MAX_SITE_BYTES,(adaptive['budgetMiB']-POLICY['budget']['reserveMiB'])*1024**2)
    while True:
        work = snapshots(stamps,rows,atlas,ocean=ocean_values,central=True,indices=POLICY['modes'][mode]['indices'],
                         encoding_cache=args.encoding_cache,recipe=adaptive['recipe'])
        adaptive['mode']=mode
        metrics={'forecastSourceBytes':weather_bytes,'marineSourceBytes':marine_bytes,
                 'collectSeconds':round(fetched-clock,2),'renderSeconds':round(time.perf_counter()-fetched,2),
                 'peakRssKiB':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                 'metadataRequests':adaptive.get('metadataRequests',0),**counters,**work}
        publish_catalog(args.site,fingerprint,adaptive,metrics)
        size = sum(path.stat().st_size for path in args.site.rglob('*') if path.is_file())
        if size<=cap:
            break
        if mode=='economy':
            raise ValueError(f'Deployment exceeds budget: {size} > {cap} bytes')
        print(f'{mode} exceeded the capacity reserve; reducing output to economy',flush=True)
        mode='economy'
        shutil.rmtree(atlas)
        atlas.mkdir()
    metrics.update(siteBytes=size,headroomBytes=adaptive['budgetMiB']*1024**2-size)
    operations=args.site/'api/v2/operations.json'
    overview=json.loads(operations.read_text())
    overview['metrics']=metrics
    write(operations,overview)
    print(json.dumps(metrics),flush=True)
    if output := os.environ.get('GITHUB_OUTPUT'):
        with open(output,'a') as stream:
            print('publish=true',file=stream)
            print("generation="+json.loads((atlas/"manifest.json").read_text())["version"],file=stream)


if __name__=='__main__':
    main()
