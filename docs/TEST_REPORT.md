# Verification

Run the four original catalog tests with `python3 -m unittest discover -s tests -v`, and the four new frame tests with `node --test tests/earth.test.mjs`. The latter verify all published hashes and sizes, representative values, Greenwich continuity, missing values, north/east vector conventions and rejection of invalid manifests.

The snapshot is decoded from official NOAA GRIB2 messages. The converter checks scan order, geometry, run, end step, units and precipitation window before publishing a byte. A hosted Open-Meteo sample returned CORS headers and a formatted forecast.

Physical Android installation, Firefox/Safari, long-duration battery usage and real-world high-DPI performance are pending.

Chromium with WebGL enabled passed at 390 px and 1440 px. The browser test uses real GFS frame payloads, with mocked Open-Meteo and map tile network responses; it verifies rendered trajectories, field changes, playback controls, map panel, and local favorites. Run from a built checkout with Playwright available on Node's module path and use `CHROMIUM_PATH=/path/to/chromium node tests/earth-browser.cjs` to select an installed browser.

Direct NOAA GRIB checks compared two cells (50° N, 14° E and 35° N, 139° E), four fields, and two forecast steps. All 16 values matched within the corresponding quantization tolerance.

The browser test also passed with WebGL disabled: Leaflet loaded, reduced motion disabled wind animation, an unavailable point provider produced a readable error, and the controlled service worker opened the shell with a cached frame while offline.

## Dashboard verification, 8 December 2026

- Four Python catalog tests and thirteen JavaScript tests cover the existing GFS data, forecast parsing and 14-day period, US provider fallback, regional units, WMO weather codes, reverse geocoding, favorites and WMTS/WMS URL construction.
- The full Open-Meteo query was called for Prague, New York, London, Tokyo, Sydney, Cape Town, Reykjavík and São Paulo. All eight returned HTTP 200, 14 daily timestamps, 336 hourly timestamps and the appropriate local timezone. The parsed date of each daily row matched its hourly records. ECMWF IFS 0.25° and DWD ICON Global were independently checked for Prague. ICON returned 182 hourly temperatures in the 14-day payload and its incomplete horizon is shown as returned. NWS returned 156 hourly periods for New York.
- Real HTTPS sample tiles were checked for NASA VIIRS, IMERG, GHRSST, VIIRS snow and MODIS aerosols and the IEM NEXRAD WMS. They returned image payloads with permissive CORS. The Air Quality request returned AQI and all requested parameters in the Prague sample. Photon reverse geocoding returned the district and neighborhood for Smíchov. After an initial timeout, DWD WMS returned valid PNGs and CORS headers for temperature, pressure, hourly precipitation, accumulated solid precipitation, regional radar, global infrared imagery, maximum UV and median maximum gusts. An exception response for 24-hour precipitation excluded that product.
- Automated Chromium checks use controlled provider responses and the actual generated NOAA data. They exercise the Pages subpath, the responsive layout at 390 px and 1440 px, 48 hourly chart slots, 14 clickable days, unit changes, wind trajectories, GFS raster swaps, playback, favorites, Leaflet without WebGL, offline startup and forecast fallback. A physical phone, Safari and Firefox remain untested.

## Open-Meteo explorer

- Verified the exact requests used by all 13 supplementary panels against the live endpoints. The samples used Prague and a marine point off Brittany. The short-term request returned 48 quarter-hour records, the seasonal request returned 45 days, the selected ECMWF run returned 168 hours, and the 2040 climate sample returned 366 daily records aggregated to 12 months.
- Verified Best Match, ECMWF IFS, DWD ICON and GFS point requests through Open-Meteo. All four responded with hourly and daily series; populated values depend on model coverage.
- Chromium checks under the Pages subpath exercise the basemap and point forecast at 390 and 1440 px, 14 day cards, units, favorites, successful air-quality loading, unavailable marine data, and offline forecast reuse. The test checks that the removed external weather providers receive no requests.

## Forecast atlas

- The map checks cover 10 layers, versioned forecast sequences, dateline wind interpolation, missing data and transparent precipitation cutoffs.
- Chromium at 390 px and 1440 px verified that a colored raster reaches the WebGL canvas, particles move, the timeline plays, and an unavailable next raster retains the last valid frame and time. The Leaflet renderer was exercised with WebGL disabled.
- The model atlas collects 1,638 unique Open-Meteo locations across the three sample grids. Production refreshes use versioned rasters, and the static browsing tests use both a controlled fixture and the real staged provider output.

## Atmos Earth 2.0

- Eight Python and eighteen JavaScript tests cover the existing catalogs and grids, raster masks, regional quadrant selection, forecast parsing, observations metadata, Web Mercator BBOX, date spacing, and failure handling.
- Chromium at 390 px and 1440 px tested the existing forecast and offline flow, WebGL drawing, Leaflet without WebGL, city labels, Czech radar, satellite/radar selection, model playback and preservation of the last valid frame.
- A separate Chromium smoke test used real provider responses obtained via verified HTTPS. It opened Czechia at zoom 9, loaded the actual regional PNG quadrants, city labels, OpenFreeMap and CZRAD. It loaded live GeoMet metadata and tiles over New York. Over Sal and the Atlantic, it confirmed IMERG appeared without a radar provider and tested the embedded map bridge. No physical Android device was available.
- The IFS request returned aligned numeric air temperature, wind speed and direction, and WMO code for Prague, Berlin, London, Paris, New York, Los Angeles, Tokyo, Sydney, Cairo, Cape Town, São Paulo, Reykjavík and Sal. City atlas values are interpolated from the declared model grid, so agreement with single-point forecasts at other coordinates or grid resolution is not required.
- Before/after screenshots and network measurements cover six viewport sizes. See [UX audit](UX_AUDIT.md). Spatial coverage was checked against provider extents and actual asset requests, rather than a global per-pixel verification. No hardware FPS, heap growth, long-duration battery or physical Pixel 10 benchmarks are claimed.

## Liquid Glass Edition · 8. prosince 2026

- Python: 9 testů, včetně průhlednosti při chybějících tlakových polích, kroků izobar a regionální masky.
- Node: 19 testů, včetně denních intervalů optické mozaiky a zpětné kompatibility modelových manifestů.
- Playwright/Chromium: ověření vyhledávání českého názvu bez diakritiky, předvoleb, doplňkových rastrů, uložení a obnovy kombinace, návratu na aktuální snímek a kvality skla. Ověření interakce při rozměrech 412 × 915 a 844 × 390. Živý radar ČHMÚ, GeoMet u New Yorku a IMERG u Salu. Ověřená optická doména NOAA‑20 VIIRS a reálné JPEG dlaždice. Kontrola 14denního detailu a validace rozhraní pro Flutter.
- Šest velikostí viewportu od 390 × 844 po 1920 × 1080. Mapa vždy pokryla celý viewport. Screenshoty jsou v [auditu](UX_AUDIT.md).
- Testy v Chromium neověřují fyzický Pixel 10, Safari na iOS, výdrž baterie, 60 FPS ani podmínky mobilního připojení. Čas a část pokrytí pozorování odpovídají provozu jejich dodavatelů.
