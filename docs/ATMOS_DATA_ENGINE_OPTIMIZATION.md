# Atmos Adaptive Data Engine

## Stav před a po

Nasazený postup už doručoval radar a družicové snímky přímo od poskytovatelů. Každý plánovaný mapový běh však instaloval i nepotřebné závislosti a spouštěl CI testy. Celý výpočet včetně stažení modelových odezev proběhl před zjištěním, že shodný vstup byl již publikovaný. Dva sledované běhy 9. prosince skončily kolem 20. minuty bez nové generace. Následující produkční vydání Atmos Agro z 10. prosince proběhlo za 9 min 23 s. [Historie workflow](https://github.com/michaltichygoole-ui/atmos-opendata/actions/workflows/deploy-pages.yml)

Stejný produkční workflow teď nejdřív přečte malý manifest a čtyři veřejné modelové metadatové soubory. Porovná revize ECMWF IFS, ECMWF WAM, Météo-France Wave a proudy Météo-France, relevantní HTTP ETag a Last-Modified, otisk receptu vykreslení a zbývající horizont. Pokud se všechny ověřitelné značky shodují a výsledky jsou ještě použitelné, žádný atlas ani Pages artefakt nevznikne. Chybějící údaje o zdroji se neposuzují jako důkaz shody. Zdrojové značky popisují dostupnost datasetu, přesný původ každého bodu kombinovaného Marine API z nich nelze určit.

Kontrola běží mimo celou hodinu, každé tři hodiny v 37. minutě UTC v závislosti na frontě GitHubu. Při čerstvé poslední generaci se těžký sběr odloží zhruba na 12 hodin od posledního vydání, aby zbyla rezerva v kvótách poskytovatele. Jednotlivé termíny kontroly nejsou SLA. Ruční běh volí režim a může ověřit artefakt bez nasazení. Publikační běhy jsou serializované a náročný krok má samostatný časový limit. Běžné testy aplikace zůstávají ve workflow Validate.

Cílové intervaly a priority všech tříd popisuje veřejný katalog /api/v2/update-policy.json. Při nedostatku kapacity se zkrátí hustota časové osy od vzdálenějších kroků. Přímé vrstvy se plánováním ani úsporou na modelovém atlasu neomezují. Zachováváme jedinou kompletní produkční generaci. Atomické vydání následuje až po validaci. Při selhání sběru nebo integrity zůstává dříve zveřejněný atlas, zatímco bodové modely a živé zdroje pokračují samostatně.

### Cache, frontend a režimy

PNG je zachován pro API v1. Bezeztrátový WebP se nahrává z cache podle SHA‑256 vstupního PNG a verze renderovacího receptu. Změna jediného obsahu nevyvolá překódování shodných snímků. Nová generace stále potřebuje připravit PNG a ověřit kompletní artefakt. Cache WebP je omezena na 80 MiB. Pro změnu pouze na frontendu může workflow po nalezení přesné veřejné generace a validaci jejího inventáře převzít celý dříve připravený atlas. Prázdná nebo vadná cache vede k běžné přípravě. GitHub může cache evikovat. Žádné svazky se kvůli této cache neukládají do historie Git.

- Economy publikuje 6 snímků, blízké kroky mají hustší osu než vzdálenější.
- Balanced je výchozí. Zachovává 9 snímků po 3 hodinách.
- Extended publikuje 11 skutečných snímků s hustší krátkou předpovědí a rezervou pod limitem 120 MiB pro výsledná data.

U všech režimů zůstává bodová předpověď na 14 dní. Vydávaná data používají skutečné modelové časy. Úhrny srážek nadále reprezentují předchozí tři hodiny i v režimech s jinou frekvencí snímků. Klienti mají číst pole times a příznak timelineVersion, Balanced zachovává dosavadní počet a rozestup. Maximální rozlišení se nemění. Mapové pole zůstává vektorově nebo obrazově zvětšitelné na straně klienta.

## Měření

Stejný archivovaný vstup z Open-Meteo byl přehrán na jednom stroji. Obsahoval 5 086 459 B odpovědí Forecast a 981 093 B odpovědí Marine. Časy této tabulky jsou čas renderu a přípravy assetů, bez opětovného odběru zdrojů, fronty, CDN a uploadu.

| Scénář | Snímků | Render | WebP z cache | Celý web |
|---|---:|---:|---:|---:|
| Balanced, na začátku prázdná cache | 9 | 97,71 s | 302 z 1 800 v rámci běhu | 94,47 MB |
| Balanced, shodné vstupy | 9 | 19,91 s | 1 800 z 1 800 | 94,48 MB |
| Economy, využití již uložených snímků | 6 | 13,18 s | 1 200 z 1 200 | 64,69 MB |
| Extended, část existujících snímků | 11 | 67,14 s | 1 403 z 2 200 | 113,49 MB |

Shodný render Balanced byl s plnou cache o přibližně 80 % kratší. U reálné zkoušky plánovače na veřejném katalogu byl atlas ještě čerstvý a pracovní rozpočet těžký sběr odložil po pěti metadatových požadavcích za 2,60 s. Ukončení beze změny revize pokrývá automatický test. Úspora celkového času runneru při různých nových modelech závisí na dostupnosti zdrojů a shodě konkrétních snímků. Stránka /status/ a /api/v2/operations.json ukazují měření poslední zveřejněné generace. Přeskočený běh ani živé snímky nevynucují další vydání webu a evidují se ve workflow nebo u poskytovatele.

## Produkty a licence

- **Přímé vrstvy.** ČHMÚ, MSC GeoMet, NASA IMERG a VIIRS. Používají původní časové domény, pravidla aktuálnosti a atribuci. Živé GeoMet WMS a NASA WMTS nepotřebují mapový render na GitHubu.
- **Předpočítané vrstvy.** ECMWF IFS, izobary, Marine, regionální počasí měst a numerické mřížky či vektory. Soukromé uživatelské výpočty Atmos Agro zůstávají lokální.
- **Nové družicové odhady záření.** Open‑Meteo Satellite Radiation API lze vyžádat pro zvolené místo v Agro. Používá hodinové UTC intervaly a dva celé dny, výsledky jsou na hodinu v paměti prohlížeče. Denní odhad je součet 24 hodinových hodnot ve W/m² převedený na kWh/m². Neúplný den nemá součet. Zkoušky na jižní Moravě, v Kalifornii a na Hokkaidó vrátily po 48 hodnotách krátkovlnného záření. Jasná obloha byla v těchto sondách nedostupná. Družicový odhad doplňuje pohled na sluneční podmínky, výpočet ET₀ si ponechává původní modelový vstup. [Dokumentace a atribuce družicových dat](https://open-meteo.com/en/docs/satellite-radiation-api)
- **Pomalu měněné produkty.** Pobřežní maska a katalogy se aktualizují změnou své datové sady v repozitáři. Historická meteorologie zůstává dostupná na vyžádání z otevřených archivů. Samostatný nowcast, výstrahy, biomasa a vegetace jsou v katalogu tříd připravené jako oblasti, avšak v této etapě nemají vlastní publikační pipeline.

Pro nekomerční hostovaný přístup Open-Meteo platí publikované limity 600 volání za minutu, 5 000 za hodinu a 10 000 za den s vážením parametrů. Podmínky povolují nejvýš omezenou spotřebu nezávisle na otevřené licenci jednotlivých dat. Nepřidává se plošné vzorkování satelitního bodového API. Pro veřejné GitHub Pages dokumentace uvádí 1 GB pro vydaný web, měkký limit 100 GB za měsíc a desetiminutový limit samotného nasazení. Atmos připravuje data v oddělené úloze. Standardní běžci pro veřejný repozitář a cache podléhají aktuálním podmínkám GitHubu. [Open-Meteo podmínky](https://open-meteo.com/en/terms) · [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) · [GitHub Actions](https://docs.github.com/en/actions/administering-github-actions/usage-limits-billing-and-administration)

## Omezení a škálování

Atmosférická a oceánská část předpočítávaného atlasu zatím sdílejí atomickou generaci, při chybě jedné je zachováno poslední společné vydání. Přímé zdroje, bodové předpovědi a Agro zůstávají nezávislé. Katalog deklaruje závislosti odvozených indexů, sezonní průběžná kumulace a samostatný pracovní běh pro vzdálené horizonty zůstávají k dopracování. Rozhraní Flutter může nadále číst API v1 nebo v2, pro režimy s proměnnou osou má pracovat s aktuálním manifestem. Individuální hranice pozemků se nepublikují.

Pro vyšší komerční zatížení nebo hustší aktualizaci lze využít licencovaný nebo vlastní backend s přímým čtením nativních gridů a objektovým úložištěm. PMTiles dává větší smysl u mnoha XYZ dlaždic. Aktuální atlas má několik úrovní Web Mercatoru a kompaktní PNG/WebP a int16 soubory. COG ani PMTiles v této etapě nepřinášejí změřenou úsporu oproti jednoduchým verzovaným URL.

### Vydání webu při výpadku vstupů

První sběr po sloučení adaptivního workflow skončil po 9 m 32 s na timeoutu TLS při dotazu do Open-Meteo. Původní veřejná generace zůstala dostupná. Pro takovou situaci lze ručně předat ID předchozího úspěšného Pages běhu přes vstup reuse_run. Workflow jednou přečte veřejný manifest, stáhne původní artefakt z Actions, porovná očekávanou stále platnou generaci, inventář a všechny hashe a použije její mapová data v novém webovém artefaktu. Tento postup vyžaduje, aby byl původní artefakt ještě v retenci. Do Git historie se neukládá žádná kopie binárních souborů. Obnovení meteorologických dat čeká na dostupnost poskytovatele. [Neúspěšný produkční běh](https://github.com/michaltichygoole-ui/atmos-opendata/actions/runs/48621506986)
