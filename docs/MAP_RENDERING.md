# Map rendering

MapLibre GL displays a local Atmos style over OpenFreeMap/OpenMapTiles vector tiles. Weather is inserted below the border and place-label layers. Leaflet uses OpenStreetMap raster tiles when WebGL is unavailable. The top rail, layers, timeline and forecast drawer sit above a full-viewport map. The drawer supports dismiss, Escape, and an expanded mode.

ECMWF IFS 0.25° is accessed through Open-Meteo. The published sample steps remain 10° globally, 1° over central Europe, and 0.25° over Czechia and adjoining territory. Display zoom and PNG pixels do not change meteorological resolution. Beyond the sample latitudes, polar values are missing. Interpolation is bilinear for scalar fields and east/north vectors; condition codes use the nearest sample. Coarser precipitation is masked beneath finer, dry regional cells.

The regional PNGs have exact-pixel quadrants at higher zoom. Only intersecting quadrants are requested when fewer than four are visible. Whole-image fallback is used at lower zoom and for older snapshots. Atlas source updates use bounded preflight promises and reuse MapLibre sources. A failed next asset retains the previous frame. The city labels use a bounded DOM layer with viewport clipping and greedy collision checks. Wind is a Canvas 2D trajectory overlay fed by actual vector grids. The base map and rasters use WebGL.

ECO delays higher-resolution weather downloads and lowers particle limits. BALANCED is the default and falls back to ECO on reported low memory or limited bandwidth. ULTRA activates regional data sooner and increases the particle cap. Wind follows the current forecast frame and supports independent speed and trail settings. It pauses while hidden, panning or with reduced motion. Forecast layers can be combined with wind traces. Combined observations expose a separate satellite opacity multiplier.

Forecast layers include temperature, apparent temperature, wind, gusts, three-hour precipitation, three-hour snowfall, precipitation probability, cloud, pressure, humidity, dew point, shortwave radiation, CAPE and snow depth. Visibility and freezing level were missing from the sampled IFS request. Extra map models, pressure levels, isobars, a GPU particle renderer, an accessibility-specific weather palette and the other requested specialty overlays remain outside this release.

## Liquid Glass

Výpočet izobar pracuje s bilineárně interpolovaným polem tlaku přepočteného na hladinu moře. Označuje průchody násobkem 4 hPa mezi sousedními pixely. Chybějící hodnoty se nepropojují. Hrubší průhledná vrstva pod regionálním polem používá stejnou prostorovou masku jako srážky. Legenda uvádí krok izobar v hPa. Jednotlivé čáry zatím nemají číselné popisky.

Přechod v legendě odpovídá odstínům spojitého mapového pole. Rozlišení zůstává 10° globálně, 1° ve střední Evropě a 0,25° v Česku. Rozostření panelů je CSS efekt mimo vykreslování meteorologických polí. GPU interpolace hodnot v prohlížeči a interpolace mezi časovými snímky zůstávají otevřené.
