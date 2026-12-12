"""Fetch bounded Open-Meteo grids and render Web Mercator map overlays for GitHub Pages."""
import argparse
from collections import deque
import datetime as dt
import json
import math
from pathlib import Path
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image

if __package__:
    from . import central_products as products, refresh_marine as marine
else:
    import central_products as products
    import refresh_marine as marine

ROOT = Path(__file__).resolve().parents[1]
LAYERS = json.loads((ROOT / 'website/pocasi/atlas-config.json').read_text())
NUMERIC_LAYERS = ("temperature", "wind", "rain", "gusts", "snow", "snow-cover")
FIELDS = tuple(dict.fromkeys([*(layer['field'] for layer in LAYERS.values()), 'wind_direction_10m', 'weather_code']))
UNITS = {layer['field']: layer['unit'] for layer in LAYERS.values()} | {'wind_direction_10m':'°','weather_code':'wmo code'}
BATCH = 48
# Up to 48 locations × 1.6 variable weight every 9 seconds, below 600 weighted calls/minute.
BATCH_INTERVAL = 9
HOURS = 27
GRID = {
    'world': (list(range(80,-81,-10)), list(range(-180,180,10)), [-180,-85.05112878,180,85.05112878], (512,512)),
    'europe': (list(range(60,41,-1)), list(range(-9,24)), [-9,42,23,60], (512,420)),
    'czechia': ([i/4 for i in range(206,193,-1)], [i/4 for i in range(46,79)], [11.5,48.5,19.5,51.5], (512,384)),
}


def query(points, origin, start):
    params = {'latitude':','.join(str(p[0]) for p in points), 'longitude':','.join(str(p[1]) for p in points),
              'timezone':'GMT', 'start_hour':start.strftime('%Y-%m-%dT%H:00'),
              'end_hour':(start+dt.timedelta(hours=HOURS-1)).strftime('%Y-%m-%dT%H:00'),
              'timeformat':'unixtime', 'elevation':','.join('nan' for _ in points),
              'models':'ecmwf_ifs025', 'hourly':','.join(FIELDS)}
    request = urllib.request.Request('https://api.open-meteo.com/v1/forecast?' + urllib.parse.urlencode(params),
                                    headers={'User-Agent':'Atmos OpenData (' + origin + ')'})
    with urllib.request.urlopen(request,timeout=22) as response:
        payload = response.read(2_000_001)
    if len(payload) > 2_000_000:
        raise ValueError('Open-Meteo response exceeds size limit')
    data = json.loads(payload)
    if len(points) == 1 and isinstance(data,dict):
        data = [data]
    if not isinstance(data,list) or len(data) != len(points):
        raise ValueError('Open-Meteo returned a different location count')
    reference = data[0].get('hourly',{}).get('time')
    if not isinstance(reference,list) or len(reference) != HOURS or reference[0] != int(start.timestamp()) or any(
        not isinstance(stamp,int) or stamp - reference[0] != i*3600 for i,stamp in enumerate(reference)
    ):
        raise ValueError('Unexpected forecast timeline')
    for point, entry in zip(points,data):
        if abs(entry['latitude'] - point[0]) > .6 or abs((entry['longitude'] - point[1] + 180)%360-180) > .6:
            raise ValueError('Point order or coordinates do not match request')
        hourly = entry.get('hourly',{})
        units = entry.get('hourly_units',{})
        if hourly.get('time') != reference or any(
            units.get(key) != unit or not isinstance(hourly.get(key),list) or len(hourly[key]) != HOURS
            for key,unit in UNITS.items()
        ):
            raise ValueError('The upstream timeline or units changed')
    return reference, np.array([[entry['hourly'][key] for key in FIELDS] for entry in data],dtype=np.float32), len(payload)


def transient_error(error):
    if isinstance(error, urllib.error.HTTPError):
        return error.code in (502,503,504)
    if isinstance(error, urllib.error.URLError):
        return isinstance(error.reason, (TimeoutError,ConnectionError))
    return isinstance(error, (TimeoutError,ConnectionError))


def fetch_all(origin, start=None, counters=None):
    coordinates = list(dict.fromkeys((lat,lon) for lats,lons,_,_ in GRID.values() for lat in lats for lon in lons))
    rows = {}
    reference = None
    next_request = 0.0
    start = start or dt.datetime.now(dt.timezone.utc).replace(minute=0,second=0,microsecond=0)
    retry_delay = 0
    source_bytes = 0
    pending = deque(coordinates[i:i+BATCH] for i in range(0,len(coordinates),BATCH))
    splits = 0
    while pending:
        batch = pending.popleft()
        for attempt in range(2):
            time.sleep(max(0,next_request-time.monotonic()))
            next_request = time.monotonic()+BATCH_INTERVAL
            try:
                if counters is not None:
                    counters["forecastRequests"] += 1
                stamps, values, size = query(batch,origin,start)
            except OSError as error:
                if not transient_error(error):
                    raise
                if attempt==0:
                    retry_delay = min(45, max(9,retry_delay*2))
                    next_request = max(next_request,time.monotonic()+retry_delay)
                    print(f'Transient upstream error at location {len(rows)+1}; retry.',flush=True)
                    continue
                if splits>=4 or len(batch)<24:
                    raise
                midpoint = len(batch)//2
                pending.appendleft(batch[midpoint:])
                pending.appendleft(batch[:midpoint])
                splits += 1
                print(f'Splitting slow forecast batch at location {len(rows)+1} into {midpoint} and {len(batch)-midpoint} points.',flush=True)
                break
            if reference is not None and stamps != reference:
                raise ValueError('Forecast hour changed during collection')
            reference = stamps
            retry_delay = 0
            source_bytes += size
            rows.update(zip(batch,values))
            print(f'{len(rows)}/{len(coordinates)} forecast locations',flush=True)
            break
    return reference, rows, source_bytes


def mercator(latitude):
    return math.asinh(math.tan(math.radians(latitude)))


def projected_centers(bounds, size):
    west,south,east,north = bounds
    width,height = size
    longitude = west + (np.arange(width)+.5)/width*(east-west)
    top,bottom = mercator(north),mercator(south)
    y = top + (np.arange(height)+.5)/height*(bottom-top)
    return longitude,y


def regional_fade(edge, size):
    weight = np.clip(edge / (min(size) * .14), 0, 1)
    return weight * weight * (3 - 2 * weight)


def finer_grid_mask(bounds, size, child_bounds, child_size):
    longitude, y = projected_centers(bounds,size)
    west,south,east,north = child_bounds
    width,height = child_size
    x_child = width*(longitude-west)/(east-west)
    y_child = height*(mercator(north)-y)/(mercator(north)-mercator(south))
    edge = np.minimum(np.minimum(x_child,width-x_child),
                      np.minimum(y_child,height-y_child)[:,None])
    return 1-regional_fade(edge,child_size)


def interpolate(grid, bounds, size, lats, lons, coastal=False):
    longitude, y_projected = projected_centers(bounds,size)
    latitude = np.degrees(np.arctan(np.sinh(y_projected)))
    x = (longitude-lons[0])/(lons[1]-lons[0])
    y = (lats[0]-latitude)/(lats[0]-lats[1])
    within_latitudes = (y >= 0) & (y <= len(lats)-1)
    world = bounds[2]-bounds[0] == 360
    x = np.clip(x,0,len(lons)-1) if not world else x
    y = np.clip(y,0,len(lats)-1)
    left,top = x.astype(int),y.astype(int)
    right = (left+1)%len(lons) if world else np.minimum(left+1,len(lons)-1)
    bottom = np.minimum(top+1,len(lats)-1)
    dx,dy = x-left,(y-top)[:,None]
    a,b = grid[np.ix_(top,left)],grid[np.ix_(top,right)]
    c,d = grid[np.ix_(bottom,left)],grid[np.ix_(bottom,right)]
    if coastal:
        # Fade partially observed cells by available bilinear weight. The ocean
        # mask removes land independently and fully missing cells stay empty.
        corners = np.stack((a,b,c,d))
        weights = np.stack(((1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy))
        confidence = (weights*np.isfinite(corners)).sum(axis=0)
        weighted = np.where(np.isfinite(corners),corners,0)*weights
        values = np.divide(weighted.sum(axis=0),confidence,
                           out=np.full(a.shape,np.nan),where=confidence>.65)
        alpha = np.clip((confidence-.65)/.35,0,1)*within_latitudes[:,None]
        return values, alpha
    values = ((1-dx)*a+dx*b)*(1-dy)+((1-dx)*c+dx*d)*dy
    return np.where(within_latitudes[:,None],values,np.nan)


def paint(values, layer, fade):
    limits, palette = zip(*[(limit,tuple(bytes.fromhex(color[1:]))) for limit,color in layer['stops']])
    rgb = np.stack([np.interp(values,limits,channel) for channel in zip(*palette)],axis=-1)
    valid = np.isfinite(values) & (values >= layer.get('threshold',-np.inf))
    rgb = np.where(valid[:,:,None],rgb,0)
    return Image.fromarray(np.dstack((rgb,np.where(valid,fade,0))).astype(np.uint8))


def isobars(values, fade, mask):
    """Trace crossings of 4 hPa bands in the interpolated pressure field."""
    bands = np.floor(values / 4)
    line = np.zeros(values.shape, dtype=bool)
    for left, right, destination in (
        (bands[:, :-1], bands[:, 1:], line[:, 1:]),
        (bands[:-1, :], bands[1:, :], line[1:, :]),
    ):
        destination |= np.isfinite(left) & np.isfinite(right) & (left != right)
    alpha = np.where(line, fade, 0)
    if mask is not None:
        alpha = alpha * mask
    rgb = np.broadcast_to([249, 253, 255], (*values.shape, 3))
    return Image.fromarray(np.dstack((rgb, alpha)).astype(np.uint8))


def city_frames(staging,version,rows,indices,shards):
    cities = json.loads((ROOT/'website/pocasi/data/cities.json').read_text())
    values = []
    for _,_,lat,lon,_ in cities:
        sample = None
        for area,(lats,lons,_,_) in reversed(GRID.items()):
            if lats[-1] <= lat <= lats[0] and (area == 'world' or lons[0] <= lon <= lons[-1]):
                spacing = lons[1]-lons[0]
                x = (lon-lons[0])/spacing
                y = (lats[0]-lat)/spacing
                left,top = int(math.floor(x)),int(math.floor(y))
                right,bottom = min(left+1,len(lons)-1),min(top+1,len(lats)-1)
                if area == 'world':
                    right = (left+1)%len(lons)
                dx,dy = x-left,y-top
                corners = [rows[lats[top],lons[left]],rows[lats[top],lons[right]],
                           rows[lats[bottom],lons[left]],rows[lats[bottom],lons[right]]]
                weights = [(1-dx)*(1-dy),dx*(1-dy),(1-dx)*dy,dx*dy]
                def blend(field):
                    return sum(weight*point[FIELDS.index(field)] for weight,point in zip(weights,corners) if weight>0)
                speed = [point[FIELDS.index('wind_speed_10m')] for point in corners]
                heading = [np.radians(point[FIELDS.index('wind_direction_10m')]) for point in corners]
                active = [(w,d,t) for w,d,t in zip(weights,speed,heading) if w>0]
                u = sum(-w*d*np.sin(t) for w,d,t in active)
                v = sum(-w*d*np.cos(t) for w,d,t in active)
                nearest = int(dy>=.5)*2+int(dx>=.5)
                codes = corners[nearest][FIELDS.index('weather_code')]
                sample = [blend('temperature_2m'),np.hypot(u,v),(np.degrees(np.arctan2(-u,-v))+360)%360,codes,blend('wind_gusts_10m')]
                break
        values.append(sample)
    cells = []
    for frame,index in enumerate(indices):
        result = [[round(float(field[index])) if np.isfinite(field[index]) else None for field in city]
                  if city is not None else None for city in values]
        (staging/f'{version}-cities-{frame}.json').write_text(json.dumps(
            [value[:4] if value is not None else None for value in result],separators=(',',':')))
        if shards:
            cells = products.city_shards(staging,f'{version}-{frame}',
                [(*city,value[:4] if value is not None else None) for city,value in zip(cities,result)],
                [value[4] if value is not None else None for value in result])
    return cells


def prepare_chunks(directory, manifest):
    # These are four exact pixel crops of each regional image, with no resampling.
    for area in ('europe','czechia'):
        for file in directory.glob(f'{manifest["version"]}-{area}-*.png'):
            if not file.stem.split('-')[-1].isdigit():
                continue
            with Image.open(file) as image:
                width,height = image.size
                for index in range(4):
                    col,row = index%2,index//2
                    bounds = (col*width//2,row*height//2,(col+1)*width//2,(row+1)*height//2)
                    image.crop(bounds).save(file.with_name(file.stem+f'-q{index}.png'),compress_level=3)
    manifest['regionalChunks'] = True


def snapshots(stamps, rows, out, *, ocean=None, central=False, indices=None, encoding_cache=None, recipe=""):
    created = dt.datetime.now(dt.timezone.utc)
    stamp = lambda unix: dt.datetime.fromtimestamp(unix,dt.timezone.utc).isoformat()
    # Values for precipitation represent totals over the three hours ending at each valid time.
    indices = indices if indices is not None else range(2,HOURS,3)
    metrics = {}
    version = created.strftime('%Y%m%dT%H%M%SZ')
    grids = {key: {'bounds':bounds,'spacing':lons[1]-lons[0],
                   'lats':[lats[0],lats[-1]],'lons':[lons[0],lons[-1]],'width':len(lons),'height':len(lats),
                   'textureSize':size}
             for key,(lats,lons,bounds,size) in GRID.items()}
    manifest = {'version':version,'created':created.isoformat(),'model':'ECMWF IFS 0.25° · Open-Meteo',
                'regions':grids,'timelineVersion':2,'times':[stamp(stamps[i]) for i in indices], 'layers':list(LAYERS),'cityWeather':True,'isobars':True}
    with tempfile.TemporaryDirectory(dir=out) as staging:
        scratch = Path(staging)
        next_area = {'world':'europe','europe':'czechia'}
        for area,(lats,lons,bounds,size) in GRID.items():
            raw = np.array([[rows[lat,lon] for lon in lons] for lat in lats])
            width,height = size
            yy,xx = np.ogrid[:height,:width]
            fade = 230 if area == 'world' else 255 * regional_fade(np.minimum(
                np.minimum(xx+.5,width-xx-.5),np.minimum(yy+.5,height-yy-.5)),size)
            child = GRID.get(next_area.get(area))
            mask = finer_grid_mask(bounds,size,child[2],child[3]) if child else None
            for frame, index in enumerate(indices):
                for id,layer in LAYERS.items():
                    field = raw[:,:,FIELDS.index(layer['field']),:]
                    values = field[:,:,index-2:index+1].sum(axis=-1) if layer.get('aggregate') == 'total' else field[:,:,index]
                    if not np.any(np.isfinite(values)):
                        raise ValueError(f'No valid values for {area}/{id}/{frame}')
                    if central and id in NUMERIC_LAYERS:
                        (scratch/f'{version}-{area}-{id}-values-{frame}.bin').write_bytes(products.quantize(values,10))
                    surface = interpolate(values,bounds,size,lats,lons)
                    png = paint(surface,layer,fade)
                    if id == 'pressure':
                        isobars(surface,fade,None).save(scratch/f'{version}-{area}-isobars-{frame}.png',compress_level=4)
                        if mask is not None:
                            isobars(surface,fade,mask).save(scratch/f'{version}-{area}-isobars-masked-{frame}.png',compress_level=4)
                    png.save(scratch/f'{version}-{area}-{id}-{frame}.png',compress_level=4)
                    # Above the finer grid, dry/missing pixels must not reveal false
                    # precipitation from the coarser raster below.
                    if mask is not None and 'threshold' in layer:
                        alpha = np.asarray(png.getchannel('A'))
                        png.putalpha(Image.fromarray((alpha*mask).astype(np.uint8)))
                        png.save(scratch/f'{version}-{area}-{id}-masked-{frame}.png',compress_level=4)
                direction = np.radians(raw[:,:,FIELDS.index('wind_direction_10m'),index])
                speed = raw[:,:,FIELDS.index('wind_speed_10m'),index]/3.6
                uv = np.stack((-speed*np.sin(direction),-speed*np.cos(direction)),axis=-1).reshape(-1,2)
                vectors = [[round(float(u),1),round(float(v),1)] if np.isfinite(u) and np.isfinite(v) else None for u,v in uv]
                (scratch/f'{version}-{area}-vectors-{frame}.json').write_text(json.dumps(vectors,separators=(',',':')))
                if central:
                    (scratch/f'{version}-{area}-vectors-{frame}.bin').write_bytes(products.vector_bytes(uv))
        cells = city_frames(scratch,version,rows,indices,central)
        prepare_chunks(scratch,manifest)
        if central:
            if ocean is not None:
                manifest['marine'] = render_marine(scratch,version,indices,ocean)
            metrics = products.encode_webp(scratch,encoding_cache,recipe)
            manifest.update(rasterFormat='webp', vectorFormat='int16le',
                cityCells=cells,numericLayers=list(NUMERIC_LAYERS))
        # Publish immutable assets before the pointer to this set.
        for file in scratch.iterdir():
            file.replace(out/file.name)
        pointer = scratch/'manifest.json'
        pointer.write_text(json.dumps(manifest,separators=(',',':')))
        pointer.replace(out/'manifest.json')
    print(f'{len(manifest["times"])} frames × {len(LAYERS)} layers × {len(GRID)} areas',flush=True)
    return metrics


def render_marine(staging,version,indices,raw):
    lats,lons,bounds,size = GRID['world']
    mask = marine.ocean_mask(size,bounds)
    fields = list(marine.FIELDS)
    for frame,index in enumerate(indices):
        for id,layer in marine.LAYERS.items():
            values = raw[:,:,fields.index(layer['field']),index]
            surface,fade = interpolate(values,bounds,size,lats,lons,coastal=True)
            surface = np.where(mask,surface,np.nan)
            if np.isfinite(surface).sum() < mask.size * .15:
                raise ValueError(f'Insufficient marine coverage for {id}/{frame}')
            # The public marine numerical cells are also masked by the provider's missing values.
            (staging/f'{version}-world-{id}-values-{frame}.bin').write_bytes(products.quantize(values,10))
            paint(surface,layer,230*fade).save(staging/f'{version}-world-{id}-{frame}.png',compress_level=4)
        speed = raw[:,:,fields.index('ocean_current_velocity'),index]/3.6
        angle = np.radians(raw[:,:,fields.index('ocean_current_direction'),index])
        uv = np.stack((speed*np.sin(angle),speed*np.cos(angle)),axis=-1).reshape(-1,2)
        (staging/f'{version}-world-current-vectors-{frame}.bin').write_bytes(products.vector_bytes(uv))
    return {'model':'Open-Meteo Marine','layers':list(marine.LAYERS),
            'bounds':bounds,'spacing':10,'vectorLayer':'current-speed','palette':marine.LAYERS}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--origin',default='https://github.com/michaltichygoole-ui/atmos-opendata')
    parser.add_argument('--saved-points',type=Path,help='Reuse locally saved provider responses for rendering checks.')
    args = parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    if args.saved_points and args.saved_points.exists():
        saved = np.load(args.saved_points)
        stamps = saved['times'].tolist()
        rows = dict(zip(map(tuple,saved['points'].tolist()),saved['values']))
    else:
        stamps,rows,_ = fetch_all(args.origin)
        if args.saved_points:
            np.savez_compressed(args.saved_points,times=stamps,points=list(rows),values=list(rows.values()))
    snapshots(stamps,rows,args.out)


if __name__ == '__main__':
    main()
