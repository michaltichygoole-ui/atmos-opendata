import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import build

class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.sources = json.loads((build.ROOT / 'registry/sources.json').read_text())

    def test_registry_and_routes(self):
        build.validate(self.sources)
        self.sources.append(self.sources[0])
        with self.assertRaises(ValueError):
            build.validate(self.sources)

    def test_failed_probe_preserves_last_success(self):
        old = {'met-norway': {'lastSuccessAt': '2026-12-07T04:00:00Z'}}
        with patch.object(build, 'probe', return_value=('unavailable', 503)):
            result = build.health(self.sources[0], 'https://example.org', old, build.CREATED)
        self.assertEqual(result['status'], 'unavailable')
        self.assertEqual(result['lastSuccessAt'], old['met-norway']['lastSuccessAt'])

    def test_invalid_provider_payload(self):
        self.assertFalse(build.shape_ok({'properties': {'forecastHourly': 'http://api.weather.gov/x'}}, 'nws'))
        self.assertFalse(build.shape_ok({'hourly': {'time': ['today'], 'temperature_2m': [None]}}, 'open-meteo'))

    def test_build(self):
        rows = [build.health(s, None, {}, build.CREATED) for s in self.sources]
        next(row for row in rows if row['id'] == 'open-meteo')['status'] = 'unavailable'
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            build.publish(output, self.sources, rows, build.CREATED, 'https://example.org/project')
            api = output / 'api/v1'
            manifest = json.loads((api / 'manifest.json').read_text())
            for endpoint in manifest['endpoints'].values():
                self.assertEqual(json.loads((api / endpoint).read_text())['schemaVersion'], 1)
            config = json.loads((api / 'configuration.json').read_text())
            self.assertCountEqual(config['providerOrder'], build.ROUTES.values())
            self.assertEqual(config['providerOrder'][-1], 'openMeteo')
            self.assertIn('https://example.org/project/sitemap.xml', (output / 'robots.txt').read_text())

if __name__ == '__main__':
    unittest.main()
