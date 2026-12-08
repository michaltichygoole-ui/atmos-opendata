# Architecture

The weather explorer lives under `website/pocasi/`. MapLibre renders the OSM basemap in WebGL, with Leaflet available for clients without WebGL. Global forecast rasters are generated during the static build. Optional wind particles and point inspection sample the bounded GFS data. Open-Meteo delivers an independent point forecast.

GFS is refreshed in a bounded batch. Python reads NOAA inventories and uses HTTP byte ranges for exactly four GRIB2 fields per frame. ecCodes decodes the messages. Static files and their SHA-256 manifest are generated without changing the existing v1 catalog schemas. The snapshot in the source tree keeps builds reproducible when a network refresh is unavailable. The scheduled deployment publishes no new site if the fetch or GFS validation fails.

Pages was configured for branch deployment during the prior rollout. To enable scheduled artifact deployment, the repository owner must choose GitHub Actions as the Pages source once Actions runners are available. For manual branch deployment, build a staging directory and refresh its `pocasi/data/` before handing off that directory as a static Pages revision.

## Dashboard, time and spatial products

The existing map and embed route still use MapLibre and Leaflet. Both implement one raster adapter for XYZ, NASA WMTS, and NEXRAD WMS in EPSG:3857. The static build renders GFS palettes from checked binary frames. The browser loads an already-rendered global image per active frame. It still samples the data for the selected point and optional wind particles, which stop when the map moves or the tab is hidden. NASA's curated search index is small and loaded locally. A build may refresh it from the official capabilities and retain the bundled index if that refresh fails.

The forecast registry and parser are independent of presentation. Automatic routing requests Open-Meteo first and tries NWS for supported US coordinates if that request fails. An explicitly chosen provider can fall back to the automatic chain. Requests time out and are aborted when the selection changes. The dashboard reuses six recent forecasts in memory and stores one last successful forecast for offline use. The persisted forecast is keyed by location and provider choice, and its retrieval date is shown whenever it is used as a fallback. Place, settings and favorites are local browser data. Chart controls and metrics share the unit formatter and Czech/English messages.
