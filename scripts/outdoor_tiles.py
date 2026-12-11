"""Generate bounded, static XYZ MVT and original member geometry."""
import argparse
from datetime import datetime, timedelta, timezone

import gzip
import hashlib
import json
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tempfile
import time

from outdoor_extract import extract


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


def build(pbf, region, work, tippecanoe, budget):
    started = time.monotonic()
    stage = work / 'stage'
    tileset = work / 'tiles.mbtiles'
    source_time, counts = extract(pbf, stage)
    updated = datetime.fromisoformat(source_time.replace('Z', '+00:00'))
    now = datetime.now(timezone.utc)
    if not now - timedelta(days=14) <= updated <= now + timedelta(hours=2):
        raise ValueError(f'Unexpected OSM source timestamp {source_time}')
    if not counts.get('routes') and not counts.get('signs'):
        raise ValueError('Extract has no relevant OSM objects')
    for key in ('routes', 'signs', 'ways', 'incomplete_routes'):
        counts.setdefault(key, 0)
    route_dir = stage / 'routes'
    for path in route_dir.glob('*.json'):
        with path.open('rb') as original, path.with_suffix('.json.gz').open('wb') as packed:
            with gzip.GzipFile(filename='', mode='wb', fileobj=packed, compresslevel=5, mtime=0) as encoded:
                shutil.copyfileobj(original, encoded)
        path.unlink()
    details_size = sum(path.stat().st_size for path in route_dir.glob('*.json.gz'))
    max_zoom = 12
    # Lower the native zoom only if the distribution exceeds its explicit budget.
    while max_zoom >= 10:
        tileset.unlink(missing_ok=True)
        subprocess.run([tippecanoe, '-o', str(tileset), '-Z6', f'-z{max_zoom}', '-r1',
                        '--simplification=2', '--buffer=12',
                        '--no-tile-size-limit', '--no-feature-limit',
                        '--exclude-all', *[f'-y{k}' for k in (
                            'name', 'name:en', 'name:cs', 'ref', 'network', 'osm_id', 'way_id', 'color',
                            'lane6', 'lane7', 'lane9', 'lane11', 'information', 'ele', 'destination',
                            'direction', 'operator', 'relations', 'sac_scale', 'surface', 'access',
                            'osmc:symbol', 'foot', 'wheelchair')],
                        str(stage / 'features.ndjson')], check=True)
        with sqlite3.connect(tileset) as database:
            largest = database.execute('SELECT max(length(tile_data)) FROM tiles').fetchone()[0]
            total = database.execute('SELECT sum(length(tile_data)), count(*) FROM tiles').fetchone()
        if largest and largest <= 2 * 1024**2 and total[0] + details_size < budget:
            break
        max_zoom -= 1
    else:
        raise ValueError(f'{region["region_id"]} exceeds static tile budget')
    (stage / 'features.ndjson').unlink()
    with sqlite3.connect(tileset) as database:
        for z, x, tms_y, payload in database.execute('SELECT zoom_level, tile_column, tile_row, tile_data FROM tiles'):
            y = (1 << z) - 1 - tms_y
            path = stage / f'tiles/{z}/{x}/{y}.pbf.gz'
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(payload)
    files = {path.relative_to(stage).as_posix(): {'bytes': path.stat().st_size, 'sha256': digest(path)}
             for path in sorted(stage.rglob('*')) if path.is_file()}
    write_json(stage / 'inventory.json', files)
    metadata = dict(region, schema_version=1, region_id=region['region_id'],
                    dataset_version=now.strftime('%Y%m%dT%H%M%SZ'), generated_at=now.isoformat(),
                    source_updated_at=source_time, minzoom=6, maxzoom=max_zoom,
                    file_size=sum(x['bytes'] for x in files.values()),
                    checksum=digest(stage / 'inventory.json'), feature_count=counts, tile_count=total[1],
                    data_format='mvt-xyz-gzip', license='ODbL-1.0', attribution='© OpenStreetMap contributors',
                    coverage_status='available', processing_seconds=round(time.monotonic() - started, 2),
                    next_expected_update=(now + timedelta(days=region['interval_days'])).isoformat())
    write_json(stage / 'region.json', metadata)
    return stage


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('metadata', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--tippecanoe', default='tippecanoe')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(dir=args.output.parent) as temp:
        result = build(args.pbf, json.loads(args.metadata.read_text()), Path(temp), args.tippecanoe, 52428800)
        shutil.move(result, args.output)
