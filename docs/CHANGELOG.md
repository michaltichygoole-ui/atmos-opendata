# Atmos Earth changes

- Added the global NOAA GFS wind, temperature and six-hour precipitation fields on the existing weather URL.
- Added animated wind, timeline, legends, desktop/mobile map layout, MapLibre with Leaflet fallback, local favorites, share links and an embeddable map. The original Open-Meteo point forecast remains available.
- Added PWA shell, source directory, build-time GFS conversion and integrity tests.

## Weather dashboard

- Added 48-hour charts, a 14-day point forecast and selectable daily details.
- Added location names, address search, reverse geocoding, a place menu, system/custom units and Czech/English dashboard controls.
- Added NWS fallback, explicit ECMWF and ICON point models, aligned forecast comparisons and optional air quality.
- Moved model color fields into build-generated raster files, and added NASA GIBS, DWD and regional NEXRAD map layers with separate timestamps and legends.
- Extended the PWA cache to the dashboard shell, generated GFS imagery and the last successful point forecast.
