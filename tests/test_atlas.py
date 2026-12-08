"""Tests for model-map server rendering without any live requests."""
import importlib.util
import unittest
from urllib.error import HTTPError, URLError

ATLAS_DEPS = all(importlib.util.find_spec(name) for name in ('numpy','PIL'))
if ATLAS_DEPS:
    import numpy as np
    from scripts.refresh_atlas import finer_grid_mask, interpolate, paint, transient_error


@unittest.skipUnless(ATLAS_DEPS, 'Install scripts/requirements-atlas.txt for renderer tests')
class AtlasRenderingTests(unittest.TestCase):
    def test_interpolation_wraps_at_dateline_and_keeps_unsampled_poles_empty(self):
        grid = np.array([[0,10,20,40],[0,10,20,40]],dtype=float)
        values = interpolate(grid,[-180,-85,180,85],(8,5),[45,-45],[-180,-90,0,90])
        self.assertTrue(np.isnan(values[[0,-1]]).all())
        self.assertAlmostEqual(values[2,-1],10)
        self.assertAlmostEqual(values[2,0],2.5)

    def test_coarse_precipitation_disappears_under_finer_grid_interior(self):
        mask = finer_grid_mask([-10,40,10,60],(21,21),[-5,45,5,55],(420,420))
        self.assertEqual(mask[0,0],1)
        self.assertEqual(mask[10,10],0)

    def test_precipitation_threshold_and_missing_values_are_transparent(self):
        rgba = np.asarray(paint(np.array([[np.nan,0,.2,5]]),
            {'threshold':.1,'stops':[[.1,'#0000ff'],[5,'#ff0000']]},230))
        self.assertEqual(rgba[0,:,3].tolist(),[0,0,230,230])
        self.assertEqual(rgba[0,-1,:3].tolist(),[255,0,0])

    def test_only_transient_network_and_gateway_failures_are_retried(self):
        self.assertTrue(transient_error(URLError(TimeoutError())))
        self.assertTrue(transient_error(HTTPError('https://example.test',503,'busy',None,None)))
        self.assertFalse(transient_error(HTTPError('https://example.test',429,'rate limited',None,None)))
        self.assertFalse(transient_error(URLError('invalid certificate')))
