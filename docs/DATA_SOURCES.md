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

The basemap uses [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/). [Photon](https://github.com/komoot/photon#public-demo-server) and Open-Meteo provide geocoding. The public Open-Meteo weather products used here return data by coordinate. Radar, NASA imagery and provider WMS/WMTS layers are absent from this explorer.
