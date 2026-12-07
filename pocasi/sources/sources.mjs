import {boundedFetch, validateManifest} from '../grid.mjs';

const element = document.getElementById('source-status');
try {
  const data = await boundedFetch('../data/manifest.json', 16384, new AbortController().signal);
  const manifest = validateManifest(JSON.parse(new TextDecoder().decode(data)));
  const stale = Date.parse(manifest.frames.at(-1).valid) < Date.now() ||
    Date.now() - Date.parse(manifest.run) > 24 * 3600000;
  element.textContent = `${stale ? 'STALE · Dřívější předpověď' : 'ACTIVE · Zveřejněná předpověď'} · Běh ${manifest.run} · Čtyři kroky po 6 hodinách`;
} catch {
  element.textContent = 'UNAVAILABLE · Manifest NOAA GFS se nepodařilo načíst.';
}
