# Flutter integration

Open the existing hosted URL from Flutter, for example:

`/atmos-opendata/pocasi/?lat=50.0755&lon=14.4378&zoom=7&layer=wind&model=gfs&embed=1`

Supported parameters are `lat`, `lon`, `zoom`, `layer` (`wind`, `temperature`, `rain`, `none`), `time` (ISO timestamp matching the snapshot), and `embed=1`. GFS is the sole map model, so `model=gfs` documents that choice; other model values do not change datasets. Embed hides site navigation and the separate point panel. No Flutter repository changes are needed.
