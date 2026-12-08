# Weather layers

| Layer | State | Model field | Display |
| --- | --- | --- | --- |
| Wind | Active when a valid snapshot is available | 10 m U/V | m/s, colored magnitude and particle trajectories |
| Temperature | Active when a valid snapshot is available | 2 m TMP | °C |
| Precipitation | Active when a valid snapshot is available | APCP for each preceding 6 h | mm / 6 h. Dry cells are transparent |

All layers use the same global 1° grid and the same valid times. Ramps show numeric stops and an upper saturation value. The renderer uses bilinear spatial sampling. Precipitation is a model accumulation. The browser marks an earlier run/frame as historical and discloses missing data. Refer to the published source page for the current snapshot.

## Výběr v Liquid Glass

| Skupina | Funkční vrstvy |
|---|---|
| Srážky a pozorování | Kombinované srážky, radar ČHMÚ / GeoMet podle dostupnosti, NASA IMERG, úhrn srážek, pravděpodobnost |
| Vítr | Vítr v 10 m, nárazy, volitelné proudnice |
| Teplota | Teplota, pocitová teplota, rosný bod |
| Atmosféra | Oblačnost, relativní vlhkost, tlak přepočtený na hladinu moře, izobary jako doplněk |
| Slunce | Krátkovlnné záření |
| Zima | Sněžení, výška sněhové pokrývky |
| Bouřky | CAPE |
| Mapa | Podklad OpenFreeMap / Leaflet, meteorologické popisky měst v modelovém režimu |

Mapové předpovědi používají ECMWF IFS 0,25° přes Open-Meteo. Bodovou předpověď lze přepnout na Best Match, ECMWF IFS, DWD ICON nebo NOAA GFS. Na vyžádání jsou dostupné i další bodové produkty, viz [datové zdroje](DATA_SOURCES.md).

Samostatná kategorie Satelitní snímky obsahuje denní optické mozaiky NOAA‑20 VIIRS v přirozených barvách. [Popis snímků a srážkových pozorování](GLOBAL_RADAR.md)
