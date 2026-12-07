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

## Open-source reuse review

The requested GitHub repositories were reachable. GitHub license metadata is a discovery signal; the license text governs reuse.

| Repository | Reported license | Decision |
| --- | --- | --- |
| [cambecc/earth](https://github.com/cambecc/earth) | MIT | Design reference. Its public update history was older than the other active candidates checked. |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) | Bundled legal notices | Pin 5.15.0 and ship the distribution license and notices. |
| [mapbox-exif-layer](https://github.com/zwang-geog/mapbox-exif-layer) | Unclassified by GitHub | Not selected for an unrelated image metadata use case. |
| [open-meteo-weather-map-layer](https://github.com/PythonGermany/open-meteo-weather-map-layer) | GPL-2.0 | Reference for integration patterns; use an independent GFS pipeline. |
| [isobar](https://github.com/Us2id/isobar) | MIT | Evaluate when adding actual pressure-field contours. |
| [Open-Meteo](https://github.com/open-meteo/open-meteo) | AGPL-3.0 | Hosted point forecast terms are separate from the software license. |
| [Open-Meteo open-data](https://github.com/open-meteo/open-data) | Unclassified by GitHub | Review terms per published product before distributing grid data. |
| [GeoTIFF.js](https://github.com/geotiffjs/geotiff.js) | MIT | Candidate for a bounded TIFF or COG source. |
| [d3-contour](https://github.com/d3/d3-contour) | ISC | Candidate for deriving isobars from a real pressure field. |
| [PMTiles](https://github.com/protomaps/PMTiles) | Unclassified by GitHub | Evaluate separately from hosted basemap terms. |
