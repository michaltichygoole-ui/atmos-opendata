# City weather

City names and coordinates are a compact derivative of [Natural Earth 1:10m Populated Places Simple](https://github.com/nvkelso/natural-earth-vector/blob/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_10m_populated_places_simple.geojson), public domain. The index contains 5,484 records. We keep capitals, places with at least 20,000 inhabitants and Czech locations, prioritized by maximum population plus a capital bonus. Czech names use Natural Earth's local-name field when present. Source place coverage limits labels at detailed zooms.

The atlas pipeline derives nine city frames from the finest model grid containing each city. It bilinearly interpolates temperature and the two wind components. Speed and meteorological direction come from the interpolated resulting vector. WMO codes use the nearest sample. Null values remain missing. Day/night decoration uses approximate solar elevation for each city and UTC frame time. Arrowheads show the direction of travel; the tooltip gives the direction from which the wind blows, the displayed model and the valid frame time.

The browser reads one compact catalog and one time-specific file. It keeps at most three city frames and issues no Open-Meteo requests on pan. Label density depends on zoom, priority, collision, viewport and performance mode. Selecting a label opens the independent point forecast. City weather is hidden on observational frames because the city product has model values only.

Liquid Glass zobrazuje názvy měst a hodnoty průhledně s kontrastním stínem písma. Obrys se zobrazí při navigaci klávesnicí. Kliknutí stále otevírá detail lokality. Čas a model městských údajů nadále vychází z právě zobrazeného modelového snímku.
