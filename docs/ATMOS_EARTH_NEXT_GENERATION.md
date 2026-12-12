# Atmos Earth Next Generation

Mapa v `/pocasi/` používá stávající MapLibre, otevřený vektorový podklad OpenFreeMap a samostatná data Atmos. Leaflet zůstává dostupný pro prohlížeče bez WebGL. Android, Agro a Outdoor používají verzované kontrakty API v1/v2 a stejné cesty jako před aktualizací.

## Audit a změny

| Oblast | Před změnou | Po změně |
|---|---|---|
| Motivy | Světlé předpovědní plochy používaly tmavé ovládání mapy. | Sdílené barvy ovládání, automatický motiv podle systému, světlý a tmavý motiv. Přepnutí mění styl ve stejné instanci mapy. |
| Kartografie | Moře a pevnina měly nízký kontrast pod překryvem počasí. | Odlišné barvy vody a pevniny, pobřežní linie nad meteorologickým rastrem a čitelnější popisky. |
| Přepínání | Atmos čekal na hlavní, regionální i doplňkové rastry. | Nejprve se zobrazí kompatibilní globální snímek, pak detail a nakonec dostupné doplňky. Během čekání se uvádí skutečně zobrazená vrstva a čas. Při změně výběru se zruší přípravné požadavky. |
| Časová osa | Posuvník zpracoval změnu při potvrzení. | Odezva při tažení omezená na jeden požadavek za vykreslovací snímek. Časová osa ukazuje rozhraní historie a budoucnosti pro dostupné snímky. |
| Sonda | Hodnota mapové buňky byla pouze v otevřené předpovědi. | Klepnutí na mapu otevře sondu s vlastními údaji pro mřížku a bodovou předpověď, zdrojem, časem a dostupným krokem mřížky. |
| Ovládání vrstev | Doplňková průhlednost se měnila po potvrzení. | Průhlednost reaguje při tažení. Přibyly předvolby turistického počasí, fotovoltaiky a moře složené z existujících produktů. |
| Animace | Canvas používal jen CSS rozměry a pevnou hustotu. | Canvas respektuje hustotu displeje s limity režimu kvality. Automatika odvozuje počáteční kvalitu ze zařízení a hustotu částic upravuje podle měřených intervalů. Atlas připravuje nejvýše jeden sousední dostupný radarový obrázek při přehrávání. |
| Města | Při kolizi rozhodovalo pořadí katalogu. | Blízké oblíbené lokality s daty mají při kolizi přednost. |

## Zobrazení a fyzické rozlišení

| Produkt | Skutečný krok vzorků | Velikost zdrojové textury |
|---|---:|---:|
| Globální modelová vrstva ECMWF IFS 0,25° | 10° | 512 × 512 px |
| Střední Evropa ze stejného modelu | 1° | 512 × 420 px |
| Česko a okolí ze stejného modelu | 0,25° | původně 420 × 300, nová generace 512 × 384 px |
| Oceánský atlas | globální vzorky po 10° | 512 × 512 px |
| Radar a satelit | vlastní zdroj a časová řada poskytovatele | dle produktu a dostupného pokrytí |

Větší textury a plynulejší přechod přes okraj regionu zlepšují čitelnost stejného modelového pole. Výpočet používá stávající bilineární interpolaci a stejný vzorkovací krok. Plynulé překrytí u hranic používá doplňkovou masku pro srážky a izobary. Podklad a modelové textury se zobrazují přes stávající WebGL. Radarové pixely se při převzorkování drží původních hodnot a v čase zůstává odlišeno pozorování, satelitní odhad a předpověď.

## Provoz a měření

- Výchozí Balanced používá maximálně 1,5násobek poměru pixelů pro klientský canvas. Economy má limit 1, High Definition 2. Automatic omezuje kvalitu při šetření dat, nízké paměti nebo malém počtu jader. V režimech Automatic a Balanced může průběžně klesnout hustota částic a rozlišení jejich canvasu.
- Regenerace ze zaznamenaných vstupů ECMWF a Marine vytvořila 9 snímků, atlas a základní web o **101 498 377 B (96,8 MiB)**. V tomto měření měla komprese a tvorba vrstev 163 s, maximum RSS bylo asi 88 MiB a počet všech živých požadavků na meteorologická API byl **0**, protože šlo o přehrání již uložených vstupů. Přímé provozní sběry mají proměnlivou latenci.
- Český Outdoor přidává přibližně **47,1 MiB** obsahu plus manifesty. Stávající interní rozpočet atlasu je **120 MiB** a celého distribuovaného webu **700 MiB**. GitHub Pages omezuje velikost na 1 GB a uvádí měkkou hranici 100 GB měsíčního přenosu. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- Z reprezentativního snímku běhu se zaznamenanými vstupy měl globální rastr teploty **60 184 B**, Evropa **26 832 B** a Česko **13 022 B**. Součet tří plných textur je přibližně **98 KiB** bez podkladu, manifestu, bodové předpovědi a větrných vektorů. U větru byly stejné textury dohromady přibližně **228 KiB**.
- Při srovnávací sérii záběrů na cloudovém Chromium se modelová legenda nebo ovládání mapy zobrazily za **2,36–4,51 s** a radar za **3,78–5,37 s**. Během záběrů vyšlo přibližně **2–45 FPS** podle velikosti, vrstvy a současného zatížení softwarového WebGL. Přenosy po prvním požadavku sdílely cache testovacího prostředníka. Tato série není důkazem dosažení cíle 30/60 FPS.
- Samostatný běh lokálního HTTP serveru na 390 × 844 se zaznamenanou teplotou měl první snímek za **1 870 ms** a detail za **2 088 ms** se studenou cache. Po obnovení se stejnou cache to bylo **956 ms** a **1 125 ms**. HTTP metriky pro atlas a manifest zaznamenaly **145 686 B** a **300 B**; podklad a bodová předpověď do těchto bajtů nepatří. Nejde o měření veřejné mobilní sítě.
- Při kliknutí na sondu se využije existující načítání bodového detailu. Mřížka se stahuje ze statického webu. Barevné, motivové a jednotkové varianty nepřidávají nové generace souborů. Pohyb kurzoru nespouští bodové API.
- Požadavky na Open-Meteo podléhají podmínkám bezplatného nekomerčního použití. Podklad má atribuci OpenStreetMap a OpenFreeMap. [Datové zdroje a licence](DATA_SOURCES.md)

## Ověření

- Python, Node a Playwright. Datová sada testuje masky, časové intervaly, režim kvality, zachování dat a verze manifestů. Prošlo 25 testů Pythonu a 29 testů Node. Nový test v prohlížeči zadrží regionální podklad, ověří okamžitý globální snímek, přepnutí motivu bez změny času a oddělené řádky sondy. Základní test nadále pokrývá radar, kombinace vrstev, oblíbená místa, 14denní detail, zastaralé Teď, výpadek a Leaflet.
- Podklad jsme ověřili v Praze, Alpách, na Islandu, Kanárských ostrovech a Kapverdách, v New Yorku, Tokiu a Sydney, na jihu Afriky, v Tichém oceánu a severním Atlantiku.
- Záznamy obrazovky jsou z Chromium se skutečnými zveřejněnými zdroji pro podklad i meteorologická data. Proxy v testu slouží k ověření HTTPS a k opakování požadavků ze stejné sady. Měření na softwarovém WebGL má větší rozptyl a nepředstavuje rychlost fyzického telefonu nebo počítače.
- Pořízeny záběry na 1920 × 1080, 1366 × 768, 820 × 1180, 390 × 844 při DPR 1 i 2 a 844 × 390. Srovnání světlého a tmavého režimu před a po. [Srovnání rozhraní](screenshots/next-generation/comparison.jpg) · [Další velikosti a vrstvy](screenshots/next-generation/viewports.jpg)

## Rozsah této etapy

V provozu mají globální, evropská a česká vrstva společný zdroj modelu. Přidání ICON-D2, HRRR, AROME a dalších regionálních modelů vyžaduje samostatné ověření licencí, časů, jednotek a způsobu překryvu. Horizont mapy určuje konkrétní zveřejněný manifest. Dlouhodobá bodová předpověď má samostatná data. Úplný vícevrstvý editor s přesouváním, další volitelné meteorologické palety, sonda při samotném pohybu kurzoru a měření na fyzických telefonech patří do další etapy.
