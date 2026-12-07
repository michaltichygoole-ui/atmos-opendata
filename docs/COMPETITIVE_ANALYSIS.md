# Competitive analysis

This matrix is a feature review of public product documentation and project descriptions. It does not claim hands-on testing of competitors' paywalled or region-specific features.

| Service | General design pattern | Atmos Earth decision |
| --- | --- | --- |
| [Windy](https://www.windy.com/) | Shared timeline and layered spatial forecasts | Use a single timeline and a separate forecast at the selected point. |
| [Ventusky](https://www.ventusky.com/) | Layer units and analytical display | Keep a visible legend and field provenance. |
| [Zoom Earth](https://zoom.earth/) | Observation sequences and forecast overlays | Reserve distinct timeline modes for observations and forecasts. |
| [Earth Nullschool](https://earth.nullschool.net/) | Directional flow on a projected planet | Advect data-derived U/V trajectories in geographical coordinates. |
| [meteoblue](https://www.meteoblue.com/) | Point meteograms and model comparisons | Add charts after common times, units and model names are verified. |
| [OpenWeather](https://openweathermap.org/api/weathermaps) | Tile-oriented product interface | Bound transfers using discrete frames and descriptive metadata. |
| [RainViewer](https://www.rainviewer.com/api.html) | Radar frames and explicit coverage | Keep radar labels for verified observational products. |
| [NASA Worldview](https://worldview.earthdata.nasa.gov/) | Product metadata and dated satellite layers | Expose acquisition times and spectral bands when those products are activated. |

Technical references include [cambecc/earth](https://github.com/cambecc/earth) for the general particle-field pattern, and [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) for map rendering. GeoTIFF.js, d3-contour and PMTiles remain candidates for future raster, isoline and basemap products. No external wind implementation or proprietary interface was copied.
