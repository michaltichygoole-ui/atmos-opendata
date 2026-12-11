import {language,locale} from '../pocasi/i18n.mjs';

const cs=language==='cs';
const $=id=>document.getElementById(id);
document.documentElement.lang=language;
const states={
  available:['Dostupná','Available'],updating:['Probíhá aktualizace','Updating'],
  partial:['Poslední aktualizace selhala','Last update failed'],stale:['Zastaralá','Stale'],
  failed:['Zpracování selhalo','Failed'],not_available:['Bez připravených dat','No prepared data'],
};
const number=new Intl.NumberFormat(locale,{maximumFractionDigits:2});
const date=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'});
const count=value=>value===undefined?'—':number.format(value);
async function data(path) {
  const response=await fetch('v1/'+path,{signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Regional data unavailable');
  return response.json();
}
if (!cs) {
  $('map-link').textContent='Open map';
  $('map-link').href+='&lang=en';
  $('search-label').textContent='Find region';
  $('summary').textContent='Loading regional coverage…';
  document.querySelectorAll('th').forEach((cell,i)=>cell.textContent=['Region','Status','OSM data','Routes','Signs','Size'][i]);
}
try {
  const [manifest,index,status]=await Promise.all([data('manifest.json'),data('regions.json'),data('status.json')]);
  const records=new Map(manifest.regions.map(region=>[region.region_id,region]));
  const search=$('region-search');
  $('summary').textContent=cs
    ? `Připravené oblasti: ${count(records.size)} · ${count(status.file_size/1048576)} MiB`
    : `Prepared regions: ${count(records.size)} · ${count(status.file_size/1048576)} MiB`;
  function render() {
    const term=search.value.trim().toLocaleLowerCase(locale);
    const rows=index.regions.filter(region=>term ? [region.region_id,region.region_name].some(value=>
      value.toLocaleLowerCase(locale).includes(term)) : region.interval_days || records.has(region.region_id));
    const body=document.querySelector('tbody');
    body.replaceChildren(...rows.slice(0,100).map(region=>{
      const record=records.get(region.region_id);
      const row=document.createElement('tr');
      for (const [i,value] of [
        region.region_name, states[region.coverage_status]?.[cs?0:1] ?? region.coverage_status,
        record ? date.format(new Date(record.source_updated_at)) : '—',
        count(record?.feature_count.routes),count(record?.feature_count.signs),
        record ? count(record.file_size/1048576)+' MiB' : '—',
      ].entries()) {
        const cell=document.createElement('td');
        if (i===0 && record) {
          const [w,s,e,n]=(record.coverage_bounds?.[0] ?? record.bounding_box);
          const link=document.createElement('a');
          link.href=`../pocasi/?mode=outdoor&zoom=8&lat=${(s+n)/2}&lon=${(e+w)/2}&lang=${language}`;
          link.textContent=value;cell.append(link);
        } else cell.textContent=value;
        row.append(cell);
      }
      return row;
    }));
  }
  search.addEventListener('input',render);
  render();
} catch {
  $('summary').textContent=cs ? 'Přehled pokrytí není dostupný.' : 'Coverage data are unavailable.';
}
