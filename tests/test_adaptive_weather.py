import datetime as dt
import unittest

from scripts.adaptive_weather import SOURCES, choose_mode, decision


class SchedulerTests(unittest.TestCase):
    def setUp(self):
        self.now=dt.datetime(2026,12,10,12,tzinfo=dt.timezone.utc)
        self.markers={source:{'revision':123} for source in SOURCES}
        self.previous={
            'processedAt':(self.now-dt.timedelta(hours=14)).isoformat(),
            'expiresAt':(self.now+dt.timedelta(hours=5)).isoformat(),
            'adaptive':{'mode':'balanced','recipe':'v1','sourceMarkers':self.markers}
        }

    def check(self, markers, previous=None, recipe='v1', scheduled=True):
        return decision(previous or self.previous,markers,'balanced',recipe,self.now.timestamp(),scheduled)

    def test_unchanged_sources_and_sufficient_horizon_skip_render(self):
        self.assertEqual(self.check(self.markers),'unchanged')
        # Radar and satellite revisions are independently delivered and absent from the model probes.
        self.assertNotIn('imerg',SOURCES)
        self.assertNotIn('viirs',SOURCES)
        self.assertEqual(self.check(self.markers,recipe='v2'),'build')

    def test_missing_source_metadata_cannot_confirm_unchanged(self):
        self.assertEqual(self.check({}),'build')
        self.assertEqual(self.check(self.markers,scheduled=False),'build')

    def test_expiring_horizon_requires_a_generation_even_with_same_markers(self):
        previous={**self.previous,'expiresAt':(self.now+dt.timedelta(hours=2)).isoformat()}
        self.assertEqual(self.check(self.markers,previous),'build')

    def test_budget_degrades_low_priority_frames(self):
        self.assertEqual(choose_mode('extended',140),'extended')
        self.assertEqual(choose_mode('extended',120),'balanced')
        self.assertEqual(choose_mode('balanced',100),'economy')
        self.assertIsNone(choose_mode('balanced',80))

    def test_cached_release_requires_complete_inventory(self):
        import hashlib
        import json
        from pathlib import Path
        import tempfile
        from scripts.verify_cached_atlas import verify
        with tempfile.TemporaryDirectory() as temporary:
            site=Path(temporary)
            api=site/'api/v2'
            atlas=site/'pocasi/data/atlas'
            api.mkdir(parents=True)
            atlas.mkdir(parents=True)
            generation='20261210T170000Z'
            name=generation+'-world-wind-0.webp'
            payload=b'encoded'
            (atlas/name).write_bytes(payload)
            (atlas/'manifest.json').write_text(json.dumps({'version':generation}))
            (api/'manifest.json').write_text(json.dumps({'generation':generation,'adaptive':{'budgetMiB':120}}))
            (api/'inventory.json').write_text(json.dumps({'generation':generation,'assets':{
                name:{'sha256':hashlib.sha256(payload).hexdigest(),'bytes':len(payload)}}}))
            verify(site,generation)
            (atlas/name).write_bytes(b'changed')
            with self.assertRaises(ValueError):
                verify(site,generation)
