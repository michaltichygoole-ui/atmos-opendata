"""Assemble the Outdoor portion of the existing atomic Pages deployment."""
import argparse
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
import zipfile

from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
POLICY = json.loads((ROOT / 'registry/outdoor.json').read_text())
RELEASE = 'outdoor-data-v1'
TILE_RECIPE = 'shared-color-lanes-v1'
KEY = re.compile(r'[a-z0-9]+(?:[/-][a-z0-9]+)*')
VERSION = re.compile(r'\d{8}T\d{6}Z')
RELATIVE = re.compile(r'(?:tiles/\d+/\d+/\d+\.pbf\.gz|routes/\d+\.json\.gz)')
DOWNLOAD = 'download.geofabrik.de'
USER_AGENT = 'Atmos-Outdoor/1.0 (github.com/michaltichygoole-ui/atmos-opendata)'


def read_url(url, limit, missing=False):
    with tempfile.TemporaryFile() as output:
        try:
            transfer(url, output, limit)
        except HTTPError as error:
            if missing and error.code == 404:
                return None
            raise
        output.seek(0)
        return output.read()


def transfer(url, output, limit, head=False):
    request = Request(url, method='HEAD' if head else 'GET', headers={'User-Agent': USER_AGENT})
    # Download retries are bounded, including the total wall time. HTTP status is preserved for absent manifests.
    if head or limit <= 8 * 1024**2:
        with urlopen(request, timeout=30) as response:
            if int(response.headers.get('Content-Length', 0)) > limit:
                raise ValueError('Remote file exceeds input budget')
            if not head:
                data = response.read(limit + 1)
                if len(data) > limit:
                    raise ValueError('Remote file exceeds input budget')
                output.write(data)
            return response.headers, response.url
    subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error', '--retry', '3',
                    '--retry-delay', '0', '--retry-max-time', '420', '--connect-timeout', '20',
                    '--max-time', '480', '--max-filesize', str(limit), '--proto', '=https',
                    '--proto-redir', '=https', '--output', output.name,
                    '--user-agent', USER_AGENT, url], check=True)


def download_source(url, path, limit, expected):
    """Resume a large immutable extract after a slow connection exhausts one attempt."""
    deadline = time.monotonic() + 16 * 60
    for attempt in range(3):
        length = path.stat().st_size if path.exists() else 0
        if expected and length == expected:
            return
        remaining = int(deadline - time.monotonic())
        if remaining <= 0:
            break
        result = subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error',
                                 '--connect-timeout', '20', '--max-time', str(min(420, remaining)),
                                 '--max-filesize', str(limit), '--proto', '=https',
                                 '--proto-redir', '=https', '--continue-at', '-', '--output', str(path),
                                 '--user-agent', USER_AGENT, url], check=False)
        if result.returncode == 0:
            if not expected or path.stat().st_size == expected:
                return
        elif result.returncode == 33:  # Source rejected byte ranges.
            path.unlink(missing_ok=True)
        elif result.returncode not in {5, 6, 7, 18, 22, 28, 35, 52, 55, 56, 92}:
            break
        if path.exists() and path.stat().st_size > limit:
            break
        time.sleep(2**attempt)
    raise RuntimeError('Geofabrik PBF download did not complete within its retry budget')


def registry(data):
    entries = []
    for feature in data['features']:
        props = feature['properties']
        url = props.get('urls', {}).get('pbf', '')
        key = props['id']
        parsed = urlparse(url)
        if not KEY.fullmatch(key) or not parsed.scheme == 'https' or parsed.netloc != DOWNLOAD:
            continue
        def walk(coords):
            if isinstance(coords[0], (float, int)):
                yield coords
            else:
                for children in coords:
                    yield from walk(children)
        geometry = feature['geometry']
        polygons = geometry['coordinates'] if geometry.get('type') == 'MultiPolygon' else [geometry['coordinates']]
        bounds = []
        for polygon in polygons:
            xs, ys = zip(*walk(polygon))
            bounds.append([min(xs), min(ys), max(xs), max(ys)])
        entries.append(dict(region_id=key, region_name=props['name'], parent=props.get('parent'),
                            bounding_box=[min(box[0] for box in bounds), min(box[1] for box in bounds),
                                          max(box[2] for box in bounds), max(box[3] for box in bounds)],
                            coverage_bounds=bounds, source_url=url, interval_days=POLICY['regions'].get(key),
                            coverage_status='not_available'))
    return sorted(entries, key=lambda item: item['region_id'])


def validator(definition=None):
    schema = json.loads((ROOT / 'schemas/outdoor-manifest.json').read_text())
    if definition:
        schema = {'$schema': schema['$schema'], '$defs': schema['$defs'], '$ref': '#/$defs/' + definition}
    return Draft202012Validator(schema, format_checker=FormatChecker())


def bundle_name(record):
    key, version = record['region_id'], record['dataset_version']
    if not KEY.fullmatch(key) or not VERSION.fullmatch(version):
        raise ValueError('Invalid Outdoor package identifier')
    return f'{key.replace("/", "--")}-{version}.zip'


def verify_package(directory, record):
    from outdoor_tiles import digest
    inventory = directory / 'inventory.json'
    if digest(inventory) != record['checksum']:
        raise ValueError('Invalid inventory checksum')
    files = json.loads(inventory.read_text())
    paths = {p.relative_to(directory).as_posix() for p in directory.rglob('*') if p.is_file()}
    if paths != set(files) | {'inventory.json', 'region.json'}:
        raise ValueError('Package contents differ from inventory')
    if not any(path.endswith('.pbf.gz') for path in files):
        raise ValueError('Empty tile package')
    total = 0
    for name, metadata in files.items():
        path = directory / name
        if not RELATIVE.fullmatch(name) or path.stat().st_size != metadata['bytes'] or digest(path) != metadata['sha256']:
            raise ValueError(f'Corrupt member {name}')
        total += metadata['bytes']
    if total != record['file_size'] or total >= POLICY['max_region_bytes']:
        raise ValueError('Invalid region size')


def restore(archive, directory, record):
    with zipfile.ZipFile(archive) as source:
        entries = source.infolist()
        if sum(item.file_size for item in entries) > POLICY['max_region_bytes'] + 8 * 1024**2:
            raise ValueError('Expanded Outdoor archive exceeds limit')
        seen = set()
        for item in entries:
            name = item.filename
            if (name not in {'region.json', 'inventory.json'} and not RELATIVE.fullmatch(name)) or name in seen:
                raise ValueError('Invalid archive member')
            seen.add(name)
            destination = directory / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            with source.open(item) as incoming, destination.open('xb') as output:
                shutil.copyfileobj(incoming, output)
    verify_package(directory, record)


def refresh(region, old, work, tippecanoe):
    from outdoor_tiles import build
    md5 = read_url(region['source_url'] + '.md5', 4096).decode().split()[0]
    if not re.fullmatch(r'[0-9a-f]{32}', md5):
        raise ValueError('Invalid provider checksum')
    headers, snapshot_url = transfer(region['source_url'], None, POLICY['max_source_bytes'], head=True)
    if urlparse(snapshot_url).scheme != 'https' or urlparse(snapshot_url).netloc != DOWNLOAD:
        raise ValueError('Unexpected PBF redirect host')
    if old and md5 == old.get('source_md5') and old.get('tile_recipe') == TILE_RECIPE:
        return None
    size = int(headers.get('Content-Length', 0))
    if shutil.disk_usage(work).free < max(size * 3, 4 * 1024**3):
        raise ValueError('Insufficient disk space for regional extract')
    pbf = work / 'source.pbf'
    download_source(snapshot_url, pbf, POLICY['max_source_bytes'], size)
    with pbf.open('rb') as stream:
        if hashlib.file_digest(stream, 'md5').hexdigest() != md5:
            raise ValueError('Provider source changed during download or failed integrity check')
    props = dict(region, tile_recipe=TILE_RECIPE, source_md5=md5, source_etag=headers.get('ETag'),
                 source_last_modified=headers.get('Last-Modified'), source_bytes=pbf.stat().st_size)
    return build(pbf, props, work, tippecanoe, POLICY['max_region_bytes'])


def due(record, status, now):
    if status and status.get('checked_at') and now - datetime.fromisoformat(status['checked_at']) < timedelta(hours=POLICY['minimum_check_hours']):
        return False
    return not record or now >= datetime.fromisoformat(record['next_expected_update'])


def prepare(args):
    from outdoor_tiles import write_json
    from outdoor_tiles import digest
    now = datetime.now(timezone.utc)
    target = args.site / 'outdoor/v1'
    current_url = args.base.rstrip('/') + '/outdoor/v1/'
    if args.previous_manifest and (args.rotate or args.region):
        raise ValueError('Rollback and regional update must run separately')
    raw = (args.previous_manifest.read_bytes() if args.previous_manifest else
           read_url(current_url + 'manifest.json', 2 * 1024**2, missing=True))
    old = json.loads(raw) if raw else None
    if old:
        validator().validate(old)
    records = {record['region_id']: record for record in (old or {}).get('regions', [])}
    prior_index = read_url(current_url + 'regions.json', 2 * 1024**2, missing=True) if old else None
    prior_status = read_url(current_url + 'status.json', 512 * 1024, missing=True) if old else None
    statuses = json.loads(prior_status)['regions'] if prior_status else {}
    selected = args.region
    index = json.loads(prior_index)['regions'] if prior_index else []
    last_check = max((item['checked_at'] for item in statuses.values() if item.get('checked_at')), default=None)
    rotation_due = not last_check or now - datetime.fromisoformat(last_check) >= timedelta(
        hours=POLICY['minimum_check_hours'])
    if args.rotate and not selected and rotation_due:
        eligible = [key for key in POLICY['regions'] if due(records.get(key), statuses.get(key), now)]
        # First Czechia, then unattempted or least recently checked regions.
        selected = min(eligible, key=lambda key: statuses.get(key, {}).get('checked_at', ''), default='')
    if selected or not index:
        try:
            index = registry(json.loads(read_url(POLICY['index'], 8 * 1024**2)))
        except (OSError, ValueError):
            if not index:
                # A first provider outage should leave the weather deployment independently usable.
                index = []
            print('::warning::Geofabrik catalogue unavailable, keeping the previous regional registry')
    entries = {item['region_id']: item for item in index}
    with tempfile.TemporaryDirectory(prefix='atmos-outdoor-') as name:
        work = Path(name)
        for key, record in records.items():
            package = work / bundle_name(record)
            url = f'https://github.com/{args.repo}/releases/download/{RELEASE}/{package.name}'
            with package.open('wb') as output:
                transfer(url, output, POLICY['max_region_bytes'])
            if package.stat().st_size != record['bundle_size'] or digest(package) != record['bundle_sha256']:
                raise ValueError(f'Corrupt archived package for {key}')
            restore(package, target / 'data' / key / record['dataset_version'], record)
            package.unlink()
        if selected:
            if selected not in POLICY['regions']:
                raise ValueError(f'Unconfigured Outdoor region {selected}')
            status = {'checked_at': now.isoformat(), 'state': 'available'}
            statuses[selected] = status
            try:
                if selected not in entries:
                    raise ValueError('Region missing from the Geofabrik catalogue')
                stage = refresh(entries[selected], records.get(selected), work, args.tippecanoe)
                if stage:
                    record = json.loads((stage / 'region.json').read_text())
                    previous = records.get(selected)
                    total = sum(item['file_size'] for item in records.values()) - (previous or {}).get('file_size', 0)
                    if total + record['file_size'] > POLICY['max_outdoor_bytes']:
                        raise ValueError('Outdoor distribution would exceed its total budget')
                    verify_package(stage, record)
                    archive = work / bundle_name(record)
                    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=5) as bundle:
                        for path in sorted(stage.rglob('*')):
                            if path.is_file():
                                bundle.write(path, path.relative_to(stage))
                    record['bundle_size'] = archive.stat().st_size
                    record['published_at'] = datetime.now(timezone.utc).isoformat()
                    record['package'] = f'https://github.com/{args.repo}/releases/download/{RELEASE}/{archive.name}'
                    record['bundle_sha256'] = digest(archive)
                    if args.publish:
                        release = ['gh', 'release']
                        if subprocess.run([*release, 'view', RELEASE, '--repo', args.repo],
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
                            subprocess.run([*release, 'create', RELEASE, '--repo', args.repo,
                                            '--title', 'Atmos Outdoor data v1', '--latest=false',
                                            '--notes', 'Regional OSM derivative database under ODbL 1.0. © OpenStreetMap contributors.'],
                                           check=True)
                        subprocess.run(['gh', 'release', 'upload', RELEASE, str(archive), '--repo', args.repo], check=True)
                    dest = target / 'data' / selected / record['dataset_version']
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.move(stage, dest)
                    if previous:
                        shutil.rmtree(dest.parent / previous['dataset_version'])
                    records[selected] = record
                elif records.get(selected):
                    records[selected]['next_expected_update'] = (now + timedelta(days=POLICY['regions'][selected])).isoformat()
            except (OSError, ValueError, subprocess.SubprocessError, RuntimeError) as error:
                status['state'] = 'failed'
                print(f'::warning::Outdoor update failed for {selected}: {error}')
                if args.region and not args.publish:
                    raise
    for key, record in records.items():
        status = statuses.get(key, {})
        age = now - datetime.fromisoformat(record['source_updated_at'].replace('Z', '+00:00'))
        record['coverage_status'] = ('stale' if age > timedelta(days=POLICY['regions'].get(key, 30) + 7)
                                     else 'partial' if status.get('state') == 'failed' else 'available')
    for item in index:
        key = item['region_id']
        item['coverage_status'] = records.get(key, statuses.get(key, {})).get('coverage_status',
                                     statuses.get(key, {}).get('state', 'not_available'))
    regional = list(sorted(records.values(), key=lambda item: item['region_id']))
    manifest = dict(schema_version=1, clients={'web': 1, 'android': 1}, regions=regional,
                    dataset_version=hashlib.sha256(json.dumps([(r['region_id'], r['dataset_version']) for r in regional]).encode()).hexdigest()[:16],
                    generated_at=datetime.now(timezone.utc).isoformat(), published_at=datetime.now(timezone.utc).isoformat(),
                    attribution='© OpenStreetMap contributors', license='ODbL-1.0')
    validator().validate(manifest)
    registry_data = {'schema_version': 1, 'regions': index}
    status_data = dict(schema_version=1, regions=statuses, feature_regions=len(regional),
                       file_size=sum(item['file_size'] for item in regional))
    validator('registry').validate(registry_data)
    validator('status').validate(status_data)
    write_json(target / 'regions.json', registry_data)
    write_json(target / 'status.json', status_data)
    write_json(target / 'manifest.json', manifest)
    site_size = sum(path.stat().st_size for path in args.site.rglob('*') if path.is_file())
    if site_size > POLICY['max_site_bytes']:
        raise ValueError('Combined website exceeds the Outdoor Pages budget')
    report = f'Outdoor: {len(regional)} regions, {site_size:,} site bytes'
    print(report)
    if summary := os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(summary, 'a', encoding='utf-8') as output:
            output.write(report + '\n\n')
            for record in regional:
                output.write(f'- {record["region_name"]}: {record["file_size"]:,} B, {record["feature_count"]}, {record["processing_seconds"]} s\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site', type=Path, required=True)
    parser.add_argument('--base', required=True)
    parser.add_argument('--repo', required=True)
    parser.add_argument('--region', default='')
    parser.add_argument('--rotate', action='store_true')
    parser.add_argument('--publish', action='store_true')
    parser.add_argument('--tippecanoe', default='tippecanoe')
    parser.add_argument('--previous-manifest', type=Path, help='Restore verified region versions from a previous manifest')
    prepare(parser.parse_args())
