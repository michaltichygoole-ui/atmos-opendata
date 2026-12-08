# Atmos Central Weather Engine

## Provoz

Jeden veřejný workflow běží při změně hlavní větve, ručně nebo dvakrát denně v 05:37 a 17:37 UTC. Souběžné běhy jsou serializované. Sběr počasí a oceánu probíhá sekvenčně. ECMWF IFS přes Open-Meteo poskytuje 1 638 unikátních vzorků v různých prostorových úrovních. Open-Meteo Marine poskytuje 612 globálních vzorků. Oba zdroje poskytují stejnou 27hodinovou časovou doménu. Publikujeme devět snímků po třech hodinách. Naměřený čas zpracování se zapisuje do logu.

Běh ověří pořadí bodů, souřadnice, délky, jednotky a platnost. Integrační výstup ověřuje přítomnost produktů, rozměry binárních mřížek, formát obrázků a SHA‑256 souborů. Limit jednoho souboru je 4 MiB a celého webu 120 MiB. Maximum je hluboko pod zveřejněným 1GB limitem velikosti webu. GitHub Pages má také měkký limit přenosu 100 GB za měsíc. Před nasazením do vyššího provozu je třeba sledovat skutečnou návštěvnost a přenos. [Limity GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

Publikace přepíná celý artefakt najednou. Pokud selže sběr, render, validace či kontrola rozpočtu, přeskočí se publikace a zůstane předchozí nasazený web. Běh porovnává otisk normalizovaného vstupu a časů s posledním manifestem při plánovaném spuštění. Open-Meteo Forecast a Marine ve zkoumaném bodovém rozhraní nevrací čas inicializace běhu, proto je `modelRunAt: null`. Běžný plánovaný běh posouvá časový rozsah. Otisk nemůže předem určit, zda model vydal nový běh, a ověřuje se po odběru. Běh po změně kódu sestavuje novou generaci i při shodě dat.

Úložiště Pages obsahuje jedinou aktuální generaci. Souborům archivovaných generací se nepřiděluje další trvalé úložiště. Git repozitář přijímá kód, konfiguraci a podklad pobřeží. Soubory připravené pro Pages zůstávají v artefaktu. CDN může po výměně dočasně vracet starší manifest. Web drží poslední zobrazený snímek při selhání načtení dalšího snímku. Nativní klient má po chybě načíst čerstvý manifest a znovu ověřit generaci.

Osmnáct a více proměnných atmosféry by zvýšilo počet vážených volání. Stávající dávky mají nejvýš 48 bodů, interval nejméně 9 sekund a sekvenční přechod mezi zdroji. Při přechodné chybě se dávka zkusí znovu a po dalším selhání se rozdělí, maximálně čtyřikrát za generaci. Stejná prodleva platí i pro dílčí dávky. HTTP 429 se neopakuje. Dva běhy představují přibližně 6,5 tisíce ekvivalentních volání podle vážení počtu proměnných, ještě před případnými opakováními a bodovými požadavky návštěvníků. Free tier je pro nekomerční využití podle podmínek. Nebyla nastavena placená služba. [Open-Meteo podmínky](https://open-meteo.com/en/terms)

## Společný kontrakt API v2

Cesta `/api/v2/manifest.json` odkazuje na manifest mapy a dokumenty `layers`, `models`, `marine`, `cities`, `radar`, `satellite`, `availability`, `health`, `licenses` a `inventory`. Každý dokument uvádí verzi schématu, identifikátor generace, čas zpracování a expiraci. Časy platnosti a pokrytí se dědí z katalogu produktu a příslušného indexu snímku. Inventář obsahuje relativní název, skutečnou velikost, formát a SHA‑256 pro každý publikovaný lokální soubor. Web na startu použije vstupní dokument s vloženým manifestem mapy, inventář je určen pro klienty, kteří ověřují stažené soubory. Údaje poskytovatele v `radar` a `satellite` se řídí jejich časovými doménami a nemají místní kontrolní součty. Starší API v1 zachovává všechny cesty, PNG a JSON kontrakty.

| Produkt | Formát | Použití |
|---|---|---|
| Mapová pole | Bezeztrátový WebP s alfou, regionální čtvrtiny EPSG:3857 | Centrální vykreslení barev a interpolace. V1 PNG zachovává starší klienty. |
| Numerická teplota, vítr, srážky a moře | Int16 little-endian v jednotce pole × 0,1. Chybějící hodnota je −32768. | Odečet nejbližší vlastní buňky, bez další interpolace. |
| Vítr a oceánské proudy | Dvojice Int16 little-endian U, V, × 0,1 m/s. | Kladné U míří na východ, V na sever. Každý vektor má 4 bajty. |
| Města | JSON podle regionálního indexu | Obálka katalogu uvádí pořadí sloupců. Skupina `world` obsahuje významná města pro nízký zoom. |
| Živé pozorování | Původní WMS, WMTS nebo PNG | ČHMÚ, MSC GeoMet, IMERG a VIIRS v časové doméně dodavatele. |

Číselné mřížky jsou pravidelné EPSG:4326. Pořadí řádků je sever–jih a v řádku západ–východ, v katalogu jsou rozměry a první a poslední hodnoty obou os. Globální osu délky klient cyklicky uzavře. Regionální čtvrtiny obrazových produktů vycházejí z Web Mercatoru. Nezaměňujte prostorovou mřížku pro vizualizaci za nativní rozlišení modelu.

GitHub Pages při ověřovacím GET s `Range: bytes=0-31` vrátil HTTP 206, `Accept-Ranges: bytes`, odpovídající `Content-Range`, `Access-Control-Allow-Origin: *` a `Cache-Control: max-age=600`. Rozsah byl ověřen na existujícím produkčním souboru. PMTiles a COG lze pro vhodný budoucí zdroj znovu posoudit. Pro současné snímky přímé WebP šetří byte bez range klienta nebo serverového indexu. Zarr přidává mnoho objektů a složitější mobilní dekódování, Protobuf má u prostých mřížek režii schématu, GeoJSON by nesl opakovanou strukturu pro tisíce měst. Kvantované textury zatím zastupují přenosné binární mřížky. Gzip a Brotli nakládání přenecháváme hostingu, protože binární soubory jsou malé a statický hosting řídí HTTP kódování. Zstandard by vyžadoval vlastní dekódování.

## Rozsah dat

Atmosférická část zachovává 14 mapových polí, izobary a vektorový vítr z IFS. Mořská část přidává teplotu hladiny, výšku a periodu vln, výšku dlouhého vlnění a rychlost oceánských proudů s animací směru. Hrubá 10° mřížka a maska Natural Earth jsou pro otevřené moře. Pobřežní detaily, úzké průlivy a chybějící hodnoty mohou zůstat prázdné. Za masku platí veřejná doména Natural Earth. Wave výstup a oceánské údaje pocházejí z produktů dokumentovaných Open-Meteo Marine. Výběr se značí jako Open-Meteo Marine, protože odpověď nese veličiny více poskytovatelů a neidentifikuje přesnou inicializaci. [Open-Meteo Marine](https://open-meteo.com/en/docs/marine-weather-api)

ČHMÚ, GeoMet, IMERG a VIIRS zůstávají průběžně dostupné nezávisle na čase Actions. Radar je měření, IMERG je družicový odhad, VIIRS je optický snímek, IFS je předpověď. Nowcasting ani data dalších radarových sítí se v této verzi negenerují. Open-Meteo IFS 0,25° v sondě poskytl výškový vítr a geopotenciál, ale vrátil prázdný UV index a dohlednost. Další modelové vrstvy, indexy CAMS, pyl, hydrologie, výstrahy, požáry a vyšší rozlišení oceánu potřebují samostatný časový model, ověření datových podmínek a datový rozpočet. Některé produkty už fungují v bodovém detailu.

## Nasazení

Workflow `Publish central weather and catalog` používá GitHub Pages artefakt. U nasazení s vlastním workflow se produkční režim Pages spravuje v nastavení GitHubu, adresa `/pocasi/` zůstává stejná. Po sloučení ověřte, že běh dokončil krok Deploy Pages a že veřejný manifest API v2 ukazuje na dostupnou generaci, včetně stažitelné WebP dlaždice a SHA‑256 inventáře.

## Měření na reálných datech

8. prosince 2026 proběhl sběr 1 638 atmosférických a 612 oceánských vzorků. Výsledný obraz se pobřežím měl jemnou průhlednost podle podílu dostupných sousedů a masku pevniny.

| Část produkce | Naměřeno |
|---|---:|
| Odpovědi Open-Meteo Forecast | 5 086 459 B |
| Odpovědi Open-Meteo Marine | 981 093 B |
| Normalizované float32 mřížky v paměti | 3 227 040 B |
| Sběr včetně prodlev proti překročení limitu | 434 s |
| Samostatný render a kontrola finálních souborů z téhož vstupu | 126 s |
| Nejvyšší RSS procesu při finálním renderu | 102 220 KiB |
| Celý statický web s kompaktními i kompatibilními aktivy | 94,4 MB |

Zkušební bezeztrátový převod 1 755 předchozích obrázků snížil jejich celkový objem z 50,63 MB na 25,69 MB. Kvantované vektory předchozího atlasu zabraly 60 048 B oproti 162 541 B v JSON. V1 PNG a vektory zůstávají v artefaktu pro existující klienty. Nový web tyto duplicitní soubory nestahuje.

Prohlížeč Chromium s dotykem a viewportem 412 × 915 načetl Prahu při zoomu 6, počkal na města a přepnul vítr na teplotu. Obě varianty četly stejná modelová data ze statického lokálního serveru. Podklad měl shodnou testovací odpověď, bodová předpověď a geokódování byly odpojené. Síťový profil je simulace 3 Mb/s a zpoždění 75 ms. Čísla jsou mediány z pěti nových kontextů na variantu.

| Metrika s omezenou sítí | Liquid Glass | Central Engine |
|---|---:|---:|
| Atlas, města a manifest | 1 427 614 B | 661 483 B |
| Připravený první meteorologický rastr | 5 738 ms | 5 241 ms |
| Přepnutí na teplotu | 891 ms | 560 ms |
| JavaScript heap po vynuceném GC | 7 120 484 B | 6 276 096 B |

Na loopbacku bez omezení nebylo zrychlení pozorováno. První snímek měl medián 1 215 ms před změnou a 1 254 ms po ní, přepnutí 197 a 231 ms. Měřili jsme dobu do připravené meteorologické vrstvy a heap hlavního JS procesu Chromium. Celková paměť zařízení, GPU a spotřeba baterie nebyly součástí tohoto měření.

Opakování pro dva naservírované buildy se stejnou sadou modelových hodnot spustíte přes `node scripts/benchmark_weather_browser.cjs BEFORE_PAGE AFTER_PAGE --mobile-network` s Playwrightem. Bez poslední volby se síť neomezuje. Server musí vracet Content-Length pro měřené soubory.

Při ověření měly lokální soubory správné SHA‑256, a po záměrném odebrání jedné regionální čtvrtiny validace odmítla publikaci. Playwright načetl všech pět skutečných oceánských vrstev a binární hodnotu teploty moře. Samostatné CI scénáře kontrolují Liquid Glass, radar, družici, staré a nové schéma, binární hodnoty a Leaflet fallback.
