# Flutter integration

Start with the versioned additive catalog at [api/v1/map-layers.json](https://michaltichygoole-ui.github.io/atmos-opendata/api/v1/map-layers.json). Relative asset links resolve against that catalog URL. Read the mutable atlas manifest before resolving immutable assets; use regions, times and version from that response. Forecast PNGs are EPSG:3857 georeferenced images. Optional regionalChunks advertises exact quarter crops. Quadrants 0,1,2,3 are NW, NE, SW, SE; the horizontal boundary splits longitude, and the vertical boundary splits Web Mercator y. Precipitation uses masked coarser imagery when drawing a finer grid above it. Vector samples are [u,v] in m/s, row-major from north-west; null means missing data. City weather fields are listed in the catalog.

For native rendering, use the direct provider formats and credits from observations. For GeoMet negotiate advertised UTC time from WMS capabilities and retain its native legend. For CHMI the full PNG bounds and indicative measurement envelope differ. Verify each timestamp before treating the frame as available. For combined imagery keep separate age/type labels.

For WebView load the verified Atmos HTTPS origin and allow-list its navigation:

    /atmos-opendata/pocasi/?embed=true&layer=radar&lat=50.08&lon=14.43&zoom=8

The original embed=1 also works. The normal header and point drawer are suppressed. After the page initializes, the hosting Flutter WebView can call the local page function:

    window.AtmosEarth?.setView({lat: 50.08, lon: 14.43, zoom: 8, layer: 'radar'})

Only finite, in-range coordinates and published layer IDs are accepted; zoom is clamped. Optional time is an ISO timestamp. The function returns a boolean indicating whether the command was accepted. This bridge does not listen for arbitrary cross-origin messages. Pass structured JSON serialized from trusted values. Android source was unavailable, so no native Flutter integration or on-device WebView regression was tested.

Liquid Glass zachovává veřejné parametry a validaci window.AtmosEarth.setView. Kombinace uložená v prohlížeči se nepřenáší do režimu embed. Izobary se zobrazí v nabídce, pokud manifest oznamuje dostupnost odpovídajících souborů. Integrace s nativním klientem je ověřena jako webové rozhraní v Chromium. Zdrojový kód aplikace Atmos pro Android ani fyzický Pixel 10 nebyly při této změně k dispozici.
