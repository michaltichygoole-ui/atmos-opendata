import {t} from './i18n.mjs';
import {readStorage,writeStorage} from './units.mjs';

const groups = {
  layerGroupRain:['precip-now','radar','imerg','rain','chance'],
  layerGroupWind:['wind','gusts'],
  layerGroupTemp:['temperature','feels','dew'],
  layerGroupAtmos:['cloud','humidity','pressure'],
  layerGroupMarine:['sea-temperature','wave-height','wave-period','swell-height','current-speed'],
  layerGroupSatellite:['viirs'], layerGroupSun:['solar'], layerGroupSnow:['snow','snow-cover'],
  layerGroupStorm:['cape'],
};
const presets = {
  composerEveryday:{base:'temperature',overlay:'none',wind:true,cities:true},
  composerRain:{base:'rain',overlay:'cape',wind:false,cities:true},
  composerSynoptic:{base:'pressure',overlay:'cloud',wind:true,cities:false,isobars:true},
  composerCoast:{base:'wave-height',overlay:'none',wind:false,cities:false},
  composerHiking:{base:'gusts',overlay:'rain',wind:false,cities:true},
  composerSolar:{base:'solar',overlay:'cloud',wind:false,cities:true},
  composerWinter:{base:'snow-cover',overlay:'snow',wind:false,cities:true},
  composerObservation:{base:'precip-now',overlay:'none',wind:false,cities:false},
  composerSatellite:{base:'viirs',overlay:'none',wind:false,cities:false},
};
const overlayFields = ['rain','snow','cloud','snow-cover','cape'];
const storageKey = 'atmos-layer-combination';
const $ = id => document.getElementById('atlas-'+id);
const label = id => t(id==='none' ? 'basemap' : 'atlas_'+id);
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();

export function layerLibrary(forecast, observations, portable, marine) {
  const select = $('layer'), search = $('search');
  const overlay = $('overlay'), opacity = $('overlay-opacity'), preset = $('preset');
  const cities = $('cities'), particles = $('particles'), isobars = $('isobars');
  const valid = new Set([...forecast,...observations,'none']);
  const overlayIds = overlayFields.filter(id=>forecast.includes(id));
  const buttons = $('save-composition');
  let saved = readStorage(storageKey,null);
  if (!valid.has(saved?.base)) saved = null;
  let preferred = !portable && overlayIds.includes(saved?.overlay) ? saved.overlay : 'none';
  opacity.value = (!portable ? saved?.opacity : null) ?? 35;

  const pending = new Set(valid);
  for (const [group,ids] of [...Object.entries(groups),['layerGroupMap',[...valid]]]) {
    const matches = ids.filter(id=>pending.delete(id));
    if (!matches.length) continue;
    const section = document.createElement('optgroup');
    section.label = t(group);
    section.append(...matches.map(id=>new Option(label(id),id)));
    select.append(section);
  }
  const results = $('search-results');
  search.addEventListener('input',()=>{
    const terms = normalize(search.value).trim().split(/\s+/);
    results.hidden = !terms[0];
    results.replaceChildren();
    if (results.hidden) return;
    for (const section of select.children) {
      for (const option of section.children) {
        const name = normalize(section.label+' '+option.label+' '+option.value);
        if (!terms.every(term=>name.includes(term))) continue;
        const result = document.createElement('button');
        result.type = 'button';
        result.textContent = option.label;
        result.addEventListener('click',()=>{
          select.value = option.value;
          select.dispatchEvent(new Event('change'));
          search.value='';
          results.hidden=true;
          $('library').querySelector('summary').focus();
          $('library').open=false;
        });
        results.append(result);
      }
    }
    if (!results.childElementCount) results.textContent = t('layerNoResults');
  });

  const defaultBase = forecast.includes('wind') ? 'wind' : forecast[0] ?? 'none';
  const refreshPresets = () => preset.replaceChildren(new Option(t('composerCustom'),''),
    ...Object.entries(presets).filter(([,entry])=>valid.has(entry.base) &&
      (entry.overlay==='none' || overlayIds.includes(entry.overlay))).map(([key])=>new Option(t(key),key)),
    ...(saved ? [new Option(t('composerSaved'),'composerSaved')] : []));
  refreshPresets();
  const sync = (id,missing=false) => {
    $('current-layer').textContent = label(id);
    const available = forecast.includes(id) && !marine(id);
    const choices = available ? overlayIds.filter(other=>other!==id) : [];
    const effective = choices.includes(preferred) ? preferred : 'none';
    if (overlay.value!==effective || overlay.options.length!==choices.length+1 ||
      choices.some((item,index)=>overlay.options[index+1]?.value!==item)) {
      overlay.replaceChildren(new Option(t('composerOff'),'none'),...choices.map(item=>new Option(label(item),item)));
      overlay.value = effective;
    }
    overlay.disabled = !choices.length;
    opacity.disabled = effective==='none';
    $('composer-note').textContent = t(missing ? 'composerMissing' : available ? 'composerNote' : 'composerDisabled');
    return effective === 'none' || Number(opacity.value)===0 ? null : {id:effective,opacity:Number(opacity.value)/100};
  };
  if (!portable && saved) {
    particles.checked = Boolean(saved.wind);
    cities.checked = Boolean(saved.cities);
    isobars.checked = Boolean(saved.isobars);
  }
  const changed = () => select.dispatchEvent(new Event('change'));
  const preferenceChanged = () => {preset.value='';changed();};
  overlay.addEventListener('change',()=>{preferred=overlay.value;preferenceChanged();});
  opacity.addEventListener('input',()=>{
    window.atmosMap?.setSupplementOpacity?.('overlay-',Number(opacity.value)/100);
  });
  opacity.addEventListener('change',preferenceChanged);
  function apply(entry) {
    select.value = entry.base;
    preferred = entry.overlay;
    opacity.value = entry.opacity ?? 35;
    particles.checked = Boolean(entry.wind);
    cities.checked = Boolean(entry.cities);
    isobars.checked = Boolean(entry.isobars);
    cities.dispatchEvent(new Event('change'));
    changed();
  }
  preset.addEventListener('change',()=>{
    const entry = preset.value==='composerSaved' ? saved : presets[preset.value];
    if (entry) apply(entry);
  });
  buttons.addEventListener('click',()=>{
    saved={base:select.value,overlay:overlay.value,opacity:Number(opacity.value),wind:particles.checked,cities:cities.checked,isobars:isobars.checked};
    writeStorage(storageKey,saved);
    refreshPresets();
    preset.value='composerSaved';
  });
  $('reset-composition').addEventListener('click',()=>{
    saved=null;
    writeStorage(storageKey,null);
    refreshPresets();
    apply({base:defaultBase,overlay:'none',wind:!matchMedia('(pointer:coarse)').matches,cities:true});
  });
  return {sync,initialBase:portable ? defaultBase : saved?.base ?? defaultBase};
}

const glass = $('glass');
const eco = matchMedia('(pointer:coarse)').matches || navigator.connection?.saveData;
const storedGlass = readStorage('atmos-glass-quality',eco ? 'eco' : 'balanced');
glass.value = ['full','balanced','eco'].includes(storedGlass) ? storedGlass : 'balanced';
document.documentElement.dataset.glass=glass.value;
glass.addEventListener('change',()=>{
  document.documentElement.dataset.glass=glass.value;
  writeStorage('atmos-glass-quality',glass.value);
});
