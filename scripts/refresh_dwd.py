"""Extract advertised time windows, bounds and native legends for selected DWD WMS layers."""
import argparse
import datetime as dt
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

CAPABILITIES = 'https://maps.dwd.de/geoserver/wms?service=WMS&version=1.1.1&request=GetCapabilities'
XLINK = '{http://www.w3.org/1999/xlink}href'


def catalog(raw, selected):
    output = {}
    for layer in ET.fromstring(raw).findall('.//Layer'):
        name = layer.findtext('Name', '').removeprefix('dwd:')
        if name not in selected:
            continue
        extent = layer.find("Extent[@name='time']")
        bounds = layer.find('LatLonBoundingBox')
        legend = layer.find('Style/LegendURL/OnlineResource')
        if extent is None or bounds is None:
            continue
        interval = extent.text.split('/')
        if len(interval) != 3 or not re.fullmatch(r'(?:PT\d+[HM]|P\d+D)', interval[2]):
            continue
        url = legend.get(XLINK) if legend is not None else None
        output[name] = dict(interval=interval,
                            bounds=[float(bounds.get(key)) for key in ('minx','miny','maxx','maxy')],
                            legend=url if url and url.startswith('https://maps.dwd.de/') else None)
    if selected.keys() - output.keys():
        raise ValueError('Missing a configured DWD product')
    return output


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--xml',type=Path)
    args = parser.parse_args()
    selected = json.loads((args.directory / 'map-layers.json').read_text())['dwd']
    if args.xml:
        raw = args.xml.read_bytes()
    else:
        with urllib.request.urlopen(CAPABILITIES, timeout=30) as response:
            raw = response.read(3_000_001)
        if len(raw) > 3_000_000:
            raise ValueError('DWD capabilities exceed download budget')
    output = dict(updatedAt=dt.datetime.now(dt.timezone.utc).isoformat(), layers=catalog(raw,selected))
    (args.directory / 'dwd.json').write_text(json.dumps(output,separators=(',',':')) + '\n')
