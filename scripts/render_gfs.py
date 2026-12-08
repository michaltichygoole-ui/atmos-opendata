"""Render bounded, overzoomable EPSG:3857 world PNGs from validated GFS frames."""
import argparse
import hashlib
import json
import math
import struct
import zlib
from pathlib import Path

SIZE = 384
CELLS = 360 * 181


def png(rgba):
    def chunk(name, data):
        payload = name + data
        return struct.pack('>I', len(data)) + payload + struct.pack('>I', zlib.crc32(payload))

    rows = (b'\0' + rgba[i:i + SIZE * 4] for i in range(0, len(rgba), SIZE * 4))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', SIZE, SIZE, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows))) + chunk(b'IEND', b''))


def axis(values, wraps):
    for value in values:
        start = math.floor(value)
        end = (start + 1) % 360 if wraps else min(180, start + 1)
        yield start, end, value - start


def sample(data, offset, left, right, dx, top, bottom, dy, divisor):
    a, b = data[offset + top + left], data[offset + top + right]
    c, d = data[offset + bottom + left], data[offset + bottom + right]
    if -32768 in (a, b, c, d):
        return math.nan
    return ((a + (b - a) * dx) * (1 - dy) + (c + (d - c) * dx) * dy) / divisor


def palette(stops):
    return [(v, bytes.fromhex(h[1:])) for v, h in stops]


def pixel(value, colors):
    i = 0
    while i < len(colors) - 2 and value > colors[i + 1][0]:
        i += 1
    lower, left = colors[i]
    upper, right = colors[i + 1]
    weight = max(0, min(1, (value - lower) / (upper - lower)))
    return bytes([round(a + (b - a) * weight) for a, b in zip(left, right)] + [220])


def render(directory):
    manifest = json.loads((directory / 'manifest.json').read_text())
    layers = json.loads((directory / 'map-layers.json').read_text())['gfs']
    x = list(axis(((360 * (i + .5) / SIZE - 180) % 360 for i in range(SIZE)), True))
    y = [(a * 360, b * 360, dy) for a, b, dy in axis(
        (90 - math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (i + .5) / SIZE))))
         for i in range(SIZE)), False)]
    for frame in manifest['frames']:
        filename = directory / frame['file']
        raw = filename.read_bytes()
        if len(raw) != CELLS * 8 or hashlib.sha256(raw).hexdigest() != frame['sha256']:
            raise ValueError(f'Invalid GFS frame: {filename}')
        data = struct.unpack(f'<{CELLS * 4}h', raw)
        for layer, settings in layers.items():
            colors = palette(settings['stops'])
            rgba = bytearray()
            for top, bottom, dy in y:
                for left, right, dx in x:
                    position = left, right, dx, top, bottom, dy
                    if layer == 'wind':
                        value = math.hypot(sample(data, 0, *position, 100), sample(data, CELLS, *position, 100))
                    else:
                        value = sample(data, CELLS * (2 if layer == 'temperature' else 3), *position,
                                       100 if layer == 'temperature' else 10)
                    rgba.extend(pixel(value, colors) if math.isfinite(value) and (layer != 'rain' or value >= .1)
                                else b'\0\0\0\0')
            (directory / f'{filename.stem}-{layer}.png').write_bytes(png(rgba))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    render(parser.parse_args().directory)
