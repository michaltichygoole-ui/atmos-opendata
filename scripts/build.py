"""Build a finite public catalog. Probes query fixed public reference locations."""
import argparse
import concurrent.futures
import datetime as dt
import json
import re
import shutil
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_BODY = 2 * 1024 * 1024
ROUTES = {'open-meteo': 'openMeteo', 'met-norway': 'metNorway',
          'dwd-icon-hosted': 'dwdIcon', 'noaa-nws': 'noaaNws'}
FILES = ('sources', 'models', 'capabilities', 'health', 'attribution', 'configuration')
CREATED = '2026-12-07T00:00:00Z'

def timestamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')

def validate(sources):
    fields = {'id', 'provider', 'name', 'type', 'documentation', 'endpoint', 'terms',
              'license', 'attribution', 'commercialUse', 'redistribution', 'modification',
              'serviceUse', 'registrationRequired', 'rateLimits', 'coverage', 'variables',
              'lastVerified', 'enabled', 'probe', 'model', 'temporalResolution',
              'spatialResolution', 'updateIntervalMinutes', 'notes'}
    ids = set()
    for source in sources:
        identifier = source['id']
        if not fields <= source.keys() or not re.fullmatch(r'[a-z0-9-]+', identifier) or identifier in ids:
            raise ValueError(f'Invalid registry record: {identifier}')
        ids.add(identifier)
        for key in ('documentation', 'endpoint', 'terms'):
            url = urllib.parse.urlsplit(source[key])
            if url.scheme != 'https' or not url.hostname or url.username or url.password or url.fragment:
                raise ValueError(f'Invalid {key}: {identifier}')
        dt.date.fromisoformat(source['lastVerified'])
        if type(source['enabled']) is not bool:
            raise ValueError(f'Invalid enabled flag: {identifier}')
        if source['enabled'] and (identifier not in ROUTES or not all(source[key] for key in
            ('license', 'attribution', 'serviceUse', 'probe', 'coverage', 'variables'))):
            raise ValueError(f'Incomplete active source: {identifier}')

def shape_ok(payload, shape):
    if shape == 'timeseries':
        return bool(payload['properties']['timeseries'][0]['data']['instant']['details'])
    if shape == 'nws':
        endpoint = urllib.parse.urlsplit(payload['properties']['forecastHourly'])
        return endpoint.scheme == 'https' and endpoint.netloc == 'api.weather.gov'
    if shape == 'open-meteo':
        hourly = payload['hourly']
        return len(hourly['time']) == len(hourly['temperature_2m']) > 0 and any(
            type(value) in (float, int) for value in hourly['temperature_2m'])
    return False

def probe(source, origin):
    spec = source['probe']
    url = source['endpoint']
    if spec.get('query'):
        url += '?' + spec['query']
    try:
        request = urllib.request.Request(url, headers={
            'User-Agent': f'AtmosOpenData/1.0 ({origin})', 'Accept': 'application/json'})
        with urllib.request.urlopen(request, timeout=12) as response:
            payload = response.read(MAX_BODY + 1)
        if len(payload) > MAX_BODY or not shape_ok(json.loads(payload), spec['shape']):
            raise ValueError('Unexpected response shape')
        return 'operational', None
    except (OSError, ValueError, UnicodeError, KeyError, TypeError, IndexError) as error:
        return 'unavailable', getattr(error, 'code', None) or type(error).__name__

def health(source, origin, previous, now):
    identifier = source['id']
    old = previous.get(identifier, {})
    if not source['enabled']:
        return dict(id=identifier, status='not-monitored', checkedAt=None, lastSuccessAt=None)
    if not origin:
        return old or dict(id=identifier, status='unchecked', checkedAt=None, lastSuccessAt=None)
    status, reason = probe(source, origin)
    return dict(id=identifier, status=status, checkedAt=now, reason=reason,
                lastSuccessAt=now if status == 'operational' else old.get('lastSuccessAt'))

def publish(output, sources, health_rows, now, base_url):
    output.mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / 'website', output, dirs_exist_ok=True)
    shutil.copytree(ROOT / 'schemas', output / 'schemas', dirs_exist_ok=True)
    shutil.copytree(ROOT / 'docs', output / 'docs', dirs_exist_ok=True)
    for name in ('DATA_LICENSES.md', 'ATTRIBUTION.md', 'PRIVACY.md', 'CHANGELOG.md', 'LICENSE'):
        shutil.copyfile(ROOT / name, output / name)
    api = output / 'api/v1'
    api.mkdir(parents=True, exist_ok=True)
    active = [source for source in sources if source['enabled']]
    statuses = {row['id']: row['status'] for row in health_rows}
    active_ids = {source['id'] for source in active}
    ordering = [identifier for identifier in ROUTES if identifier in active_ids]
    ordering.sort(key=lambda identifier: statuses.get(identifier) == 'unavailable')
    values = {
        'manifest': {'endpoints': {name: name + '.json' for name in FILES}},
        'sources': {'items': [{k: v for k, v in s.items() if k != 'probe'} for s in sources]},
        'models': {'items': [{'sourceId': s['id'], 'name': s['model'], 'enabled': s['enabled'],
                             'coverage': s['coverage']} for s in sources if s['model']]},
        'capabilities': {'items': [{'sourceId': s['id'], 'type': s['type'], 'coverage': s['coverage'],
                                    'variables': s['variables']} for s in active]},
        'health': {'items': health_rows, 'staleAfterHours': 36},
        'attribution': {'items': [{'sourceId': s['id'], 'license': s['license'],
                                   'credit': s['attribution'], 'terms': s['terms']} for s in active]},
        'configuration': {'minClientSchema': 1, 'providerOrder': [ROUTES[identifier] for identifier in ordering]},
    }
    for name, value in values.items():
        document = dict(schemaVersion=1, createdAt=CREATED, updatedAt=now,
                        provenance='Atmos OpenData source registry', status='published', **value)
        (api / f'{name}.json').write_text(json.dumps(document, indent=2, ensure_ascii=False) + '\n')
    (output / '.nojekyll').touch()
    if base_url:
        from xml.sax.saxutils import escape
        base = base_url.rstrip('/') + '/'
        (output / 'sitemap.xml').write_text(
            f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{escape(base)}</loc></url><url><loc>{escape(base)}pocasi/</loc></url><url><loc>{escape(base)}pocasi/sources/</loc></url></urlset>\n')
        (output / 'robots.txt').write_text(f'User-agent: *\nAllow: /\nSitemap: {base}sitemap.xml\n')

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, default=ROOT / 'dist')
    parser.add_argument('--probe-origin', help='Public URL that identifies this probe client')
    parser.add_argument('--previous-health', type=Path)
    parser.add_argument('--base-url')
    args = parser.parse_args()
    sources = json.loads((ROOT / 'registry/sources.json').read_text())
    validate(sources)
    previous = {}
    if args.previous_health and args.previous_health.is_file():
        try:
            stored = json.loads(args.previous_health.read_text())
            if stored.get('schemaVersion') == 1:
                previous = {row['id']: row for row in stored['items']}
        except (OSError, ValueError, UnicodeError, AttributeError, KeyError, TypeError):
            print('Previous health document could not be read; checking sources afresh.')
    now = timestamp()
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        rows = list(pool.map(lambda s: health(s, args.probe_origin, previous, now), sources))
    publish(args.out, sources, rows, now, args.base_url)
    return args.out

if __name__ == '__main__':
    from render_gfs import render as render_gfs
    render_gfs(main() / "pocasi" / "data")
