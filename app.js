'use strict';

const cs = {
  weather: 'Počasí', weatherMap: 'Otevřít mapu počasí',
  sources: 'Zdroje', models: 'Modely', api: 'API', status: 'Stav',
  title: 'Počasí patří všem.', intro: 'Prozkoumejte poskytovatele předpovědí, původ dat a dostupnost jednotlivých služeb.',
  explore: 'Prozkoumat zdroje', manifest: 'Manifest API ↗', loading: 'Načítám katalog…',
  registered: 'Registrované zdroje', operational: 'Funkční zdroje',
  activeModels: 'Dostupné pojmenované modely', search: 'Filtrovat podle názvu, poskytovatele nebo pokrytí',
  empty: 'Filtru neodpovídá žádný zdroj.',
  static: 'Verzované soubory JSON slouží k vyhledávání zdrojů, atribuci a ověření stavu. Bodovou předpověď vyžádejte přímo od poskytovatele.',
  developers: 'Dokumentace pro vývojáře', about: 'O aplikaci Atmos',
  aboutText: 'Atmos je meteorologická aplikace ve Flutteru. Samostatný katalog OpenData popisuje produkty, podmínky, pokrytí a dostupnost služeb.',
  licenses: 'Licence dat', privacy: 'Soukromí', changelog: 'Změny',
};
const strings = {
  en: {updated:'Catalog updated', checked:'Last check', none:'No check recorded', failed:'Catalog unavailable',
       operational:'Operational', unavailable:'Unavailable', stale:'Check expired', unchecked:'Unchecked',
       'not-monitored':'Catalog reference', docs:'Provider documentation', terms:'Terms', pending:'Integration pending',
       hosted:'Noncommercial hosted service', unknown:'License review pending'},
  cs: {updated:'Aktualizace katalogu', checked:'Poslední kontrola', none:'Bez záznamu o kontrole', failed:'Katalog je nedostupný',
       operational:'Funkční', unavailable:'Nedostupný', stale:'Kontrola je zastaralá', unchecked:'Neověřeno',
       'not-monitored':'Odkaz v katalogu', docs:'Dokumentace poskytovatele', terms:'Podmínky', pending:'Integrace čeká',
       hosted:'Hostovaná služba pro nekomerční použití', unknown:'Licence čeká na ověření'},
};
const get = id => document.getElementById(id);
const translated = [...document.querySelectorAll('[data-t]')];
const original = new Map(translated.map(node => [node, node.innerHTML]));
let language = 'en';
let catalog;
let failed = false;

function item(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function link(value, href) {
  const node = item('a', value);
  const target = new URL(href, window.location.href);
  if (target.protocol === 'https:' || target.origin === window.location.origin) node.href = target;
  return node;
}

function healthStatus(row) {
  if (!row) return 'unchecked';
  if (row.checkedAt && Date.now() - Date.parse(row.checkedAt) > catalog.health.staleAfterHours * 3600000) return 'stale';
  return row.status;
}

function renderSources() {
  if (!catalog) return;
  const labels = strings[language];
  const query = get('filter').value.trim().toLocaleLowerCase(language);
  const rows = catalog.sources.items.filter(source => [source.name, source.provider, ...source.coverage]
    .join(' ').toLocaleLowerCase(language).includes(query));
  get('catalog').replaceChildren(...rows.map(source => {
    const card = item('article', '');
    const health = catalog.health.items.find(row => row.id === source.id);
    card.append(item('h3', source.name), item('p', source.provider, 'meta'),
      item('p', source.coverage.join(' · ')),
      item('p', source.license ?? labels.unknown),
      item('p', labels[healthStatus(health)], 'meta'));
    if (source.serviceUse === 'noncommercial-only') card.append(item('p', labels.hosted, 'meta'));
    card.append(link(labels.docs, source.documentation), document.createTextNode(' · '), link(labels.terms, source.terms));
    return card;
  }));
  get('empty').hidden = rows.length > 0;
}

function render() {
  const labels = strings[language];
  if (failed) get('freshness').textContent = labels.failed;
  if (!catalog) return;
  const date = value => new Intl.DateTimeFormat(language, {dateStyle:'medium', timeStyle:'short'}).format(new Date(value));
  const checkedAt = catalog.health.items.map(row => row.checkedAt).filter(Boolean).sort().at(-1);
  const hasFreshCheck = catalog.health.items.some(row => row.checkedAt && healthStatus(row) !== 'stale');
  get('freshness').textContent = labels.updated + ' ' + date(catalog.sources.updatedAt) + ' · ' +
    (checkedAt ? labels.checked + ' ' + date(checkedAt) + (hasFreshCheck ? '' : ' · ' + labels.stale) : labels.none);
  get('total').textContent = catalog.sources.items.length;
  get('up').textContent = hasFreshCheck ? catalog.health.items.filter(row => healthStatus(row) === 'operational').length : '—';
  get('model-count').textContent = catalog.models.items.filter(model => model.enabled).length;
  get('models-list').replaceChildren(...catalog.models.items.map(model =>
    item('li', model.name + ' · ' + model.coverage.join(', ') + (model.enabled ? '' : ' · ' + labels.pending))));
  get('endpoints').replaceChildren(...Object.values(catalog.manifest.endpoints).map(endpoint => {
    const row = item('li', '');
    row.append(link(endpoint, 'api/v1/' + endpoint));
    return row;
  }));
  const github = window.location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
  const repository = window.location.pathname.split('/')[1];
  if (github && /^[a-z0-9._-]+$/i.test(repository)) {
    const node = get('repository');
    node.href = 'https://github.com/' + github[1] + '/' + repository;
    node.hidden = false;
  }
  renderSources();
}

get('filter').addEventListener('input', renderSources);
get('language').addEventListener('click', () => {
  language = language === 'en' ? 'cs' : 'en';
  document.documentElement.lang = language;
  get('language').textContent = language === 'en' ? 'Čeština' : 'English';
  get('language').lang = language === 'en' ? 'cs' : 'en';
  for (const node of translated) node.innerHTML = language === 'cs' ? cs[node.dataset.t] : original.get(node);
  render();
});
(async () => {
  try {
    const files = ['manifest', 'sources', 'models', 'health'];
    const values = await Promise.all(files.map(async name => {
      const response = await fetch('api/v1/' + name + '.json', {signal: AbortSignal.timeout(8000)});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (data.schemaVersion !== 1) throw new Error('Unsupported schema');
      return [name, data];
    }));
    catalog = Object.fromEntries(values);
    render();
  } catch {
    failed = true;
    catalog = undefined;
    render();
  }
})();
