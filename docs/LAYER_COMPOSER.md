# Kombinování vrstev

Na modelové mapě lze kombinovat základ, jeden doplňkový rastr, izobary, animovaný vítr a bodové popisky měst. Pořadí odspodu je základ, rastr, izobary a popisky. Hranice a názvy vektorové mapy zůstávají nad meteorologickými rastry. Doplněk má nezávislé krytí v rozsahu 0–60 %, základ se nastavuje v nastavení mapy. Stejnou vrstvu nelze vybrat dvakrát. Doplněk a izobary používají stejný modelový snapshot i čas. Změny nevyvolávají Open-Meteo grid požadavky u návštěvníka.

Dostupné doplňky jsou oblačnost, srážky, sněžení, sněhová pokrývka a CAPE. Předvolby zahrnují každodenní počasí, modelový déšť a bouřky, synoptickou situaci, zimu a srážková pozorování. Uživatelská kombinace zůstává v prohlížeči a lze ji vymazat obnovením výchozí. Přímý odkaz s vrstvou a režim pro Android startují bez uloženého doplňku.

Pokud doplňkový rastr nebo izobary nedorazí, základ se zobrazí s upozorněním v panelu. Pro radar, IMERG a kombinovaná srážková pozorování zůstává jejich vlastní časová osa. Kombinovaná pozorování mají svoje nezávislé nastavení satelitní složky.

Správce zatím používá pevné pořadí a pevné palety. Ukládá jednu uživatelskou kombinaci. Vrstvy z různých poskytovatelů a časových os nelze libovolně skládat.
