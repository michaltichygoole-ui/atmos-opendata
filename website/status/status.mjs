import {generationState} from '../pocasi/freshness.mjs';
import {getJSON} from '../pocasi/forecast.mjs';
const $=id=>document.getElementById(id);
const clock=value=>new Intl.DateTimeFormat('cs-CZ',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(value))+' UTC';
const states={current:'Aktuální',expected:'Aktualizace očekávána',delayed:'Aktualizace opožděna',stale:'Zastaralá data',unavailable:'Nedostupná data'};
function row(title,value,target="details") {
  const name=document.createElement('dt'), content=document.createElement('dd');
  name.textContent=title;
  content.textContent=value;
  $(target).append(name,content);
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
    row('Kontrola dostupnosti zdrojů','Každé tři hodiny v 37. minutě UTC podle fronty GitHub Actions');
    metrics(root,index.generation);
    $('products').textContent='Pole modelu: '+atlas.layers.join(', ')+
      (atlas.marine?.layers?.length ? ' · moře: '+atlas.marine.layers.join(', ') : '');
  } catch {$('state').textContent=states.unavailable;}
}
async function metrics(root,generation) {
  try {
    const operations=await getJSON(new URL('operations.json',root),undefined,options);
    if (operations.generation!==generation || !operations.metrics) throw new Error('Metrics unavailable');
    const {metrics,mode,publishedProducts}=operations;
    const number=new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:2});
    const mib=bytes=>number.format(bytes/1024**2)+' MiB';
    const rows=[
      ['Režim',mode],['Zveřejněné mapové produkty',publishedProducts],
      ['Požadavky na body při posledním sběru',metrics.forecastRequests+metrics.marineRequests],
      ['Sběr a vykreslení',number.format(metrics.collectSeconds)+' s / '+number.format(metrics.renderSeconds)+' s'],
      ['Hotové snímky WebP z cache',metrics.webpReused+' z '+metrics.webpFiles],
      ['Velikost a rezerva',mib(metrics.siteBytes)+' / '+mib(metrics.headroomBytes)],
      ['Radar a družice','Přímo od poskytovatele'],['Nowcast','Samostatná vrstva nedostupná'],
      ['Agro a statické podklady','Bodové požadavky, lokální výpočty a statický katalog'],
    ];
    rows.forEach(([label,value])=>row(label,value,'operations'));
  } catch {$('operations-note').textContent='Pro tuto generaci zatím nejsou provozní údaje.';}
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
