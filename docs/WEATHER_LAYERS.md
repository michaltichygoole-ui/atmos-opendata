# Weather layers

| Layer | State | Model field | Display |
| --- | --- | --- | --- |
| Wind | Active when a valid snapshot is available | 10 m U/V | m/s, colored magnitude and particle trajectories |
| Temperature | Active when a valid snapshot is available | 2 m TMP | °C |
| Precipitation | Active when a valid snapshot is available | APCP for each preceding 6 h | mm / 6 h. Dry cells are transparent |

All layers use the same global 1° grid and the same valid times. Ramps show numeric stops and an upper saturation value. The renderer uses bilinear spatial sampling. Precipitation is a model accumulation. The browser marks an earlier run/frame as historical and discloses missing data. Refer to the published source page for the current snapshot.
