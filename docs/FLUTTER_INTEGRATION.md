# Flutter integration

Open the hosted weather explorer from Flutter, for example:

`/atmos-opendata/pocasi/?lat=50.0755&lon=14.4378&zoom=7&embed=1`

The active parameters are `lat`, `lon`, `zoom`, `lang` and `embed=1`. Embed mode hides site navigation and the separate dashboard, and shows the Open-Meteo point summary on the map. Legacy links can still select their location. The `layer` query parameter selects a layer such as `wind`, `temperature` or `rain`. An optional ISO-8601 `time` selects a frame if it is still in the published snapshot. The map uses the data available in that snapshot.
