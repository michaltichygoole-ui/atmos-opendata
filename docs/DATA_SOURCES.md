# Data sources

The Atmos explorer at `/pocasi/` uses Open-Meteo for weather data. The separate OpenData registry under `/api/v1/` retains its independent catalogue and schema.

| Open-Meteo API | Atmos feature |
|---|---|
| [Forecast](https://open-meteo.com/en/docs) | Fourteen-day Best Match, ECMWF IFS, DWD ICON and NOAA GFS point forecasts. Optional 15-minute, land, solar and upper-air data. Individual models may provide fewer values. |
| [Air Quality](https://open-meteo.com/en/docs/air-quality-api) | CAMS air quality, pollutants, dust, aerosols and pollen when available. |
| [Marine](https://open-meteo.com/en/docs/marine-weather-api) | Waves, currents, sea temperature and sea level. The panel reports the offset from the requested point. |
| [Flood](https://open-meteo.com/en/docs/flood-api) | GloFAS river discharge and ensemble percentiles for the selected grid cell. |
| [Ensemble](https://open-meteo.com/en/docs/ensemble-api) | ICON ensemble spread and number of available members. |
| [Historical Weather](https://open-meteo.com/en/docs/historical-weather-api), [Historical Forecast](https://open-meteo.com/en/docs/historical-forecast-api), [Previous Runs](https://open-meteo.com/en/docs/previous-runs-api), [Single Runs](https://open-meteo.com/en/docs/single-runs-api) | Reanalysis, archived model values prior runs and a selected ECMWF IFS run. UI identifies each product separately. |
| [Seasonal](https://open-meteo.com/en/docs/seasonal-forecast-api) and [Climate](https://open-meteo.com/en/docs/climate-api) | CFSv2 ensemble summary over 45 days and monthly summaries from MRI-AGCM3-2-S for selected years. Climate projections do not describe the exact expected weather on an individual day. |

The free hosted service is [noncommercial and rate-limited](https://open-meteo.com/en/terms). Data retain applicable upstream attribution. See [Open-Meteo](https://open-meteo.com/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

The raster fallback uses [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/). [Photon](https://github.com/komoot/photon#public-demo-server) and Open-Meteo provide geocoding. The public Open-Meteo weather products used here return data by coordinate. The map publishes Open-Meteo ECMWF IFS 0.25° forecast snapshots, sampled on three regular grids. Sampling spacing is 10° globally (to 80° latitude), 1° over central Europe, and 0.25° over Czechia and the adjoining border region. The named model resolution differs from the coarser global and regional sample spacing. Bilinear interpolation fills pixels between valid model samples. It does not create additional measured detail. Precipitation and snowfall layers show model totals over the three hours ending at each label. Radar imagery is supplied separately by the providers described below. The location dashboard keeps its separate point request and model choice.

Each refresh batches fewer than 1,650 points into groups of 48 or fewer and starts no more than one batch every nine seconds. The 16 hourly variables and 27-hour window are bounded. The twice-daily schedule fits the published free noncommercial limits, assuming the runner has no competing workload against the same quotas. The static map does not multiply the provider traffic by visitors.

## Atmos Earth 2.0

The forecast atlas adds dew point, shortwave radiation, CAPE and snow depth from the verified IFS request, plus WMO condition codes for city labels. The expanded batch has 16 hourly variables over 27 hours and starts one batch of up to 48 locations every nine seconds. See [city weather](CITY_WEATHER.md) and [observation providers](GLOBAL_RADAR.md). Forecast, radar and satellite data are each identified in the map.

MapLibre uses the OpenFreeMap public vector endpoint and retains OpenStreetMap attribution. Leaflet keeps the existing OSM raster fallback subject to its tile policy.

Liquid Glass používá stejné modelové a srážkové služby a přidává optický NOAA‑20 VIIRS přes NASA GIBS. Izobary jsou odvozené z již odebraného tlakového pole ECMWF IFS. Kombinace mapových vrstev načítá statické snímky z GitHub Pages. [Oceánské produkty v detailu místa](OCEAN_DATA.md)
