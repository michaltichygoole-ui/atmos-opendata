"""Publish a small search index from NASA GIBS EPSG:3857 capabilities."""
import argparse
import datetime as dt
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

URL = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml'
KEYWORDS = re.compile(r'precipitation|reflectance|snow cover|surface temperature|aerosol|dust|smoke|cloud', re.I)
XLINK = '{http://www.w3.org/1999/xlink}href'


def select_layers(raw, featured):
    layers = []
    for layer in ET.fromstring(raw).findall('.//{*}Layer'):
        identifier = layer.findtext('{*}Identifier', '')
        title = layer.findtext('{*}Title', '').strip()
        if identifier not in featured and (not KEYWORDS.search(title) or 'Granule' in identifier):
            continue
        matrix = layer.findtext('{*}TileMatrixSetLink/{*}TileMatrixSet', '')
        zoom = re.fullmatch(r'GoogleMapsCompatible_Level([0-9]+)', matrix)
        resource = next((r.get('template') for r in layer.findall('{*}ResourceURL')
                         if r.get('resourceType') == 'tile' and '{Time}' in (r.get('template') or '')), None)
        time = next((d for d in layer.findall('{*}Dimension') if d.findtext('{*}Identifier') == 'Time'), None)
        if not (zoom and resource and resource.startswith('https://gibs.earthdata.nasa.gov/') and time is not None):
            continue
        latest = time.findtext('{*}Default', '')
        recent = []
        for extent in reversed(time.findall('{*}Value')):
            parts = (extent.text or '').split('/')
            if len(parts) != 3 or parts[2] not in ('P1D', 'PT30M'):
                continue
            start, end = [dt.datetime.fromisoformat(x.replace('Z', '+00:00')) for x in parts[:2]]
            interval = dt.timedelta(days=1) if parts[2] == 'P1D' else dt.timedelta(minutes=30)
            duration = 7 if parts[2] == 'P1D' else 5
            for index in range(duration):
                sample = end - index * interval
                if sample >= start:
                    recent.append(sample.date().isoformat() if parts[2] == 'P1D' else sample.isoformat().replace('+00:00','Z'))
            if len(recent) >= duration:
                break
        legend = next((item.get(XLINK) for item in layer.findall('{*}Style/{*}LegendURL')
                       if item.get('format') == 'image/png' and (item.get(XLINK) or '').startswith('https://gibs.earthdata.nasa.gov/')
                       and (item.get(XLINK) or '').endswith('_H.png')), None)
        if recent:
            layers.append(dict(id=identifier, title=title, template=resource, matrix=matrix, zoom=int(zoom[1]),
                               times=sorted(set(recent or [latest]))[-7:], legend=legend))
    if not featured.keys() <= {layer['id'] for layer in layers}:
        raise ValueError('Missing featured NASA products')
    return layers


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--xml', type=Path)
    args = parser.parse_args()
    featured = json.loads((args.directory / 'map-layers.json').read_text())['gibs']
    if args.xml:
        raw = args.xml.read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=30) as response:
            raw = response.read(32_000_001)
        if len(raw) > 32_000_000:
            raise ValueError('NASA capabilities exceed download budget')
    output = dict(updatedAt=dt.datetime.now(dt.timezone.utc).isoformat(), layers=select_layers(raw, featured))
    (args.directory / 'gibs.json').write_text(json.dumps(output,separators=(',',':')) + '\n')
