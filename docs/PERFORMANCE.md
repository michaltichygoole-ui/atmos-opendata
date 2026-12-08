# Performance

The map uses pre-rendered PNGs and small vector and city files. Browser meteorological traffic is proportional to the active layer and visible grid areas. Open-Meteo point-grid requests are made only during snapshot preparation. The optional observational sources supply ready-to-render tiles or PNG images and have no app backend.

The performance profiles limit particle and label density and choose when to add regional detail. Quadrants reduce downloads when zoomed into part of a regional image. Older frames and city assets use bounded client caches. The selected location forecast retains its existing last-good offline cache.

See [UX audit](UX_AUDIT.md) for before/after timings and full-viewport screenshots. The instrumented metric is elapsed time until visible status or legend, not GPU first paint. The reported byte totals are decoded response bodies received by the audit runner. Screenshot tests use Chromium software WebGL. Physical Pixel 10 benchmarks, performance traces for heap/long tasks/FPS, and long-duration battery testing were not performed.
