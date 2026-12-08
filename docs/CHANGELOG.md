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

## Open-Meteo weather explorer

- Replaced external weather rasters and radar options with an Open-Meteo point summary on the location map.
- Removed direct NWS forecast calls and added GFS as a model choice through Open-Meteo.
- Added on-demand 15-minute, CAMS/pollen, soil/solar, upper-air, marine, flood, ensemble, archive, prior run, seasonal and climate products.

## Open-Meteo weather layers

- Added ten geographic forecast layers, nine forecast frames, a display-unit legend and optional animated wind vectors.
- Added successively finer snapshots for the world, central Europe and Czechia. These are server-rendered from bounded Open-Meteo point batches.
- Modelled precipitation and snowfall are labeled as three-hour accumulations. Point forecasts, location selection, favorites and the dashboard remain available when map assets fail.

## Atmos Earth 2.0

- Full-viewport map, compact controls, accessible expanding forecast drawer and theme selection.
- City weather synchronized with valid model time, local day/night symbols, collision checks and saved layer favorites.
- Separate ČHMÚ/GeoMet radar, NASA IMERG precipitation estimate and combined observational view. Per-source ages and native legends.
- Additional IFS model fields, viewport-aware regional PNG quadrants, UTC timeline option, wind controls and performance profiles.
- Additive shared map catalog under API v1 and a validated embedded map command for Flutter.

## Liquid Glass Edition

- Adaptivní vizuální režimy, plovoucí panely, mobilní výběr vrstev a popisky měst bez rámečků.
- Katalog vrstev podle témat, vyhledávání bez ohledu na diakritiku a tlačítko návratu k nejbližšímu aktuálnímu času.
- Kombinace kompatibilních modelových rastrů, průsvitnosti, izobar, větru a měst s předvolbami a místním uložením.
- Denní optické mozaiky NOAA‑20 VIIRS jako samostatná satelitní vrstva. Katalog API v1 doplňuje šablony VIIRS a izobar.
