"""Tests for model-map server rendering without any live requests."""
import importlib.util
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError

ATLAS_DEPS = all(importlib.util.find_spec(name) for name in ('numpy','PIL'))
if ATLAS_DEPS:
    import numpy as np
    from scripts.central_products import city_cell, quantize, vector_bytes
    from scripts.refresh_marine import ocean_mask
    from scripts.refresh_atlas import fetch_all, finer_grid_mask, interpolate, isobars, paint, transient_error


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

    def test_regional_fade_is_monotone_and_levels_off_at_the_interior(self):
        from refresh_atlas import regional_fade
        fade = regional_fade(np.array([-1, 0, 1, 10, 25, 50, 80]), (512, 384))
        self.assertEqual(fade[:2].tolist(), [0., 0.])
        self.assertEqual(fade[-1], 1)
        self.assertTrue(np.all(np.diff(fade) >= 0))
        self.assertLess(fade[2], .002)

    def test_precipitation_threshold_and_missing_values_are_transparent(self):
        rgba = np.asarray(paint(np.array([[np.nan,0,.2,5]]),
            {'threshold':.1,'stops':[[.1,'#0000ff'],[5,'#ff0000']]},230))
        self.assertEqual(rgba[0,:,3].tolist(),[0,0,230,230])
        self.assertEqual(rgba[0,-1,:3].tolist(),[255,0,0])

    def test_isobars_follow_four_hpa_bands_and_leave_missing_data_clear(self):
        field = np.array([[999.,1000.,1003.,1004.,np.nan]])
        alpha = np.asarray(isobars(field,220,np.array([[1.,1.,1.,.5,1.]])))[0,:,3]
        self.assertEqual(alpha.tolist(),[0,220,0,110,0])

    def test_binary_fields_and_city_cells(self):
        self.assertEqual(list(np.frombuffer(quantize(np.array([-2.14,np.nan,0,9.3]),10),dtype='<i2')),
                         [-21,-32768,0,93])
        self.assertEqual(list(np.frombuffer(vector_bytes(np.array([[np.nan,1],[2,3]])),dtype='<i2')),
                         [-32768,-32768,20,30])
        with self.assertRaises(ValueError):
            quantize(np.array([4000]),10)
        self.assertEqual(city_cell(50,14),'4-6')
        self.assertEqual(city_cell(0,180),city_cell(0,-180))

    def test_marine_mask_excludes_continental_land(self):
        mask = ocean_mask((360,180),[-180,-85,180,85])
        self.assertTrue(mask[90,140])   # equatorial Atlantic
        self.assertFalse(mask[90,200])  # equatorial Africa
        self.assertTrue(mask[90,30])    # equatorial Pacific

    def test_partial_marine_cells_fade_to_missing_neighbours(self):
        surface, alpha = interpolate(np.array([[4.,np.nan],[4.,np.nan]]),
                                     [0,0,1,1],(10,10),[1,0],[0,1],coastal=True)
        self.assertAlmostEqual(surface[5,0],4)
        self.assertGreater(alpha[5,0],alpha[5,1])
        self.assertGreater(alpha[5,1],0)
        self.assertTrue(np.isnan(surface[5,9]))
        self.assertEqual(alpha[5,9],0)

    def test_stalled_weather_batch_is_split_without_discarding_successful_points(self):
        points = list(range(48))
        requests = []
        def read(batch,origin,start):
            requests.append(len(batch))
            if len(batch)==48:
                raise TimeoutError('simulated read timeout')
            return [0], [lat+lon for lat,lon in batch], 100

        with patch('scripts.refresh_atlas.GRID',{'world':([0],points,None,None)}), \
                patch('scripts.refresh_atlas.query',side_effect=read), patch('scripts.refresh_atlas.time.sleep'):
            times, rows, byte_count = fetch_all('https://example.test')
        self.assertEqual(requests,[48,48,24,24])
        self.assertEqual(times,[0])
        self.assertEqual(list(rows.values()),points)
        self.assertEqual(byte_count,200)

    def test_only_transient_network_and_gateway_failures_are_retried(self):
        self.assertTrue(transient_error(URLError(TimeoutError())))
        self.assertTrue(transient_error(HTTPError('https://example.test',503,'busy',None,None)))
        self.assertFalse(transient_error(HTTPError('https://example.test',429,'rate limited',None,None)))
        self.assertFalse(transient_error(URLError('invalid certificate')))
