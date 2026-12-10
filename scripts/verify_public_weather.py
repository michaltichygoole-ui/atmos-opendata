"""Verify the Pages pointer and public raster and vector integrity after deploy."""
import hashlib
import json
import sys
import time
from urllib.request import urlopen


def verify(base, generation):
    def get(path):
        with urlopen(f'{base.rstrip("/")}/{path}', timeout=10) as response:
            return response.read(4_194_305)
    pointer = json.loads(get(f'api/v2/manifest.json?verify={generation}'))
    inventory = json.loads(get(f'api/v2/inventory.json?verify={generation}'))
    if pointer['generation'] != generation or inventory['generation'] != generation:
        raise ValueError('Public edge still serves another generation')
    for ending in ('world-temperature-0.webp','world-vectors-0.bin','world-wave-height-0.webp'):
        name = f'{generation}-{ending}'
        body = get('pocasi/data/atlas/'+name)
        entry = inventory['assets'][name]
        if len(body)!=entry['bytes'] or hashlib.sha256(body).hexdigest()!=entry['sha256']:
            raise ValueError(f'Asset checksum mismatch: {name}')
    if b'Atmos Earth' not in get('pocasi/'):
        raise ValueError('Weather application missing')
    print(f'Public generation {generation} and three asset hashes verified')


if __name__ == '__main__':
    for attempt in range(10):
        try:
            verify(*sys.argv[1:])
            break
        except (ValueError, KeyError, OSError):
            if attempt==9:
                raise
            time.sleep(8)
