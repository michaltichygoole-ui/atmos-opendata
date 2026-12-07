# Architecture

The weather explorer lives under `website/pocasi/`. MapLibre renders the OSM background in WebGL, with Leaflet available for clients without WebGL. Canvas overlays sample static GFS fields. The browser selects one frame at a time and keeps at most two in memory. Open-Meteo delivers an independent point forecast; grid values at the pin come from the same buffer as the map.

GFS is refreshed in a bounded batch. Python reads NOAA inventories and uses HTTP byte ranges for exactly four GRIB2 fields per frame. ecCodes decodes the messages. Static files and their SHA-256 manifest are generated without changing the existing v1 catalog schemas. The snapshot in the source tree keeps builds reproducible when a network refresh is unavailable. The scheduled deployment publishes no new site if the fetch or GFS validation fails.

Pages was configured for branch deployment during the prior rollout. To enable scheduled artifact deployment, the repository owner must choose GitHub Actions as the Pages source once Actions runners are available. For manual branch deployment, build a staging directory and refresh its `pocasi/data/` before handing off that directory as a static Pages revision.
