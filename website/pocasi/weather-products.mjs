import {getJSON} from './forecast.mjs';
import {locale,t} from './i18n.mjs';
import {products,productURL,productRows,distanceToGrid} from './products.mjs';
import {formatMeasure} from './units.mjs';

const root = document.getElementById('weather-products');
const number = new Intl.NumberFormat(locale,{maximumFractionDigits:2});
const pageSize = 24;
const unitKinds = {'°C':'temperature','km/h':'wind',mm:'precipitation',hPa:'pressure',kPa:'pressure'};
let place, selection;
const cache = new Map();
const states = new Map();

function make(tag,text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}

function format(value, unit) {
  if (!Number.isFinite(value)) return '—';
  if (unit === 'kPa') return formatMeasure(value*10,'pressure',locale);
  if (unitKinds[unit]) return formatMeasure(value,unitKinds[unit],locale);
  return number.format(value) + (unit && unit !== 'dimensionless' ? ' ' + unit : '');
}

function render(state) {
  if (!state.data) return;
  const {id, data, result, output, navigation, position} = state;
  const start = state.page * pageSize;
  const table = make('table');
  const head = table.createTHead().insertRow();
  const selected = state.metric.value;
  const visible = result.columns.map((column,i) => ({...column,i})).filter(column => !selected || column.field === selected);
  for (const label of [t('time'),...visible.map(({field,stat}) => t(field) + (stat ? ' · ' + t(stat) : ''))]) {
    const th = make('th',label);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  for (const [time,...values] of result.rows.slice(start,start+pageSize)) {
    const tr = body.insertRow();
    const label = make('th',String(time).replace('T',' '));
    label.scope = 'row';
    tr.append(label);
    for (const {i,unit} of visible) tr.append(make('td',format(values[i],unit)));
  }
  const grid = distanceToGrid(place,data);
  const zone = data.timezone || 'UTC';
  state.status.textContent = [zone, ['marine','flood'].includes(id) && grid !== null ?
    t('gridDistance') + ' ' + formatMeasure(grid,'distance',locale) : ''].filter(Boolean).join(' · ');
  output.replaceChildren(table);
  navigation.hidden = result.rows.length <= pageSize;
  state.back.disabled = state.page === 0;
  state.next.disabled = start + pageSize >= result.rows.length;
  position.textContent = (start+1) + '–' + Math.min(start+pageSize,result.rows.length) + ' / ' + result.rows.length;
}

for (const [id, product] of Object.entries(products)) {
  const details = make('details');
  details.className = 'product';
  const form = make('form');
  let date;
  if (product.dates || product.year || product.run) {
    const label = make('label',t(product.year ? 'projectionYear' : product.run ? 'runDate' : 'archiveWeek'));
    date = make('input');
    date.required = true;
    if (product.year) Object.assign(date,{type:'number',min:1950,max:2050,value:2040});
    else {
      const max = new Date(Date.now() - (product.run ? 2 : 12)*86400000).toISOString().slice(0,10);
      Object.assign(date,{type:'date',max,value:max,min:id === 'archive' ? '1940-01-01' : product.run ? '2024-01-01' : '2022-01-01'});
    }
    label.append(date);
    form.append(label);
  }
  const load = make('button',t('loadProduct'));
  load.type = 'submit';
  form.append(load);
  const status = make('p');
  status.setAttribute('role','status');
  const output = make('div');
  output.className = 'hourly-scroll';
  output.tabIndex = 0;
  output.setAttribute('aria-label',t(id + 'Product'));
  const navigation = make('div');
  navigation.className = 'product-controls';
  navigation.hidden = true;
  const back = make('button',t('backPage')), next = make('button',t('nextPage')), position = make('output');
  navigation.append(back,position,next);
  const description = make('p',t(id + 'ProductNote'));
  description.className = 'product-description';
  const metricLabel = make('label',t('productMetric'));
  const metric = make('select');
  metricLabel.append(metric);
  metricLabel.hidden = true;
  details.append(make('summary',t(id + 'Product')),description,form,status,metricLabel,output,navigation);
  root.append(details);
  const state = {id, load, status, output, navigation, back, next, position, metricLabel, metric, page:0};
  states.set(id,state);
  back.addEventListener('click',() => {state.page--; render(state);});
  next.addEventListener('click',() => {state.page++; render(state);});
  metric.addEventListener('change',() => render(state));
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (!place) return;
    const signal = selection.signal;
    load.disabled = true;
    state.data = null;
    status.textContent = t('loading');
    output.replaceChildren();
    navigation.hidden = true;
    metricLabel.hidden = true;
    try {
      const url = productURL(id,place,date?.value);
      const old = cache.get(url.href);
      const data = old && Date.now()-old.time < 600000 ? old.data : await getJSON(url,signal);
      if (signal.aborted) return;
      const result = productRows(data,product);
      if (!result.columns.length) {status.textContent = t('productEmpty'); return;}
      cache.set(url.href,{data,time:Date.now()});
      if (cache.size > 12) cache.delete(cache.keys().next().value);
      const fields = [...new Set(result.columns.map(column => column.field))];
      metric.replaceChildren(new Option(t('allMetrics'),''),...fields.map(field => new Option(t(field),field)));
      metricLabel.hidden = fields.length < 2;
      Object.assign(state,{data,result,page:0});
      render(state);
    } catch {
      if (!signal.aborted) status.textContent = t('unavailable');
    } finally {
      if (!signal.aborted) load.disabled = false;
    }
  });
}

document.addEventListener('atmos:place',event => {
  place = event.detail;
  selection?.abort();
  selection = new AbortController();
  for (const state of states.values()) {
    state.data = null;
    state.load.disabled = false;
    state.navigation.hidden = true;
    state.metricLabel.hidden = true;
    state.status.textContent = '';
    state.output.replaceChildren();
  }
});
document.addEventListener('atmos:units',() => {for (const state of states.values()) render(state);});
