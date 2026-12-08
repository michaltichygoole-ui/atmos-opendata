# Atmos OpenData and Atmos Earth

Use a feature branch and a pull request. Read docs/ARCHITECTURE.md, docs/DATA_SOURCES.md and docs/ROADMAP.md before changing weather products.

Source lives on main. The active Pages source was gh-pages at project handoff. Build with scripts/build.py and publish the resulting directory through the verified Pages mechanism. Preserve /pocasi/ and the schemas and paths under /api/v1/. Keep generated deployments and private data out of main, apart from the bounded GFS fallback snapshot under website/pocasi/data/.

Run `python3 -m unittest discover -s tests -v` and `node --test tests/earth.test.mjs`. Run browser checks at mobile and desktop widths when touching the map. Only activate data after verifying rights, units, dates and request budgets.

Atmos Earth 2.0 uses three separately labeled time series: open observation sources, satellite estimates, and Open-Meteo model forecasts. Revalidate each product's HTTPS embedding, units, timing, credit and service terms before enabling a new source. Keep per-frame and provider freshness visible. Do not equate missing radar with dry conditions. Keep the shared map catalog additive, and test the public Pages subpath, the forecast drawer, touch viewports and offline fallback.

Liquid Glass uses the atlas manifest to advertise optional contour assets. Keep observation and model clocks separate when extending the layer composer. Preserve layout and touch access in embedded mode as well as the public route. Record live data verification and known coverage limits in the corresponding docs.

For central atlas changes, maintain the v1 PNG and city/vector compatibility assets, the v2 integrity inventory, and the 120 MiB Pages budget. Treat dynamic provider tiles as links with their own clocks. Avoid checking in generated snapshots, analytics or original model responses. Test the legacy and central manifest paths.
