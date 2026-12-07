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

Create an empty public repository named `atmos-opendata` on an account with repository creation rights. Push this project to its `main` branch, then select **Settings → Pages → Build and deployment → GitHub Actions**. Run **Publish catalog and check source health** from the Actions tab. The deployment job reports the actual Pages URL. Open it and verify `api/v1/manifest.json`, `health.json` and `configuration.json`. Use the real configuration URL when building the private app. Keep the two repositories separate.

The publication job runs twice daily, on main pushes and on demand. A deployment error leaves the previous deployment in place. A failed provider probe preserves its last recorded success when the previous health file is retrievable. Checks older than 36 hours appear expired in the portal.

[Integration](docs/integration.md) · [Data licenses](DATA_LICENSES.md) · [Attribution](ATTRIBUTION.md) · [Security](SECURITY.md)
