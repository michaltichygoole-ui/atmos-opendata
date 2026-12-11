import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from outdoor_extract import extract, marking, route_members
from outdoor_tiles import digest, write_json
from publish_outdoor import due, registry, restore, validator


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
        <tag k="route" v="foot"/><tag k="network" v="lwn"/><tag k="colour" v="blue;yellow"/></relation>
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
            self.assertEqual(sorted(f['properties']['lane11'] for f in features[1:]), [-1, 0, 1])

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

    def test_region_catalog_and_update_clock(self):
        entries = registry({'features': [{'properties': {
            'id': 'us/vermont', 'name': 'Vermont', 'urls': {'pbf': 'https://download.geofabrik.de/north-america/us/vermont-latest.osm.pbf'}},
            'geometry': {'coordinates': [[[-74, 42], [-71, 45], [-74, 42]]]}}]})
        self.assertEqual(entries[0]['bounding_box'], [-74, 42, -71, 45])
        self.assertEqual(entries[0]['coverage_status'], 'not_available')
        now = datetime.now(timezone.utc)
        self.assertTrue(due(None, None, now))
        self.assertFalse(due(None, {'checked_at': (now - timedelta(hours=5)).isoformat()}, now))
        self.assertFalse(due({'next_expected_update': (now + timedelta(days=1)).isoformat()}, None, now))
        self.assertFalse(validator().is_valid({'schema_version': 2}))
