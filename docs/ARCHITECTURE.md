# Architecture

The weather explorer lives under `website/pocasi/`. MapLibre renders the OpenStreetMap basemap and Leaflet provides a fallback. Selecting a location updates the point forecast and the map summary. The page no longer loads external weather map rasters, historical NOAA grids or radar. Legacy links can still select coordinates and zoom.

All weather requests from the explorer go to Open-Meteo. Forecast settings choose an upstream model served through the same provider. A failed explicit model can fall back to Best Match. Requests are aborted when the selection changes. The dashboard reuses six recent forecasts in memory and stores the last successful point forecast for offline use, keyed to location and model preference.

Optional products use a separate request/response catalogue and load only when requested. A short in-memory cache bounds repeat requests. The UI shows upstream units when it has no supported conversion. It omits columns with no data, reports the model grid offset for marine and flood products, and keeps zero values. Ensemble products use real member series for minimum, median and maximum. Climate summaries average daily temperature and sum daily precipitation. Geocoding, favorites and the existing OpenData API v1 remain independent of the weather requests.

GitHub Pages can serve the static build from a branch or Actions artifacts. Deployment does not refresh legacy GFS imagery or query removed raster providers.
