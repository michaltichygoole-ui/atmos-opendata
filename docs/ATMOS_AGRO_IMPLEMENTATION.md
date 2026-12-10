# Atmos Agro a aktuálnost map

## Incident a oprava

Veřejný manifest při auditu 10. prosince 2026 stále vracel generaci 20261208T192832Z. Nejmladší atlasový snímek měl čas 9. prosince 21:00 UTC, tedy 22:00 SEČ. Bodová předpověď je samostatný požadavek a mohla mezitím načítat nové hodnoty. Plánované běhy 48216576393 a 48384794109 skončily po zhruba 20 minutách bez nové publikace. Poslední předcházející úspěšný běh 48136043076 připravoval artefakt zhruba 17 minut a začal až po čekání ve frontě. Kód tlačítka Teď navíc při absenci budoucího snímku vybíral poslední prvek. Obě závady přispěly k projevu incidentu. [Historie workflow](https://github.com/michaltichygoole-ui/atmos-opendata/actions/workflows/deploy-pages.yml)

Mapový model vybírá nejbližší snímek v toleranci 90 minut. Radar používá poslední měření do 30 minut, IMERG nejvýše 12 hodin a denní VIIRS nejvýše 72 hodin. Pozorování nesmí být z budoucnosti. Výběr je podmíněný dostupností souboru v běžném mapovém vykreslení. Jestliže žádný modelový snímek nevyhoví, Teď skryje vrstvu, uvede čas posledního snímku a prověří čerstvý katalog. Starší snímek lze stále vybrat ručně na časové ose. Stav generace hodnotí horizont a stáří zpracování. Endpointy manifestu web požaduje s revalidací a při hledání novější generace používá minutový klíč požadavku. Service worker drží statickou aplikaci, katalog ani mapová data do své cache nepřidává.

### Publikace

Producent sestaví kompletní atlas s neměnnými názvy souborů začínajícími identifikátorem generace a zkontroluje PNG, WebP, čísla, města a SHA‑256. Zůstává stávající veřejná struktura /pocasi/data/atlas s verzovanými názvy kvůli kompatibilitě v1 a v2. Přepnutí katalogu proběhne výměnou celého artefaktu. Při chybě přípravy zůstane vydaná generace. Interní rozpočet 120 MiB nemá rezervu na druhý kompletní atlas.

Limit přípravy je 35 minut, stejná je ochrana souběhu a dvě plánované kontroly denně. Extrémně pomalé dávky mají omezené dělení a exponenciální prodlevu. Stav selhání se zapisuje do souhrnu workflow. Po automatickém deploymentu se ověřuje správný identifikátor ve veřejném manifestu, kompatibilní mapa a kontrolní součty tří zveřejněných souborů. Přesný čas inicializace běhu Open-Meteo ve vrácených bodových odpovědích chybí a API ponechává null. Samostatná detekce upstream běhu před stažením zůstává otevřená, normalizovaná data shodná s existující generací se znovu nevykreslují.

## Atmos Agro

- **Bodová předpověď.** Vyhledávání a souřadnice, místní čas IANA, 14 denních a 48 hodinových kroků, údaje aktuálního modelového stavu.
- **Profesní profily.** Polní zemědělství, sady, vinice, skot, včelařství a zemědělské služby. Rozdílná výchozí karta. Včelařství nabízí pracovní okna v denním světle.
- **Výpočty.** Srážky, referenční ET₀, rozdíl P − ET₀, objem na zadanou plochu, GDD s mezemi, THI pro skot, délka dne, mráz ve 2 m, modelová teplota a vlhkost ve vybraných vrstvách půdy. Na vyžádání archivní vodní bilance 7, 30, 90 nebo 365 dní.
- **Plánovač.** Sklizeň, senoseč a prohlídka včelstev. Editovatelné meteorologické meze a minimální délka. Okno se přeruší při chybějících datech nebo nesplněném pravidle.
- **Lokální data.** Oblíbená místa, mezní hodnoty, výměra, JSON záloha míst, import a export GeoJSON polygonů, orientační sférická výměra a odebírání záznamů. Souřadnice vybrané pro předpověď se posílají zdroji, který předpověď vrací. Hranice pozemků se neodesílají.
- **Metodiky.** Veřejná stránka popisuje rovnice, jednotky, zdroje, dostupnost vstupů a omezení.

## Zdroje, testy a pokrytí

Open-Meteo Forecast, Archive a Geocoding využívají dosavadní veřejné služby. Meteorologická data mají atribuci Open-Meteo a podmínky hostovaného nekomerčního přístupu. Atlasy zachovávají Open-Meteo IFS, Marine a samostatná živá pozorování ČHMÚ, MSC GeoMet, IMERG a VIIRS. Rozlišení zůstává 10° globálně pro atlas, 1° ve střední Evropě a 0,25° v Česku. Bodový dashboard vychází z oblasti a podpory aktuálního modelu Best Match. [Zdrojová dokumentace](DATA_SOURCES.md)

Výpočty a stav mapy pokrývají Python a Node testy. Regrese porovnává čas 10. prosince se snímkem z 9. prosince 22:00 SEČ. Testy dále ověřují nuly, chybějící údaje, změnu letního času, vlastní limity a polygon přes datovou hranici. Chromium na 390 a 1440 px načetl 14 dní, 48 hodin, profily, lokální uložení míst a GeoJSON. Původní browser suite ověřila mapu, radar, jednotky, detail předpovědi, Flutter bridge a Leaflet. Živé sondy dostaly 14 dní, půdní vlhkost a ET₀ pro všechny zadané regiony od Moravy až po Nový Zéland a Keňu.

## Android a otevřené funkce

/api/v2/agro/catalog.json je aditivní statické schéma s verzí 1, zdrojem, licencí, jednotkami, profily a pravidly výchozích činností. Android může katalog použít spolu s atlasem API v2. Výpočty jsou izolované ve website/agro/engine.mjs, jejich rovnice zveřejňuje stránka metodik. Soukromá místa a GeoJSON mají klientský formát a nepřepisují sdílený katalog. [Flutter kontrakt](FLUTTER_INTEGRATION.md)

Otevřené jsou další obory, víc hospodářství a mapové kreslení, KML/GPX a LPIS, sezonní fenologie, senzory a půdní databáze, choroby, speciální indexy pro další zvířata, satelitní vegetace, ansámbly a upozornění. Vyžadují další datový zdroj, metodiku nebo klientskou implementaci. Uživatelský Agro web je v češtině s metrickými jednotkami. Statický profesní katalog obsahuje také anglické názvy. Instalace na fyzickém telefonu a nativní Android integrace nebyly součástí tohoto ověření.

## Změřený rozpočet

Ověřovací sběr stahoval 5 078 080 B atmosférických a 980 996 B oceánských odpovědí. Sběr včetně prodlev trval 452 sekund, vykreslení a kontrola 113 sekund. Celý připravený web měl přibližně 99,2 MB. To zahrnuje kompatibilní PNG i WebP. Nové stránky Agro a Stav dat jsou statické a automatizace dál používá veřejný běžec bez placeného serveru. Viz též dlouhodobý rozpočet a podmínky [Central Weather Engine](CENTRAL_WEATHER_ENGINE.md).
