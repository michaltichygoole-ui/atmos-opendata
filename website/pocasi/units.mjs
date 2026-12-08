const factors = {
  temperature:{'°C':1,'°F':1.8},
  wind:{'km/h':1,'m/s':1/3.6,mph:1/1.609344,kt:1/1.852},
  precipitation:{mm:1,in:1/25.4},
  pressure:{hPa:1,kPa:.1,mmHg:.750061683,inHg:.0295299831},
  distance:{km:1,mi:1/1.609344},
};
export const unitOptions = Object.fromEntries(Object.entries(factors).map(([key, values]) => [key, Object.keys(values)]));
export function systemUnits(locale) {
  let region;
  try {region = new Intl.Locale(locale).maximize().region;} catch {}
  return {temperature:region === 'US' ? '°F' : '°C',
    wind:({US:'mph', GB:'mph', RU:'m/s'})[region] ?? 'km/h',
    precipitation:region === 'US' ? 'in' : 'mm',
    pressure:({US:'inHg', RU:'mmHg', CA:'kPa'})[region] ?? 'hPa',
    distance:['US','GB'].includes(region) ? 'mi' : 'km'};
}
export function convert(value, kind, unit) {
  return value * factors[kind][unit] + (kind === 'temperature' && unit === '°F' ? 32 : 0);
}
export function readStorage(key, fallback) {
  try {return JSON.parse(localStorage.getItem(key)) ?? fallback;} catch {return fallback;}
}
export function writeStorage(key, value) {
  try {localStorage.setItem(key, JSON.stringify(value)); return true;} catch {return false;}
}
const storageKey = 'atmos-weather-units';
const stored = readStorage(storageKey,{});
const defaults = typeof navigator === 'undefined' ? systemUnits('cs-CZ') : systemUnits(navigator.language);
export const unitSettings = {mode:stored.mode === 'custom' ? 'custom' : 'auto',
  custom:Object.fromEntries(Object.entries(unitOptions).map(([key, options]) =>
    [key, options.includes(stored.custom?.[key]) ? stored.custom[key] : defaults[key]]))};
export function changeUnits() {
  writeStorage(storageKey, unitSettings);
  document.dispatchEvent(new Event('atmos:units'));
}
export function formatMeasure(value, kind, locale, suffix = '') {
  if (!Number.isFinite(value)) return '—';
  const unit = (unitSettings.mode === 'custom' ? unitSettings.custom : defaults)[kind];
  const converted = convert(value, kind, unit);
  return new Intl.NumberFormat(locale,{maximumFractionDigits:['in','inHg'].includes(unit) ? 2 : 1}).format(converted) + ' ' + unit + suffix;
}
