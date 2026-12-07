# Verification

Run the four original catalog tests with `python3 -m unittest discover -s tests -v`, and the four new frame tests with `node --test tests/earth.test.mjs`. The latter verify all published hashes and sizes, representative values, Greenwich continuity, missing values, north/east vector conventions and rejection of invalid manifests.

The snapshot is decoded from official NOAA GRIB2 messages. The converter checks scan order, geometry, run, end step, units and precipitation window before publishing a byte. A hosted Open-Meteo sample returned CORS headers and a formatted forecast.

Physical Android installation, Firefox/Safari, long-duration battery usage and real-world high-DPI performance are pending.

Chromium with WebGL enabled passed at 390 px and 1440 px. The browser test uses real GFS frame payloads, with mocked Open-Meteo and map tile network responses; it verifies rendered trajectories, field changes, playback controls, map panel, and local favorites. Run from a built checkout with Playwright available on Node's module path and use `CHROMIUM_PATH=/path/to/chromium node tests/earth-browser.cjs` to select an installed browser.

Direct NOAA GRIB checks compared two cells (50° N, 14° E and 35° N, 139° E), four fields, and two forecast steps. All 16 values matched within the corresponding quantization tolerance.

The browser test also passed with WebGL disabled: Leaflet loaded, reduced motion disabled wind animation, an unavailable point provider produced a readable error, and the controlled service worker opened the shell with a cached frame while offline.
