"""Smoke-test the real Pages artifact, including cross-origin MVT transport."""
import gzip
import hashlib
import json
import sys
import time
from urllib.request import Request, urlopen


def check(base):
    root = base.rstrip('/') + '/outdoor/v1/'
    def read(path):
        with urlopen(Request(root + path, headers={'Origin': 'https://example.org'}), timeout=12) as result:
            return result.read(), result.headers
    manifest = json.loads(read('manifest.json')[0])
    assert manifest['schema_version'] == 1
    assert json.loads(read('regions.json')[0])['schema_version'] == 1
    for region in manifest['regions']:
        prefix = f'data/{region["region_id"]}/{region["dataset_version"]}/'
        raw, _ = read(prefix + 'inventory.json')
        assert hashlib.sha256(raw).hexdigest() == region['checksum']
        tiles = json.loads(raw)
        name = next(item for item in tiles if item.endswith('.pbf.gz'))
        body, headers = read(prefix + name)
        assert headers.get_content_type() in {'application/octet-stream', 'application/x-protobuf',
                                              'application/vnd.mapbox-vector-tile', 'application/gzip', 'application/x-gzip'}
        assert headers.get('Access-Control-Allow-Origin') == '*'
        assert gzip.decompress(body)
        assert len(body) == tiles[name]['bytes'] and hashlib.sha256(body).hexdigest() == tiles[name]['sha256']
    print(f'Outdoor HTTP verification: {len(manifest["regions"])} published regions')


if __name__ == '__main__':
    for attempt in range(4):
        try:
            check(sys.argv[1])
            break
        except (OSError, AssertionError, ValueError):
            if attempt == 3:
                raise
            time.sleep(2**attempt)
