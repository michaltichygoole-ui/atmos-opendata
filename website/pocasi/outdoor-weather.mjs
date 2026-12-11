import {locale} from './i18n.mjs';

// Metric thresholds in the units of the published atlas. Accumulations use their three-hour window.
const limits = {
  walking:{wind:[35,50,70],gusts:[50,70,95],rain:[3,9,20],snow:[1,4,10],
    temperature:[32,36,40],cold:[0,-8,-18],visibility:[1500,500,200],uv:[6,8,11],cape:[600,1500,2500]},
  mountain:{wind:[25,40,60],gusts:[40,60,80],rain:[2,6,15],snow:[.5,2,6],
    temperature:[30,34,38],cold:[2,-5,-12],visibility:[2500,1000,300],uv:[6,8,11],cape:[400,1000,2000]},
};

export function conditionLevel(result, alpine) {
  const reasons = [];
  for (const [id,thresholds] of Object.entries(limits[alpine?'mountain':'walking'])) {
    const low = id==='cold' || id==='visibility';
    const value = result[id==='cold'?'temperature':id]?.[low?'min':'max'];
    const level = Number.isFinite(value) ? thresholds.filter(limit=>low ? value<=limit : value>=limit).length : 0;
    if (level) reasons.push([id==='cold'?'temperature':id,value,level]);
  }
  return reasons.sort((a,b)=>b[2]-a[2]);
}

export function setupConditions(panel, points, signal, element, out, t, formatMeasure) {
  const form=element('form');
  const start=element('input');start.type='datetime-local';
  const pace=element('input');pace.type='number';pace.min='1';pace.max='8';pace.step='.5';pace.value='4';
  const alpine=element('input');alpine.type='checkbox';
  const period=element('select');
  for (const [value,key] of [[0,'atStart'],[24,'day'],[72,'threeDays']]) {
    const option=element('option',out(key));option.value=value;period.append(option);
  }
  period.addEventListener('change',()=>{pace.disabled=period.value!=='0';});
  for (const [key,input] of [['period',period],['start',start],['pace',pace],['alpine',alpine]]) {
    const label=element('label',out(key));label.append(input);form.append(label);
  }
  const submit=element('button',out('routeWeather'));submit.type='submit';form.append(submit);
  const result=element('div');result.setAttribute('aria-live','polite');
  panel.append(form,result);
  let request;
  const timeFormatter=new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'short',timeZoneName:undefined});
  const number=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  async function run() {
    request?.abort();
    request=new AbortController();
    const active=AbortSignal.any([signal,request.signal]);
    result.replaceChildren(element('p',out('loading')));
    const {sampleOutdoorWeather} = await import('./atlas.mjs');
    const startTime=start.value ? new Date(start.value).getTime() : Date.now();
    const horizon=Number(period.value);
    const weather=await sampleOutdoorWeather(points,startTime,!horizon && start.value ? Number(pace.value) : 0,active,horizon);
    if (active.aborted) return;
    if (!weather || !(horizon ? weather.series.length : Object.keys(weather.result).length)) {
      result.replaceChildren(element('p',out('noWeather')));
      return;
    }
    const format = (reading,value)=>reading.kind ? formatMeasure(value,reading.kind,locale,reading.suffix ?? '') :
      number.format(value)+' '+reading.unit+(reading.suffix ?? '');
    if (horizon) {
      const fields=element('dl');
      for (const frame of weather.series) {
        const readings = Object.entries(frame.result).filter(([id])=>['temperature','rain','gusts','snow'].includes(id));
        fields.append(element('dt',timeFormatter.format(frame.time)),element('dd',readings.map(([id,reading])=>
          t('atlas_'+id)+' '+(id==='temperature' ? format(reading,reading.min)+' – ' : '')+
            format(reading,reading.max)).join(' · ')));
      }
      const partial=weather.series.at(-1).time < startTime+(horizon-3)*3600000;
      result.replaceChildren(element('p',weather.model), fields, element('p',out(partial?'horizonPartial':'estimate')));
      return;
    }
    const model = element('p',weather.model+' · '+weather.valid.map(time=>timeFormatter.format(time)).join(' – ')+' · '+
      (start.value ? out('timing') : out('spatial')));
    const reasons=conditionLevel(weather.result,alpine.checked);
    const cores = ['temperature','wind','rain','gusts'];
    const hasCoverage = cores.every(id=>weather.result[id]?.count===weather.points);
    const summary=element('strong',out('threshold'+(reasons[0]?.[2] ?? (hasCoverage ? 0 : 'Unknown'))));
    const fields=element('dl');
    for (const [id,reading] of Object.entries(weather.result)) {
      const min=format(reading,reading.min),max=format(reading,reading.max);
      fields.append(element('dt',t('atlas_'+id)),element('dd',(min===max ? max : min+' – '+max)+
        (reading.count<weather.points ? ' ('+reading.count+'/'+weather.points+')':'')));
    }
    const snapshot=element('p',t('atlasSnapshot')+' '+timeFormatter.format(new Date(weather.created)));
    result.replaceChildren(model,snapshot,summary,element('p',reasons.map(([id,value])=>
      t('atlas_'+id)+' '+format(weather.result[id],value)).join(' · ')),fields,element('p',out('estimate')));
  }
  form.addEventListener('submit',event=>{event.preventDefault();run();});
  run();
}
