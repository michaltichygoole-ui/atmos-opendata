# Atmos OpenData
**Open Weather Intelligence Infrastructure**

Open, transparent and sustainable weather data infrastructure powering the Atmos weather application.

The static site and JSON catalog describe providers and their terms. Forecast requests go directly to providers. Large GRIB files and imagery remain with upstream services.

```sh
python3 -m unittest discover -s tests -v
python3 scripts/build.py
python3 -m http.server 3000 --directory dist
```

Open the root URL on port 3000. No third-party packages are required. Pass `--probe-origin https://github.com/OWNER/atmos-opendata` to check fixed public sample locations with an identifying User-Agent. Without it, new health entries are unchecked. Pass `--base-url` only with the actual publishing URL to generate the sitemap.

[Candidate source review](docs/source-review.md)

## GitHub Pages

Extract the OpenData archive in its own directory. Verify that the intended owner does not already have an unrelated repository named `atmos-opendata`. With GitHub CLI authenticated to an account with repository creation rights, run these commands from the extracted OpenData directory.

```sh
git init -b main
git add .
git commit -m "Publish Atmos OpenData"
gh repo create atmos-opendata --public --source . --remote origin --push \
  --description "Open, transparent and sustainable weather data infrastructure powering the Atmos weather application."
```

For an organization, use `OWNER/atmos-opendata` in the last command. Then select **Settings → Pages → Build and deployment → GitHub Actions**. Run **Publish catalog and check source health** from the Actions tab. The deployment job reports the actual Pages URL. Open it and verify `api/v1/manifest.json`, `api/v1/health.json` and `api/v1/configuration.json`. Use the real configuration URL when building the private app.

The publication job runs twice daily, on main pushes and on demand. A deployment error leaves the previous deployment in place. A failed provider probe preserves its last recorded success when the previous health file is retrievable. Checks older than 36 hours appear expired in the portal.

[Integration](docs/integration.md) · [Data licenses](DATA_LICENSES.md) · [Attribution](ATTRIBUTION.md) · [Security](SECURITY.md)

## Atmos Earth

The map lives at [`/pocasi/`](https://michaltichygoole-ui.github.io/atmos-opendata/pocasi/). The map displays animated Open-Meteo forecast layers and selects a location for the point forecast. The explorer includes on-demand environmental, marine, ensemble, archive and climate products.

```sh
python3 scripts/build.py
python3 -m http.server 3000 --directory dist
node --test tests/earth.test.mjs
```

See [architecture](docs/ARCHITECTURE.md), [data sources](docs/DATA_SOURCES.md), [operating limits](docs/OPERATING_LIMITS.md) and [Flutter integration](docs/FLUTTER_INTEGRATION.md).

To generate live model-map assets in a local build, install `scripts/requirements-atlas.txt`, then run:

```sh
python3 scripts/refresh_atlas.py --out dist/pocasi/data/atlas
```

This optional command uses the Open-Meteo request budget documented in [data sources](docs/DATA_SOURCES.md). The regular static build and local test suite do not call the map provider.

### Liquid Glass Edition

Atmos Earth nabízí vyhledávání meteorologických vrstev a kombinace kompatibilních modelových map, izobar, měst a větru. Dokumentace obsahuje [design](docs/LIQUID_GLASS_DESIGN.md), [přehled vrstev](docs/WEATHER_LAYERS.md), [kombinování](docs/LAYER_COMPOSER.md) a [oceánské produkty](docs/OCEAN_DATA.md).

### Central Weather Engine

Jeden workflow sestavuje modelovou a oceánskou mapu, numerické mřížky, vektory i data měst pro web a nativní klienty. [Formáty a provoz](docs/CENTRAL_WEATHER_ENGINE.md) · [Integrace Flutteru](docs/FLUTTER_INTEGRATION.md)

## Atmos Outdoor

Turistický režim Atmos Earth přidává vrstvy značených pěších tras a rozcestníků z OpenStreetMap. Provozní popis, datové rozhraní a integrace s Androidem jsou v [dokumentaci Atmos Outdoor](docs/ATMOS_OUTDOOR.md).
