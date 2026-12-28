# Ændringer

## 0.40.0 – dæmp eller skjul det, du har markeret

- **Dæmp og Skjul i Egenskaber:** markér det, der fylder på tegningen, og tryk **Dæmp** (Shift+D) eller **Skjul** (Shift+S) øverst i Egenskaber. Det virker på symboler, kabler, vægge, døre, vinduer, rum, inventar, tekster og mål, og du kan markere flere på én gang. Begge dele ligger også i Vis-menuen.
- **Dæmpet** vises svagt og kan stadig markeres. Tryk **Vis normalt** for at få netop det frem igen.
- **Skjult** ses slet ikke og kan ikke markeres. "Vælg alt" tager det heller ikke med, så du ikke kommer til at slette noget, du ikke kan se. Skjuler du en væg, følger dens døre og vinduer med.
- **En linje over tegningen** viser, hvor meget der er dæmpet eller skjult. **Vis alt igen** (Shift+V) får det hele frem, og **Vis det skjulte svagt** gør, at du kan vælge noget af det ud.
- Søger du efter noget skjult, eller trykker du "Vis" i materialelisten eller regeltjekket, kommer det frem af sig selv.
- **Det gælder også i 3D,** så du fx kan skjule en væg og se ind i rummet.
- **Kun visningen ændres:** materialeliste, beregninger og regeltjek regner stadig det hele med. Udskriften har også alt med, medmindre du sætter flueben ved "Dæmp og skjul som på tegningen" i udskriftsvinduet – så står der nederst på siden, hvad der mangler. Når du åbner projektet igen, vises alt.
- Rettet: et kabel, der var nedtonet af filteret, fik ikke markeringens farve i 3D.

## 0.39.0 – mørkt tema

- **Vis → Tema** har tre valg: **lyst** (som hidtil), **mørkt** og **som Windows**, der følger den farve, du har valgt i Windows. Valget huskes på computeren. Programmet er lyst, indtil du vælger noget andet.
- **Tegningen følger med:** vægge, rum, symboler, kabler, tavlen, strømvejsskemaet og baggrunden i 3D har fået mørke farver. Er en gruppes farve for mørk til at kunne ses, vises den lysere på tegningen – gruppens farve ændres ikke. Sorte og brune ledere i tavlen har fået en lys kant.
- **En indlæst plantegning vendes,** så stregerne er lyse, og papiret er mørkt.
- Vil du hellere tegne på hvidt papir, så slå **"Hold tegningen hvid i mørkt tema"** til i Vis-menuen. Så er kun menuer og paneler mørke.
- **Udskrifter og PDF er altid hvide** med de samme farver som før. Det gælder også billedet fra "Gem billede" i 3D.
- Den grå hjælpetekst er gjort lidt mørkere i det lyse tema, og hjælpen nederst i 3D har fået en baggrund, så den kan læses oven på lyse vægge.

## 0.38.0 – Senest brugt, færre felter ad gangen og hjælp til at komme i gang

- **"Senest brugt" øverst i paletten:** de sidste seks symboler og varer, du har sat på tegningen, står klar øverst, og de bliver på deres plads, så du kan finde dem igen. "Mine varer" ligger lige nedenunder.
- **Symbolerne vises som felter med korte navne,** tre i hver række, så der er langt flere på skærmen ad gangen. Hold musen over for at se hele navnet. Du kan folde kategorierne sammen, og det huskes. Søgningen finder både det korte og det lange navn.
- **Egenskaber starter med det, du bruger mest.** Resten ligger under **"Flere felter"**:
  - **Symbol:** symbol, gruppe, etape, betegnelse, montagehøjde og effekt står fremme. Antal, kapslingsklasse, typisk effekt, rotation, mærkestrøm og noter er foldet sammen.
  - **Kabel:** gruppe, etape, kabel og føringsvej står fremme sammen med længden, og hvad kablet tåler i forhold til sikringen. Tværsnit, fastgørelse, afstande, fast længde og noter er foldet sammen.
  - Er noget udfyldt i de foldede felter, står det på linjen, fx "IP44 · Noter". Programmet husker, om du har foldet dem ud. Fanerne er de samme som før.
- **En tom tegning spørger, hvordan du vil begynde:** tast rummenes mål, tegn over en plantegning, eller tegn frit – de samme måder som under Hus. I et nyt projekt står dine seneste projekter der også. Kortet forsvinder, når du går i gang.
- **Tomme sider hjælper dig videre** med én sætning og én knap, fx "Gå til tegningen", i stedet for tomme tabeller. Hjælpeteksterne på siderne og i værktøjslinjen er kortet ned – hele forklaringen ligger bag **?**.
- **Ens udseende overalt:** samme farver, tekststørrelser, faner og knapper på alle sider. Den vigtigste knap på siden er blå, og en knap, der er slået til, er lyseblå.

## 0.37.0 – fejl på tegningen, rumnavne der flytter sig, større tekst

- **Fejl og advarsler vises på tegningen.** Et rødt **!** er en fejl, og et orange er en advarsel ved netop det symbol, kabel eller rum. En lille prik betyder, at fejlen gælder hele gruppen (fx spændingsfald).
  - Nederst til venstre står **"Problemer på dette ark"**. Klik på en linje for at finde stedet, eller klik på et mærke for at se, hvad der er galt. Listen kan foldes sammen med ▾, og det huskes.
  - Knappen **"Fejl"** i statuslinjen slår mærker og liste til og fra. De kommer aldrig med på udskriften.
  - Det røde mærke for manglende dele i en komponent er nu en del af de samme mærker.
- **Regeltjekket starter med fejlene.** Fejl og advarsler står øverst, og alt det, der er i orden, er foldet sammen til én linje pr. område. "Bygning og installation" er flyttet ned under resultatet.
- **Færre ens beskeder:** mangler et symbol flere ledere, får du én besked i stedet for en pr. klemme. Ens beskeder om flere symboler samles til én med antal ("3 steder").
- **Rumnavne finder selv en ledig plads,** så de ikke står oven i lamper, kabler, skabe og døre. Er der trangt, udelades rumtypen. Med Vælg kan du **trække navnet** et andet sted hen; "Automatisk plads" i rummets egenskaber sætter det tilbage. Pladsen er den samme på udskriften.
- **Navne, gruppenumre og kabelbetegnelser har fået en tynd lys kant,** så en streg bagved ikke gør dem svære at læse – også på udskriften. Teksterne i badets områder bliver ikke længere klippet af væggen.
- **Større tekst og knapper:** ingen tekst i programmet er under 12 punkter, og knapper er mindst 24 høje. Ja, Nej og "Ikke aktuelt" i måleskemaet er gjort ekstra store.
- **Vis → Størrelse** har tre trin: **kompakt** (mere på skærmen), **normal** og **stor** (hele vinduet 20 % større – fx til en bærbar ved tavlen). Tegningens og udskrifternes mål ændres ikke.
- **Kabelvalg:** er gruppens last ukendt, står der nu "–" i stedet for 0 kr., og siden fortæller, hvor du skriver effekten.
- Småting: lange navne i strømvejsskemaet forkortes i stedet for at blive skåret over, "30 dage" i tilbuddet står ikke længere oven i tallet, og svage grå tal er blevet tydeligere.

## 0.36.0 – tekst til/fra, Gem og Fortryd øverst, bredere materialeliste

- **Tekst på tegningen til/fra:** ny knap **"Tekst"** i statuslinjen (eller **Shift+T**). Ét tryk skjuler al tekst, så der er plads til at tegne – næste tryk viser præcis den samme tekst igen.
  - Med **▴** ved siden af vælger du, hvilke tekster der vises: navne på symboler, gruppenumre, rumnavne og areal, skabe/tag/områder i bad, egne tekster, kabelbetegnelser og væglængder. Valget huskes.
  - Er et navn skjult, kan du stadig se det ved at holde musen over symbolet.
  - Udskrift og PDF viser altid navne og numre, uanset hvad du har valgt på skærmen. 3D har sin egen knap til navne som før.
- **Fortryd, Gentag og Gem er nu knapper øverst** på alle sider. Ved projektets navn står der "ikke gemt" eller fx "gemt 10.42".
  - Fortryd og Gentag (Ctrl+Z/Ctrl+Y) virker nu på alle sider med projektets data, og en besked fortæller, hvad der blev fortrudt – fx "Fortrudt: symboler og kabler på Stueetage". Varer, priser og tabelværdier ligger på computeren og er ikke med i Fortryd.
  - Korte beskeder (fx "Gemt: …") vises nu nederst til venstre på alle sider. Før kunne de kun ses på tegningen.
- **Rettet: Ctrl+S, mens du skrev i et felt, gemte ikke.** Nu gemmes projektet, og det, du lige har skrevet, kommer med. Ctrl+O, Ctrl+N, Ctrl+K og Ctrl+P virker også fra et felt.
- **Rettet: taster gik igennem et åbent vindue.** Var vinduet Forbindelser åbent, kunne Delete slette symbolet på tegningen bagved. Nu når ingen taster tegningen, når et vindue eller en menu er åben, og **Esc lukker altid det øverste vindue** eller menuen.
- **Menuerne kan bruges med piletaster og Enter.** Klip, Slet, Drej osv. er slået fra i menuen, når du ikke står på tegningen.
- **Ctrl+P udskriver den side, du står på** – gruppeskemaet, materialelisten, regeltjekket, måleskemaet osv. Før åbnede den altid tegningens udskrift. Tegningen kan udskrives fra alle sider med Fil → "Udskriv tegningen…".
- **Materialelisten bruger hele bredden:** betegnelsen har fået mere plads, antal og enhed står samlet, og intet bliver skåret af. Stjernen (gem i kataloget/åbn varen) er flyttet ind under **⋯**, hvor også "Find" og "Slet linjen" ligger. På smalle skærme står grundlaget under navnet.
- **Gruppeskemaet starter med grupperne** og deres fejl og advarsler. Forsyning, belastning, fejlstrømsafbrydere og resten ligger nedenunder. Advarslen om tabelværdier er blevet til én linje med et link.

## 0.35.2 – rettelse: fejl ved sletning på et ark med tag

- **Fejlen fra din fejllog er fundet og rettet.** Når man slettede noget på et ark med tag – fx en udendørs lampe – fejlede tegningen bagefter ("Der skete en fejl i tegningen"). Fejlen opstod kun på ark med tag; uden tag var der ingen problemer.
- **Årsagen:** når noget slettes, regnes taget igen midt i sletningen (så dåser på spær og lamper i udhænget passer). Programmet gemte den beregning til senere, men den pegede ind i en midlertidig kopi af projektet, som ikke længere var gyldig, når sletningen var færdig. Næste gang tegningen skulle vise spærene, gik det galt.
- **Rettelsen:** beregninger, der laves midt i en ændring, gemmes ikke længere til senere – det gælder taget og også de andre beregninger, programmet husker (grupper, forbindelser, badezoner, rumplanen). Der er nye tests, som sletter alt i et hus med tag, lamper på facaden og spots i udhænget.

## 0.35.1 – rettelse: nedbrud ved sletning

- **Sletning af symboler og dele er gjort mere robust.** Når et symbol slettes, ryddes alle henvisninger til det væk: afbrydere "styrer" ikke længere en slettet lampe, Shelly-moduler mister lasten/indgangen, og en 24 V-forsyning glemmer en slettet tavle. Det samme gælder, når en indsats med egne klemmer fjernes under Komponenter (× ved delen).
- **Halvt tegnet kabel:** trykkede man Delete, mens man var ved at tegne et kabel fra et symbol, blev symbolet slettet, men kablet blev gjort færdigt med en ende i det slettede symbol. Nu stoppes kablet. Projekter med sådanne løse kabelender bliver repareret, når de åbnes.
- **Forbindelsesvinduet regner kun, når det er åbent.** Før blev hele strømsimuleringen regnet efter hver ændring – også en sletning – selv når vinduet var lukket. Gik den galt, kunne hele programmet stoppe. Det er rettet, og programmet er samtidig lidt hurtigere.
- **Fejlskærm i stedet for et tomt vindue:** går noget galt, vises nu en besked med **"Fortryd sidste ændring"**, **"Prøv igen"** og **"Gem projektet"** i den del af vinduet, der fejlede – resten af programmet virker videre. Før kunne vinduet blive helt hvidt og ikke lukkes.
- **Fejllog:** fejl skrives i filen **Fejllog.txt** i mappen Mine data (Dokumenter\Strømlinje) med tidspunkt, side, værktøj og de seneste handlinger – ingen tekster fra dine projekter. Hjælp → "Vis fejlloggen" viser filen. Sker der en fejl igen, så send gerne filen (eller tryk "Kopiér fejlbeskeden") og skriv, hvad du lige havde gjort.
- **Stopper vinduet helt** (fx ved for lidt hukommelse), skrives det i fejlloggen, og vinduet starter igen af sig selv. Du får så tilbudt at gendanne det, du ikke havde gemt. Gendannelseskopien gemmes nu hvert 15. sekund (før 30).

## 0.35.0 – færdige varer fra databladene (SPD og omskifter)

- **Færdige varer:** programmet kender nu de tavlekomponenter, du har sendt datablade på – med mål, data og klemmeplan, så du ikke selv skal taste dem:
  - **Overspændingsbeskyttelse Schneider Acti9 iPRD 40r 3P+N** (type 2, EL-nr. 3368162001): 4 moduler, N–L1–L2–L3 foroven, jord og meldekontakt (11-12-14) forneden. Bemærkningen på varen har de vigtigste data (In, Imax, Uc, Up og forsikring).
  - **Omskifter 1-0-2 ABB OT63/OT80, 3- og 4-polet** (F3C/F4C): 6 eller 8 moduler. Forsyning I foroven til venstre, forsyning II foroven til højre og udgangen forneden under begge halvdele.
- **Sådan bruges de:** Indkøb → Varer → "+ Ny vare" → **"Færdige varer"** lægger varen i Mine varer med ét klik. Du kan også vælge en færdig vare direkte i rullelisten "Vare fra kataloget" ved en tavlekomponent eller i tavledesignets "Fra Mine varer …" – så lægges den samtidig i Mine varer. Bagefter er det en almindelig vare, du kan rette (fx pris eller EL-nr.).
- **Tjek på din komponent:** ved hver færdig vare står det, programmet har antaget. For omskifteren: mærkestrømmen er taget fra typebetegnelsen (målskitsen har ingen strømdata), udgangene under I og II skal forbindes med broer (programmet regner dem som forbundet), og på den 4-polede er nullen lagt på den ekstra pol yderst i hver side. En 3-polet omskifter afbryder ikke nullen – på en 3-faset forsyning giver regeltjekket derfor en fejl, så vælg den 4-polede der.
- Klemmeplanens tjek accepterer nu samme navn to gange forneden, når udgangene er broet sammen.

## 0.34.0 – automatiske priser fra byggemarkeder

- **Priser hentes selv:** programmet kan nu hente priserne på dine varer i Mine varer fra byggemarkedernes offentlige hjemmesider – Bauhaus, Silvan, STARK, Harald Nyborg og Lavprisel.dk – så priserne holder sig opdaterede.
  - Opsætningen ligger under Indkøb → Varer → "Forhandlere …" i kortet **"Automatiske priser fra byggemarkeder"**. Én knap tilføjer de fem butikker, og hver butik kan slås til og fra.
  - **Hver 14. dag ved start:** med "Hent automatisk ved start" slået til, kontrolleres varerne i baggrunden, når der er gået 14 dage (kan ændres). Du kan arbejde videre imens; en besked i menulinjen viser, hvor langt det er, og kan stoppe hentningen. **"Opdater nu"** henter alle varer med det samme.
  - **Varen findes på EAN-nummeret,** og prisen gemmes kun, når EAN'en passer. Har varen ingen EAN – eller viser butikken den ikke – søges der på navnet, og så får du et **forslag**, som du godkender eller afviser.
  - **Priserne gemmes ekskl. moms** (butikkens pris ÷ 1,25) med dagens dato. Butikkens pris inkl. moms står i oversigten. En vare med EL-nr. får prisen i prisbogen, ellers gemmes den på varen.
  - **Varelinket huskes:** når en vare er fundet, går programmet direkte til den side næste gang.
  - **Oversigt efter hver hentning:** nye og ændrede priser (store ændringer markeres, så du kan tjekke pakningsstørrelsen), forslag, varer der ikke blev fundet, og fejl. **Kunne en vare ikke findes, kan du sætte varelinket ind** direkte i oversigten – så hentes prisen med det samme og fremover fra den side.
  - **"Test"** ved hver butik prøver en søgning (fx på et EAN-nummer) og viser, hvad programmet kan finde. Søgeadresserne er et bedste bud og kan rettes i forhandlertabellen; findes varelinkene ikke, kan du skrive en tekst, som butikkens varelinks indeholder.
  - Sæt (prisen er summen af delene) og metervarer kontrolleres ikke.
- **Hensynsfuldt:** programmet henter kun offentlige sider, én side ad gangen pr. butik med en pause imellem (mindst 2 sekunder), følger butikkens robots.txt og præsenterer sig ærligt. Afviser en butik hentningen, prøves den først igen efter nogle dage. Grossisterne (LM, Solar og Dahl) hentes stadig ikke automatisk.
- Det virker kun i programmet på Windows (ikke i en almindelig browser).

## 0.33.0 – byg stikkontakt/afbryder sammen

- **Ny knap "Stik/afbryder"** i værktøjslinjen (tast **B**): klik på væggen, hvor komponenten skal sidde, så åbner et vindue, hvor du bygger den – i stedet for at skulle finde den rigtige kombination i paletten.
  - **Komponenter fag for fag:** vælg fx en 1 modul afbryder og en 1½ modul stikkontakt i samme fag (2½ modul), eller læg flere fag ved siden af eller under hinanden. Afbrydere, korrespondance, kryds, krone, trykknap, lysdæmper, stikkontakter (med/uden jord, med USB), data- og antennestik samt blindafdækning. Afbrydere kan vælges som 1 eller 1½ modul. ↑/↓ flytter en indsats – også over i nabofaget.
  - **Montage:** indmuringsdåse, forfradåse, hulmursdåse eller panelunderlag – med eller uden teknikramme – og serien (LK FUGA, Opus 66, ELKO Plus, Exxact eller generisk).
  - **Delene findes automatisk:** indsatser, tangenter, blindafdækning til ledig plads, ramme, dåse/underlag og teknikramme. Forsiden vises med det samme, og listen viser hver del med EL-nr., når det findes i Mine varer (dine standardsæt og sæt i samme serie, eller varer koblet til delen i materialelisten).
  - **Mangler en del et EL-nr.,** kan du skrive det direkte i vinduet. Det gemmes i Mine varer og bruges automatisk næste gang – i alle projekter.
  - **Ét symbol:** komponenten bliver ét symbol på tegningen, hvor hver ekstra afbryder eller stikkontakt har egne klemmer (som "Saml til ét symbol"). To eller tre stikkontakter med jord bliver en dobbelt/tredobbelt stikkontakt.
  - **Husker den sidste:** næste gang starter vinduet med samme kombination, så Enter sætter den ind igen. **Shift+klik** sætter den ind uden vinduet, og de seneste kombinationer kan vælges øverst i vinduet.
- **Forfradåse og teknikramme** kan nu også vælges under Egenskaber → Komponenter på alle stikkontakter og afbrydere.

## 0.32.0 – SPD, elmåler og omskifter i tavlen med rigtige klemmer

- **Nye tavlekomponenter** under Tavle → Gruppeskema → "Overspænding, målere og omskiftere" (og i tavledesignets palet):
  - **Overspændingsbeskyttelse (SPD)** type 1, 1+2 eller 2, til 3+1 eller 1+1, evt. med meldekontakt (11-12-14).
  - **Elmåler (bimåler) på DIN-skinne**, fx til varmepumpe eller elbillader: 1- eller 3-faset, største strøm (Imax), S0- eller Modbus-udgang, og hvilke grupper den måler.
  - **Omskifter 1-0-2** mellem nettet og en generator eller et batteri: 2- eller 4-polet, mærkestrøm, navn på forsyning II og om den skifter hele tavlen eller kun valgte grupper.
  - De kommer med i tavledesignet (også i 3D), i varmeberegningen og i materialelisten.
- **Klemmeplaner:** hver komponent i tavlen har nu sine rigtige klemmer – fx 1/3/5/N foroven og 2/4/6/N forneden, måleren med ind foroven og ud forneden, omskifteren med forsyning I og II foroven og den fælles udgang forneden. Klemmerne står på komponenterne i tavledesignet; hold musen over en klemme for at se, hvad den er til. Under Egenskaber ses klemmerne med farve efter lederen, og en leder på en forkert klemme bliver rød.
- **Klemmer fra databladet:** på en vare i Mine varer (kategorierne under Tavle) kan du taste klemmerne præcis, som de står på komponenten: nummer, leder, rolle, hvilke klemmer der hænger sammen igennem, og største tværsnit. Start fra den typiske plan og ret til. Komponenter i tavlen med den vare bruger så den klemmeplan.
- **Tilføj fra Mine varer** i tavledesignet: vælg en tavlevare (fx en klemrække eller en måler) under "Fra Mine varer …".
- **Nye kategorier** under Tavle i Mine varer: Overspænding, Elmålere og Omskiftere og hovedafbrydere. De lægges også ind i et katalog fra en ældre udgave.
- **"Foreslå ledninger"** forbinder nu også de nye komponenter efter klemmeplanen: SPD'en med korte, buede ledere fra hovedafbryderen og til jordskinnen (med de tværsnit tabellen kræver), måleren efter gruppens automatsikring (én gruppe) eller foran grupperne (flere), og omskifteren mellem hovedafbryderen og tavlen eller de valgte grupper med forsyning II ind fra toppen. Kamskinnen fødes nu med hver fase til en automatsikring på den fase.
- **Regeltjek af tavlen** (nyt område "Tavle og klemmer"):
  - **Ledere på de rigtige klemmer:** fx en nul på en faseklemme, jord på en målerklemme eller en leder, der er grovere end klemmen tager.
  - **SPD:** forbundet til jord og til faserne/nullen, tilslutningslederne under ca. 0,5 m tilsammen (målt i tavledesignet), mindste tværsnit til jord og faser, og om den sidder efter en fejlstrømsafbryder.
  - **Elmåler:** vender den rigtigt (forsyningen ind på indgangen), kan strømmen gå uden om den, passer faserne og Imax til grupperne, og går netop de valgte grupper gennem den.
  - **Omskifter:** skifter den også nullen, kan nettet og forsyning II komme i forbindelse med hinanden (også via en leder uden om omskifteren), og passer mærkestrømmen.
  - "Vis i tavlen" ved et fund åbner tavledesignet og markerer komponenten eller lederen.
  - Grænserne står i den nye tabel "Tavle: SPD, målere og omskiftere" under Tabelværdier (ikke verificeret).
- **Tjeklisten** har nye punkter for SPD'ens data og for omskifteren (0-stilling, fejlbeskyttelse ved drift på generator og mærkning).

## 0.31.0 – varer: kategorier, egne forhandlere og sammenligning

- **Mine varer er nu en tabel** (Indkøb → Varer → Mine varer):
  - **Kategorier i et træ til venstre:** Materiel (Stikkontakter, Afbrydere, Belysning, Dåser …), Tavle (Automatsikringer, Kombiafbrydere, Fejlstrømsafbrydere …), Kabler, Smarthome, Føringsveje og Andet. Varerne lægges selv i den rigtige kategori ud fra symbolet eller tavlekomponenten, og du kan flytte dem.
  - **Egne kategorier:** opret med "+ Kategori" (eller "+ Under …" for en underkategori), og ret navn, placering og regler med ⚙. Sletter du en underkategori, flyttes varerne op i hovedkategorien; sletter du en hovedkategori, lægges varerne automatisk igen.
  - **Sortér** ved at klikke på en overskrift: navn, kategori, mærke, EL-nr., pris, prisen hos hver forhandler eller dine egne felter. Tomme felter står altid sidst.
  - **Vælg kolonner** under "Kolonner …" – fx forhandlerne, varetype, symbol eller enhed. Valget huskes.
  - **Skriv priserne direkte** i forhandlernes kolonner. Den billigste er markeret.
  - **Søg og filtrér** på navn, EL-nr. (med eller uden mellemrum), mærke og felter, og vis kun ét mærke eller fx kun hvide.
  - **Ret flere på én gang:** sæt flueben og vælg kategori, mærke, foretrukken forhandler, serie eller et felt for dem alle, marker dem som favorit, eller slet dem. Du kan også trække varerne over på en kategori.
- **Mærke** (producent eller serie) på hver vare, med forslag ud fra de mærker, du allerede har brugt.
- **Egne felter pr. kategori**, fx Farve (valg på liste), Lysfarve i K og Lysstrøm i lm (tal) eller IP-klasse. Felterne fra hovedkategorien gælder også underkategorierne. De vises i redigeringen og som kolonner, der kan sorteres og filtreres.
- **Nemmere at oprette varer** med "+ Ny vare":
  - **Tom vare** i den valgte kategori – varetype, symbol og tavlekomponent sættes ud fra kategorien.
  - **Fra symbol på tegningen:** symboler i projektet, der ikke er koblet til en vare endnu, samlet pr. slags. Et klik laver varen med symbolets data og kobler symbolerne til den.
  - **Fra prisbogen:** søg på EL-nr. eller betegnelse og lav en vare med navn, EL-nr., EAN og links.
  - **Kopiér** en vare (fx samme stikkontakt i en anden farve).
- **Egne forhandlere** under Varer → "Forhandlere …": fx et byggemarked eller en webshop med navn, kort navn, søgeadresse og farve. De er helt ligestillet med Lemvigh-Müller, Solar og Brdr. Dahl: priser, import af prisfiler, billigste pris, knapper i materialelisten og opdeling af bestillingen. Rækkefølgen kan ændres, og egne forhandlere kan slettes (med deres priser).
- **Vis forhandlere:** knapperne øverst på Varer og over materialelistens total slår en forhandler til og fra. En skjult forhandler vises ikke og bruges ikke som "billigste", men priserne bliver gemt. Er en linje låst til en skjult forhandler, bruges den stadig.
- **Priser hos flere forhandlere på varer uden EL-nr.:** fx en spot fra et byggemarked kan have en pris hos hver forhandler, og den billigste bruges i materialelisten. Den gamle pris uden forhandler kan stadig bruges.
- **Sammenlign** (ny fane under Varer): hvad projektets materialeliste koster, hvis alt købes hos én forhandler, og hvad det koster at købe det billigste hvert sted – for hele projektet eller én etape. Linje for linje ses, hvor forskellen er størst, og hvor mange linjer hver forhandler mangler en pris på.
- Kategorier og forhandlere gemmes i Mine data og flettes med, når du indlæser en eksport fra en anden computer.

## 0.30.0 – kabelvalg: større kabel for spændingsfaldet og den spildte strøm

- **Kabelvalg** (ny underfane under Tavle, og knappen "Kabelvalg…" ved hver gruppe i gruppeskemaet): prøv et andet tværsnit – fx 2,5 mm² i stedet for 1,5 mm² – på hele gruppen eller kun på enkelte kabelstykker, og se hvad det giver, før du ændrer noget.
  - **Pr. kabelstykke:** hvert kabel på tegningen mellem tavle, dåser og udtag står for sig med længde, den strøm der løber i det, og om det ligger på vejen til det fjerneste symbol (kun de stykker tæller i spændingsfaldet). Vælg et nyt tværsnit pr. stykke, eller tryk "Hele gruppen ét trin op".
  - **Før og efter:** spændingsfaldet mod kravet, gruppeskemaets kontrol, tabet i kablerne i watt, spildt strøm i kWh og kroner om året, udgiften til kablerne, hvornår det er tjent hjem, og hvad du har sparet over hele perioden.
  - **Klar kravene billigst** finder det billigste, der klarer spændingsfaldet – og som sørger for, at sikringen beskytter kablet (In ≤ Iz). Fx er det tit billigere at lægge større kabel på det korte stykke ud til den store last end på hele stikledningen. Mangler en pris, prøves den størrelse ikke (og siden siger hvilke); mangler de vigtigste priser, regnes der i mindst kobber.
  - **Det, der betaler sig** klarer først kravene og lægger derefter større kabel på de stykker, hvor den sparede strøm betaler kablet hjem over perioden. Lange stykker med stor strøm betaler sig; korte grene med lille strøm gør ikke.
  - **Nyt eller udskiftning:** vælg om kablerne ikke er trukket endnu (kun merprisen for det større kabel tæller) eller skal skiftes ud (hele prisen for det nye kabel plus "andre udgifter").
  - **Driftstid pr. gruppe:** timer om året ved fuld typisk last eller gruppens forbrug i kWh om året. Uden tal bruges et forslag efter kredsart (belysning, stikkontakter, varme …).
  - **Priser pr. meter** er de samme som i materialelisten. De kan tastes direkte på siden og gemmes i prisbogen (kabler med EL-nr.) eller under Mine varer.
  - **Brug på tegningen** sætter de nye tværsnit på kablerne i ét trin. Materialeliste, gruppeskema og regeltjek følger med, og Ctrl+Z (eller knappen Fortryd) fortryder.
  - Driftstimer, elpris, periode og moms står i den nye tabel **"Kabelvalg: driftstid og elpris"** under Tabelværdier, så du kan rette dem til dit eget forbrug og din elpris.

## 0.29.1 – badezoner bag en brusevæg

- **Badezonerne siver ikke længere gennem en brusevæg.** Hvor brusevæggen mødte bagvæggen (eller stod med en lille spalte op til den), kunne zonen smutte igennem lige langs bagvæggens flade og lave en tynd stribe på den tørre side. I 3D så det ud som en våd væg i hele højden bag brusevæggen. Væggene regnes nu tætte i samlingerne, så området bag brusevæggen er tørt – zonen går kun rundt om væggens frie ende, som snoren ville.
- **Område 2 ved et brusebassin, der står helt op ad en væg,** går nu rundt om væggens ende, som det skal. Før stoppede det ved væggen.
- Zonerne slutter nu ved vægfladen i stedet for at gå et par centimeter ind i væggen.

## 0.29.0 – måleskema, gruppefortegnelse, brugervejledning og samlet PDF-mappe

- **Måleskema** (ny underfane under Kontrol): slutkontrollen med eftersyn og afprøvning – ét skema pr. etape (uden etaper ét for hele projektet).
  - Programmet udfylder grupperne med værn, kurve, tværsnit og fejlstrømsafbryder, og hvad der kræves: kortslutningsstrømmen, der får værnet til at koble ud straks, den største tilladte spændingsfald og den forventede gennemgangsmodstand ud fra kablerne.
  - Du taster de målte værdier (gennemgang, isolation, kortslutningsstrøm eller Zs, spændingsfald, polaritet, funktion, RCD-udløsetider, jordelektrode …). De markeres **OK**, **advarsel** eller **fejl**, og listen under skemaet siger hvorfor (fx "Gr. 1, isolation: 0,5 MΩ < 1 MΩ").
  - Eftersynet har punkterne fra DS/HD 60364-6, skrevet med egne ord og med henvisning. Programmet foreslår **"Ikke aktuelt"**, hvor tegningen viser, at noget ikke findes (fx ingen overspændingsbeskyttelse, ingen 3-faset forsyning, intet lavvolt), og "Ja"/"Nej" ud fra målingerne. "Brug forslag" udfylder dem på én gang.
  - Skemaet viser status: **Godkendt**, **Fejl** eller **Ikke færdig** (med hvad der mangler).
  - Udskriv udfyldt, eller **tomt til papir** – grupperne og de krævede værdier står der stadig.
  - Grænseværdierne står i den nye tabel **"Måleskema: grænseværdier"** under Tabelværdier (ikke verificeret, til du har tjekket dem).
- **Gruppefortegnelse** (ny underfane under Tavle):
  - **Liste til tavlelågen** (A4) med gruppe, sikring, fejlstrømsafbryder, fase og hvad gruppen forsyner. Teksten er det, programmet kan se på tegningen – fx "Køkken (4 stik, 2 lamper), Bad (1 lampe)" – og du kan skrive din egen pr. gruppe.
  - **Strimler til DIN-skinnerne** i virkelig størrelse (17,5 mm pr. modul) – én pr. skinne med navnet over hver sikring, RCD og forsyning. Vælg A4 eller A3, strimlens højde og om gruppens farve skal med. Lange skinner deles ved en grænse mellem to komponenter. Strimlerne følger tavledesignet; uden design placeres komponenterne automatisk.
  - Den gamle udskrift under Gruppeskema hedder nu "Gruppeskema og dimensionering".
- **Dokumentation** (ny underfane under Kontrol):
  - **Brugervejledning til huset** til dem, der bor der – lavet ud fra tegningen: grupperne og hvad de forsyner (også rum for rum), fejlstrømsafbryderne (hvor de sidder, hvilke grupper, hvordan de afprøves, og hvad man gør, når de slår fra), smarthome-moduler og lavvolt, og hvor tavlen, hovedafbryderen og elmåleren sidder. Du skriver kun det, programmet ikke kan vide (indledning, placeringer, kontakt og egne tekster), og ser vejledningen ved siden af.
  - **Samlet PDF-mappe:** vælg delene – forside med indholdsfortegnelse, brugervejledning, tegningerne, gruppeskema, gruppefortegnelse, strimler, tavledesign, måleskemaer, regeltjek og materialeliste – og få én PDF med sidetal. Hver del får sit eget papir (fx tegningerne i A3 på tværs og skemaerne i A4).

## 0.28.0 – etaper, budget og tilbud

- **Etaper:** del projektet op i omgange, fx "1: Køkken" og "2: Bad". Under Egenskaber for projektet → **Etaper** laver du en etape og vælger rummene (de rum, du har markeret, kommer med med det samme).
  - Symbolerne i rummene følger med af sig selv. Et kabel følger symbolet i den ende, der er længst fra tavlen – så stikledningen fra tavlen ud til køkkenet hører til køkkenet.
  - Tavlen og det, der ikke ligger i en etapes rum, er **Fælles**. En gruppe, hvor alt ligger i samme etape, følger med; ellers er sikringen fælles.
  - Feltet **Etape** i Egenskaber for rum, symboler og kabler viser etapen ("Automatisk – 1: Køkken") og kan rettes i hånden.
  - **⌖ Vis** viser etapen på tegningen og nedtoner resten. Filteret har også valget **Etape**.
  - **Materialelisten** kan vise én etape ("Etape: 1: Køkken"), og egne linjer, du tilføjer der, kommer i etapen.
- **Budget og tilbud** (ny underfane under Indkøb):
  - **Budget:** materialernes indkøbspris pr. etape og for det fælles, ekskl. og inkl. moms, med antal linjer uden pris. "Materialeliste →" åbner listen for etapen. Budgettet kan udskrives som PDF.
  - **Tilbud:** "Lav tilbud" giver et tilbud med nummer, dato, gyldighed og kunde. Vælg hvilke etaper der er med, læg én **avance** i procent på materialerne, og tilføj **faste linjer** med beløb (fx arbejdsløn, kørsel – et minus giver rabat). Vælg om kunden ser hver linje med pris, summen pr. kategori eller kun beløbet. Indledning og betingelser kan rettes.
  - Tilbuddet udskrives som PDF med dig som afsender, kunden, materialerne pr. etape, de faste linjer, moms og total. Linjer uden pris kommer ikke med – siden siger, hvor mange der mangler.
- **Mine oplysninger** under Fil → Mine data: navn/firma, adresse, telefon, mail, CVR, aut.-nr. og bank står som afsender på tilbud. Her sættes også avance, gyldighed, næste tilbudsnummer og standardtekster til nye tilbud. Oplysningerne gemmes som en fil i Mine data med backup, eksport og indlæsning som de andre data.

## 0.27.0 – kopi af gamle projekter, automatiske kliktest og hurtigere beregninger

- **Kopi af gamle projekter:** første gang et projekt fra en ældre udgave af Strømlinje gemmes i det nye format, lægges en kopi af den gamle fil i **Dokumenter\Strømlinje\Backup\Projekter** (fx "Hus (før 0.27).strl"). Så kan du altid komme tilbage til den gamle fil. Knappen **"Gamle projekter"** under Fil → Mine data åbner mappen.
  - Projektfilen husker nu, hvilken udgave den er gemt med.
  - Et projekt, der er gemt med en nyere udgave, end du har, åbnes ikke (så det ikke ødelægges ved et uheld) – beskeden fortæller, hvilken udgave filen kommer fra.
- **Automatiske kliktest:** før installationsfilen bygges, klikker en robot sig igennem programmet – tegner vægge og rum, sætter stikkontakt og tavle, trækker et kabel, ser materialelisten og regeltjekket, samler komponenter, prøver Hus, søgning, 3D, dør/vindue, inventar, tekst, mål og rumplan og åbner et gammelt projekt. Fejler én af dem, bygges der ingen installationsfil, så en fejl ikke når ud til dig.
- **Hurtigere:** gruppeberegning, regeltjek, materialeliste, badezoner og ledere regnes nu én gang pr. ændring og deles af siderne, tallene ved fanerne, filteret, tavlen og 3D-visningen.
  - Regeltjekket regner hver gruppe én gang i stedet for tre.
  - Kontrol og Materialeliste åbner uden at regne forfra, når tallene ved fanerne allerede er regnet.
  - Badezoner og ledere regnes kun igen for det ark, der er ændret, og 3D-visningen bygger ikke badezonerne igen, når du blot vælger noget.
- Materialelisten opdateres nu med det samme, når du retter en tabelværdi (fx clipsafstand) eller et smarthome-produkt.
- Intern oprydning: de største filer i programmet er delt op i mindre dele. Det ændrer ikke noget for dig, men gør det lettere og sikrere at bygge videre.

## 0.26.0 – én måde til samlede komponenter og værktøjet "Hus"

- **Flere funktioner i én ramme er altid ét symbol.** Stikkontakt med afbryder, afbryder med trykknap osv. tegnes som ét symbol med en indsats pr. funktion (begge tegn vises på tegningen, og hver indsats har sine egne klemmer).
  - **Saml til ét symbol:** vælg flere symboler på tegningen og tryk "Saml til ét symbol" under Egenskaber → Komponenter. Kabler, hvad afbryderen styrer, Shelly-indgange og grupper følger med.
  - **+ Indsats med funktion** lægger fx en afbryder ind i en stikkontakt (erstatter "+ Symbol i samme ramme").
  - **Egen gruppe pr. indsats:** fx stikkontakten på stikgruppen og afbryderen på lysgruppen. Gruppeskemaet, belastningen, regeltjekket, simuleringen, filteret og "gruppe 3" i søgningen regner med indsatsens gruppe. Mærket på tegningen viser begge grupper (fx "1+3").
  - **Gør til eget symbol** tager en indsats ud af rammen igen som et selvstændigt symbol ved siden af – med sin gruppe, det den styrer, og den oprindelige symboltype.
- **Ældre projekter laves om ved åbning:** fælles rammer med flere symboler bliver automatisk til ét symbol, og en oversigt viser, hvilke rammer der er lavet om. Filen ændres først, når du gemmer.
- **Værktøjet "Hus":** Væg, Rum, Rumplan og Kalibrér er samlet under én knap i værktøjslinjen. Øverst vælges måden, med en kort forklaring:
  - **Indvendige mål** (rumplan – bedst til et helt hus), **Rum i fri hånd** (væggene lægges udenom), **Vægge** (én ad gangen, til midte eller inderside), **Over en plantegning** (indlæs en PDF eller et billede, kalibrér og tegn ovenpå) og **Rum ved klik** (navn og type).
  - Tasterne **P**, **U**, **W** og **L** virker som før og vælger den tilsvarende måde. Knappen Hus husker den måde, du sidst brugte.
  - Efter kalibrering af en plantegning skiftes der selv til Vægge, så du kan tegne ovenpå.
  - "Hjørner (uden vægge)" under Rum ved klik bruges til badekar og brusebassin.
- **Dobbeltklik i et rum med Vælg** giver rummet et (nyt) navn og viser Egenskaber, hvor typen vælges. Dobbeltklik mellem vægge, hvor der ikke er et rum, opretter rummet.
- Valgene for værktøjet brydes nu over på en ekstra linje, når vinduet er smalt, så 2D/3D-knapperne altid kan ses.

## 0.25.0 – søgning, forklaringer ved felterne og "Hvad er nyt"

- **Søg efter alt med Ctrl+K** eller feltet **"Søg … Ctrl+K"** øverst til højre. Et søgevindue åbner midt foroven; skriv, vælg med piletasterne og tryk Enter.
  - Finder **kommandoer og menupunkter** (fx "udskriv", "mine data"), **sider og underfaner** (Gruppeskema, Regeltjek, Varer …), **værktøjer** og **visninger** (gitter, vinkellås, 3D-valg, lag).
  - **Symboler** vælges til placering, og **Mine varer** kan sættes ind eller åbnes i kataloget.
  - **Ting i projektet:** ark, rum, grupper ("gruppe 3" eller "gr 3" viser gruppens symboler og kabler på tegningen) og symboler med betegnelse (fx "S12" eller "Hovedtavle") – de markeres, og der zoomes ind. "Find alle: <symbol>" markerer alle af slagsen.
  - **Regler, tabeller og hjælp:** en regel åbner Kontrol med reglen foldet ud, en tabel åbner Fil → Tabelværdier ved tabellen, og et hjælpeemne åbner hjælpen ved emnet. Forklaringer på felter vises direkte under listen.
  - Der søges uden at skelne mellem store og små bogstaver, og "oe", "ae" og "aa" finder ø, æ og å (så "koekken" finder "Køkken"). Ord i forklaringerne findes også, fx "spændingsfald" eller "Zs".
  - Uden søgeord vises dine seneste valg og et par forslag.
- **Forklaring ved felterne:** et lille **?** ved felter, afsnit og nogle knapper i Egenskaber, Grupper, Projekt, Rumplan, tag, inventar, lavvolt, smarthome, Mine varer, Gruppeskema, Tavledesign og Regeltjek. Hold musen over (eller tab hen til det) for en kort forklaring; et klik låser den, til du klikker et andet sted eller trykker Esc.
  - Samme felt kan betyde noget forskelligt forskellige steder (fx "Type" på et kabel og på inventar) – forklaringen passer til stedet.
  - Forklaringerne er skrevet med egne ord og henviser til afsnit; standardteksten er ikke kopieret ind.
  - Hjælpevinduet (F1) er som før.
- **Hvad er nyt:** efter en opdatering står der kort nederst i statuslinjen "Opdateret til 0.25 – se hvad der er nyt". Klik for at se ændringerne; beskeden forsvinder af sig selv. Alle udgaver kan altid ses under **Hjælp → Hvad er nyt**.

## 0.24.0 – fire hovedfaner, Egenskaber i faner og et panel, der kan trækkes og skjules

- **Fire hovedfaner efter arbejdsgangen:** **Tegning** · **Tavle** · **Kontrol** · **Indkøb**. Under hver ligger underfaner:
  - Tavle: **Gruppeskema** (den tidligere side Tavle), **Tavledesign** og **Strømveje**.
  - Kontrol: **Regeltjek** (med tjeklisten). Indkøb: **Materialeliste** og **Varer** (Mine varer og Alle priser).
  - En hovedfane åbner den underfane, du sidst var på.
  - **Små tal ved fanerne:** antal fejl (rødt) eller advarsler (gult) i regeltjekket og antal materialelinjer uden pris. Tallene opdateres kort efter hver ændring.
  - **Tabelværdier** er flyttet til **Fil**-menuen ved siden af Mine data. Tekster, der henviste til "Tabelværdier", siger nu "Fil → Tabelværdier".
- **Egenskaber for symboler i faner:** **Generelt** (symbol, gruppe, højde, effekt, tag, inventar, noter), **Komponenter** (dele og rammer), **Ledere** (hvad afbryderen styrer, ledere og forbindelser), **Smarthome** (moduler) og **Vare** (vare fra kataloget, EL-nr. og produkt).
  - Kun de faner, der giver mening for symbolet, vises. Den valgte fane huskes, når du klikker på det næste symbol.
  - En rød eller gul prik på Komponenter eller Ledere viser, at der er en fejl eller advarsel at se på.
  - "Vis" i regeltjekket åbner den fane, fundet handler om (fx Komponenter eller Ledere).
- **Højre panel kan gøres bredere og skjules:** træk i panelets venstre kant (fra smal op til halvdelen af vinduet) – bredden huskes, og dobbeltklik på kanten giver standardbredden igen.
  - **›** øverst i panelet eller **F4** skjuler panelet, så tegningen får hele bredden; **‹** eller F4 viser det igen. Også under Vis → "Vis højre panel".
  - Når du vælger "Vis" i regeltjekket eller materialelisten, kommer panelet frem igen.

## 0.23.0 – ét varekatalog: Varer med Mine varer og Alle priser

- **Én fane "Varer"** i stedet for Priser og Katalog. Øverst vælger du **Mine varer** (dit katalog) eller **Alle priser** (prisbogen). "Importér prisfil…" og **Grossister …** (søgelinks, advarsel om gamle priser og moms) er fælles for begge.
  - Under Alle priser gør ☆ en pris til en vare under Mine varer; ★ viser, at varen findes, og åbner den.
- **Standardsæt er varer i kataloget.** "Gem som standardsæt" (Egenskaber → Komponenter) gemmer delene som en vare, der er standard for symbolet – den ses og rettes under Varer → Mine varer. "Brug programmets sæt" går tilbage til programmets standardsæt; varen bliver i kataloget.
  - Dine egne standardsæt fra før flyttes automatisk ind i kataloget første gang (efter en backup), og du får en oversigt. Har et symbol allerede en standardvare, bliver den standard.
- **Rettelser i materialelisten gemmes i kataloget,** så de gælder alle projekter: navn, EL-nr., EAN, varelinks og pris (på linjer uden EL-nr.). Linjer fra symboler bliver en vare på symbolet, og symbolerne kobles til den.
  - Under **⋯** pr. linje kan du vælge **"Rettelser kun i dette projekt"** – så bliver rettelserne i projektet ("kun dette projekt" står under navnet). Skjul og låst grossist hører altid til projektet.
  - Når et projekt fra før åbnes, flyttes dets rettelser ind i kataloget (efter en backup), og du får en oversigt. Har kataloget allerede en anden værdi, bliver rettelsen i projektet som "kun dette projekt".
- **Mine data:** standardsættene ligger nu i `katalog.json`. Den gamle `standardsaet.json` omdøbes til `standardsaet.flyttet.json`, og eksportfiler og backups med standardsæt kan stadig indlæses og gendannes (sættene lægges ind i kataloget).
- Materialelisten: "Find…", "Skjul" og "kun dette projekt" er samlet i en lille menu (⋯) pr. linje, så tabellen er smallere.

## 0.22.0 – Mine data: alt i én mappe med daglig backup, eksport og indlæsning

- **Alle fælles data i én synlig mappe:** prisbog, varekatalog, tabelværdier (med verificering), standardsæt og smarthome-produkter gemmes nu som filer i **Dokumenter\Strømlinje**. Mappen kan skiftes (fx til en mappe i OneDrive), og en "LÆS MIG.txt" forklarer, hvad filerne er.
  - Første gang flyttes dine data automatisk: prisbog og katalog fra programmets interne mappe, tabelværdier, standardsæt og smarthome-rettelser fra browserlageret (de lå før kun dér og kom ikke med i nogen backup).
- **Daglig backup:** den første ændring hver dag gemmer en kopi af alle filerne i `Backup\ÅÅÅÅ-MM-DD`. De seneste 30 dage beholdes. Der tages også en kopi før hver indlæsning, gendannelse og fletning.
- **Gendan fra backup:** vælg en backup og hvad der skal gendannes (fx kun kataloget). Dine nuværende data gemmes først, så du kan fortryde.
- **Eksportér alt / Indlæs og flet:** gem alt i én fil (til en anden computer eller som ekstra sikkerhed), og læg en fil sammen med dine data. Det, der kun findes i filen, kommer med; findes noget begge steder, vinder det nyeste (priser efter prisdatoen, varer og rettelser efter hvornår de blev rettet). Intet slettes. En enkelt datafil (fx `prisbog.json` fra en backup) kan også indlæses.
- **Skift mappe:** dine data flyttes med. Ligger der allerede data i den nye mappe, vælger du mellem at flette dine data ind eller kun bruge mappens. Den gamle mappe røres ikke.
- Siden findes under **Fil → Mine data** og via links på Priser, Katalog og Tabelværdier.

## 0.21.0 – rum i fri hånd med indvendige mål og vægtype pr. side i rumplanen

- **Rum i fri hånd med indvendige mål:** Rum → "Hjørner" → **"Lav vægge udenom"** (med vægtype og tykkelse). Du klikker eller taster rummets *indvendige* hjørner (fx `3,6m`, `2,4m<30`), og væggene lægges udenom – så m² passer med det, du måler op.
  - Står der allerede en væg langs en side (fx fra rumplanen), genbruges den, og de nye vægge sluttes til den.
  - **Følger rumplanen:** et rum tegnet op ad en side af rumplanen flyttes med, når planen ændres (fx når et rum bliver bredere) – med vægge, symboler, kabler og tekster i rummet.
- **Væg-værktøjet: "Mål til midte" / "Indvendige mål".** Med indvendige mål tegner du rummets inderside (linje eller rektangel); væggene lægges udenom, når du lukker figuren (klik på første punkt) eller dobbeltklikker.
- **Vægtype pr. side i rumplanen:** en side uden nabo-rum kan være indervæg, letvæg eller ydervæg med kendt tykkelse i stedet for standard-ydervæggen – fx mod et rum, du tegner i fri hånd. Det kan rettes tre steder:
  - i rummets dialog ("Vægtype på siderne uden nabo-rum", også for L-delen),
  - i den nye tabel **"Sider uden nabo-rum"** under Rumplan,
  - ved at **klikke på væggen** på tegningen (Egenskaber → Vægtype og kendt tykkelse) – det gælder også vægge mellem to rum.
  - En side med indervæg/letvæg tæller ikke med, når facaderne skal flugte.

## 0.20.0 – vinkellås: vandret/lodret som standard, 15° med Shift og tastet vinkel

- **Vægge, kabler, rum (hjørner) og mål låses til nord-syd/øst-vest** fra start, så du altid får 90° vinkler. Punktet følger musen ind på linjen (en vandret væg slutter ud for musen).
- **Hold Shift** for vinkler i trin af 15° (fx 30°, 45°, 60°).
- **Tast den præcise vinkel** mens du tegner: `3,6m<30` (længde og vinkel), `<30` (kun vinkel – musen bestemmer længden) eller `3,6m` (kun længde) og tryk Enter. `v` kan bruges i stedet for `<`. Vinklen regnes mod uret fra øst (0° = øst, 90° = nord, 180° = vest, 270° = syd). Virker for vægge, kabler, rum og mål.
- Ved væggen vises længde og vinkel, mens du tegner.
- **F8 / "Ortogonal"** slår låsen fra (fri vinkel) for resten af sessionen; programmet starter altid med låsen slået til.
- Objekt-snap (fx væggenes endepunkter) går stadig forud for låsen, så du kan lukke en figur.

## 0.19.0 – samlede komponenter med egne klemmer pr. indsats

- **Én komponent – flere funktioner:** en indsats kan nu have en **funktion** (afbryder 1-/2-polet, korrespondance, kryds, krone, trykknap, lysdæmper, PIR, stikkontakt med/uden jord). Så får den sine egne klemmer, sin egen stilling i simuleringen og sine egne lamper ("styrer") – fx en stikkontakt med en afbryder i samme ramme som ét symbol.
  - **Komponenter → "+ Indsats med funktion …"** tilføjer indsatsen (og tangent til afbrydere) og gør rammen større, hvis den er for lille. Funktionen kan også vælges ud for hver indsats ("Kun materiel" = som før).
  - **Tegningen:** begge tegn står samlet i ét symbol langs væggen; markering og klik dækker hele symbolet.
  - **Ledere:** klemmerne hedder fx "Stik: L" og "Afbryder: L". Programmet lægger selv lus fra stikkets fase til afbryderen – du kan flytte, fjerne eller tilføje lus i forbindelsesvinduet.
  - **Simulering:** klik på det tegn, du vil skifte (2D), eller på knappen ud for afbryderen i Strømveje. Hver afbryder har sin egen "… styrer"-boks under Egenskaber.
  - **Shelly:** en indgang kan pege på en bestemt afbryder i komponenten (klik på dens tegn, eller vælg i listen ved indgangen).
- **"Saml til ét symbol"** under Komponenter lægger en fælles ramme (fx korrespondance + trykknap) sammen til ét symbol. Kabler, Shelly-moduler og -indgange og "styrer" flyttes med. Fælles rammer med flere symboler findes stadig.
- **Kataloget:** delene i et sæt kan have funktion, så fx "Stik + afbryder" kan sættes ind fra Mine varer som én komponent.
- **Rettet:** en lus til en klemme (fx trykknappens tilbageleder til Shellyens SW i samme dåse) tæller nu som forbundet.

## 0.18.0 – varekatalog med dine faste varer

- **Ny side Katalog:** dine egne varer med navn, EL-nr., EAN, enhed, foretrukken grossist, priser og noter. Kataloget gemmes på computeren (katalog.json ved siden af prisbogen, med backup) og bruges i alle projekter.
  - Priser: med EL-nr. skrives prisen pr. grossist direkte i prisbogen; uden EL-nr. skrives en pris på varen.
  - Søg, filtrér efter type, kopiér og slet varer.
- **Materiel (stik, afbrydere, lamper, udtag …):** varen hører til et symbol og har data som IP-klasse, effekt, typisk effekt, mærkestrøm, indbygningsdybde, lavvolt-data og montagehøjde.
  - **Én vare** (ét EL-nr. – på en stikkontakt/afbryder en komplet vare med ramme og dåse) eller **sæt af dele** (indsats, tangent, ramme, dåse … hver med EL-nr. og pris).
  - **Standardvare pr. symbol:** bruges automatisk, når symbolet sættes ind.
  - **★ Mine varer** øverst i symbolpaletten: klik og sæt varen ind.
  - **Egenskaber → "Vare fra kataloget":** skift vare, gem et symbol som ny vare, og se felter, der er rettet i hånden ("Brug varens værdier" / "Gem i varen").
  - **Rettelser slår igennem:** retter du varen i kataloget, får symbolerne de nye data og dele – undtagen felter, du har rettet på det enkelte symbol.
- **Tavle:** automatsikringer, kombiafbrydere, fejlstrømsafbrydere, smeltesikringer og motorværn med deres data. Vælg dem under Grupper ("Vare fra kataloget"), og materialelisten bruger varens navn, EL-nr. og pris for alle grupper med samme værn.
- **Kabler:** dine kabler (med ydre diameter) kan vælges med ★, når du tegner et kabel og under kablets egenskaber; materialelisten bruger varen.
- **Smarthome, føringsveje og fastgørelse:** kobles til materialelinjer (fx kabelkanal 40×60, kabelclips til PVIK 3G1,5).
- **Materialelisten:** ☆ gemmer en linje i kataloget (linjer fra symboler bliver en vare på symbolet); ★ viser, at linjen bruger en vare – klik for at åbne den. Projektets egne rettelser af en linje vinder stadig.
- **Projektfilen gemmer en kopi af de brugte varer,** så projektet kan åbnes på en anden computer. Katalogsiden kan hente dem ind i kataloget.

## 0.17.0 – filter på tegningen og "vis på tegningen" fra materialelisten

- **Vis på tegningen:** hver linje i materialelisten har en "⌖ Vis"-knap (og grundlaget, fx "4 kabler", kan klikkes).
  - Programmet skifter til tegningen og til det rigtige ark, markerer de kabler/symboler, linjen kommer fra, og zoomer ind på dem. Resten nedtones.
  - Virker også for rammer, indsatser, clips, rør, kabelkanal og Shelly-moduler (symbolet/kablet, de hører til).
  - De markerede kan rettes samlet under Egenskaber, fx skift alle PVIK 3G2,5 til 3G1,5.
- **Filter på tegningen** (knappen "Filter" nederst):
  - Vælg kabeltyper, symboltyper, grupper og/eller materialelinjer. Kabeltype, symboltype og materialelinje lægges sammen; gruppe begrænser til de valgte grupper.
  - Søgefelt, antal pr. valg, "Markér alle viste" og "Ryd filter".
  - Resten kan vises **nedtonet** eller **skjult** (skjulte ting kan ikke vælges ved et klik).
  - Valgfrit: **også i 3D** og **også ved udskrift** (udskriften skriver "Udvalg: …" i bunden).
  - Et grønt banner over tegningen viser, hvad der er filtreret, med knapper til at markere, skifte visning, rette og rydde.
- **"Find alle"** i Egenskaber: ved et kabel ("Find alle PVIK 3G1,5") og ved et symbol – markerer alle af samme slags i projektet.
- Filteret nulstilles, når et andet projekt åbnes.

## 0.16.1 – rammer efter dansk standard og to symboler i samme dåse

- **Rammer som i Danmark:** modulerne sidder nu under hinanden i rammen (vandrette tangenter), fx korrespondance over en trykknap i en 2-modul ramme.
  - Under Egenskaber → Komponenter kan du vælge "Indsatserne: under hinanden (dansk) / ved siden af hinanden" og, ved flere pladser (dåser), om pladserne sidder ved siden af eller under hinanden.
  - Indsatser og blindafdækninger kan flyttes op (↑) og flyttes til en anden plads. Størrelsen styres af antal moduler pr. del, og målene pr. serie rettes under Tabelværdier → "Komponenter: mål pr. serie (3D)".
  - Samles komponenter i samme højde ved siden af hinanden, lukkes ledig plads automatisk med blindafdækning.
- **Nyt: "+ Symbol i samme ramme …"** under Komponenter sætter fx en trykknap ind under korrespondanceafbryderen som sit eget symbol i samme ramme. Den kan så vælges som indgang på en Shelly eller styre sine egne lamper.
  - Er der flere indsatser på ét symbol, får du et tip: de er kun materialer og kan ikke styre noget.
- **Symboler i samme ramme deler dåse:** lederne mellem dem (fx fase og tilbageleder fra trykknappen til Shellyens SW) forbindes direkte i dåsen uden kabel. De vises i forbindelsesvinduet som "Ledere i dåsen" og i strømvejsskemaet.
- **Rettet:**
  - "Klemmen L er ikke forbundet" på en Shelly, der får fase via en lus fra afbryderens klemme.
  - Advarsel om klemme 2 på en korrespondanceafbryder, der bruges som almindelig afbryder.
  - "For få ledere" vises nu også ved symbolerne i begge ender af kablet.
  - Forbindelsesvinduet flød ud over dåsen ved lange klemmenavne.

## 0.16.0 – ledere, forbindelser og simuleret strøm

- **Lederne i hvert kabel:** kablerne har nu deres ledere med farver (3G: brun, blå, gul/grøn; 4G: brun, sort, grå, gul/grøn; 5G med blå). Ledere kan ommærkes (fx blå brugt som tilbageleder → brun) og markeres som reserve.
- **Automatisk forbindelse:** programmet forbinder alle ledere og retter sig efter, hvilke lamper hver afbryder styrer (lamper i samme rum, ellers den nærmeste – kan vælges under "Afbryderen styrer").
  - Fase, nul og jord føres videre gennem stikkontakter og dåser.
  - Afbryderen sættes i fasen, og der føres tilbageleder til lampen. Ved afbryderben ommærkes den blå automatisk.
  - Korrespondance og kryds får trappeledere.
  - Krone/serieafbryder har to udgange. 2-polet afbryder, lysdæmper og PIR understøttes.
  - Shelly bag afbryderen tilsluttes med L, N, indgang og udgang.
  - Har kablet for få ledere (fx 3-leder til en korrespondance), får du besked.
- **Forbindelsesvindue (Egenskaber → "Forbind ledere…"):** se ind i dåsen.
  - Hver leder vælges til en klemme, en samleklemme eller "isoleret (reserve)".
  - Du kan lave lus mellem klemmer, ommærke ledere og tilføje eller fjerne samleklemmer.
  - Rettelser gemmes på symbolet. "Forbind automatisk" går tilbage til programmets forslag.
- **Ny side Strømveje:**
  - skema pr. gruppe (eller alle) med tavlens gruppeklemmer, alle symboler med klemmer og samleklemmer, og hver leder i sin farve
  - liste over fejl med "Vis"
  - Klik på et symbol for at åbne forbindelsesvinduet.
- **Simuleret strøm ("Sæt strøm på" på Strømveje eller "Strøm" nederst på tegningen):**
  - Tryk på afbryderne i skemaet, på tegningen eller i 3D. Lamperne lyser (gul glorie i 2D og 3D), og ledere med fase lyser rødt i skemaet.
  - Sikringerne kan slås fra og til.
  - Stikkontakter viser status: grøn = spænding og jord, rød = mangler jord, orange = fase og nul byttet om.
  - Kortslutning (fase mod nul eller mellem faser) slår sikringen fra. Jordfejl og nul forbundet med jord efter tavlen slår fejlstrømsafbryderen fra. Tavlen viser "UDLØST" med årsagen.
- **Tjek af forbindelserne** (på Strømveje og i Regeltjek → "Ledere og forbindelser"):
  - løse ledere og kabelender uden symbol
  - klemmer uden leder, fx manglende jord i stikkontakten
  - gul/grøn brugt som andet end jord, blå med fase uden ommærkning, brun/sort brugt som nul
  - afbryder, der bryder nullen i stedet for fasen
  - nul fra en anden gruppe, grupper forbundet sammen
  - Shelly uden nul, for få ledere i kablet

## 0.15.0 – inventar: køkken, bad og skabe

- **Nyt værktøj Inventar (I):**
  - typer: underskabe med bordplade, overskabe, højskabe, køkkenø, vaskeskab og spejlskab til badet, og "Andet" (fri kasse, fx garderobe)
  - **Række:** klik ved start og slut langs væggen. Rækken sætter sig med bagkanten mod væggen og deles i moduler à 60 cm (resten bliver et mindre modul eller en pasliste).
  - **Modul:** ét klik pr. modul i valgfri bredde. Modulet sætter sig i forlængelse af de andre.
  - Under Egenskaber rettes type, dybde, højder, bordplade og hvert moduls bredde og indhold: skuffer, låger, opvasker, ovn, mikro, kogeplade, vask, køleskab, fryser, emhætte, vaskemaskine, tørretumbler og pasliste.
- **Tegning og 3D:**
  - I 2D vises bordplade, moduler, vask og kogeplade. Overskabe og andre hængende skabe er stiplet.
  - I 3D ses sokkel, korpus, fronter med greb, bordplade, vask med armatur, kogeplade, ovn/mikro i glas, køleskabslåger og spejlskab.
  - Inventaret kan vælges, flyttes, drejes, kopieres og slettes som de andre elementer. Laget "Inventar" kan slås fra under Vis.
- **El følger inventaret:**
  - En stikkontakt på væggen bag bordpladen sætter sig automatisk over bordpladen (bordhøjde + 200 mm), og højden følger med, hvis bordet ændres.
  - Andre placeringer kan vælges: under bordkanten, i underskabet, i overskabet, øverst i højskabet, under overskabet (lys) og oven på skabet – eller fri højde.
- **Foreslå el:** på hver række foreslås:
  - stikkontakter over den frie bordplade (ikke over kogeplade og vask), fordelt på køkkengrupperne
  - stik til opvasker, ovn og køleskab i nabo-skabet eller øverst i højskabet, så de kan nås
  - komfurudtag under kogepladen
  - hvidevarernes symboler med effekt
  - LED-lys under overskabene og stik i overskabet
  - Du vælger selv, hvad der tilføjes.
- **Regeltjek:**
  - Køkkenkravet (§ 57, stk. 2) tæller nu kun stikkontakterne ved bordpladen, når der er tegnet en bordplade.
  - Ny kontrol "Stikkontakter ved inventaret": advarsel ved stik lige over kogeplade/vask, bag en indbygget hvidevare, bag eller for tæt under et overskab, og oplysning om hvidevarer uden stik i nærheden.
- Ny tabel "Inventar og el" under Tabelværdier (højde over bordpladen, afstande og forslagets tæthed).

## 0.14.0 – tag til/fra, zoner om brusevægge, kanal, rør og clips

- **Tag til/fra:**
  - I 3D har tagfladen (gennemsigtig/vist/skjult), spærene og gavle/udhæng hver sin knap, og "Skjul tag" fjerner det hele, så du kan se ned i huset.
  - På tegningen slår knappen "Tag" nederst til højre tag og spær til og fra.
- **Badezoner om faste vægge:** zonerne måles nu rundt om væggene ("snorreglen"). En brusevæg skærer området bag sig væk, og zonen går kun rundt om væggens ende, så langt afstanden rækker. Det gælder både bruser uden bassin (1,2 m) og område 2 ved badekar/brusebassin (0,6 m), i 2D, 3D og i regeltjekket. Rummet må også gerne være L-formet.
- **Fastgørelse tælles altid:**
  - Kabelclips, sømclips, kabelbøjler og kabelbinder tælles, også når afstanden ikke er skrevet. Så bruges den største afstand fra Tabelværdier (vist som grå tekst i felterne).
  - Antallet står ved kablet under Egenskaber.
- **Kabelkanal:**
  - Kanalen tælles i meter, fælles for kabler i samme kanal, og rundes op til hele længder.
  - Hjørner, T-stykker og endestykker tælles ud fra føringen og nedføringerne til symbolerne. Skruer og rawlplugs tælles også.
  - Kanalstørrelse kan vælges, eller "Automatisk" vælger den mindste, der kan rumme kablerne. Fyldningen vises ved kablet og tjekkes i regeltjekket.
  - Ligger flere kredse i samme kanal, får du besked om at sætte "samlet førte kredse".
- **Installationsrør:** meter pr. rørdiameter (Ø16–40) og rørclips, når røret ligger synligt. Regeltjekket advarer, hvis kablet er tykt i forhold til røret.
- **Kabelbakke:** meter (fælles for kabler på samme bakke) og ophæng.
- **Ny kategori "Føringsveje"** i materialelisten og ny tabel "Føringsveje: kanal, rør og bakke" under Tabelværdier (længder, afstande og grænser – vejledende).
- **Kablets ydre diameter** kan angives; ellers skønnes den ud fra ledere og tværsnit.
- Fastgørelsestjekket giver nu en oplysning i stedet for en advarsel, når afstanden mangler, fordi standardafstanden bruges.

## 0.13.0 – samtidighed: typisk og maks. effekt

- **Typisk og maks. effekt pr. apparat:** symbolerne har nu både "Effekt, maks." og "Typisk effekt".
  - Gruppens belastning Ib regnes af den typiske effekt, fordi apparater med varmelegeme (vaskemaskine, tørretumbler, opvaskemaskine, ovn, kogeplade) kun bruger fuld effekt en del af tiden.
  - Står feltet tomt, bruges en procent af maks. effekten fra den nye tabel "Typisk effekt i forhold til maks. effekt" under Tabelværdier (vejledende: vask og opvask 45 %, tørretumbler 60 %, ovn og kogeplade 50 %, øvrige 100 %).
- **Kontrollen viser begge tal:** fx "Ib = 15,1 A med typisk effekt (30,0 A hvis alt kører maks.) ≤ In = 16 A". Spændingsfald og varme i tavlen regnes med den typiske belastning. Gruppefortegnelsen viser maks. i parentes.
- **Ny: Belastning og fasefordeling** på tavlesiden og i regeltjekket:
  - strøm pr. fase (typisk og maks.) sammenlignet med stikledningens sikring
  - forslag til en bedre fasefordeling, som kan sættes i værk med "Flyt grupperne"
  - Grupper uden kendt belastning (fx stikkontakter uden effekt) står nævnt.
- **Rettet:** tofasede grupper regnes nu med strømmen pr. fase (før blev hele effekten lagt på én fase).

## 0.12.0 – saddeltag med gitterspær

- **Saddeltag lagt automatisk over ydervæggene** (Fil → "Opret saddeltag" eller under Egenskaber, når intet er valgt):
  - Kippen lægges langs den lange side (kan drejes), og gitterspærene fordeles jævnt mellem gavlene (største afstand c/c kan rettes).
  - Mål, der kan rettes: hældning, udhæng ved tagfod og gavl, over- og underflange, loftsopbygning under spærene, udhængsbeklædning (vandret, skrå eller åben) og tagdækning.
  - Overblik: antal spær, kiphøjde, fri højde under kip og højden på udhængets underside.
  - For nu skal bygningen være rektangulær. Vinkelhuse kommer senere.
- **På tegningen:** tagfoden (udhænget) stiplet, kippen og spærene. Laget "Tag og spær" kan slås fra under Vis og kommer med på udskriften.
- **Dåser på spær:** vælg fx en samledåse og "Underflange" eller "Skråspær" i værktøjslinjen. Dåsen sætter sig på siden af nærmeste spær, og højden følger taget. Under Egenskaber → Tag kan montering skiftes, og der vises, hvilket spær den sidder på, og hvor meget fri højde der er i loftrummet.
- **Udhænget:** spots, lamper, sensorer og andet, der placeres under udhænget, sidder automatisk i beklædningen med den rigtige højde. Plads over beklædningen og afstand til muren vises, og indbygningsdybden kan angives.
- **Kabler:** "skjult i loft" ligger oven på underflangerne i loftrummet, og i 3D følger kablerne spærenes underside ud over muren til udhænget. Længden regnes med højderne.
- **3D:** gitterspær (W-spær), tagflade (gennemsigtig, vist eller skjult), gavltrekanter, rem, sternbræt, vindskeder og udhængsbeklædning. Dåser på spær og spots i udhænget vises på plads.
- **Regeltjek → Tag og udhæng:**
  - udstyr i og under udhænget: kapslingsklasse (vejledende mindst IPX4)
  - spots: plads nok til indbygning
  - lamper på facaden: når de op i udhænget?
  - dåser på skråspær: fri højde nok til at nå dem
  - Nye punkter i tjeklisten: adgang til loftrummet, fastgørelse, kabler i isolering, dampspærre og udendørs udstyr.
  - Grænserne ligger i den nye tabel "Tag og udhæng" under Tabelværdier.

## 0.11.0 – komponenter i 3D

- **Stikkontakter, afbrydere og udtag har nu deres rigtige dele:** indsats, tangent/knap, ramme og underlag (indmuringsdåse, hulmursdåse, panelunderlag eller påvægsunderlag) – og evt. blindafdækning.
  - Delene vises i 3D: panel- og påvægsunderlag på væggen, rammen med indsatserne, stikkontakternes huller og jord, afbrydernes vippe, lysdæmperens knap, data- og antennestik.
  - Under Egenskaber → Komponenter: forsidevisning, serie (LK FUGA, LK Opus 66, ELKO Plus, Schneider Exxact eller generisk) og en liste over delene, hvor navn, EL-nr., antal, moduler, indsatstype og underlag kan rettes. Dele kan tilføjes og fjernes.
- **Standardsæt:** nye symboler får automatisk et standardsæt (LK FUGA hvid). "Gem som standardsæt" gemmer delene på computeren til næste gang, du sætter samme symbol ind (gælder alle projekter); "Nulstil standardsæt" går tilbage til programmets. Ældre tegninger får delene med "Brug standardsæt" (også på alle symboler på én gang).
- **Fælles ramme:** vælg fx en stikkontakt og en afbryder og tryk "Saml i fælles ramme". Rammen og underlaget lægges på den første, og rammen får plads til alle indsatserne – vandret eller lodret efter montagehøjderne. "Del rammen op" giver dem hver sin igen. Slettes en af dem, tilpasses rammen.
- **Kontrol af dele:** mangler en indsats, tangent, ramme eller underlag, er rammen for lille, er der ledig plads uden blindafdækning eller blandede serier i samme ramme:
  - komponenten bliver rød i 3D
  - et rødt "!" ved symbolet i 2D (kun på skærmen)
  - en advarsel under Regeltjek → Komponenter
- **Materialeliste:** komponenter med dele giver en linje pr. del (indsats, tangent, ramme, underlag), lagt sammen efter EL-nr. eller navn.
- Mål for rammer og indsatser pr. serie ligger i den nye tabel "Komponenter: mål pr. serie (3D)" under Tabelværdier (vejledende).
- Ikonet i 3D svæver nu over komponenten, så det ikke dækker den.

## 0.10.0 – tavlen i 3D

- **3D-visning af tavlen** (knappen 2D | 3D på tegnefladen i Tavledesign):
  - bagplade og sider, DIN-skinner på afstandsstykker og komponenter i rigtig dybde med mærkefelt, håndtag og klemmeskruer
  - kamskinner, nul-/jordskinner og kabelkanaler
  - lederne som rør i deres farver (jord gul/grøn-stribet)
  - Drej, panorér og zoom med musen, eller vælg forfra, fra siden eller oppefra.
  - Komponenterne kan gøres gennemsigtige eller skjules, så man kan se lederne bag dem. Siderne og kanalerne kan slås fra.
- **Ny føringsstil "Bag skinnen":** ledere mellem rækkerne går lodret bag DIN-skinnerne (i mellemrummet mellem bagplade og skinne). I 2D tegnes de skjulte stykker stiplet hen over komponenterne.
- **Ny indstilling "Afstand bagplade–skinne"** (standard 25 mm) bestemmer, hvor meget plads der er bag skinnen.

## 0.9.0 – tavledesign

- **Ny side Tavledesign:** byg tavlen op med DIN-skinner og komponenter i deres rigtige bredde (moduler á 17,5 mm).
  - Fri størrelse: rækker, moduler pr. række, rækkeafstand, dybde, plast/metal, påvæg/indbygget, max effekttab fra databladet og omgivelsestemperatur.
  - Komponenterne hentes fra projektet og placeres automatisk: hovedafbryder, fejlstrømsafbrydere med deres automatsikringer, kombiafbrydere, 24 V-forsyninger og Shelly Pro-moduler, plus nul- og jordskinner. Træk dem rundt langs skinnerne (de kan ikke overlappe).
  - Tilføj selv fx stikkontakt til DIN-skinne, overspændingsbeskyttelse, klemrække eller blindmoduler. "Tilføj manglende" henter nye grupper fra projektet.
  - Plads: brugte og ledige moduler og reserve i procent.
- **Ledere i tavlen:**
  - "Foreslå ledninger" tegner forsyning ind, hovedafbryder → fejlstrømsafbrydere, kamskinner, nul og jord til skinnerne, afgange for hver gruppe og 24 V ud.
  - Tegn selv ledere fra klemme til klemme (eller ind/ud ved kanten) og kamskinner.
  - Fire føringsstile: vinkelrette bundter (parallelle baner med runde bukninger), kabelkanaler, buede ledere og lige linjer – for hele tavlen eller pr. leder.
  - Træk i knækpunkterne for at ændre føringen. Farver efter funktion (L1 brun, L2 sort, L3 grå, N blå, PE gul/grøn, DC rød/sort) og tykkelse efter tværsnit.
- **Varme (vejledende):** effekttab fra komponenterne (skaleret med belastningen) og lederne (I²R) sammenlignet med tavlens max, og temperaturstigningen inde i tavlen ud fra størrelse, materiale og montage. Advarsel over 40 °C. Værdierne kan rettes under Tabelværdier.
- **Materialeliste:** tavlen, installationsledning i tavlen efter farve og tværsnit, kamskinner, nul-/jordskinner, kabelkanal og de komponenter, der er tilføjet i tavledesigneren.
- **Udskriv tavletegning** som PDF.

## 0.8.1 – knapper til grossisterne

- **LM / Solar / Dahl-knapper på hver linje i materialelisten.** De åbner varen i din almindelige browser, hvor du er logget ind og ser dine egne priser. Knappen bruger:
  1. et gemt link til varen (fyldt knap), ellers
  2. søgning på EL-nr., ellers
  3. søgning på EAN, ellers
  4. søgning på betegnelsen.
- **🔗 Varelinks:** sæt adressen og teksten fra en vareside ind. Programmet genkender grossisten ud fra adressen, finder EAN og EL-nr. (LM-nr. er det samme som EL-nr.) og sætter EL-nr. på linjen, hvis det mangler. Med EL-nr. gemmes linkene i prisbogen og virker i alle projekter.
- **Priser i hånden på linjer uden EL-nr.** gemmes i projektet og tæller med i totalen. Grossisten kan vælges på linjen (til opdelingen pr. grossist).
- EL-numre med 10 cifre (fx 1017036338) understøttes overalt.
- Der hentes ikke hele varekataloger fra grossisterne. Det er beskyttet som database og strider mod deres vilkår.

## 0.8.0 – priser (fase 4)

- **Ny side Priser** med en fælles prisbog, der gemmes på computeren og bruges i alle projekter. Nettopriser ekskl. moms pr. EL-nr. og grossist (Lemvigh-Müller, Solar, Brdr. Dahl) med dato.
- **Import af prisfiler** (CSV eller Excel .xlsx), fx en prisliste, favoritliste eller ordrehistorik hentet fra grossistens webshop:
  - Programmet gætter kolonnerne (EL-nr., betegnelse, enhed, nettopris) og overskriftsrækken. Du kan rette valget, og det huskes pr. grossist.
  - Danske tal (1.234,56) og Windows-tegnsæt læses korrekt.
  - Efter importen vises nye varer, nye priser og de største prisstigninger og -fald.
- **Priser i materialelisten:**
  - Den billigste grossist vælges automatisk. En vare kan låses til en bestemt grossist.
  - Stykpris og beløb pr. linje. Priser kan skrives direkte i listen og gemmes i prisbogen.
  - Advarsel ved priser ældre end 3 måneder (kan ændres) og ved forskellig enhed hos grossisten (fx RL mod m).
  - Total ekskl. moms, moms 25 % og total inkl. moms, plus subtotal pr. grossist.
  - "Vis ordren delt pr. grossist".
  - "Find vare…" søger i prisbogen og giver linjen EL-nr. og betegnelse.
  - CSV-eksport og udskrift med priser og totaler.
- **Links til varen** hos hver grossist via EL-nr. Søgeadresserne kan rettes og testes under Priser.

## 0.7.0 – lavvolt (24 V DC), sensorer og styringer

- **Lavvolt-forsyninger i tavlen:** opret fx en 24 V DC-strømforsyning på DIN-skinne under Grupper → Lavvolt-forsyninger eller på Tavle-siden. Angiv spænding, mærkestrøm, SELV/PELV, DC-sikring, den 230 V-gruppe den fødes fra, EL-nr. og produkt.
- **Nye symboler (Lavvolt og styring):** bevægelsessensor (PIR), temperatur/fugt, dør-/vindueskontakt, lyssensor, vand-/lækagesensor, egen enhed og styring (ESP32, Raspberry Pi, PLC …). Hver enhed har strømforbrug (mA) og mindste driftsspænding.
- **Kabler:** nye kabeltyper til 24 V og bus (LiYY, LiYCY, H05VV-F, J-Y(St)Y). Kablerne får forsyningen, og der kan angives bus/signal (1-Wire, RS485/Modbus, I2C, CAN …).
- **Forbindelser:** sensorer tilsluttes en styring med port/pin (fx GPIO4), og forbindelserne vises som stiplede linjer. Sensorer kan også være indgang på en Shelly – nye lavvolt-moduler: Shelly Plus Uni og Shelly i4 DC.
- **Beregning:** belastning pr. forsyning, strøm i hvert kabel og spænding ved hver enhed (også når enhederne sidder i kæde). Forsyningens effekt lægges til den 230 V-gruppe, der føder den.
- **Regeltjek, ny gruppe "Lavvolt (SELV/PELV)":** forsyning og tilslutning, belastning, spænding ved enhederne, kablernes strømværdi (mod forsyningens strøm eller DC-sikring) og adskillelse fra 230 V (kabler, der ligger tæt i samme rør/kanal). Lavvoltsensorer på en 230 V-indgang (fx Shelly i4) giver fejl. Lavvolt-enheder i baderummet tjekkes efter grænserne for DC.
- **Tjekliste:** syv nye punkter om sikkerhedstransformer, adskillelse i tavle og dåser, jording af SELV/PELV, overstrøm, mærkning og stik.
- **Materialeliste:** ny kategori "Lavvolt og styring"; forsyninger og DC-sikringer kommer under Tavle.
- **Tabelværdier:** nye tabeller for lavvolt (resistivitet, grænse for spændingsfald, nærføring) og vejledende strømværdier for tynde ledere.

## 0.6.0 – rumplan ud fra indvendige mål

- **Nyt værktøj Rumplan (P):**
  - Skriv hvert rums indvendige mål, fx `4,1 x 2,3` (meter) eller `4100 x 2300` (mm).
  - Klik ved siden af et rum for at sætte det næste rum ind på den side (øst, syd, vest eller nord). Vælg om det flugter foroven/forneden, til venstre/højre, midt for eller er forskudt.
  - Klik i et rum for at rette målene eller slette det.
  - L-formede rum: en ekstra del på en af siderne uden væg imellem.
- **Vægtykkelserne beregnes:**
  - Programmet tegner væggene og retter tykkelserne, så de indvendige mål passer præcist.
  - Rum, der ligger op ad hinanden, findes automatisk – også når de ikke er sat ind ved siden af hinanden.
  - Kender du en vægs tykkelse, kan den låses. Så tager de andre vægge forskellen.
  - Husets udvendige mål kan angives. Så beregnes ydervæggens tykkelse, og resten af forskellen lægges på indervæggene. Ydervæggen kan også låses.
  - Advarsler, hvis en væg bliver meget tynd eller tyk, eller hvis målene ikke kan gå op.
- **Indholdet flytter med:** symboler, kabler, tekster, døre og vinduer følger deres rum, når et mål rettes.
- **Fanen Rumplan** i højre side viser rum, vægge mellem rum med beregnet tykkelse, ydervæg og udvendige mål. Mål og tykkelser vises også på tegningen.
- Rumplanens vægge og rum kan flyttes samlet. De kan frigøres til almindelige vægge, hvis du vil rette dem i hånden.

## 0.5.0 – smarthome (Shelly, Zigbee, Hue/IKEA)

- **Smarthome-moduler i symbolerne:**
  - Shelly-indbygningsmoduler og Zigbee-moduler lægges i en afbryder, et lampeudtag, en dåse eller en stikkontakt (Egenskaber → Smarthome).
  - Shelly Pro DIN-moduler og energimålere (Pro 3EM, Pro EM-50, EM Gen3) lægges i tavlen.
  - Hue/IKEA-pærer lægges i lampen.
  - Symbolet får et lille mærke (S, Z, H eller I).
- **Forbindelser:**
  - Vælg på tegningen, hvilke lamper/udtag hver kanal styrer, og hvilken afbryder/tryk der er indgang.
  - Forbindelserne vises som stiplede linjer, når modulet eller lasten er valgt. Lasten viser, hvilket modul den styres af.
- **Nye symboler:** trådløs kontakt (Hue/IKEA) og hub/bro.
- **Regeltjek, ny gruppe "Smarthome":**
  - belastning pr. kanal (LED-grænse for dimmere)
  - sikring større end modulets mærkestrøm
  - nul i dåsen
  - kanaler uden last
  - smart-pære bag almindelig afbryder
  - Zigbee uden hub
  - energimålerens strømtransformere mod stikledningssikring og grupper
  - Plus seks nye tjeklistepunkter.
- **Materialeliste:** ny kategori Smarthome med modulerne.
- **Tabelværdier:** mærkedata for produkterne (A, W, LED-W, CT, nulkrav) kan rettes og verificeres mod databladet.

## 0.4.1 – finpudsning

- **Rum med ét klik:** Rum-værktøjet står nu som standard på "Klik i rummet". Klik inde mellem væggene, så oprettes rummet langs væggenes inderside, også ved skrå vægge. Døråbninger ignoreres. "Hjørner" bruges til at tegne selv, fx badekar.
- **Væglængder** kan vises på tegningen (Vis → Vis væglængder, i væg-værktøjet eller ved udskrift).
- **Rene væghjørner:** vægge samles med gering i både 2D og 3D, så skrå hjørner ikke stikker ud.
- **Seneste projekter** under Fil.
- **Nye symboler:**
  - dobbelt stikkontakt IP44 og shaverstikkontakt (tilladt i område 2 i baderum)
  - køleskab, indbygningsovn, kogeplade og emhætte
  - sikkerhedsafbryder, solcelle-inverter og dørtelefon

## 0.4.0 – fase 3: regeltjek efter BEK 1082 og DS/HD 60364

- Ny side **Regeltjek** med automatiske tjek og tjekliste. Reglerne er beskrevet med egne ord med henvisning til paragraf og afsnit.
- **Automatiske tjek:**
  - RCD ≤ 30 mA (BEK § 35, 411.3.3 og 411.3.4) og forbud mod RCD type AC i boliger (§ 53)
  - tavlens placering (§ 55)
  - dimensionering (433.1, 525, 411.4.4)
  - sikring foran stikkontakter (§ 45) og stikkontakter med jord (§ 47)
  - antal grupper (§ 56), stikkontakter pr. rum og i køkken (§ 57)
  - baderum (7-701): områder 0/1/2, tilladt materiel, IPX4/IPX7 og RCD på alle kredse
  - mindste tværsnit (524), skjult føring vandret/lodret i vægge (522.8.8)
  - fastgørelse med afstande (522.8.4/5 og producentens anvisning) og kabler i jord (§ 41)
  - ladestandere (7-722) og gulvvarme (7-753)
- Hvert fund har en **Vis**-knap, der viser elementet på tegningen. Regler kan slås fra pr. projekt med en begrundelse.
- **Tjekliste** med ca. 40 punkter, der ikke kan ses på tegningen (fastgørelse, gennemføringer, mærkning, udligning i bad, jordkabler, elbil, ændringer, verifikation). Status og noter gemmes i projektet.
- **Udskriv/PDF** af regeltjek og tjekliste.
- **Badezoner:**
  - Tegn badekar eller brusebassin som rum af den type, eller placér symbolet **Bruser** (bruser uden bassin).
  - Område 1 og 2 vises i 2D og som gennemsigtige rumfang i 3D.
- **Nye felter:**
  - bygningsoplysninger (ny/ændring, boligtype, BBR-areal)
  - stikkontaktens mærkestrøm og SELV/PELV
  - jordkablets dybde og beskyttelse
- **Tabelværdier rettet efter DS-håndbog 183:2019:**
  - strømværdier for metode D1 og D2
  - egne tabeller for aluminium og tværsnit op til 300 mm²
  - fulde temperaturtabeller
  - I2-tabel
  - regelparametre (BEK 1082 og 7-701)
  - Tidligere egne rettelser til de gamle tabeller nulstilles.
- **Beregningen rettet efter DS/HD 60364-4-41:**
  - 0,4 s gælder grupper op til 63 A med stikkontakter og 32 A med fast tilsluttet materiel
  - kravet er Zs × Ia ≤ U₀
  - RCD tæller som fejlbeskyttelse (Ia = IΔn)
  - kabler i varmeisolering regnes efter metode A1/A2 i stedet for en faktor
- Rettet: "Vis" fra en anden side kunne få programmet til at hænge (zoom før tegnefladen havde fået sin størrelse).

## 0.3.0 – fase 2: tavle, dimensionering og materialeliste

- Nye sider øverst: **Tegning**, **Tavle**, **Materialeliste** og **Tabelværdier**.
- **Tavle:**
  - Forsyningsdata (system, U₀, Ze, stikledningssikring) og fælles fejlstrømsafbrydere (RCD), som grupperne kan sættes under.
  - Gruppefortegnelse med beregning pr. gruppe:
    - belastning Ib (angivet eller ud fra symbolernes effekt)
    - strømværdi Iz for svageste kabel med korrektion for temperatur, samlet føring og varmeisolering
    - kontrol af Ib ≤ In ≤ Iz
    - spændingsfald fra tavlen til fjerneste symbol
    - Zs, Ik,min og udkobling (Ia)
    - advarsel ved stikkontakter uden RCD
  - Hver kontrol viser tal, forklaring og henvisning til afsnit i DS/HD 60364.
  - Enstregsskema genereres automatisk.
  - Udskriv/PDF af gruppefortegnelse med enstregsskema.
- **Materialeliste:**
  - Lavet automatisk ud fra symboler, kabler (meter inkl. spild), tavlemateriel og clips beregnet ud fra fastgørelsesafstanden.
  - EL-nr. og betegnelse kan rettes direkte, linjer kan skjules, og egne linjer kan tilføjes.
  - CSV-eksport (til Excel og grossisternes hurtigbestilling) og udskrift/PDF. Kan vises for hele projektet eller ét ark.
- **Tabelværdier:**
  - Strømværdier, korrektionsfaktorer, udløsestrømme og parametre kan ses og rettes.
  - Hver tabel markeres som verificeret, når den er tjekket mod standarden. Indtil da vises en advarsel på tavlesiden.
- Kablets egenskaber viser strømværdien Iz og isolationsmaterialet (PVC/PEX).
- Grupper har nu: kredsens art, belastning Ib, cos φ og valg af fælles RCD.

## 0.2.0 – 3D

- Ny 3D-visning: vælg **2D**, **2D | 3D** (side om side) eller **3D** øverst til højre over tegningen.
  - Vægge i rigtig højde med huller til døre og vinduer. Gulve farvet efter rumtype og med rumnavne.
  - Symboler i deres montagehøjde. Kabler føres vandret i føringshøjden og lodret til symbolerne.
  - **Røntgen** gør væggene gennemsigtige, så kablerne kan ses. **Alle etager** stabler arkene efter gulvkote.
  - Klik i 3D vælger elementet, også i 2D og i Egenskaber.
  - Træk i et stik/en afbryder for at flytte det langs væggen og op/ned. Træk i et kabel for at ændre føringshøjden. Alt+træk ændrer kun højden.
  - **Gem billede** gemmer 3D-visningen som PNG.
- Nye højdefelter (med standardværdier):
  - gulvkote pr. ark og højde pr. væg
  - højde og brystning pr. dør/vindue
  - føringshøjde pr. kabel
- Kabellængden beregner nu det lodrette stykke ud fra føringshøjden og symbolernes montagehøjder i stedet for et fast tillæg.
- Væg-værktøjet kan tegne et rektangel af fire vægge.

## 0.1.0 – første version (fase 1: tegning)

- Tegn vægge, døre, vinduer og rum, eller brug en PDF/et billede af plantegningen som underlag.
  - Målestokken kan angives (fx 1:50) eller kalibreres.
- Cirka 50 danske installationssymboler. Vægsymboler sætter sig selv på væggen.
- Kabler mellem symboler med type, tværsnit, føringsvej, installationsmetode og fastgørelse. Længden beregnes med lodret tillæg og spild.
- Grupper med sikring, RCD og fase. Tegningen kan farves efter gruppe.
- Flere ark, tekst og mål, fortryd/gentag, kopiér/sæt ind.
- Projekter gemmes som `.strl`-filer, og ikke-gemt arbejde gemmes til gendannelse.
- Udskrift/PDF i A4 og A3 med målestok og signaturforklaring.
