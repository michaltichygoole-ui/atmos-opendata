# Atmos Outdoor

Outdoor je režim mapy Atmos Earth pod `/pocasi/?mode=outdoor`. V mapě se samostatně přepínají značené trasy, informační objekty a obtížnost evidovaná na jednotlivých cestách. Výběr meteorologické vrstvy, čas a mapová průhlednost používají stávající atlas. Pod `/outdoor/` je přehled skutečně připravených regionů a vyhledávání ve zdrojovém katalogu.

## Datový tok

1. Katalog Geofabriku dodává identifikátor, hierarchii výřezů, polygonovou obálku a URL. `registry/outdoor.json` omezuje automatické zpracování na konfigurací přihlášené výřezy. Položka katalogu sama o sobě neznamená dostupná data.
2. Generátor kontroluje velikost vstupu, volný disk, kontrolní součet Geofabriku a čas v hlavičce PBF. Ukládá ETag a Last-Modified, pokud jsou dostupné, a shodný součet přeskočí. Zpracovává jen českou sadu nebo jeden vybraný region v jednom běhu. Veřejný Overpass ani Planet OSM se nepoužívají.
3. Pyosmium prochází pěší relace a jejich podrelace. Vektorové dlaždice obsahují OSM ID tras a cest, barvu, údaje pro souběh, vybrané vlastnosti úseků a body `tourism=information`. Rozcestníky s evidovaným členstvím nesou ID relací. Tabule a mapy se zahrnují s `hiking=yes` nebo s doloženým členstvím v turistické relaci. Bod ani počátek cesty se neuměle nepřipojuje.
4. Zdrojová geometrie každého členu zůstává samostatná. Chybějící uzly dělí linii. Podrobnost udržuje pořadí členských cest, členské role, vazby na rodičovské relace a seznam nedostupných členů. Hranice balíčků vycházejí z výřezů Geofabriku. OSM ID dovoluje propojit regionální části v klientovi. Web zatím zobrazuje detail sestavený v jednom výřezu.
5. Tippecanoe generalizuje dlaždice podle zoomu. Mezinárodní trasy začínají na z6, národní na z7, regionální na z9, místní a nezařazené na z11. Vrstvy rozcestníků se zobrazují od z12 a další tabule od z14. Výchozí nativní z12 se sníží po celých úrovních do z10, pokud výstup přesáhne rozpočet. Manifest uvádí skutečný nativní zoom. Nad ním MapLibre využívá overzoom.
6. GitHub Releases uchovávají kontrolované ZIP balíčky regionů mimo Git. Publikační workflow přebírá seznam verzí z veřejného manifestu, ověří každý archiv a připraví celý nový statický artefakt spolu se stávajícím katalogem a počasím. Selhání nové extrakce zachová předchozí turistickou generaci. Selhání při obnově starého balíčku zastaví nové nasazení.
7. Kontrola po nasazení stáhne manifest, inventář a skutečnou MVT dlaždici každého publikovaného regionu a kontroluje integritu, typ obsahu a CORS. Statické XYZ dlaždice nepotřebují HTTP Range ani zvláštní záhlaví. Server vrací 404 pro dlaždici bez objektů.

Rozpočet je 2 GiB pro jeden vstupní PBF, 50 MiB pro regionální distribuci, 350 MiB pro Outdoor a 700 MiB pro sestavený web. Rozpočet stávajícího atlasu se kontroluje před přidáním geografických vrstev. Workflow přidává velikosti v bajtech, počty objektů a dobu zpracování do souhrnu běhu. Pomocné soubory existují v dočasném adresáři. ZIP v GitHub Releases slouží jako trvalý zdroj, Actions cache je výkonová optimalizace meteorologického atlasu.

## Veřejné rozhraní v1

| Cesta relativně k `/outdoor/v1/` | Obsah |
|---|---|
| `manifest.json` | Vydané generace, formát, obálka, čas zdroje, kompatibilita, velikosti a SHA‑256 |
| `regions.json` | Katalog Geofabriku včetně regionů bez připravených dat |
| `status.json` | Čas posledního pokusu, stav a velikost publikovaných dat |
| `styles/hiking.json` | Vrstvy kompatibilní se stylem MapLibre v8. Připojte zdroj `outdoor` a vlastní podklad. Webový protokol Atmos rozbalí gzip bez závislosti na transportním záhlaví. |
| `data/{region_id}/{dataset_version}/tiles/{z}/{x}/{y}.pbf.gz` | Statické vektorové dlaždice XYZ v gzip souborech, `hiking` a `signs` |
| `data/{region_id}/{dataset_version}/routes/{osm_id}.json.gz` | Gzip soubor s tagy relace, členy, oddělenými částmi cest a jejich tagy |
| `data/{region_id}/{dataset_version}/inventory.json` | Relativní názvy souborů, bajty, SHA‑256 |
| `data/{region_id}/{dataset_version}/region.json` | Metadata generátoru, vysvětlení původu a rozsahu archivu |

Schéma manifestu je v `schemas/outdoor-manifest.json`. Čas `source_updated_at` patří výřezu OSM, `generated_at` běhu generátoru, `published_at` sestavení zařazenému do atomického nasazení. Při opětovném použití regionálního balíčku se jeho časy nepřepisují. `region_id` může obsahovat více segmentů, například `us/vermont`.

## Aktualizace a návrat

V Actions vyberte **Publish central weather and catalog**. Pro první produkční sadu po schválení PR spusťte `publish=true`, `outdoor_region=czech-republic`. Pokud je k dispozici stále platný artefakt se stejnou veřejnou generací atlasu, zadejte jeho `reuse_run`. Testovací větev s `publish=false` sestaví artefakt bez nasazení a bez zápisu do GitHub Releases. Pro naplánovanou rotaci se při vhodném běhu vybere nejméně nedávno zkoušený způsobilý region a automatická rotace kontroluje nejvýše jeden výřez za 22 hodin. Česko má sedmidenní interval, ostatní oblasti 21 až 30 dnů. Plánovač GitHubu může spouštění zpozdit.

Pro návrat na předchozí geografickou verzi použijte kopii manifestu z předchozího úspěšného nasazení. V čistém sestavení současného webu s ověřeným atlasem spusťte `scripts/publish_outdoor.py --site dist --base <veřejná-url> --repo <vlastník/repozitář> --previous-manifest <soubor>`. Sestavení stáhne konkrétní ZIP z GitHub Releases a ověří každý soubor. Před publikací zkontrolujte rozdíly v seznamu oblastí. Zachovejte aktuální a ověřenou generaci počasí. V případě chyby samotného webu použijte revert PR a před prvním nasazením ověřte zachování veřejných balíčků. ZIP z dřívější úspěšné verze ponechte během ověřování nového nasazení.

## Podmínky na trase

Panel vzorkuje existující číselné mřížky atmosférického atlasu přibližně po 2 km, nejvýše na 18 bodech. Výpočet času průchodu používá členské cesty, zadaný začátek a rychlost. Čas a barva mapy se řídí stávajícím atlasem. Podmínky podél trasy jsou přehled rozsahů nebo maxim podle dostupných polí. Úhrny srážek a sněžení pokrývají předchozí tři hodiny u každého snímku. Chybějící buňky se vynechávají a částečné vzorkování uvádí počet dostupných hodnot. Volby 24 a 72 hodin zobrazují dostupné snímky v zadaném období. Pokud atlas nepokrývá celé období, panel to označí. Hodinová předpověď, denní světlo a jiné bodové veličiny jsou dostupné ve stávajícím detailu místa.

Orientace má tři prahy od zvýšené pozornosti po výrazně nepříznivé podmínky. Prahy a jednotky jsou v `website/pocasi/outdoor-weather.mjs`. Příklady pro běžnou turistiku jsou nárazy 50/70/95 km/h, tříhodinové srážky 3/9/20 mm, horko 32/36/40 °C a chlad 0/−8/−18 °C. Horské nárazy mají prahy 40/60/80 km/h a srážky 2/6/15 mm. Aktivují se pouze dostupné veličiny. Modelové odhady nemají status oficiální výstrahy. Oficiální výstrahy a varianta terénního podkladu zatím nemají integrovaný zdroj. Satelitní snímky zůstávají samostatnou vrstvou Atmos. Regionální radar ČHMÚ v externím obrazovém režimu má při Outdoor nižší viditelnost.

## Android a offline

Webová mezipaměť využívá Service Worker. Uchovává nejvýše 240 navštívených datových odpovědí do 512 KiB na položku a zkouší síť jako první u verzovacích manifestů. Externí podklad a dlaždice třetích stran zůstávají v režimu podle podmínek jednotlivých služeb. Web signalizuje offline stav a zachovává původní meteorologické časy.

Android má používat stejný kontrakt. Stáhněte manifest, porovnejte `dataset_version`, zobrazte `bundle_size` a po schválení stahování uložte ZIP do adresáře aplikace. Ověřte `bundle_sha256`, zkontrolujte cesty před rozbalením, ověřte inventář a atomicky přepište lokální ukazatel na adresář regionu. Odstranění oblasti smaže pouze její nejméně používanou místní verzi po přepnutí ukazatele. Pro offline mapu přesměrujte MVT šablonu na odpovídající lokální zdroj pomocí MapLibre resource resolveru podporovaného konkrétním SDK. Neupravujte distribuovaný styl tak, aby automaticky přednačítal externí mapový podklad.

Příklad výběru zdroje ve Flutteru, pro následné předání do adaptéru MapLibre:

```dart
final region = manifest['regions'].firstWhere((r) => r['region_id'] == regionId);
final base = pages.resolve('outdoor/v1/data/${region['region_id']}/${region['dataset_version']}/');
// tileResolverPrefix serves decoded PBF from the package or after HTTP fetch.
final outdoorSource = <String, dynamic>{
  'type': 'vector',
  'tiles': ['${tileResolverPrefix}${base}tiles/{z}/{x}/{y}.pbf.gz'],
  'bounds': region['bounding_box'],
  'minzoom': region['minzoom'],
  'maxzoom': region['maxzoom'],
  'attribution': '© OpenStreetMap contributors',
};
```

Android repozitář nebyl součástí tohoto checkoutu. Integrační změny pro něj zahrnují parser schématu v1, správce regionálních balíčků, registraci vrstev `hiking` / `signs`, ovládání a test skutečně offline zobrazené oblasti.

## Licence

ODbL 1.0 platí pro turistická data odvozená z OpenStreetMap. Balíčky obsahují podmnožinu odvozené databáze ve strojově čitelné podobě. Copyright a licenční odkaz jsou viditelné v mapě i přehledu. Geofabrik poskytuje výřezy. Využití podkladu, meteorologických zdrojů a kódu se řídí jejich vlastními podmínkami. Open-Meteo pro Outdoor žádné nové požadavky na mřížku nezpracovává. Bodový detail dál používá původní službu v souladu s omezeními bezplatného nekomerčního použití.

## Ověření pilotních dat

Výřezy Geofabriku z 10. prosince 2026. Velikosti zahrnují dlaždice a gzip detaily z místního sestavení před režijními soubory archivu. Počty zahrnují všechny nalezené typy informačních objektů, tedy i směrovky, tabule a mapy podle jejich tagů.

| Výřez | Pěší relace | Informační objekty | MiB | Nativní maxzoom |
|---|---:|---:|---:|---:|
| Česko | 7 175 | 40 035 | 47,87 | 11 |
| Slovensko | 3 128 | 16 436 | 22,73 | 12 |
| Vermont | 181 | 152 | 0,93 | 12 |
| Hokkaidó | 25 | 286 | 0,17 | 12 |
| Kapverdy | 118 | 19 | 0,58 | 12 |
| Nový Zéland | 728 | 919 | 8,15 | 12 |

V Česku mělo 700 relací nejméně jednoho chybějícího člena nebo neúplnou geometrii. Prohlížečové ověření se skutečnými MVT zahrnulo Prahu, Český ráj, Krkonoše, Šumavu, Tatry, Vermont, Hokkaidó, Sal a Nový Zéland. Rakouské Alpy byly ověřeny na zkušebním ODbL výřezu BBBike pro Innsbruck z 5. prosince 2026 (397 relací, 3 339 objektů, 2,21 MiB). Tento výřez je součástí ověření, produkční rotace používá Geofabrik. Při místním měření v Chromium dorazila první MVT dlaždice za 1,47–2,74 s. Měřilo se proti lokálnímu sestavení se skutečnými turistickými a meteorologickými soubory a s nahrazenými externími podklady. Rychlost veřejného Pages, plynulost na Androidu a plošné globální pokrytí zůstávají samostatně neověřené.

U vícedílných výřezů, například Nového Zélandu, nese registr vedle celkové obálky také `coverage_bounds` pro jednotlivé části. Web podle nich aktivuje zdroj i v okolí antimeridiánu.

Test s připraveným českým balíčkem a webem lze zopakovat příkazem `ATMOS_SITE_ROOT=/cesta/k/sestaveni ATMOS_OUTDOOR_REAL=1 node tests/earth-browser.cjs`. Běžná sada testů používá omezené fixture a může běžet i bez regionálních balíčků.

Podklad OpenFreeMap zobrazuje při přiblížení názvy ulic, restaurace, kavárny a další pojmenované objekty podle pokrytí OpenStreetMap. Na společném úseku mají relace stejné barvy společnou čáru. Odlišné barvy zůstávají vedle sebe a jednotlivé relace lze vybrat v detailu.
