# Observation layers

| Product | Upstream | Coverage | Time and units |
|---|---|---|---|
| Radar | ČHMÚ CZRAD native masked MAX_Z PNG | Czechia and immediate radar surroundings | Five-minute UTC frame filenames, checked against actual image availability. dBZ reflectivity. |
| Radar | ECCC MSC GeoMet RADAR_1KM_RRAI | Canadian/US radar mosaic, within the published North American envelope | Six-minute intervals in live WMS capabilities. Rain in mm/h, snow in cm/h. Native palette and legend. |
| Satellite estimate | NASA GIBS GPM IMERG 30-minute estimate | Global WMTS geographic tile grid. Valid retrieval coverage and missing pixels follow IMERG. | Provider WMTS domain query supplies timestamps. mm/h. Observed product can lag several hours. |
| Combined current precipitation | NASA IMERG plus available regional radar in the viewport | Satellite estimate as backdrop. Native regional radar above it, including original transparency. | Legend gives each timestamp, age, unit and type. Satellite ages differ from radar ages. |
| Forecast precipitation | Open-Meteo ECMWF IFS | Three Atlas sample grids | Three-hour modeled accumulation. No observational data in this layer. |

The combined map preserves provider outputs and uses alpha composition. A transparent radar pixel may be dry, unavailable, or beyond a station range. The application cannot determine exact per-pixel coverage from the delivered PNG feeds. The outlined areas are indicative provider envelopes. No modeled observations fill a gap. Each requested Czech frame must decode before its timestamp is presented. A failed next frame pauses playback and keeps the previous displayed frame if available.

- CZRAD uses the exact full PNG bounds from section 23 of the [CHMI radar product specification](https://opendata.chmi.cz/meteorology/weather/radar/radar_description_en.pdf). The public PNG listing does not advertise CORS. A positioned cross-origin image is rendered without reading pixels. Flat map rotation/pitch are disabled so it remains aligned.
- GeoMet publishes [WMS metadata](https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layers=RADAR_1KM_RRAI) and CORS-enabled PNG GetMap tiles. Leaflet converts XYZ coordinates to EPSG:3857 bounds.
- GIBS publishes [WMTS capabilities and dimensions](https://nasa-gibs.github.io/gibs-api-docs/). The 30-minute domain and a sample tile responded over HTTPS. The browser requests a compact recent domain instead of the full multi-megabyte catalog.

## Source survey

LibreWXR is AGPL-3.0-or-later. Its radar adapters are useful to survey geographic sources. The runtime continuously ingests MRMS, OPERA and national products, uses shared memmap caches/render workers and serves dynamic XYZ images. Its RRQPE satellite estimates and modeled complements are classified separately. Running that architecture and its pollers continuously is outside GitHub Pages. Atmos uses independent browser adapters for documented public GeoMet, CHMI and NASA products. No LibreWXR code or public demo endpoint is part of production.

NOAA NEXRAD and MRMS publish open bulk products, and IEM offers a public WMS. GeoMet was chosen because it publishes a CORS-enabled mosaic of both North American networks with an explicit interval. DWD Open Data, OPERA, NOAA GOES, EUMETSAT, BoM and JMA remain candidates. Public product descriptions alone do not establish an interchangeable, verified radar tile source. Broader independent European and Asia-Pacific radar, NOAA RRQPE, and true radar nowcasting remain outside the supported radar products.

Liquid Glass má předvolbu Srážková pozorování a tlačítko Teď, které přejde na poslední dostupný snímek dané série. V režimu Srážková pozorování je IMERG satelitní doplněk a ČHMÚ či GeoMet radar v pokrytých oblastech. Běžné modelové doplňky jsou v tomto režimu vypnuté. IMERG neodstraňuje zpoždění družicového produktu ani mezery v radarovém pokrytí.

Optické snímky **NOAA‑20 VIIRS** používají denní RGB mozaiku NASA GIBS v přirozených barvách z denních přeletů. Rozhraní zobrazuje datum UTC, bez odvozování času přeletu z denní značky. Oblačnost je viditelná ve snímku. Denní dostupnost a pokrytí závisí na přeletech a zpracování. Vrstvu lze otevřít předvolbou Satelitní přehled. [NASA Worldview](https://worldview.earthdata.nasa.gov/?l=VIIRS_NOAA20_CorrectedReflectance_TrueColor)
