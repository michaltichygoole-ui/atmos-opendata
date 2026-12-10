"""Fetch bounded marine forecast fields and mask a Web Mercator ocean overview."""
import json
import math
from pathlib import Path
import time
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
LAYERS = json.loads((ROOT / 'website/pocasi/marine-config.json').read_text())
FIELDS = {layer['field']: layer['unit'] for layer in LAYERS.values()}
FIELDS['ocean_current_direction'] = '°'
COAST = ROOT / 'scripts/data/ne_110m_ocean.geojson'
BATCH = 48


def ocean_mask(size, bounds, coast=COAST):
    width, height = size
    west, south, east, north = bounds
    def mercator(lat):
        return math.asinh(math.tan(math.radians(max(-85.05112878, min(85.05112878, lat)))))
    upper, lower = mercator(north), mercator(south)
    def project(lon, lat):
        return ((lon-west) * width/(east-west), (upper-mercator(lat))*height/(upper-lower))
    image = Image.new('1', size)
    draw = ImageDraw.Draw(image)
    for feature in json.loads(coast.read_text())['features']:
        geometry = feature['geometry']
        polygons = geometry['coordinates'] if geometry['type']=='MultiPolygon' else [geometry['coordinates']]
        for exterior, *holes in polygons:
            draw.polygon([project(*coordinate[:2]) for coordinate in exterior], fill=1)
            for hole in holes:
                draw.polygon([project(*coordinate[:2]) for coordinate in hole], fill=0)
    return np.asarray(image)


def fetch_marine(origin, start, hours, grid, interval=9, retry=None, counters=None):
    lats, lons, _, _ = grid
    times = [int(start.timestamp())+3600*i for i in range(hours)]
    points = [(lat,lon) for lat in lats for lon in lons]
    arrays = np.full((len(points),len(FIELDS),hours),np.nan,dtype=np.float32)
    source_bytes = 0
    next_request = 0
    for i in range(0,len(points),BATCH):
        batch = points[i:i+BATCH]
        params = dict(latitude=','.join(str(p[0]) for p in batch), longitude=','.join(str(p[1]) for p in batch),
                      cell_selection='nearest', timezone='GMT', timeformat='unixtime',
                      start_hour=start.strftime('%Y-%m-%dT%H:00'),
                      end_hour=time.strftime('%Y-%m-%dT%H:00',time.gmtime(times[-1])), hourly=','.join(FIELDS))
        request = urllib.request.Request('https://marine-api.open-meteo.com/v1/marine?'+urllib.parse.urlencode(params),
                                        headers={'User-Agent':'Atmos OpenData ('+origin+')'})
        for attempt in range(3):
            time.sleep(max(0,next_request-time.monotonic()))
            next_request = time.monotonic()+interval
            try:
                if counters is not None:
                    counters["marineRequests"] += 1
                with urllib.request.urlopen(request,timeout=22) as response:
                    payload = response.read(500001)
                break
            except OSError as error:
                if attempt==2 or retry is None or not retry(error):
                    raise
                print(f'Marine batch at {i+1}: retry {attempt+1}/2',flush=True)
        source_bytes += len(payload)
        if len(payload)>500000:
            raise ValueError('Marine response exceeds size limit')
        entries = json.loads(payload)
        if isinstance(entries,dict):
            entries = [entries]
        if len(entries)!=len(batch):
            raise ValueError('Marine location count changed')
        for index, ((lat,lon),entry) in enumerate(zip(batch,entries),i):
            values,units = entry['hourly'],entry['hourly_units']
            if (abs(lat-entry['latitude'])>.6 or abs((lon-entry['longitude']+180)%360-180)>.6 or
                values['time']!=times or any(units.get(k)!=u or len(values.get(k,[]))!=hours for k,u in FIELDS.items())):
                raise ValueError('Marine coordinates, units or time axis changed')
            arrays[index] = [values[k] for k in FIELDS]
        print(f'{min(i+BATCH,len(points))}/{len(points)} marine points',flush=True)
    return arrays.reshape(len(lats),len(lons),len(FIELDS),hours), source_bytes
