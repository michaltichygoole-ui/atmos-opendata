# Architecture

The weather explorer lives under `website/pocasi/`. MapLibre renders the OpenFreeMap/OpenStreetMap basemap and Leaflet provides a fallback. Selecting a location updates the point forecast and the map summary. The map displays same-origin Open-Meteo forecast rasters over the basemap. Links can select coordinates, zoom, layer and a valid time present in the published snapshot.

Forecast requests go to Open-Meteo. Observations use separately credited, public ČHMÚ, MSC GeoMet and NASA feeds. Forecast settings choose an upstream model served through the same provider. A failed explicit model can fall back to Best Match. Requests are aborted when the selection changes. The dashboard reuses six recent forecasts in memory and stores the last successful point forecast for offline use, keyed to location and model preference.

Optional products use a separate request/response catalogue and load only when requested. A short in-memory cache bounds repeat requests. The UI shows upstream units when it has no supported conversion. It omits columns with no data, reports the model grid offset for marine and flood products, and keeps zero values. Ensemble products use real member series for minimum, median and maximum. Climate summaries average daily temperature and sum daily precipitation. Geocoding, favorites and the existing OpenData API v1 remain independent of the weather requests.

GitHub Pages can serve the static build from a branch or Actions artifacts. The deployment workflow generates the atlas after the static build. `scripts/refresh_atlas.py` executes a bounded set of multi-location requests to Open-Meteo. The generator verifies coordinates, a shared UTC timeline and units; interpolates the sampled fields in a fixed Web Mercator image; and stores the snapshot manifest after all versioned tiles and vectors exist. A failed refresh leaves the previous deployment intact.

The browser downloads one layer for the active time and only adds finer rasters when the viewport intersects them at suitable zoom. It never requests a grid of forecast points. Wind particles sample a small vector snapshot and pause when the tab is hidden or the map is moving. A missing frame keeps the last displayed image and time.

## Atmos Central Weather Engine

Jeden běh GitHub Actions sestaví statický web, odebere omezený objem dat ECMWF IFS a Open-Meteo Marine a připraví validovanou generaci. API v2 propojí web a nativní klienty s konkrétní generací, jejími časy, soubory a kontrolními součty. Web umí otevřít i starší manifest atlasu. Současné API v1 a čtrnáctidenní detail místa zůstávají dostupné. [Datový kontrakt a provoz](CENTRAL_WEATHER_ENGINE.md)

## Atmos Outdoor

Outdoor is a lazy-loaded mode of the same MapLibre map. The Pages workflow assembles regional ODbL vector data and the existing weather generation into one deployment. [Pipeline, contract and Android](ATMOS_OUTDOOR.md)
