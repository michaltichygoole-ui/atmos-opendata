"""Shared on-wire encodings for bounded static weather products."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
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


def encode_webp(staging, cache=None, recipe=''):
    hits = 0
    count = 0
    if cache is not None:
        cache.mkdir(parents=True,exist_ok=True)
    for path in staging.glob('*.png'):
        count += 1
        output=path.with_suffix('.webp')
        key = hashlib.sha256(recipe.encode()+path.read_bytes()).hexdigest() if cache is not None else None
        cached = cache/f'{key}.webp' if key else None
        if cached is not None and cached.is_file():
            shutil.copyfile(cached,output)
            os.utime(cached,None)
            hits += 1
            continue
        with Image.open(path) as image:
            image.save(output,format='WEBP',lossless=True,method=4)
        if cached is not None:
            with tempfile.NamedTemporaryFile(dir=cache,delete=False) as handle:
                temporary=Path(handle.name)
            try:
                shutil.copyfile(output,temporary)
                temporary.replace(cached)
            finally:
                temporary.unlink(missing_ok=True)
    if cache is not None:
        entries=sorted(((p.stat(),p) for p in cache.glob('*.webp')),key=lambda item:item[0].st_mtime)
        total=sum(stat.st_size for stat,_ in entries)
        for stat,path in entries:
            if total<=80*1024**2:
                break
            path.unlink()
            total-=stat.st_size
    return {'webpFiles':count,'webpReused':hits}
