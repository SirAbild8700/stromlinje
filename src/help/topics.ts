/**
 * Hjælpens emner og tastaturgenveje som data (v0.25), så hjælpevinduet og søgningen (Ctrl+K) bruger samme tekst.
 */

export interface HelpTopic {
  id: string;
  title: string;
  text: string;
  /** Ekstra søgeord. */
  keywords?: string;
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'begynd',
    title: 'Kom i gang med et nyt projekt',
    keywords: 'begynde start tom tegning startkort seneste projekter åbn nyt projekt',
    text:
      'Er tegningen tom, spørger et kort midt på siden, hvordan du vil begynde: tast rummenes mål, tegn over en plantegning, eller tegn frit. Det er de samme måder som under Hus. I et nyt projekt står dine seneste projekter også på kortet. Kortet forsvinder, når du går i gang, og kan lukkes med ×.',
  },
  {
    id: 'faner',
    title: 'Faner og panel',
    keywords: 'navigation tegning tavle kontrol indkøb egenskaber panel bredde skjul F4 søg ctrl+k',
    text:
      'Fanerne øverst følger arbejdsgangen: Tegning, Tavle (gruppeskema, tavledesign og strømveje), Kontrol (regeltjek) og Indkøb (materialeliste og varer). Tallene ved fanerne viser fejl og advarsler i regeltjekket og linjer uden pris. Egenskaber for et symbol er delt i faner – Generelt, Komponenter, Ledere, Smarthome og Vare – og en prik betyder fejl eller advarsel. Træk i panelets venstre kant for at gøre det bredere (dobbeltklik: standardbredde), og skjul det med › eller F4, så tegningen får hele bredden. Søg efter alt med Ctrl+K eller feltet "Søg" øverst, og hold musen over et ? for at få en kort forklaring.',
  },
  {
    id: 'plantegning',
    title: 'Plantegning',
    keywords: 'underlag pdf billede målestok kalibrér vægge',
    text:
      'Vælg Hus → "Over en plantegning" (L) og indlæs plantegningen (PDF eller billede). Klik på to punkter med et kendt mål og tast det rigtige mål, så passer målestokken. Tegn derefter væggene ovenpå med Hus → "Vægge" (W).',
  },
  {
    id: 'rumplan',
    title: 'Rumplan',
    keywords: 'indvendige mål vægtykkelse udvendige mål indervæg ydervæg',
    text:
      'Har du målt rummene op indvendigt, så brug Hus → "Indvendige mål" (P): skriv hvert rums mål (fx 4,1 x 2,3) og hvilken side af det forrige rum, det ligger på. Programmet tegner væggene og retter tykkelserne, så de indvendige mål passer. Udvendige mål og kendte vægtykkelser kan skrives i fanen Rumplan. En side uden nabo-rum kan gøres til fx indervæg (i rummets dialog, i tabellen "Sider uden nabo-rum" eller ved at klikke på væggen).',
  },
  {
    id: 'fri-rum',
    title: 'Rum i fri hånd',
    keywords: 'hjørner vægge udenom indvendige mål hus skævt rum tilbygning',
    text:
      'Vælg Hus → "Rum i fri hånd", og klik eller tast de indvendige hjørner (fx 3,6m og 2,4m<30). Væggene lægges udenom med den valgte vægtype, og ligger rummet op ad rumplanen, følger det med, når planen rettes. Under Hus → "Vægge" kan du også vælge "Indvendige mål" i stedet for "Mål til midte".',
  },
  {
    id: 'hus',
    title: 'Tegn huset (Hus)',
    keywords: 'hus væg rum rumplan kalibrér plantegning indvendige mål værktøj',
    text:
      'Knappen Hus samler alt til at tegne selve huset. Vælg måden øverst: "Indvendige mål" (rumplan – bedst til et helt hus), "Rum i fri hånd" (skæve rum og tilbygninger), "Vægge" (én ad gangen), "Over en plantegning" (indlæs og kalibrér en PDF eller et billede) og "Rum ved klik" (navn og type). Tasterne P, U, W og L går direkte til en måde.',
  },
  { id: 'doere', title: 'Døre og vinduer', keywords: 'dør vindue', text: 'Sæt døre og vinduer i med D og N.' },
  {
    id: 'rum',
    title: 'Rum og rumtype',
    keywords: 'baderum køkken rumtype navn dobbeltklik',
    text:
      'Dobbeltklik i et rum med Vælg (eller brug Hus → "Rum ved klik") for at oprette rummet eller give det et nyt navn. Vælg rumtypen (fx baderum) under Egenskaber – den bruges i regeltjekket. Badekar og brusebassin tegnes med "Hjørner (uden vægge)".',
  },
  { id: 'grupper', title: 'Grupper', keywords: 'gruppe aktiv sikring', text: 'Opret grupperne under fanen Grupper, og gør den gruppe aktiv, du arbejder på.' },
  {
    id: 'symboler',
    title: 'Symboler',
    keywords: 'palette palet placér senest brugt kort navn fold',
    text:
      'Placér symboler fra paletten til venstre. Vægsymboler sætter sig selv på væggen. Øverst står "Senest brugt" med de sidste seks symboler og varer, du har sat, og derefter dine egne varer. Hold musen over et symbol for at se hele navnet, og klik på en overskrift for at folde den sammen – det huskes.',
  },
  {
    id: 'kabler',
    title: 'Kabler',
    keywords: 'kabel føring fastgørelse tværsnit længde',
    text: 'Tegn kabler med K fra symbol til symbol. Vælg kabel og føringsvej i Egenskaber. Tværsnit, fastgørelse, afstande og fast længde ligger under "Flere felter".',
  },
  {
    id: 'flere-felter',
    title: 'Flere felter i Egenskaber',
    keywords: 'skjulte felter kapslingsklasse ip antal rotation spejlet noter typisk effekt mærkestrøm selv tværsnit fastgørelse længde',
    text:
      'De felter, du bruger mest, står først i Egenskaber for symboler og kabler. Resten ligger under "Flere felter". Er noget udfyldt derinde, står det på linjen, fx "IP44 · Noter". Programmet husker, om du har foldet dem ud.',
  },
  {
    id: '3d',
    title: '3D',
    keywords: 'tre d højde',
    text: 'Se det hele i 3D med knapperne 2D / 2D | 3D / 3D øverst til højre. Træk i symboler og kabler i 3D for at ændre højder.',
  },
  {
    id: 'tag',
    title: 'Tag',
    keywords: 'saddeltag gitterspær udhæng underflange skråspær loft',
    text:
      'Fil → "Opret saddeltag" lægger et saddeltag med gitterspær over ydervæggene. Ret hældning, udhæng og spærafstand under Egenskaber (intet valgt). Sæt dåser på spærene ved at vælge "Underflange" eller "Skråspær" i værktøjslinjen. Alt, du placerer under udhænget, sidder i beklædningen med den rigtige højde.',
  },
  {
    id: 'komponenter',
    title: 'Komponenter',
    keywords: 'indsats tangent ramme underlag standardsæt fælles ramme saml ét symbol kombination fuga',
    text:
      'Stikkontakter og afbrydere får automatisk et standardsæt af dele (indsats, tangent, ramme og underlag), som vises i 3D. Ret delene under Egenskaber → Komponenter – fx panelunderlag i stedet for indmuringsdåse – og gem dem som dit standardsæt. Flere funktioner i én ramme er altid ét symbol: brug "+ Indsats med funktion" (fx en afbryder eller trykknap i samme ramme som en stikkontakt), eller vælg flere symboler på tegningen og tryk "Saml til ét symbol". Hver indsats får egne klemmer, kan styre sine egne lamper og kan få sin egen gruppe; "Gør til eget symbol" deler den ud igen. Modulerne sidder under hinanden som efter dansk standard (kan ændres). Mangler en del, bliver komponenten rød i 3D og får et rødt "!" i 2D.',
  },
  {
    id: 'bygger',
    title: 'Byg stikkontakt/afbryder',
    keywords: 'stik afbryder kombination fag modul 2½ indmuringsdåse forfradåse hulmursdåse panelunderlag teknikramme ramme blindafdækning byg sammen',
    text:
      'Knappen "Stik/afbryder" (B) bygger en komponent sammen med dig: klik på væggen, hvor den skal sidde, og vælg komponenterne fag for fag – fx en 1 modul afbryder over en 1½ modul stikkontakt i ét fag (2½ modul), eller flere fag ved siden af eller under hinanden. Vælg derefter montagen (indmuringsdåse, forfradåse, hulmursdåse eller panelunderlag, med eller uden teknikramme) og serien. Programmet finder selv delene: indsatser, tangenter, blindafdækning, ramme, dåse og teknikramme – og tager EL-nr. fra Mine varer, når de findes der. Mangler en del, kan du skrive EL-nr. direkte i dialogen; det huskes til næste gang. Resultatet er ét symbol, hvor hver ekstra afbryder eller stikkontakt har egne klemmer. Den sidste kombination huskes: Enter sætter den ind igen, Shift+klik sætter den ind uden dialog, og de seneste kombinationer kan vælges øverst i dialogen.',
  },
  {
    id: 'smarthome',
    title: 'Smarthome',
    keywords: 'shelly zigbee hue ikea modul',
    text: 'Vælg en afbryder, et lampeudtag, en dåse eller tavlen, og tilføj et Shelly-/Zigbee-modul under Egenskaber → Smarthome. Forbind kanaler og indgange ved at klikke på tegningen.',
  },
  {
    id: 'lavvolt',
    title: 'Lavvolt',
    keywords: '24 v dc sensor styring forsyning liyy',
    text:
      'Lavvolt (fx 24 V DC): opret forsyningen under Grupper → Lavvolt-forsyninger, placér sensorer og styringer fra gruppen "Lavvolt og styring", og tegn 24 V-kablerne (fx LiYY) fra tavlen ud til sensorerne. Programmet regner belastning og spænding ved hver sensor.',
  },
  {
    id: 'grossister',
    title: 'Forhandlere og priser',
    keywords: 'lm solar dahl lemvigh grossist byggemarked forhandler pris link ean moms skjul vis sammenlign',
    text:
      'Knapperne LM / Solar / Dahl (og dine egne forhandlere) i materialelisten åbner varen i din browser (gemt link, EL-nr., EAN eller betegnelse). Med 🔗 kan du sætte adressen og teksten fra en vareside ind, så går knappen direkte til varen. Priser kan skrives i listen eller importeres under Indkøb → Varer → Alle priser; materialelisten viser beløb og total ekskl. og inkl. moms. Under Varer → "Forhandlere …" kan du oprette egne forhandlere (fx et byggemarked) med navn, kort navn, søgeadresse og farve – de bruges præcis som grossisterne. Knapperne "Vis forhandlere" slår en forhandler fra: den vises ikke og bruges ikke som billigste, men priserne gemmes. Varer → Sammenlign viser, hvad projektets materialeliste koster hos hver forhandler, og hvad du sparer ved at købe det billigste hvert sted.',
  },
  {
    id: 'byggemarkeder',
    title: 'Automatiske priser fra byggemarkeder',
    keywords: 'byggemarked bauhaus silvan stark harald nyborg lavprisel webshop automatisk pris hent opdater 14 dage ean varelink forslag robots',
    text:
      'Under Indkøb → Varer → "Forhandlere …" findes kortet "Automatiske priser fra byggemarkeder". Tilføj Bauhaus, Silvan, STARK, Harald Nyborg og Lavprisel.dk med én knap, og slå "Hent automatisk ved start" til. Programmet besøger butikkernes offentlige hjemmesider og finder varerne fra Mine varer: på EAN-nummeret (sikkert) eller på navnet (så får du et forslag, du skal godkende). Priserne gemmes ekskl. moms med dagens dato – en vare med EL-nr. i prisbogen, ellers på varen. Hver vare kontrolleres igen, når der er gået 14 dage (kan ændres). Sæt og metervarer springes over. Efter hentningen viser oversigten nye og ændrede priser, forslag og varer, der ikke blev fundet – her kan du sætte varelinket ind, så hentes prisen fra den side fremover. Brug "Test" ved hver butik for at se, om søgeadressen virker. Det virker kun i programmet på Windows, og grossisterne hentes ikke automatisk.',
  },
  {
    id: 'fejl',
    title: 'Hvis programmet fejler',
    keywords: 'fejl nedbrud crash crasher hvidt vindue fejllog fejlrapport gendan fortryd',
    text:
      'Går noget galt, vises en besked i den del af vinduet, der fejlede. Tryk "Fortryd sidste ændring" – så er du tilbage, som det var lige før fejlen – eller "Prøv igen". "Gem projektet" gemmer med det samme. Fejlen skrives i Fejllog.txt i mappen Mine data (Hjælp → "Vis fejlloggen") med tidspunkt, side, værktøj og de seneste handlinger, men ingen tekster fra projektet. Send gerne filen og skriv, hvad du lige havde gjort. Stopper vinduet helt, starter det igen af sig selv, og du får tilbudt at gendanne det, du ikke havde gemt.',
  },
  {
    id: 'faerdige-varer',
    title: 'Færdige varer fra datablade',
    keywords: 'færdig vare datablad spd overspænding iprd schneider omskifter 1-0-2 ot63 ot80 abb klemmeplan',
    text:
      'Programmet kender nogle tavlekomponenter fra datablade med mål, data og klemmeplan: overspændingsbeskyttelsen Schneider Acti9 iPRD 40r 3P+N og omskifterne ABB OT63/OT80 (3- og 4-polet). Læg dem i Mine varer under Indkøb → Varer → "+ Ny vare" → "Færdige varer", eller vælg dem direkte i "Vare fra kataloget" ved en tavlekomponent. Ved hver vare står, hvad programmet har antaget – tjek det på din komponent og ret varen, hvis noget er anderledes. Send gerne flere datablade, så kan der laves flere færdige varer.',
  },
  {
    id: 'tavledesign',
    title: 'Tavledesign',
    keywords: 'tavle din skinne ledninger varme effekttab kabelkanal',
    text:
      'Tavle → Tavledesign: opret tavlen ud fra projektet, træk komponenterne rundt på skinnerne, og tryk "Foreslå ledninger". Vælg lederføring (bundter, kabelkanaler, bag skinnen, buede eller lige), og træk i knækpunkterne. Pladsen og et vejledende varmetab vises til højre. Med 3D ser du tavlen i dybden – gør komponenterne gennemsigtige for at se lederne bag DIN-skinnen.',
  },
  {
    id: 'tavlekomponenter',
    title: 'SPD, elmåler, omskifter og klemmeplaner',
    keywords: 'spd overspænding overspændingsbeskyttelse bimåler elmåler kwh s0 modbus omskifter 1-0-2 generator nødstrøm klemmer klemmeplan datablad',
    text:
      'Tavle → Gruppeskema → "Overspænding, målere og omskiftere": opret en SPD, en bimåler (vælg de grupper, den måler) eller en omskifter 1-0-2 til en generator (hele tavlen eller valgte grupper). De sættes i tavledesignet, og "Foreslå ledninger" forbinder dem: SPD\'en med korte ledere fra hovedafbryderen og til jordskinnen, måleren foran grupperne og omskifteren mellem hovedafbryderen og tavlen med forsyning II ind fra toppen. Hver komponent har en klemmeplan – en typisk plan, eller den du taster fra databladet på varen under Indkøb → Varer → Mine varer (kategorierne under Tavle). Hold musen over en klemme i tavledesignet for at se, hvad den er til. Regeltjekket (Tavle og klemmer) finder ledere på forkerte klemmer, SPD uden jord eller med for lange ledere, en måler, der vender forkert, og en omskifter, der kan forbinde nettet og generatoren.',
  },
  {
    id: 'samtidighed',
    title: 'Samtidighed',
    keywords: 'effekt typisk maks fase fasefordeling belastning stikledning',
    text:
      'Skriv maks. effekt og evt. typisk effekt på apparaterne. Gruppens belastning regnes af den typiske effekt, og tavlesiden viser belastningen pr. fase mod stikledningen – med forslag til en bedre fasefordeling.',
  },
  {
    id: 'fastgoerelse',
    title: 'Fastgørelse og føringsveje',
    keywords: 'clips kanal rør bakke ophæng',
    text:
      'Vælg føringsvej og fastgørelse på kablet. Antal clips, meter kanal (med hjørner, T-stykker, endestykker og skruer), rør med rørclips og kabelbakke med ophæng står ved kablet og kommer med i materialelisten.',
  },
  {
    id: 'inventar',
    title: 'Inventar',
    keywords: 'køkken skabe bordplade hvidevarer foreslå el',
    text:
      'Inventar (I): vælg fx "Underskabe med bordplade", og klik ved rækkens start og slut langs væggen – eller ét modul ad gangen. Ret modulerne (skuffer, opvasker, vask, kogeplade, ovn …) under Egenskaber, og tryk "Foreslå el". Stikkontakter over bordpladen følger bordhøjden, og regeltjekket tæller stikkene ved bordpladen.',
  },
  {
    id: 'ledere',
    title: 'Ledere og strøm',
    keywords: 'forbind ledere simulering strømveje kortslutning jordfejl',
    text:
      'Programmet forbinder lederne automatisk. Vælg et symbol, og tryk "Forbind ledere…" under Egenskaber → Ledere for at se ind i dåsen og rette forbindelserne. Under Tavle → Strømveje ses skemaet; tryk "Sæt strøm på" (eller "Strøm" nederst på tegningen), og klik på afbryderne for at se lamperne lyse. Kortslutninger, jordfejl og løse eller forkerte ledere vises med det samme.',
  },
  {
    id: 'find',
    title: 'Find ting på tegningen',
    keywords: 'filter vis nedton find alle',
    text:
      'Tryk "⌖ Vis" ud for en linje i materialelisten – så markeres kablerne/symbolerne, der zoomes ind, og resten nedtones. Med "Filter" nederst kan du vise kun bestemte kabeltyper, symboler, grupper eller materialelinjer (resten nedtonet eller skjult, også i 3D og ved udskrift, hvis du vil). "Find alle" i Egenskaber markerer alle af samme slags. Med Ctrl+K kan du søge efter rum, grupper og symboler med betegnelse.',
  },
  {
    id: 'daemp',
    title: 'Dæmp og skjul noget på tegningen',
    keywords: 'dæmp dæmpe skjul skjule svag svagt gennemsigtig nedton usynlig vis igen markerede fylder forstyrrer lag shift+d shift+s shift+v',
    text:
      'Markér det, der fylder (symboler, kabler, vægge, rum, inventar, tekster eller mål), og tryk "Dæmp" (Shift+D) eller "Skjul" (Shift+S) øverst i Egenskaber. Det dæmpede vises svagt og kan stadig markeres – tryk "Vis normalt" for at få netop det frem igen. Det skjulte kan ikke markeres og kommer derfor ikke med, når du vælger alt eller sletter. Så længe noget er dæmpet eller skjult, står det i en linje over tegningen: "Vis alt igen" (Shift+V) viser det hele, og "Vis det skjulte svagt" gør, at du kan vælge noget af det ud. Skjules en væg, skjules dens døre og vinduer også. Det gælder både 2D og 3D og kun visningen: materialeliste, beregninger, regeltjek og udskrift har stadig alt med. Vil du have udskriften som på tegningen, sætter du flueben ved "Dæmp og skjul som på tegningen" i udskriftsvinduet. Når projektet åbnes igen, vises alt.',
  },
  {
    id: 'varer',
    title: 'Varer',
    keywords: 'katalog mine varer standardsæt el-nr kategori mærke felter sortér ret flere ny vare',
    text:
      'Dine faste varer (afbrydere, stik, sikringer, kabler …) med EL-nr., priser og data ligger under Indkøb → Varer → Mine varer, og alle priser under Varer → Alle priser. Mine varer er en tabel: vælg en kategori i træet til venstre (fx Materiel › Stikkontakter), klik på en overskrift for at sortere, vælg kolonner under "Kolonner …", og skriv priserne direkte i forhandlernes kolonner. Sæt flueben for at rette flere på én gang (kategori, mærke, forhandler, felt) eller træk dem over på en kategori. Kategorier oprettes med "+ Kategori" og rettes med ⚙ – her kan du også lave egne felter (fx farve, lysfarve, IP-klasse), som bliver kolonner, der kan sorteres og filtreres. "+ Ny vare" laver en tom vare i kategorien, en vare ud fra symboler på tegningen eller ud fra prisbogen. Det, du retter i materialelisten (navn, EL-nr., pris …), gemmes som vare og gælder alle projekter – vælg "Rettelser kun i dette projekt" under ⋯ for at rette en linje kun her. En vare kan være standard for sit symbol; er den et sæt af dele, er den symbolets standardsæt ("Gem som standardsæt" under Komponenter).',
  },
  {
    id: 'mine-data',
    title: 'Mine data',
    keywords: 'backup eksport import flet mappe dokumenter gamle projekter kopi',
    text:
      'Fil → Mine data: prisbog, katalog (med standardsæt), tabelværdier, smarthome-produkter og dine oplysninger til tilbud ligger i én mappe (standard Dokumenter\\Strømlinje). Den første ændring hver dag gemmer en backup (30 dage), som kan gendannes. "Eksportér alt" gemmer alt i én fil; "Indlæs og flet" lægger en fil sammen med dine data – det nyeste vinder. Første gang et projekt fra en ældre udgave gemmes, lægges en kopi af den gamle fil i Backup\\Projekter (knappen "Gamle projekter").',
  },
  {
    id: 'etaper',
    title: 'Etaper',
    keywords: 'omgang etape køkken bad opdeling fælles',
    text: 'Del projektet op i omgange under Egenskaber for projektet → Etaper (fx "1: Køkken", "2: Bad") og vælg rummene. Symbolerne i rummene følger med, og et kabel følger symbolet i den ende, der er længst fra tavlen. Tavlen og resten er "Fælles". Ret etapen for et rum, symbol eller kabel i Egenskaber. Materialelisten, budgettet og filteret kan vise én etape.',
  },
  {
    id: 'tilbud',
    title: 'Budget og tilbud',
    keywords: 'budget tilbud pris avance kunde arbejdsløn moms afsender mine oplysninger',
    text: 'Indkøb → Budget og tilbud viser materialernes indkøbspris pr. etape (ekskl. og inkl. moms). "Lav tilbud" laver et tilbud med kunde, valgte etaper, én avance i procent på materialerne og faste linjer (fx arbejdsløn og kørsel). Vælg om kunden ser hver linje, sum pr. kategori eller kun beløbet, og udskriv som PDF. Afsender, standardavance og tekster udfyldes under Fil → Mine data → Mine oplysninger.',
  },
  {
    id: 'tekst',
    title: 'Tekst på tegningen',
    keywords: 'navne betegnelse lampe steder gruppenumre rumnavne skjul vis fylder rod label shift+t væglængder kabelbetegnelser',
    text:
      'Knappen "Tekst" i statuslinjen (Shift+T) skjuler al tekst på tegningen, så der er plads til at tegne, og viser den samme tekst igen ved næste tryk. Med ▴ ved siden af vælger du, hvilke tekster der vises: navne på symboler, gruppenumre, rumnavne, skabe og områder i bad, egne tekster, kabelbetegnelser og væglængder. Er et navn skjult, vises det, når musen holdes over symbolet. Udskriften viser altid navne og numre.',
  },
  {
    id: 'maerker',
    title: 'Fejl og advarsler på tegningen',
    keywords: 'mærke mærker udråbstegn rød prik orange problemer liste regeltjek fejl advarsel skjul',
    text:
      'Det, regeltjekket finder, vises på tegningen: et rødt mærke (!) er en fejl og et orange en advarsel ved netop det symbol, kabel eller rum. En lille prik betyder, at fejlen gælder hele gruppen. Hold musen over mærket for at læse fejlen, eller klik på det. Nederst til venstre står listen "Problemer på dette ark"; klik på en linje for at finde stedet, og fold listen sammen med ▾. Knappen "Fejl" i statuslinjen slår mærker og liste til og fra. De kommer aldrig med på udskriften.',
  },
  {
    id: 'rumnavne',
    title: 'Rumnavnenes plads',
    keywords: 'navn rum flyt træk tekst areal ledig plads dækker lampe automatisk',
    text:
      'Rummets navn og areal finder selv en ledig plads, så det ikke står oven i symboler, kabler, skabe og døre. Med Vælg (V) kan du trække navnet et andet sted hen – så bliver det der. "Automatisk plads" i rummets egenskaber sætter det tilbage. Pladsen er den samme på udskriften.',
  },
  {
    id: 'tema',
    title: 'Lyst eller mørkt',
    keywords: 'tema mørk sort nat dark mode hvid tegning baggrund farver windows',
    text:
      'Vis → Tema: lyst, mørkt eller som Windows. I det mørke tema er tegningen og tavlen også mørke, og en indlæst plantegning vendes, så stregerne er lyse. Vil du tegne på hvidt papir, så slå "Hold tegningen hvid i mørkt tema" til. Udskrifter og PDF er altid hvide, og valget huskes på computeren.',
  },
  {
    id: 'stoerrelse',
    title: 'Tekst og knapper større eller mindre',
    keywords: 'størrelse zoom kompakt normal stor skrift bogstaver læse syn bærbar skærm',
    text:
      'Vis → Størrelse har tre trin: kompakt (mere på skærmen), normal og stor (hele vinduet 20 % større, fx til en bærbar ved tavlen). Valget huskes på computeren og ændrer ikke tegningen eller udskrifterne.',
  },
  {
    id: 'gem',
    title: 'Gem og fortryd',
    keywords: 'gem fortryd gentag ikke gemt ctrl+s ctrl+z ctrl+y knapper',
    text:
      'Fortryd, Gentag og Gem ligger øverst i menulinjen på alle sider. Ved projektets navn står der "ikke gemt", når der er ændringer, og ellers hvornår det sidst blev gemt. Fortryd gælder hele projektet – også ændringer lavet på en anden side – og beskeden nederst fortæller, hvad der blev fortrudt. Priser, varer og tabelværdier ligger på computeren og er ikke med i Fortryd.',
  },
  { id: 'udskrift', title: 'Udskrift', keywords: 'pdf print', text: 'Ctrl+P udskriver den side, du står på, eller gemmer den som PDF: tegningen, gruppeskemaet, materialelisten, regeltjekket osv. Tegningen kan udskrives fra alle sider med Fil → "Udskriv tegningen".' },
  {
    id: 'tavle',
    title: 'Gruppeskema og materialeliste',
    keywords: 'gruppeskema beregning dimensionering tabelværdier',
    text: 'Under Tavle → Gruppeskema ser du grupperne med beregninger, under Indkøb → Materialeliste hvad der skal købes. Tjek tabelværdierne under Fil → Tabelværdier.',
  },
  {
    id: 'kabelvalg',
    title: 'Kabelvalg',
    keywords: 'tværsnit kabelstørrelse spændingsfald tab spildstrøm tilbagebetaling elpris driftstimer kwh betaler sig 1,5 2,5',
    text:
      'Tavle → Kabelvalg (eller "Kabelvalg…" ved en gruppe i gruppeskemaet): prøv et andet tværsnit på hele gruppen eller på de enkelte kabelstykker og se spændingsfaldet, tabet i kablerne (spildt strøm), hvad det koster om året, og hvornår det større kabel er tjent hjem. "Klar kravene billigst" finder det billigste, der klarer spændingsfaldet, og at sikringen beskytter kablet (In ≤ Iz). "Det, der betaler sig" lægger derudover større kabel, hvor det tjener sig hjem over perioden. Vælg om kablerne er nye (kun merprisen tæller) eller skal skiftes ud (hele prisen og andre udgifter). Driftstiden sættes pr. gruppe i timer eller kWh om året; elpris og periode står i tabellen "Kabelvalg". Intet ændres, før du trykker "Brug på tegningen" – og det kan fortrydes med Ctrl+Z.',
  },
  {
    id: 'fortegnelse',
    title: 'Gruppefortegnelse og strimler',
    keywords: 'gruppefortegnelse tavlelåge strimler din-skinne mærkning moduler 17,5 mm',
    text: 'Tavle → Gruppefortegnelse laver en liste til tavlelågen (A4) og strimler til DIN-skinnerne i virkelig størrelse (17,5 mm pr. modul). Teksten pr. gruppe er det, programmet kan se på tegningen (rum og antal stik og lamper) – skriv din egen, hvis du vil. Strimlerne følger tavledesignet; uden design placeres komponenterne automatisk. Udskriv strimlerne i 100 % og klip dem ud.',
  },
  {
    id: 'maaleskema',
    title: 'Måleskema (eftersyn og afprøvning)',
    keywords: 'måleskema verifikation slutkontrol afprøvning eftersyn isolation gennemgang kortslutningsstrøm rcd udløsetid polaritet',
    text: 'Kontrol → Måleskema er slutkontrollen med eftersyn og målinger – ét skema pr. etape. Programmet udfylder grupperne, værn og tværsnit og de krævede værdier. Tast de målte værdier, så markeres de OK, advarsel eller fejl, og programmet foreslår "Ikke aktuelt", hvor tegningen viser, at noget ikke findes. Udskriv udfyldt, eller tomt til papir. Grænserne står i tabellen "Måleskema: grænseværdier" (ikke verificeret).',
  },
  {
    id: 'dokumentation',
    title: 'Brugervejledning og PDF-mappe',
    keywords: 'dokumentation brugervejledning beboere pdf mappe forside indholdsfortegnelse aflevering',
    text: 'Kontrol → Dokumentation laver en brugervejledning til huset ud fra tegningen: grupper og hvad de forsyner, fejlstrømsafbrydere (afprøvning og hvad man gør, når de slår fra), smarthome og lavvolt, og hvor tavlen sidder. Skriv kun det, programmet ikke kan vide. "Lav PDF-mappe" samler de valgte dele (vejledning, tegninger, gruppeskema, fortegnelse, måleskemaer, regeltjek …) i én PDF med forside, indholdsfortegnelse og sidetal.',
  },
  {
    id: 'kontrol',
    title: 'Kontrol',
    keywords: 'regeltjek tjekliste bek 1082 60364 baderum badekar bruser',
    text:
      'Under Kontrol ser du, om installationen overholder BEK 1082 og DS/HD 60364, og du kan gå tjeklisten igennem. Fejl og advarsler står øverst; resten er foldet sammen til én linje pr. område. De samme fejl vises på tegningen – se "Fejl og advarsler på tegningen". Tegn badekar/brusebassin som rum (eller placér symbolet Bruser) for at få tjekket baderummet.',
  },
  {
    id: 'nyt',
    title: 'Hvad er nyt',
    keywords: 'opdatering version nyheder ændringer',
    text: 'Efter en opdatering står der kort i statuslinjen nederst, at programmet er opdateret – klik for at se nyhederne. De kan altid findes under Hjælp → Hvad er nyt.',
  },
];

export const KEYS: [string, string][] = [
  ['Ctrl+K', 'Søg efter kommandoer, symboler, varer, rum, grupper og hjælp'],
  ['V', 'Vælg og flyt'],
  ['H / mellemrum + træk / midterste musetast', 'Panorér'],
  ['Musehjul', 'Zoom'],
  ['W', 'Hus → Vægge – klik punkter, skriv længde + Enter'],
  ['D / N', 'Dør / vindue'],
  ['U', 'Hus → Rum (klik i rummet, eller rum i fri hånd)'],
  ['P', 'Hus → Indvendige mål (rumplan) – klik ved siden af et rum for at tilføje det næste'],
  ['S', 'Symbol (vælg i paletten)'],
  ['B', 'Stik/afbryder – klik på væggen og byg komponenten (Enter = samme som sidst, Shift+klik = uden dialog)'],
  ['I', 'Inventar – klik start og slut langs væggen (række) eller ét klik pr. modul'],
  ['K', 'Kabel – klik fra symbol til symbol'],
  ['T', 'Tekst'],
  ['Shift+T', 'Vis/skjul tekst på tegningen (navne, gruppenumre, rumnavne …)'],
  ['Shift+D / Shift+S', 'Dæmp / skjul det markerede på tegningen'],
  ['Shift+V', 'Vis alt på arket igen'],
  ['M', 'Mål'],
  ['L', 'Hus → Over en plantegning (indlæs og kalibrér)'],
  ['Esc', 'Afbryd / tilbage til Vælg – i et vindue eller en menu: luk'],
  ['Enter / dobbeltklik / højreklik', 'Afslut væg, kabel eller rum'],
  ['Vægge, kabler, rum, mål', 'Låst til vandret/lodret (nord-syd/øst-vest) fra start'],
  ['Shift (mens du tegner)', 'Vinkel i trin af 15° (fx 30°, 45°, 60°)'],
  ['Tast 3,6m<30 + Enter', 'Præcis længde og vinkel (0° = øst, 90° = nord). Kun vinkel: <30. Kun længde: 3,6m'],
  ['F8 / F9 / F3', 'Fri vinkel ↔ vandret/lodret / gitter-snap / objekt-snap'],
  ['F4', 'Skjul/vis panelet til højre (egenskaber m.m.)'],
  ['R / Shift+R', 'Drej valgte 90° / −90°'],
  ['Piletaster (Shift)', 'Flyt valgte et gitterspring (10×)'],
  ['Delete', 'Slet valgte'],
  ['Ctrl+Z / Ctrl+Y', 'Fortryd / gentag (virker på alle sider)'],
  ['Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D', 'Kopiér / klip / sæt ind / dupliker'],
  ['Ctrl+A', 'Vælg alt'],
  ['Ctrl+S / Ctrl+Shift+S', 'Gem / gem som (også mens du skriver i et felt)'],
  ['Ctrl+O / Ctrl+N', 'Åbn / nyt projekt'],
  ['Ctrl+P', 'Udskriv / gem den side, du står på, som PDF'],
  ['Home / Z', 'Zoom til alt / zoom til valgte'],
  ['3D: venstre træk / højre træk / hjul', 'Drej / panorér / zoom'],
  ['3D: træk i symbol', 'Flyt langs væggen og op/ned (Alt: kun højde)'],
  ['3D: træk i kabel', 'Ændr føringshøjden'],
];
