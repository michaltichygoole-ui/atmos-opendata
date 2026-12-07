# Data sources

- **GFS:** [NOAA NODD on AWS](https://registry.opendata.aws/noaa-gfs-bdp-pds/). The 1.00° `pgrb2.1p00` product exposes inventory and anonymous byte-range access to the GRIBs. Verified a complete run with four frames and valid HTTP 206 responses. Browsers read only same-origin binary frames. Forecast field names are exact matches for UGRD/VGRD at 10 m, TMP at 2 m and APCP at surface.
- **Open-Meteo:** point forecasts and city search directly from the browser, with publicly allowed CORS and hosted noncommercial terms. The [existing source catalog](../registry/sources.json) governs other point sources.
- **OpenStreetMap:** the existing standard raster tile service. Conform to the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). There is no prefetch or offline tile caching.
- **Research candidates:** ECMWF IFS/AIFS, NOAA GEFS/HRRR, DWD ICON and ČHMÚ ALADIN for models; NOAA NEXRAD/MRMS, DWD and ČHMÚ for radar; NASA GIBS/Worldview, NOAA GOES, EUMETSAT and Copernicus for imagery; CAMS, EEA and OpenAQ for air quality; Copernicus Marine for ocean fields. Product-level access, rights, coverage and formats require verification before activation.
