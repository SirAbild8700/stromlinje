/**
 * Forklaringer ved felterne (v0.25): det lille ? ved et felt, et afsnit eller en knap viser en kort forklaring med
 * egne ord. Nøglen er feltets navn; har samme navn forskellig betydning flere steder, bruges "<sted>:<navn>"
 * (stedet sættes med `HelpScope` omkring panelet). Afsnit har nøglen "§<titel>", knapper "knap:<tekst>" og
 * værktøjslinjen "værktøj:<tekst>".
 *
 * Standardteksterne (BEK 1082, DS/HD 60364) må ikke kopieres hertil – kun forklaringer og henvisninger.
 */

export type HelpPlace =
  | 'symbol'
  | 'kabel'
  | 'væg'
  | 'åbning'
  | 'rum'
  | 'ark'
  | 'gruppe'
  | 'projekt'
  | 'plan'
  | 'tag'
  | 'inventar'
  | 'dc'
  | 'lavvolt'
  | 'katalog'
  | 'tavledesign'
  | 'tavle'
  | 'regler'
  | 'smart'
  | 'oplysninger'
  | 'tilbud'
  | 'maaleskema'
  | 'dokumentation'
  | 'kabelvalg'
  | 'bygger';

/** Stedets navn i søgningen. */
export const PLACE_LABEL: Record<HelpPlace, string> = {
  symbol: 'Symbol',
  kabel: 'Kabel',
  væg: 'Væg',
  åbning: 'Dør/vindue',
  rum: 'Rum',
  ark: 'Ark',
  gruppe: 'Grupper',
  projekt: 'Projekt',
  plan: 'Rumplan',
  tag: 'Tag',
  inventar: 'Inventar',
  dc: 'Lavvolt-forsyning',
  lavvolt: 'Lavvolt',
  katalog: 'Mine varer',
  tavledesign: 'Tavledesign',
  tavle: 'Gruppeskema',
  regler: 'Regeltjek',
  smart: 'Smarthome',
  oplysninger: 'Mine oplysninger',
  tilbud: 'Tilbud',
  maaleskema: 'Måleskema',
  dokumentation: 'Dokumentation',
  kabelvalg: 'Kabelvalg',
  bygger: 'Byg stik/afbryder',
};

const IZ = 'Strømværdien Iz er det, kablet må belastes med uden at blive for varmt.';

export const FIELD_HELP: Record<string, string> = {
  // --- Symboler ---------------------------------------------------------------
  Symbol: 'Skift symbolet til en anden type. Delene (indsats, ramme …) skiftes til den nye types standardsæt; indsatser med egen funktion beholdes.',
  Montagehøjde:
    'Højden over færdigt gulv til komponenten. Tom: symbolets standardhøjde. Bruges til kabellængder, 3D og regeltjekket (fx badezoner og afstand til bordpladen). Sidder symbolet på spær eller ved inventar, følger højden dem.',
  Antal: 'Hvor mange stk. symbolet står for (fx flere ens lamper tegnet som ét symbol). Tæller med i materialelisten.',
  Kapslingsklasse:
    'Komponentens IP-klasse (fx IP44). Første ciffer er beskyttelse mod fremmedlegemer, andet mod vand. Regeltjekket sammenligner med kravet, hvor den sidder – fx i badezonerne og udendørs.',
  'Effekt, maks.': 'Den største effekt, apparatet kan trække (mærkeeffekten). Viser den største strøm i gruppen, hvis alt kører fuldt på én gang.',
  'Typisk effekt':
    'Den effekt, apparatet normalt bruger (samtidighed). Gruppens belastning Ib regnes af den typiske effekt. Tom: maks. effekt × procenten fra Fil → Tabelværdier → Typisk effekt.',
  'Mærkestrøm (stikkontakt)':
    'Stikkontaktens mærkestrøm. Gruppens sikring må ikke være større end det, stikkontakten er beregnet til, og regeltjekket bruger værdien til kravet om fejlstrømsafbryder. Tom: 13 A antages.',
  'symbol:Forsyning':
    'Sæt flueben, hvis stikkontakten forsynes med ekstra lav spænding (SELV/PELV, fx 12 eller 24 V). Så tjekkes den ikke som en almindelig 230 V-stikkontakt.',
  Gruppe:
    'Den gruppe (kreds i tavlen), symbolet eller kablet hører til. Gruppen giver sikring, fejlstrømsafbryder og farve på tegningen. Gør en gruppe aktiv under fanen Grupper, så får nye symboler og kabler den automatisk.',
  'Gruppe (symboler og kabler)': 'Sæt alle de valgte symboler og kabler på samme gruppe på én gang.',
  'EL-nummer': 'Det danske varenummer (EL-nr.). Bruges til prisen i prisbogen, knapperne til forhandlerne og materialelisten.',
  'EL-nr.': 'Det danske varenummer (EL-nr.). Bruges til prisen i prisbogen, knapperne til forhandlerne og materialelisten.',
  Produkt: 'Varens navn i materialelisten. Tom: symbolets standardbetegnelse.',
  'dc:Produkt': 'Forsyningens fabrikat og type i materialelisten (fx en 24 V-strømforsyning til DIN-skinne).',
  EAN: 'Stregkoden på varen (13 cifre). Bruges til at finde varen hos forhandlerne, hvis den ikke har et EL-nr.',
  Indbygningsdybde:
    'Hvor dybt spot eller lampe går op i beklædningen (fra databladet). Regeltjekket sammenligner med pladsen under udhænget. Tom: ikke indbygget.',
  Montering:
    'Hvordan dåsen sidder ved taget: på siden af spærets underflange (i loftrummet over loftet) eller på skråspæret (overflangen). Dåsen sætter sig på nærmeste spær, og højden regnes ud fra taget.',
  Sidder: 'Hvor symbolet sidder ved inventaret (over bordpladen, i et skab, under overskabe …). Højden følger inventaret; flyttes symbolet væk, bliver det frit.',

  // --- Kabler -----------------------------------------------------------------
  Standardkabel: 'Vælg en almindelig kabeltype (eller en ★ fra Mine varer). Felterne nedenunder udfyldes, og de kan rettes bagefter.',
  'kabel:Type': 'Kabeltypens betegnelse (fx PVIK, NOIK, NYM). Bruges i materialelisten og til at gætte isolationen (PVC eller PEX).',
  'kabel:Ledere':
    'Antal ledere i kablet inkl. jordleder (3 i et 3G1,5). Antallet afgør, hvilke forbindelser der kan laves – fx korrespondance og afbryder med ekstra leder.',
  Tværsnit: `Lederens tværsnit i mm². Afgør strømværdien og spændingsfaldet. ${IZ}`,
  Leder: 'Ledermateriale: kobber eller aluminium. Aluminium har lavere strømværdi og større spændingsfald ved samme tværsnit.',
  'kabel:Art':
    'Stærkstrøm (230/400 V) indgår i dimensionering, ledere og regeltjek. Data, antenne og svagstrøm tegnes og tælles kun med i materialelisten.',
  Beskyttelsesleder: 'Om kablet har en gul/grøn jordleder (G i betegnelsen, fx 3G1,5). Uden PE giver stikkontakter og klasse I-materiel fejl i ledertjekket.',
  Installationsmetode:
    'Referencemetoden for føringen (A1, A2, B1, B2, C, D1, D2, E …) efter DS/HD 60364-5-52. Den bestemmer strømværdien – fx tåler et kabel i en isoleret væg (A1) mindre end et kabel på væggen (C).',
  Føringsvej: 'Hvor kablet føres (skjult i væg, i loft, på overflade, i jord …). Bruges til installationsmetode, fastgørelse, 3D og materialeliste.',
  Føringshøjde: 'Højden over gulv for kablets vandrette del. Kablet går lodret derfra til symbolerne – det giver kabellængden og 3D-visningen.',
  Fastgørelse:
    'Hvordan kablet holdes fast (clips, kanal, rør, bakke …). Antallet af clips og meter kanal eller rør kommer med i materialelisten, og regeltjekket kan kontrollere afstanden mellem clipsene.',
  'Afstand vandret':
    'Afstanden mellem clipsene på vandrette stykker. Tom: den største afstand fra tabellen over fastgørelse (Fil → Tabelværdier). Bruges til antallet i materialelisten og i regeltjekket.',
  'Afstand lodret': 'Afstanden mellem clipsene på lodrette stykker. Tom: den største afstand fra tabellen over fastgørelse (Fil → Tabelværdier).',
  'Dybde under terræn': 'Hvor dybt kablet ligger i jorden. Regeltjekket sammenligner med kravet til nedgravede kabler (BEK 1082 § 41) og den mekaniske beskyttelse.',
  'kabel:Beskyttelse': 'Den mekaniske beskyttelse af et nedgravet kabel: rør, U-profil, dækplade – eller kun markeringsbånd. Kravet afhænger af dybden.',
  'Omgivelsestemp.':
    'Temperaturen omkring kablet. Over 30 °C (fx på et varmt loft) nedsættes strømværdien med en faktor fra Tabelværdier. Tom: 30 °C.',
  'Samlet førte kredse':
    'Hvor mange belastede kredse der ligger tæt sammen med kablet (fx i samme kanal eller bundt). De varmer hinanden op, så strømværdien nedsættes med en faktor fra Tabelværdier. Tom: 1.',
  'Fast lodret tillæg': 'Et fast tillæg for op- og nedføringer i stedet for det, programmet regner ud fra højderne.',
  'Fast længde': 'Kablets længde, hvis du kender den (fx målt op). Bruges i stedet for den beregnede længde i materialelisten og spændingsfaldet.',
  Isolation:
    'Isolationsmaterialet: PVC (70 °C) eller PEX/XLPE (90 °C). PEX tåler mere varme og har derfor højere strømværdi. Automatisk: gættes ud fra kabeltypen.',
  Kanalstørrelse: 'Kabelkanalens størrelse. Programmet regner fyldningen ud fra kablernes ydre diameter og advarer, hvis kanalen bliver for fyldt.',
  'Rør (udv. Ø)': 'Rørets udvendige diameter. Tom: vælges ud fra kablets diameter.',
  Synligt: 'Sæt flueben, hvis røret sidder synligt på overfladen – så tælles rørclips med i materialelisten.',
  'Ydre diameter': 'Kablets udvendige diameter i mm (fra databladet). Bruges til fyldning af kanaler og rør. Tom: et skøn ud fra ledere og tværsnit.',

  // --- Vægge, åbninger, rum og ark --------------------------------------------
  Vægtype:
    'Ydervæg, indervæg, letvæg osv. Typen giver standardtykkelsen og udseendet i 2D og 3D og bruges af rumplanen. Badezonerne måles rundt om væggene.',
  'væg:Tykkelse': 'Væggens tykkelse i mm.',
  'væg:Højde': 'Væggens højde. Tom: projektets standard rumhøjde (fanen Projekt).',
  'Kendt tykkelse (lås)':
    'Skriv tykkelsen, hvis du kender den (fx målt i en døråbning). Så holdes den fast, og rumplanen lægger forskellene på de andre vægge. Tom: beregnes.',
  'åbning:Bredde': 'Åbningens bredde i mm.',
  'åbning:Højde': 'Åbningens højde i mm.',
  Brystning: 'Højden fra gulv til vinduets underkant. Bruges i 3D.',
  'Afstand fra vægstart': 'Hvor åbningen sidder på væggen, målt fra væggens start.',
  'Afstand til vægslut': 'Hvor åbningen sidder på væggen, målt fra væggens slutning.',
  Rumtype:
    'Hvad rummet bruges til (baderum, køkken, udendørs …). Typen styrer regeltjekket – fx badezoner i baderum og stikkontakter ved bordpladen i køkkenet. Badekar og brusebassin tegnes som deres egne rum.',
  Loftshøjde: 'Rummets loftshøjde. Tom: projektets standard rumhøjde. Bruges til 3D, kabellængder og badezonerne.',
  Gulvkote: 'Gulvets højde over stueetagens gulv (fx 2800 mm for 1. sal). Bruges til at stable etagerne i 3D.',

  // --- Grupper ----------------------------------------------------------------
  Beskyttelse:
    'Sikringens type: automatsikring (MCB), kombiafbryder (RCBO, sikring og fejlstrømsafbryder i ét) eller smeltesikring (gG). Typen bestemmer udløsningen i beregningen af kortslutning og Zs.',
  Karakteristik:
    'Automatsikringens kurve: B udløser momentant ved 3–5 × In, C ved 5–10 × In og D ved 10–20 × In. B er det normale i boliger; C og D tåler store startstrømme, men kræver lavere Zs.',
  'gruppe:Mærkestrøm':
    'Sikringens mærkestrøm In. Den skal være mindst gruppens belastning Ib og højst kablets strømværdi Iz (Ib ≤ In ≤ Iz), så kablet er beskyttet mod overbelastning.',
  Mærkestrøm: 'Komponentens mærkestrøm In – den strøm, den er beregnet til at føre hele tiden.',
  'dc:Mærkestrøm': 'Hvor meget strøm forsyningen kan levere. Regeltjekket advarer, når summen af enhederne nærmer sig den.',
  Poler: 'Antal poler på sikringen (fx 1-polet, 1+N eller 3-polet). Giver bredden i tavlen og tælles i materialelisten.',
  'RCD-type':
    'Fejlstrømsafbryderens type: AC (kun vekselstrøm), A (også pulserende jævnstrøm – det almindelige i boliger), F og B (til fx frekvensomformere og elbilladere med jævnstrømsfejl).',
  Udløsestrøm: 'Fejlstrømsafbryderens udløsestrøm IΔn – fx 30 mA (beskytter personer) eller 300 mA (brand).',
  'Fejlstrømsafbryder i tavlen':
    'Den fejlstrømsafbryder (RCD), gruppen sidder efter. Flere grupper kan dele én. Regeltjekket kontrollerer kravet om 30 mA, fx på stikkontakter og i baderum.',
  Fase: 'Den fase (L1, L2 eller L3), en enfaset gruppe sidder på. Gruppeskemaet viser belastningen pr. fase og foreslår en bedre fordeling.',
  'Kredsens art':
    'Hvad gruppen forsyner (belysning, stikkontakter, fast tilslutning, motor, varme). Bruges i regeltjekket. Automatisk: gættes ud fra symbolerne.',
  'Belastning Ib': 'Gruppens belastningsstrøm. Tom: regnes af symbolernes typiske effekt. En værdi her bruges i stedet.',
  'cos φ': 'Effektfaktoren (1 for fx varme og glødelamper, lavere for motorer). Bruges, når strømmen regnes ud fra effekten. Tom: 1.',

  // --- Projekt og forsyning -----------------------------------------------------
  Jordingssystem:
    'Forsyningens jordingssystem. TN-C-S er det almindelige i Danmark i dag; TT findes fx i ældre landinstallationer. Det bestemmer, hvordan beskyttelse ved fejl kontrolleres (Zs eller fejlstrømsafbryder).',
  'Spænding (fase-nul)': 'Spændingen mellem fase og nul (normalt 230 V). Bruges til strøm, spændingsfald og kortslutningsstrøm.',
  'U₀ (fase-nul)': 'Spændingen mellem fase og nul (normalt 230 V). Bruges til strøm, spændingsfald og kortslutningsstrøm.',
  'Ze (forsyning)':
    'Forsyningens impedans før installationen (Ω) – oplyses af netselskabet eller måles i tavlen. Bruges til at regne Zs og kortslutningsstrømmen ude i grupperne.',
  Ze: 'Forsyningens impedans før installationen (Ω) – oplyses af netselskabet eller måles i tavlen. Bruges til at regne Zs og kortslutningsstrømmen ude i grupperne.',
  'Ik ved indgang': 'Den største kortslutningsstrøm ved installationens indgang. Sikringer og afbrydere skal kunne bryde den.',
  Stikledningssikring: 'Sikringen foran installationen. Gruppeskemaet sammenligner den samlede belastning pr. fase med den.',
  'projekt:Faser': 'Antal faser i forsyningen (1 eller 3).',
  'Navnets plads': 'Rummets navn finder selv en ledig plads. Med Vælg kan du trække det et andet sted hen på tegningen; "Automatisk plads" sætter det tilbage.',
  'Standard rumhøjde': 'Loftshøjden, der bruges, når rum og vægge ikke har deres egen. Bruges til 3D og kabellængder.',
  'Spild/reserve': 'Procent, der lægges til kablernes længde for spild og reserve i materialelisten.',
  'Tillæg pr. løs ende': 'Ekstra kabel pr. ende til at forbinde i dåsen eller tavlen.',
  Gitter: 'Gitterets afstand på tegningen. Med gitter-snap (F9) lander punkterne på gitteret.',
  Symbolstørrelse: 'Hvor store symbolerne tegnes på tegningen og ved udskrift.',

  // --- Rumplan og tag -----------------------------------------------------------
  'Indervæg (udgangspunkt)':
    'Den tykkelse, rumplanen starter med for indervægge. Passer målene ikke helt, lægges forskellen på indervæggene, som så kan blive tykkere eller tyndere.',
  'Udvendig bredde': 'Husets udvendige mål. Med udvendige mål regner rumplanen ydervæggens tykkelse ud (hvis den ikke er låst) og lægger resten på indervæggene.',
  'Udvendig dybde': 'Husets udvendige mål. Med udvendige mål regner rumplanen ydervæggens tykkelse ud (hvis den ikke er låst) og lægger resten på indervæggene.',
  Kip: 'Hvilken vej kippen (rygningen) går: langs husets lange side eller vandret/lodret på tegningen.',
  Udhængsbeklædning: 'Beklædningen under udhænget. Spots og lamper under udhænget sidder i den, og pladsen over den bruges i regeltjekket.',
  Tagdækning: 'Tagets materiale. Bruges til visningen i 3D.',

  // --- Inventar ---------------------------------------------------------------
  'inventar:Type': 'Hvilken slags inventar (underskabe med bordplade, overskabe, højskabe, ø, vaskeskab …). Typen giver standardmål og hvad modulerne kan indeholde.',

  // --- Lavvolt ----------------------------------------------------------------
  Udgangsspænding: 'Forsyningens spænding (fx 24 V DC). Spændingsfaldet ud til sensorerne regnes herfra.',
  'dc:System': 'SELV (ikke jordet) eller PELV (jordet på 24 V-siden). Begge er ekstra lav spænding, der skal holdes adskilt fra 230 V.',
  Virkningsgrad: 'Hvor stor en del af den optagne effekt forsyningen leverer (fx 90 %). Resten bliver til varme i tavlen. Optaget effekt lægges til 230 V-gruppen.',
  'Fødes fra 230 V-gruppe': 'Den 230 V-gruppe, forsyningen sidder på. Forsyningens optagne effekt lægges til gruppens belastning.',
  'Sidder i tavlen': 'Den tavle, forsyningen sidder i (på DIN-skinnen). Kablernes længde regnes fra tavlen.',
  'Sikring på DC-siden': 'En evt. sikring på forsyningens udgang. Kablerne skal tåle det, sikringen eller forsyningen kan levere.',
  'lavvolt:Forsyning': 'Den lavvolt-forsyning, enheden hører til.',
  'Fører strøm fra': 'Den lavvolt-forsyning, kablet fører strøm fra. Strømmen i kablet er summen af enhederne bagved.',
  Strømforbrug: 'Hvor meget strøm enheden bruger. Lægges sammen for alle enheder på forsyningen og giver belastning og spændingsfald.',
  'Mindste spænding': 'Den laveste spænding, enheden virker ved (fra databladet). Regeltjekket advarer, hvis spændingen ved enheden bliver lavere.',
  'Tilsluttet styring': 'Den styring (fx ESP32 eller PLC), sensoren sender sit signal til.',
  'Port/indgang': 'Indgangen på styringen, sensoren sidder på (fx I1 eller GPIO4). Til dokumentation.',
  'Bus/signal': 'Vælg typen, hvis kablet er et datakabel eller en bus (fx RS-485 eller 1-Wire).',
  'lavvolt:Type': 'Hvilken slags sensor eller enhed det er. Typen giver et typisk strømforbrug, som kan rettes.',

  // --- Varekatalog --------------------------------------------------------------
  Varetype: 'Hvilken slags vare: materiel (stik, afbrydere, lamper …), tavlekomponent, kabel, smarthome, føringsvej eller andet. Typen bestemmer felterne.',
  'katalog:Art': 'Kablets art: stærkstrøm, svagstrøm, data eller antenne. Kun stærkstrømskabler regnes med i grupperne.',
  'katalog:Kategori': 'Hvor varen står i træet til venstre. "Automatisk" lægger den efter symbol, tavlekomponent eller varetype – vælg en kategori for at lægge den et bestemt sted.',
  Mærke: 'Producent eller serie, fx LK, ELKO eller Shelly. Bruges til at sortere og filtrere i Mine varer.',
  'katalog:Navn': 'Varens navn, som det står i materialelisten og i paletten under "Mine varer".',
  'Foretrukken forhandler': 'Forhandleren, varen altid skal købes hos (låst). "Billigste blandt de viste" vælger den billigste af de forhandlere, der er slået til.',
  'Pris uden forhandler (bruges, når ingen forhandler har en pris)': 'En pris, du selv har skrevet, uden at den hører til en bestemt forhandler. Bruges kun, når ingen af de viste forhandlere har en pris på varen.',
  'katalog:Symbol': 'Det symbol, varen hører til. Når du sætter varen ind, bruges dette symbol på tegningen.',
  Enhed: 'Hvad varen tælles i (stk., m, pakke …) i materialelisten.',
  'Montagehøjde (når den sættes ind)': 'Den montagehøjde, symbolet får, når varen sættes ind på tegningen.',
  'Serie (3D)': 'Hvilken serie (fx LK FUGA eller Opus 66) delene vises som i 3D.',
  Komponent: 'Hvilken tavlekomponent varen er (automatsikring, kombiafbryder, fejlstrømsafbryder …). Varen bruges til grupper med den beskyttelse.',
  'Ledere (inkl. PE)': 'Antal ledere i kablet inkl. jordleder (3 i et 3G1,5).',

  // --- Tavledesign ------------------------------------------------------------
  'Rækker (DIN-skinner)': 'Antal rækker (DIN-skinner) i tavlen.',
  'Moduler pr. række': 'Hvor mange moduler (á 17,5 mm) der er plads til på hver skinne.',
  Rækkeafstand: 'Afstanden mellem skinnerne. Mere plads gør det lettere at føre lederne og giver lidt mere luft.',
  'tavledesign:Dybde': 'Tavlens indvendige dybde. Bruges i 3D og til varmeberegningen.',
  Kapsling: 'Plast eller metal. Metal leder varmen bedre væk, så temperaturen i tavlen bliver lavere.',
  'tavledesign:Montage': 'Påvæg eller indbygget. En indbygget tavle afgiver næsten kun varme fra fronten og bliver derfor varmere.',
  'Max effekttab': 'Det største effekttab, kapslingen er beregnet til (fra producenten). Beregningen sammenligner tavlens samlede tab med det.',
  Effekttab: 'Komponentens effekttab ved mærkestrøm. Tom: værdien fra Tabelværdier.',
  Omgivelse: 'Temperaturen omkring tavlen. Tavlens temperatur er omgivelsen plus den beregnede stigning.',
  Lederføring: 'Hvordan lederne tegnes: vinkelrette bundter, i kabelkanaler, bag skinnen, buede eller lige.',
  'Nye ledere': 'Tværsnittet, nye ledere får, når du trækker en leder mellem to klemmer.',
  'Afstand bagplade–skinne': 'Hvor langt DIN-skinnen sidder fra bagpladen. I 3D kan lederne løbe bag skinnen i dette mellemrum.',
  Kanalbredde: 'Bredden af kabelkanalerne i tavlen.',
  'tavledesign:Bredde': 'Komponentens bredde i moduler (1 modul = 17,5 mm).',
  'tavledesign:Funktion': 'Hvad lederen er (fase, nul, jord, styring …). Giver farven.',
  'tavledesign:Føring': 'Hvordan netop denne leder tegnes. Tom: som resten af tavlen.',

  // --- Regeltjek ----------------------------------------------------------------
  Arbejdet: 'Ny installation eller ændring af en eksisterende. Nogle krav gælder kun nye installationer.',
  Bygning: 'Hvilken slags bygning det er. Nogle krav gælder kun boliger.',
  'Boligareal (BBR)': 'Boligens areal fra BBR – bruges til kravet om antal grupper (BEK 1082 § 56). Tom: summen af de tegnede rum.',
  Opført: 'Sæt flueben, hvis bygningen er opført efter 1. juli 2017. Nogle krav afhænger af, hvornår bygningen er opført.',

  // --- Smarthome --------------------------------------------------------------
  'Tilføj modul': 'Vælg et smarthome-modul (fx Shelly 1PM eller en Zigbee-pære), der skal sidde i eller på symbolet.',
  'Navn (i appen)': 'Navnet, modulet har i appen (Shelly, Hue …), så du kan finde det igen.',
  'Måler grupper': 'Hvilke grupper energimåleren måler på.',

  // --- Afsnit -----------------------------------------------------------------
  '§Komponenter':
    'Delene til stikkontakten eller afbryderen: indsats, tangent, ramme og underlag (dåse). De vises i 3D og kommer med i materialelisten. Mangler en del, bliver komponenten rød i 3D og får et "!" på tegningen.',
  '§Føring og fastgørelse': 'Hvordan kablet føres og holdes fast. Det giver installationsmetoden, strømværdien og antallet af clips, kanal eller rør.',
  '§Strømværdi': `Kablets strømværdi ud fra installationsmetode, tværsnit, temperatur og samlet fremføring – sammenlignet med gruppens sikring. ${IZ}`,
  '§Længde': 'Kablets længde: målt på tegningen + op og ned til symbolerne + spild. Bruges i materialelisten og spændingsfaldet.',
  '§Produkt (til materialeliste)': 'EL-nr. og navn til materialelisten for symboler uden dele under Komponenter.',
  '§Vare fra kataloget': 'Hvilken vare fra Mine varer symbolet bruger. Rettes varen, følger symbolet med; felter rettet på symbolet selv bliver, som de er.',
  '§Smarthome': 'Smarthome-moduler i eller på symbolet (Shelly, Zigbee …) og hvad de styrer. Programmet tjekker belastning, sikring og nul.',
  '§Tag': 'Saddeltaget over ydervæggene: hældning, udhæng, spærafstand og loftsopbygning. Målene er vejledende – tjek spærtegningen.',
  '§Lavvolt': 'Ekstra lav spænding (fx 24 V DC) til sensorer og styringer med egen forsyning i tavlen.',
  '§Lavvolt og signal': 'Ekstra lav spænding (fx 24 V DC) og signal-/buskabler til sensorer og styringer.',
  '§Belastning': 'Gruppens belastning Ib (af den typiske effekt) sammenlignet med sikringen.',
  '§Kabellængder': 'Hvordan kablernes længde regnes i materialelisten: spild/reserve og tillæg pr. løs ende.',
  '§Forsyning (bruges til dimensionering)': 'Data for forsyningen til huset. Ze og Ik bruges til at regne kortslutningsstrøm og udløsning ude i grupperne.',
  '§Sider uden nabo-rum': 'De sider af rumplanens rum, der ikke støder op til et andet rum. Vælg, om siden er ydervæg, indervæg eller letvæg.',
  '§Vægge mellem rum': 'Væggene mellem rummene i rumplanen. Her kan typen ændres og en kendt tykkelse låses.',
  '§El ved inventaret': 'Forslag til stikkontakter og udtag ved inventaret: over bordpladen, til hvidevarer og lys under overskabe.',
  '§Plantegning (underlag)': 'Den indlæste plantegning (PDF eller billede), du tegner ovenpå. Kalibrér målestokken med L.',
  '§Inventar': 'Skabe, bordplader og hvidevarer. El ved inventaret følger højderne, og regeltjekket tæller stikkene ved bordpladen.',

  // --- Knapper ----------------------------------------------------------------
  'knap:Forbind ledere':
    'Åbner dåsen: se hver leder, og ret, hvor den er forbundet (klemme, samleklemme eller isoleret). Programmet forbinder automatisk; det, du retter, gemmes på symbolet.',
  'knap:Foreslå el': 'Sætter stikkontakter og udtag ind ved inventaret ud fra modulerne (bordplade, hvidevarer, overskabe). Ret eller slet bagefter.',
  'knap:Foreslå ledninger':
    'Trækker lederne i tavlen ud fra projektet: forsyning, fejlstrømsafbrydere med kamskinne, nul-skinner og afgange til grupperne – og SPD, elmålere og omskiftere efter deres klemmeplan.',
  'knap:Saml til ét symbol':
    'Lægger de valgte symboler i én ramme som ét symbol. Det første bliver hovedsymbolet; de andre bliver indsatser med egne klemmer, så kabler, styring, Shelly-indgange og grupper følger med.',
  'knap:Indsats med funktion':
    'En ekstra indsats i samme ramme med sin egen funktion, fx en afbryder ved siden af en stikkontakt. Den får egne klemmer på tegningen og kan få sin egen gruppe.',
  'knap:Gør til eget symbol': 'Tager indsatsen ud af rammen og laver den til et selvstændigt symbol ved siden af, med sin egen ramme og dåse.',
  'knap:Dæmp og skjul':
    'Dæmp viser det markerede svagt på tegningen og i 3D; Skjul fjerner det helt fra visningen. Det ændrer kun, hvad du ser: materialeliste, beregninger, regeltjek og udskrift har stadig det hele med. Tryk "Vis alt igen" over tegningen (Shift+V) for at få det frem.',
  'knap:Find alle': 'Markerer alle symboler af samme slags og nedtoner resten af tegningen.',
  'knap:Verificér': 'Markér værdierne som tjekket af dig mod standarden eller databladet. Indtil da står de som "ikke verificeret".',

  // --- Etaper, budget og tilbud (v0.28) ---------------------------------------
  '§Etaper':
    'Del projektet op i omgange, fx "1: Køkken" og "2: Bad". Vælg rummene for hver etape. Materialelisten, budgettet og tilbuddet kan så vises pr. etape, og filteret kan vise én etape på tegningen.',
  Etape: 'Den etape, rummet hører til. Symbolerne i rummet følger med, og kablerne følger symbolet i den ende, der er længst fra tavlen. "Fælles" = ikke i nogen etape.',
  'symbol:Etape':
    'Automatisk: etapen for det rum, symbolet står i (tavler er altid fælles). Vælg en anden etape her, hvis symbolet skal med i en anden omgang.',
  'kabel:Etape':
    'Automatisk: kablet følger symbolet i den ende, der er længst fra tavlen (så stikledningen fra tavlen til køkkenet hører til køkkenet). Vælg en anden etape her, hvis det skal være anderledes.',
  'tilbud:Etaper': 'De etaper, tilbuddet omfatter. "Fælles" er tavlen og det, der ikke ligger i en etapes rum. Med alle valgt kommer nye etaper med af sig selv.',
  'tilbud:Avance':
    'Lægges på alle materialer i tilbuddet: stykprisen ganges med (1 + avance/100). De faste linjer får ingen avance – skriv dem med det beløb, kunden skal betale.',
  'tilbud:Materialer vises som':
    'Hvor meget kunden ser: hver linje med antal og pris, summen pr. kategori (materiel, kabler …) eller kun det samlede beløb. Beløbene er de samme.',
  'tilbud:Gyldighed': 'Antal dage, tilbuddet gælder fra datoen. Datoen "gyldigt til" står på tilbuddet.',
  'tilbud:Tilbudsnr.': 'Nummeret på tilbuddet. Nye tilbud får det næste nummer fra Mine oplysninger; du kan rette det.',
  'oplysninger:Aut.-nr.': 'Dit autorisationsnummer, hvis du har et. Står på tilbuddet under afsenderen.',
  'oplysninger:Avance': 'Avance i procent, som nye tilbud starter med. Den kan rettes i hvert tilbud.',
  'oplysninger:Gyldighed': 'Antal dage, nye tilbud gælder. Kan rettes i hvert tilbud.',
  'oplysninger:Næste tilbudsnr.': 'Nummeret, det næste tilbud får. Tælles op, hver gang du laver et tilbud.',
  // Måleskema (v0.29)
  'maaleskema:Dato': 'Dagen for slutkontrollen. Står på skemaet.',
  'maaleskema:Installationens adresse': 'Hentes fra kunden i tilbuddet, hvis der er et. Står øverst på skemaet.',
  'maaleskema:Sags- eller ordrenr.': 'Dit eget nummer på opgaven, hvis du har et.',
  'maaleskema:Installationen udført af': 'Den, der har udført arbejdet. Hentes fra Mine oplysninger, når skemaet laves.',
  'maaleskema:Slutkontrol udført af': 'Den, der har lavet eftersyn og målinger og skriver under på skemaet.',
  'maaleskema:Instrument': 'Måleinstrumentets mærke og type (gerne serienummer), så målingerne kan gentages. Kopieres fra et andet måleskema i projektet.',
  'maaleskema:Overgangsmodstand jordelektrode (RA)':
    'Målt modstand fra jordelektroden til jord. Programmet regner den største tilladte ud fra berøringsspændingen UL og den største fejlstrømsafbryder (RA × IΔn ≤ UL).',
  'maaleskema:Isolation, hele installationen':
    'Isolationsmodstand målt med 500 V mellem de spændingsførende ledere og jord. Grænsen står i tabellen "Måleskema: grænseværdier" under Tabelværdier.',
  'maaleskema:Ik ved tavlen': 'Kortslutningsstrømmen målt i tavlen. Noteres på skemaet.',
  'maaleskema:Hovedudligning': 'Gennemgang i hovedudligningen: vand-, varme- og gasrør m.m. er forbundet til hovedjordklemmen.',
  'maaleskema:Fasefølge': 'Kun ved 3-faset forsyning: fasefølgen er tjekket, fx til motorer og 3-fasede stik.',
  // Kabelvalg (v0.30)
  'kabelvalg:Gruppe': 'Gruppen, du vil prøve andre tværsnit på. Alle gruppens kabler på tegningen kommer med som stykker.',
  'kabelvalg:Driftstid':
    'Hvor meget gruppen bruges om året: timer ved fuld typisk last eller forbruget i kWh (fx fra en bimåler). Tomt = tabellens forslag efter kredsart. Gemmes på gruppen.',
  'kabelvalg:Kablerne er':
    '"Ikke trukket endnu": kun merprisen for det større kabel tæller. "Trukket – skal skiftes": hele prisen for det nye kabel plus andre udgifter, regnet én gang.',
  'kabelvalg:Elpris pr. kWh': 'Din pris pr. kWh inkl. afgifter og moms. Står i tabellen "Kabelvalg" under Tabelværdier og gælder alle projekter.',
  'kabelvalg:Regnes over': 'Antal år, besparelsen lægges sammen over i "Over … år". Står i tabellen "Kabelvalg" og gælder alle projekter.',
  'kabelvalg:Andre udgifter': 'Udgifter ud over kablet, når et trukket kabel skal skiftes ud – fx fuger, maling eller leje af værktøj (inkl. moms).',
  // Gruppefortegnelse (v0.29)
  'tavle:Vare fra kataloget': 'Varen fra Mine varer (kategorierne under Tavle). Så bruges dens navn, EL-nr., pris og klemmeplan. Uden vare bruges en typisk klemmeplan for komponenten. Nederst i listen står programmets færdige varer (fra datablade) – vælger du en af dem, lægges den også i Mine varer.',
  'tavle:Måler grupperne': 'De grupper, måleren skal måle. Én gruppe: måleren sættes efter gruppens automatsikring. Flere: foran deres sikringer. Regeltjekket tjekker, at netop disse grupper går gennem måleren.',
  'tavle:Omskifteren skifter': 'Hele tavlen: omskifteren sidder lige efter hovedafbryderen. Kun valgte grupper: kun de grupper, der skal kunne køre på den anden forsyning (fx fryser, varmepumpe og internet).',
  'SPD-type': 'Type 1 tåler lynstrøm og bruges fx ved luftledning eller lynafleder. Type 2 er den almindelige i en boligtavle, og type 1+2 er begge dele. Typen giver de mindste tværsnit i regeltjekket.',
  Beskytter: '3+1: tre faser og nul mod jord (3-faset tavle). 1+1: fase og nul mod jord (1-faset tavle).',
  'Meldekontakt (11-12-14)': 'En hjælpekontakt, der skifter, når beskyttelsen er brugt op – den kan fx kobles til en Shelly-indgang. Giver klemmerne 11, 12 og 14 i tavlen.',
  'Faser (elmåler)': '1-faset måler til én fase og nul, 3-faset til tre faser og nul. Den skal passe til de grupper, den måler.',
  'Største strøm (Imax)': 'Den største strøm, måleren tåler – den står på måleren (fx 5(45) A). Regeltjekket sammenligner med sikringen på de grupper, den måler.',
  'Udgang til aflæsning': 'S0 giver impulser (fx 1000 pr. kWh) til en Shelly eller en anden tæller. Modbus kan læses af en styring. Udgangen giver ekstra klemmer i tavlen.',
  'Poler (omskifter)': 'Antal poler, omskifteren skifter: 2-polet = fase og nul, 4-polet = tre faser og nul. Nullen skal også skiftes, så de to forsyninger ikke hænger sammen.',
  'Poler (tavlekomponent)': 'Antal poler. Bruges til den typiske klemmeplan, når du ikke har tastet klemmerne fra databladet.',
  'Mærkestrøm (In)': 'Den strøm, komponenten er lavet til (fra databladet). En omskifter skal mindst kunne tage sikringen foran det, den skifter. Bruges også i varmeberegningen.',
  'Forsyning II': 'Navnet på den anden forsyning, fx Generator eller Batteri. Står ved lederne ind i toppen af tavlen og i regeltjekket.',
  'Effekttab ved mærkestrøm': 'Effekttabet ved mærkestrøm fra databladet (W). Bruges i tavlens varmeberegning; tom = værdien fra Tabelværdier.',
  'katalog:Komponent': 'Hvad varen er i tavlen: et værn til grupperne (automatsikring, kombiafbryder, fejlstrømsafbryder, sikring) eller en anden tavlekomponent (SPD, elmåler, omskifter, klemrække …).',
  'tavle:Papir': 'A4 eller A3 på langs. Er en skinne længere end papiret, deles strimlen ved en grænse mellem to komponenter.',
  'tavle:Strimlens højde': 'Højden på strimlen i mm. Mål pladsen over komponenterne i din tavle. Under 9 mm vises kun navnet.',
  'tavle:Tavle': 'Tavledesignet, strimlerne laves ud fra.',
  'tavle:Gruppens farve som streg': 'En tynd streg i gruppens farve øverst i hver celle – samme farver som på tegningen.',
  // Brugervejledning (v0.29)
  'dokumentation:Indledning': 'Står øverst i vejledningen, fx hvornår installationen er lavet, og hvad der er nyt.',
  'dokumentation:Tavlen sidder': 'Hvor tavlen sidder. Tomt = rummet, tavlesymbolet står i på tegningen.',
  'dokumentation:Hovedafbryder': 'Hvor hovedafbryderen sidder. Tomt = fra tavledesignet, når der er en hovedafbryder i det.',
  'dokumentation:Elmåler': 'Hvor elmåleren sidder. Tomt = rummet, hvor symbolet "Elmåler" står.',
  'dokumentation:Kontakt ved fejl': 'Hvem beboerne skal kontakte ved fejl. Tomt = navn og telefon fra Mine oplysninger.',
  'oplysninger:Betingelser': 'Standardbetingelser nederst i nye tilbud, én pr. linje. Kan rettes i hvert tilbud.',
  'oplysninger:Indledning': 'Tekst øverst i nye tilbud. Kan rettes i hvert tilbud.',

  // --- Byg stikkontakt/afbryder (v0.33) ---------------------------------------------
  'bygger:Fag':
    'Et fag er én dåse i rammen. Indsatserne i et fag sidder under hinanden (fx 1 modul afbryder over 1½ modul stikkontakt = 2½ modul). Med flere fag bliver de lige store, og ledig plads lukkes med blindafdækning. ↑/↓ flytter en indsats – også over i nabofaget.',
  'bygger:Montage':
    'Hvad komponenten sidder i: indmuringsdåse (ny væg/mur), forfradåse (monteres forfra i en eksisterende væg), hulmursdåse (gips/hulmur) eller panelunderlag (uden på væggen/panelet). Dåsens navn følger fagenes antal og størrelse.',
  'bygger:Teknikramme':
    'Teknikrammen sidder mellem dåsen og indsatserne. Sæt hak, hvis din serie og dåse skal bruge den – så kommer der én pr. fag med i materialelisten.',
  'værktøj:Stik/afbryder (byg sammen)':
    'Klik på væggen, hvor komponenten skal sidde, og byg den: komponenter fag for fag, montage og serie. Programmet finder delene (indsatser, tangenter, ramme, dåse, teknikramme) – fra Mine varer, når de findes der. Den sidste kombination huskes: Enter sætter den ind igen, og Shift+klik springer dialogen over.',

  // --- Automatiske priser fra byggemarkeder (v0.34) ------------------------------------
  'Hent priser automatisk':
    'Når programmet starter, og der er gået det valgte antal dage siden sidste kontrol af en vare, henter det priserne i baggrunden fra de butikker, der er slået til. Du kan arbejde videre imens; en besked i menulinjen viser, hvor langt det er, og åbner oversigten bagefter. "Opdater nu" henter alle varer med det samme.',
  'Pause mellem sider':
    'Hvor længe programmet venter mellem to sider hos samme butik (mindst 2 sekunder). Butikkerne hentes samtidig, men hver for sig kun én side ad gangen. Beder butikken om en længere pause i robots.txt, bruges den.',
  'Varelinks indeholder':
    'Tom: programmet gætter, hvilke links på søgesiden der er varer (fx /p/ eller et varenummer i adressen). Finder "Test" ingen eller forkerte varelinks, så skriv en tekst, som butikkens varelinks altid indeholder – fx /p/ eller /produkt/.',

  // --- Værktøjslinjen -----------------------------------------------------------
  'værktøj:Indvendige mål': 'Tegn rummets inderside; væggene lægges udenom, når figuren lukkes. Så passer målene med det, du måler op indvendigt.',
  'værktøj:Hus':
    'Alt til at tegne selve huset under én knap. Vælg måden øverst: indvendige mål (rumplan), rum i fri hånd, vægge, over en plantegning eller rum ved klik. Tasterne P, U, W og L går direkte til en måde.',
};

/** Forklaringen til et felt (eller afsnit/knap) på et sted. */
export function helpFor(key: string, place?: HelpPlace | null): string | undefined {
  return (place && FIELD_HELP[`${place}:${key}`]) || FIELD_HELP[key];
}

/** Alle forklaringer til søgningen: navn, sted og tekst. */
export function allFieldHelp(): { key: string; label: string; place?: string; text: string }[] {
  return Object.entries(FIELD_HELP).map(([key, text]) => {
    const m = /^([^:§]+):(.*)$/.exec(key);
    if (key.startsWith('§')) return { key, label: key.slice(1), place: 'Afsnit', text };
    if (m && m[1] === 'knap') return { key, label: m[2], place: 'Knap', text };
    if (m && m[1] === 'værktøj') return { key, label: m[2], place: 'Værktøj', text };
    if (m) return { key, label: m[2], place: PLACE_LABEL[m[1] as HelpPlace] ?? m[1], text };
    return { key, label: key, text };
  });
}
