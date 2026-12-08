"""Shared on-wire encodings for bounded static weather products."""
import json
import math

import numpy as np
from PIL import Image

MISSING = -32768
CITY_CELL = 30


def quantize(values, scale):
    valid = np.isfinite(values)
    rounded = np.rint(np.where(valid, values, 0) * scale)
    if np.any((rounded < -32767) | (rounded > 32767)):
        raise ValueError('Field exceeds the declared int16 range')
    return np.where(valid, rounded, MISSING).astype('<i2').tobytes()


def vector_bytes(values):
    return quantize(np.where(np.isfinite(values).all(axis=-1, keepdims=True), values, np.nan), 10)


def city_cell(lat, lon):
    return f'{min(5,math.floor((lat+90)/CITY_CELL))}-{math.floor(((lon+180)%360)/CITY_CELL)}'


def city_shards(destination, prefix, cities, gusts):
    groups = {'world': []}
    for index, (city, gust) in enumerate(zip(cities, gusts)):
        name, local, lat, lon, zoom, values = city
        if values is None:
            continue
        row = [index,name,local,lat,lon,zoom,[*values,gust]]
        groups.setdefault(city_cell(lat,lon),[]).append(row)
        if zoom <= 4:
            groups['world'].append(row)
    for cell, rows in groups.items():
        (destination/f'{prefix}-city-{cell}.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')))
    return sorted(groups)


def encode_webp(staging):
    for path in staging.glob('*.png'):
        with Image.open(path) as image:
            image.save(path.with_suffix('.webp'),format='WEBP',lossless=True,method=4)
