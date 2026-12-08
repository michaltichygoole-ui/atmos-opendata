const messages = {
  skip:['Přejít na obsah','Skip to content'], navigation:['Hlavní navigace','Main navigation'],
  map:['Interaktivní mapa světa','Interactive world map'], sources:['Zdroje dat','Data sources'],
  searchButton:['Hledat','Search'], searchExample:['Například Brno','For example, London'],
  results:['Nalezená místa','Search results'], coordinates:['Zadat souřadnice','Enter coordinates'],
  lat:['Šířka','Latitude'], lon:['Délka','Longitude'], show:['Zobrazit','Show'],
  locate:['Moje poloha','My location'], favorite:['Uložit místo','Save location'],
  remove:['Odebrat místo','Remove location'], favorites:['Oblíbená místa','Favorites'],
  addPlace:['＋ Přidat místo','＋ Add location'], menuLocate:['◎ Moje poloha','◎ My location'],
  locationUnavailable:['Poloha není dostupná.','Location unavailable.'],
  storageError:['Místo se v prohlížeči nepodařilo uložit.','The browser could not save this location.'],
  share:['Sdílet','Share'], shareError:['Odkaz se nepodařilo sdílet.','Could not share the link.'],
  copied:['Odkaz zkopírován.','Link copied.'], layer:['Mapová vrstva','Map layer'],
  windLayer:['Vítr · 10 m','Wind · 10 m'], temperatureLayer:['Teplota · 2 m','Temperature · 2 m'],
  rainLayer:['Srážky · úhrn za 6 h','Precipitation · 6 h total'], basemap:['Podkladová mapa','Basemap'],
  layerSettings:['Nastavení mapy','Map settings'], radarShort:['Radar','Radar'], satelliteShort:['Družice','Satellite'],
  opacity:['Průhlednost vrstvy','Layer opacity'], particles:['Animace větru','Wind animation'],
  play:['Přehrát','Play'], pause:['Pozastavit','Pause'], mapTime:['Čas mapy','Map time'],
  legend:['Legenda','Legend'], loadingMap:['Načítám mapová data…','Loading map data…'],
  hourlyTable:['Hodinové hodnoty','Hourly values'], backToMap:['Zpět na mapu','Back to map'],
  unnamed:['Místo bez názvu','Unnamed location'], localClock:['Místní čas','Local time'],
  model:['Modelová předpověď','Model forecast'], pastModel:['Dřívější modelová předpověď','Past model forecast'],
  run:['běh','run'], tileError:['Některé dlaždice nejsou dostupné.','Some tiles are unavailable.'],
  radarLegend:['Radarová odrazivost · dBZ','Radar reflectivity · dBZ'], seaShort:['Moře','Sea'],
  dwdRadar:['Radarové měření · Německo a okolí','Radar observations · Germany and nearby'],
  dwdTemperature:['Teplota v 2 m · ICON','2 m temperature · ICON'],
  dwdPressure:['Tlak u hladiny moře · ICON','Sea-level pressure · ICON'],
  dwdRain:['Úhrn srážek za 1 h · ICON-EU','1 h precipitation · ICON-EU'],
  dwdSnow:['Akumulované sněžení · ICON-EU','Accumulated solid precipitation · ICON-EU'],
  dwdSatellite:['Infračervený družicový snímek','Infrared satellite imagery'],
  dwdLegend:['Legenda DWD · jednotky zdroje','DWD legend · source units'],
  nasaLegend:['Legenda NASA · jednotky zdroje','NASA legend · source units'],
  clear:['Jasno','Clear'], mostlyClear:['Skoro jasno','Mostly clear'], partlyCloudy:['Polojasno','Partly cloudy'],
  overcast:['Zataženo','Overcast'], fog:['Mlha','Fog'], drizzle:['Mrholení','Drizzle'],
  freezingDrizzle:['Mrznoucí mrholení','Freezing drizzle'], rain:['Déšť','Rain'], freezingRain:['Mrznoucí déšť','Freezing rain'],
  snow:['Sněžení','Snow'], showers:['Přeháňky','Showers'], thunder:['Bouřky','Thunderstorms'], hail:['Bouřky s kroupami','Thunderstorms with hail'],
  temperature:['Teplota','Temperature'], apparent:['Pocitově','Feels like'], humidity:['Vlhkost','Humidity'],
  dew:['Rosný bod','Dew point'], wind:['Vítr','Wind'], gusts:['Nárazy','Gusts'], direction:['Směr větru','Wind direction'],
  precipitation:['Srážky','Precipitation'], probability:['Pravděpodobnost srážek','Precipitation chance'],
  snowDepth:['Sněhová pokrývka','Snow depth'], snowfall:['Sněžení','Snowfall'], pressure:['Tlak u hladiny moře','Sea-level pressure'],
  surfacePressure:['Tlak u povrchu','Surface pressure'], uv:['UV index','UV index'], visibility:['Dohlednost','Visibility'],
  cloud:['Oblačnost','Cloud cover'], lowCloud:['Nízká oblačnost','Low cloud'], midCloud:['Střední oblačnost','Mid cloud'],
  highCloud:['Vysoká oblačnost','High cloud'], cape:['CAPE','CAPE'], freezing:['Hranice mrazu','Freezing level'],
  sun:['Doba slunečního svitu','Sunshine duration'], dawn:['Východ Slunce','Sunrise'], dusk:['Západ Slunce','Sunset'],
  daylight:['Délka dne','Daylight'], source:['Zdroj předpovědi','Forecast source'], auto:['Automaticky','Automatic'],
  settings:['Jednotky','Units'], custom:['Vlastní','Custom'], distance:['Vzdálenost','Distance'],
  recent:['Nejbližších 48 hodin','Next 48 hours'], daily:['Denní předpověď','Daily forecast'],
  dayDetail:['Detail dne','Day details'], condition:['Počasí','Conditions'], time:['Čas','Time'],
  chart:['Veličina v grafu','Chart variable'], current:['Aktuální podmínky','Current conditions'],
  loading:['Načítám předpověď…','Loading forecast…'], unavailable:['Předpověď se nepodařilo načíst.','Forecast unavailable.'],
  selected:['Vybrané místo','Selected location'], fetched:['Načteno','Retrieved'], issued:['Vydáno','Issued'],
  cached:['Uložená předpověď','Cached forecast'], noHours:['Hodinová data nejsou dostupná.','Hourly data unavailable.'],
  comparison:['Porovnání předpovědí','Forecast comparison'], compare:['Porovnat zdroje','Compare sources'],
  spread:['Rozdíl','Difference'], estimate:['Hodinová modelová předpověď','Hourly model forecast'],
  partial:['Denní údaje jsou odvozené z dostupných hodin.','Daily values are based on available hours.'],
  location:['Místo','Location'], air:['Kvalita ovzduší · model CAMS','Air quality · CAMS model'],
  airAction:['Načíst kvalitu ovzduší','Load air quality'], fallback:['Zvolený zdroj nedostupný','Selected source unavailable'],
  search:['Město, adresa nebo místo','City, address or place'], searching:['Vyhledávám…','Searching…'],
  noResults:['Žádné odpovídající místo.','No matching places.'], searchError:['Vyhledávání není dostupné. Vyberte místo na mapě.','Search unavailable. Select a location on the map.'],
  sea:['Satelitní analýza teploty moře','Satellite sea surface analysis'], satellite:['Satelitní snímek · přirozené barvy','Satellite image · true color'],
  imerg:['Satelitní odhad srážek · 30 min','Satellite precipitation estimate · 30 min'],
  aerosols:['Optická tloušťka aerosolů','Aerosol optical depth'], nasaSearch:['Další vrstvy NASA','More NASA layers'],
  frames:['Rychlost přehrávání','Playback speed'], radar:['Radarové měření · USA','Radar observations · US'],
};
export const language = new URLSearchParams(globalThis.location?.search).get('lang') === 'en' ||
  (new URLSearchParams(globalThis.location?.search).get('lang') !== 'cs' && globalThis.navigator?.language.startsWith('en')) ? 'en' : 'cs';
export const locale = language === 'cs' ? 'cs-CZ' : (globalThis.navigator?.language.startsWith('en') ? navigator.language : 'en-GB');
export const t = key => messages[key]?.[language === 'en' ? 1 : 0] ?? key ?? '—';

export function translateDocument() {
  document.documentElement.lang = language;
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  for (const [data, attribute] of [['i18nAria','aria-label'],['i18nPlaceholder','placeholder']]) {
    const selector = '[data-' + data.replace(/[A-Z]/g,c => '-' + c.toLowerCase()) + ']';
    for (const node of document.querySelectorAll(selector)) node.setAttribute(attribute,t(node.dataset[data]));
  }
}
