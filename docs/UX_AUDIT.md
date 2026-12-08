# Atmos Earth 2.0 UX audit

Baseline: the deployed `/pocasi/` on 8 December 2026. Headless Chromium with software WebGL used production HTTPS responses fetched over the environment's verified transport. The six viewport snapshots are in [earth2-before](screenshots/earth2-before/). Pixel 10 is represented by a 412 × 915 CSS viewport.

The updated map and a CZRAD frame are in [earth2-after](screenshots/earth2-after/).

| CSS viewport | Map width before → after | First atlas status ms | Temperature switch ms | Requests | Transferred MB |
|---|---:|---:|---:|---:|---:|
| 1920 × 1080 | 1120 → 1920 | 6324 → 3116 | 1116 → 1348 | 67 → 56 | 3.10 → 4.80 |
| 1366 × 768 | 797 → 1366 | 2013 → 1999 | 474 → 278 | 53 → 54 | 2.39 → 4.24 |
| 800 × 1180 | 800 → 800 | 2289 → 1324 | 436 → 260 | 54 → 48 | 2.58 → 4.20 |
| 390 × 844 | 390 → 390 | 2311 → 954 | 257 → 132 | 42 → 46 | 1.96 → 3.61 |
| 412 × 915 | 412 → 412 | 1952 → 1015 | 252 → 213 | 44 → 46 | 2.06 → 3.61 |
| 844 × 390 | 844 → 844 | 2010 → 966 | 272 → 216 | 46 → 48 | 2.18 → 4.20 |

One run per viewport, with an in-memory HTTPS response cache shared by the audit runner. Later viewports benefit from that cache. The baseline uses the public deployment for its own assets, and the updated version uses local static assets. Both tests load the external basemap using verified provider responses. The figures include transport and automation and do not establish an independent cold-start or GPU speedup. New full-viewport vector map and city data increased the measured transfer sizes. The generalized vector source reduces the volume compared with the first 2.0 candidate, and regional quadrants limit weather data at larger zooms.

- On desktop the point dashboard reserves 42% of the viewport width even when the map is the main task. Mobile landscape's minimum map height puts playback and legend below the fold.
- Model fields are chosen from a compact set of ten layers. Changing frames replaces raster sources. A full-size client gets all rasters for its visible grid levels.
- The model atlas preserves the last frame on a failed asset and shows valid time, model and snapshot age. The basemap and a fourteen-day point dashboard can load separately.
- City weather is limited to the selected point. The map has no per-city weather labels, observation timeline or regional radar coverage information.
- Geographic model sampling is 10° global, 1° central Europe and 0.25° for Czechia and nearby borders. A smooth rendered color ramp cannot recover smaller features absent from those samples.

## Liquid Glass Edition · 8. prosince 2026

Průchod produkční verzí 2.0 začal na mapě u Prahy. Mapa zabírala celý viewport a rychlé vrstvy byly funkční, ale nativní seznam již nebyl členěný podle typu. Na telefonu obě horní karty ubíraly prostor mapě. Kontrast popisků zajišťovaly neprůhledné rámečky kolem každého města. Podklad vektorové mapy i skutečná pozorování zůstaly dostupné.

Nový stav má tematický katalog a výsledky vyhledávání, mobilní výběr u spodního okraje, čitelné údaje bez rámečků, samostatný návrat k aktuálnímu času a panel kombinací. Screenshoty jsou z Chromium a obsahují skutečnou meteorologickou vrstvu.

| Scénář | Produkční verze 2.0 | Liquid Glass |
|---|---|---|
| 1366 × 768 | [Před](screenshots/liquid-glass/before-laptop.jpg) | [Po](screenshots/liquid-glass/after-laptop.jpg) |
| 412 × 915 | [Před](screenshots/liquid-glass/before-pixel.jpg) | [Po](screenshots/liquid-glass/after-pixel.jpg) |
| Denní optický snímek | — | [NOAA‑20 VIIRS](screenshots/liquid-glass/viirs.jpg) |
