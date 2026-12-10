import {generationState} from '../pocasi/freshness.mjs';
import {getJSON} from '../pocasi/forecast.mjs';
const $=id=>document.getElementById(id);
const clock=value=>new Intl.DateTimeFormat('cs-CZ',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(value))+' UTC';
const states={current:'Aktuální',expected:'Aktualizace očekávána',delayed:'Aktualizace opožděna',stale:'Zastaralá data',unavailable:'Nedostupná data'};
function row(title,value) {
  const name=document.createElement('dt'), content=document.createElement('dd');
  name.textContent=title;
  content.textContent=value;
  $('details').append(name,content);
}
const options={cache:'no-cache'};
async function published() {
  const root=new URL('../api/v2/',location.href);
  try {
    const index=await getJSON(new URL('manifest.json',root),undefined,options);
    const atlas=index.atlasSnapshot ?? await getJSON(new URL(index.atlas,root),undefined,options);
    if (atlas.version!==index.generation) throw new Error('Generation mismatch');
    $('state').textContent=states[generationState(atlas)];
    row('Identifikátor',index.generation);
    row('Model',atlas.model);
    row('Připraveno',clock(index.processedAt));
    row('První a poslední snímek',clock(atlas.times[0])+' – '+clock(atlas.times.at(-1)));
    row('Další kontrola zdroje','05:37 a 17:37 UTC podle fronty GitHub Actions');
    $('products').textContent='Pole modelu: '+atlas.layers.join(', ')+
      (atlas.marine?.layers?.length ? ' · moře: '+atlas.marine.layers.join(', ') : '');
  } catch {$('state').textContent=states.unavailable;}
}
async function workflow() {
  try {
    const url='https://api.github.com/repos/michaltichygoole-ui/atmos-opendata/actions/workflows/deploy-pages.yml/runs?branch=main&per_page=3';
    const {workflow_runs:runs}=await getJSON(url,undefined,options);
    const run=runs.find(item=>item.event!=='pull_request');
    const names={completed:'Dokončen',queued:'Ve frontě',in_progress:'Probíhá',pending:'Čeká'};
    const conclusions={success:'úspěch',failure:'chyba',cancelled:'zrušeno',timed_out:'časový limit'};
    $('run').textContent='Poslední běh · '+clock(run.created_at)+' · '+(conclusions[run.conclusion] ?? names[run.status] ?? run.status);
  } catch {$('run').textContent='Detail posledního běhu je dostupný v GitHub Actions.';}
}
await Promise.all([published(),workflow()]);
