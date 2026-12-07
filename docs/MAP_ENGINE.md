# Map engine

MapLibre GL JS 5.15.0 draws the raster background in WebGL, including pan, zoom, rotation and tilt. Leaflet supplies a 2D fallback. The selected location supports city search, direct coordinates, map clicks, explicit geolocation and local favorites. No location is saved remotely.

The screen-space meteorology canvases redraw after map interaction; their CSS dimensions match the map. Weather fields are sampled through the map's inverse projection. Web Mercator clips visually at approximately ±85°. The underlying source grid still covers the poles. Terrain and globe projections are deferred until the meteorological rendering behavior on those projections is validated.
