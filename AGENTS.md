# Atmos OpenData and Atmos Earth

Use a feature branch and a pull request. Read docs/ARCHITECTURE.md, docs/DATA_SOURCES.md and docs/ROADMAP.md before changing weather products.

Source lives on main. The active Pages source was gh-pages at project handoff. Build with scripts/build.py and publish the resulting directory through the verified Pages mechanism. Preserve /pocasi/ and the schemas and paths under /api/v1/. Keep generated deployments and private data out of main, apart from the bounded GFS fallback snapshot under website/pocasi/data/.

Run `python3 -m unittest discover -s tests -v` and `node --test tests/earth.test.mjs`. Run browser checks at mobile and desktop widths when touching the map. Only activate data after verifying rights, units, dates and request budgets.
