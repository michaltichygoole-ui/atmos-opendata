import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest
from argparse import Namespace
import zipfile
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from outdoor_extract import extract, marking, route_members
from outdoor_tiles import digest, write_json
from publish_outdoor import download_source, due, prepare, registry, restore, validator


class OutdoorTests(unittest.TestCase):
    def test_symbols_and_relation_cycles(self):
        self.assertEqual(marking({'osmc:symbol': 'red:white:red_bar', 'colour': 'yellow;red'}),
                         ['#d63844', '#c08203'])
        self.assertEqual(marking({}), ['#725879'])
        routes = {1: ({}, [('w', 15, ''), ('r', 2, 'alternative'), ('w', 16, 'backward')]),
                  2: ({}, [('r', 1, ''), ('w', 17, '')])}
        self.assertEqual(list(route_members(routes, 1)),
                         [('w', 15, ''), ('r', 1, 'alternative'), ('w', 17, 'alternative'), ('w', 16, 'backward')])

    def test_source_geometry_and_signs(self):
        # A partial border extract with a missing node. The two remaining pieces must stay separate.
        content = '''<osm version="0.6" generator="test" osmosis_replication_timestamp="2026-12-10T00:00:00Z">
        <node id="1" lat="50" lon="14"><tag k="tourism" v="information"/><tag k="information" v="guidepost"/>
        <tag k="ele" v="410"/><tag k="destination" v="Hill"/></node>
        <node id="2" lat="50.1" lon="14.1"/><node id="3" lat="50.2" lon="14.2"/>
        <node id="4" lat="50.3" lon="14.3"/>
        <node id="5" lat="50.3" lon="14.2"><tag k="tourism" v="information"/><tag k="information" v="board"/></node>
        <way id="11"><nd ref="1"/><nd ref="2"/><nd ref="99"/><nd ref="3"/><nd ref="4"/><tag k="sac_scale" v="hiking"/></way>
        <relation id="21"><member type="way" ref="11" role=""/><member type="node" ref="1" role="guidepost"/>
        <tag k="type" v="route"/><tag k="route" v="hiking"/><tag k="network" v="nwn"/><tag k="colour" v="red"/></relation>
        <relation id="22"><member type="way" ref="11" role="alternative"/><tag k="type" v="route"/>
        <tag k="route" v="foot"/><tag k="network" v="lwn"/><tag k="colour" v="red;blue;yellow"/></relation>
        </osm>'''
        with tempfile.TemporaryDirectory() as name:
            path = Path(name)
            import osmium
            xml = path / 'source.osm'
            xml.write_text(content)
            header = osmium.io.Header()
            header.set('osmosis_replication_timestamp', '2026-12-10T00:00:00Z')
            pbf = path / 'source.osm.pbf'
            with osmium.SimpleWriter(str(pbf), header=header) as writer:
                osmium.apply(str(xml), writer)
            _, counts = extract(pbf, path / 'out')
            self.assertEqual(counts, {'routes': 2, 'ways': 2, 'signs': 1, 'incomplete_routes': 2})
            record = json.loads((path / 'out/routes/21.json').read_text())
            self.assertEqual(record['segments'][0]['parts'], [[[14, 50], [14.1, 50.1]], [[14.2, 50.2], [14.3, 50.3]]])
            self.assertEqual(record['missing'][0]['id'], 11)
            features = [json.loads(row) for row in (path / 'out/features.ndjson').read_text().splitlines()]
            self.assertEqual(features[0]['properties']['relations'], '21')
            self.assertEqual(features[0]['properties']['destination'], 'Hill')
            self.assertEqual(sorted(f['properties']['lane11'] for f in features[1:]), [-1, -1, 0, 1])
            shared = [f['properties'] for f in features[1:] if f['properties']['color'] == '#d63844']
            self.assertEqual({props['osm_id'] for props in shared}, {'21', '22'})
            self.assertEqual({props['lane11'] for props in shared}, {-1})
            self.assertEqual([props['lane7'] for props in shared if 'lane7' in props], [0])

    def test_integrity_keeps_a_previous_package(self):
        with tempfile.TemporaryDirectory() as name:
            path = Path(name)
            tile = path / 'retained/tiles/6/1/1.pbf.gz'
            tile.parent.mkdir(parents=True)
            tile.write_bytes(b'original')
            inventory = path / 'retained/inventory.json'
            write_json(inventory, {'tiles/6/1/1.pbf.gz': {'bytes': 8, 'sha256': digest(tile)}})
            write_json(path / 'retained/region.json', {})
            record = {'file_size': 8, 'checksum': digest(inventory)}
            archive = path / 'bundle.zip'
            with zipfile.ZipFile(archive, 'w') as bundle:
                bundle.write(inventory, 'inventory.json')
                bundle.write(path / 'retained/region.json', 'region.json')
                bundle.write(tile, 'tiles/6/1/1.pbf.gz')
            restore(archive, path / 'restored', record)
            with zipfile.ZipFile(archive, 'w') as bundle:
                bundle.write(inventory, 'inventory.json')
                bundle.write(path / 'retained/region.json', 'region.json')
                bundle.writestr('tiles/6/1/1.pbf.gz', b'changed!')
            with self.assertRaises(ValueError):
                restore(archive, path / 'broken', record)
            self.assertEqual(tile.read_bytes(), b'original')

    def test_failed_region_refresh_keeps_the_verified_previous_release(self):
        with tempfile.TemporaryDirectory() as name:
            path = Path(name)
            old = path / 'old'
            tile = old / 'tiles/6/1/1.pbf.gz'
            tile.parent.mkdir(parents=True)
            tile.write_bytes(b'old tile')
            write_json(old / 'region.json', {})
            write_json(old / 'inventory.json', {'tiles/6/1/1.pbf.gz': {'bytes': 8, 'sha256': digest(tile)}})
            archive = path / 'old.zip'
            with zipfile.ZipFile(archive, 'w') as bundle:
                for file in old.rglob('*'):
                    if file.is_file():
                        bundle.write(file, file.relative_to(old))

            now = datetime.now(timezone.utc).isoformat()
            version = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
            region = dict(region_id='czech-republic', region_name='Czech Republic', bounding_box=[12, 48, 19, 51],
                          source_url='https://download.geofabrik.de/europe/czech-republic-latest.osm.pbf',
                          interval_days=7, coverage_status='available')
            manifest = {
                'schema_version': 1, 'dataset_version': 'a' * 16, 'generated_at': now, 'published_at': now,
                'clients': {'web': 1, 'android': 1}, 'attribution': '© OpenStreetMap contributors', 'license': 'ODbL-1.0',
                'regions': [dict(region, schema_version=1, dataset_version=version, source_updated_at=now,
                                 generated_at=now, published_at=now, next_expected_update=now, minzoom=6, maxzoom=11,
                                 file_size=8, checksum=digest(old / 'inventory.json'), data_format='mvt-xyz-gzip',
                                 package='https://github.com/example/repo/releases/download/outdoor-data-v1/old.zip',
                                 bundle_size=archive.stat().st_size, bundle_sha256=digest(archive),
                                 feature_count={'routes': 1, 'signs': 1}, processing_seconds=10,
                                 attribution='© OpenStreetMap contributors', license='ODbL-1.0')],
            }
            def read(url, limit, missing=False):
                if url.endswith('manifest.json'):
                    return json.dumps(manifest).encode()
                if url.endswith('regions.json'):
                    return json.dumps({'schema_version': 1, 'regions': [region]}).encode()
                if url.endswith('index-v1.json'):
                    raise OSError('provider offline')
                return None

            def transfer(url, output, limit):
                output.write(archive.read_bytes())

            args = Namespace(site=path / 'dist', base='https://example.org', repo='example/repo',
                             region='czech-republic', rotate=False, publish=True, tippecanoe='tippecanoe',
                             previous_manifest=None)
            with (patch('publish_outdoor.read_url', side_effect=read),
                  patch('publish_outdoor.transfer', side_effect=transfer),
                  patch('publish_outdoor.refresh', side_effect=OSError('provider offline'))):
                prepare(args)
            target = args.site / 'outdoor/v1'
            retained = json.loads((target / 'manifest.json').read_text())['regions'][0]
            self.assertEqual(retained['coverage_status'], 'partial')
            self.assertEqual(retained['dataset_version'], version)
            self.assertEqual(retained['published_at'], now)
            self.assertEqual((target / 'data/czech-republic' / version / 'tiles/6/1/1.pbf.gz').read_bytes(), b'old tile')

    def test_source_download_resumes_after_partial_transfer(self):
        with tempfile.TemporaryDirectory() as name:
            path = Path(name) / 'source.pbf'
            def transfer(command, *, check):
                from subprocess import CompletedProcess
                self.assertEqual(command[command.index('--continue-at')+1], '-')
                if not path.exists():
                    path.write_bytes(b'half')
                    return CompletedProcess(command, 28)
                self.assertEqual(path.read_bytes(), b'half')
                with path.open('ab') as stream:
                    stream.write(b'done')
                return CompletedProcess(command, 0)
            with patch('publish_outdoor.subprocess.run', side_effect=transfer) as curl:
                with patch('publish_outdoor.time.sleep'):
                    download_source('https://download.geofabrik.de/test.pbf', path, 100, 8)
            self.assertEqual(curl.call_count, 2)
            self.assertEqual(path.read_bytes(), b'halfdone')

    def test_region_catalog_and_update_clock(self):
        entries = registry({'features': [{'properties': {
            'id': 'us/vermont', 'name': 'Vermont', 'urls': {'pbf': 'https://download.geofabrik.de/north-america/us/vermont-latest.osm.pbf'}},
            'geometry': {'coordinates': [[[-74, 42], [-71, 45], [-74, 42]]]}}]})
        self.assertEqual(entries[0]['bounding_box'], [-74, 42, -71, 45])
        self.assertEqual(entries[0]['coverage_status'], 'not_available')
        self.assertEqual(entries[0]['coverage_bounds'], [[-74, 42, -71, 45]])
        now = datetime.now(timezone.utc)
        self.assertTrue(due(None, None, now))
        self.assertFalse(due(None, {'checked_at': (now - timedelta(hours=5)).isoformat()}, now))
        self.assertFalse(due({'next_expected_update': (now + timedelta(days=1)).isoformat()}, None, now))
        self.assertFalse(validator().is_valid({'schema_version': 2}))
