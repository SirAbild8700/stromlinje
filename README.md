# Strømlinje

Strømlinje er et Windows-program til el-tegninger til egne projekter. Med det kan du tegne plantegning og el-installation, holde styr på grupper og kabler og udskrive det hele som PDF. Alt gemmes lokalt på din computer.

## Installation

1. Gå til **Releases** i dette repository og hent den nyeste `Stromlinje-Setup-x.y.z.exe`.
   - Mellem udgivelserne ligger den nyeste test-installation under **Actions**: åbn den seneste kørsel og hent `Stromlinje-installation`.
2. Kør filen. Programmet er ikke kodesigneret, så Windows viser "Windows beskyttede din pc". Klik **Flere oplysninger** og derefter **Kør alligevel**.
3. Projekter gemmes som `.strl`-filer. Dobbeltklik på en `.strl`-fil åbner den i Strømlinje.

## Det kan programmet nu (fase 1: tegning + 3D)

- **Plantegning**
  - Indlæs en PDF eller et billede som underlag. Angiv målestokken (fx 1:50), eller kalibrér ved at klikke på et kendt mål.
  - Du kan også tegne vægge selv. Skriv længden (fx `3600` eller `3,6m`) mens du tegner, og tryk Enter.
- **Rumplan ud fra indvendige mål:** skriv rummenes mål (fx `4,1 x 2,3`) og hvor de ligger i forhold til hinanden. Programmet tegner væggene og retter vægtykkelserne, så de indvendige mål passer. Udvendige mål og kendte vægtykkelser kan angives.
- **Døre, vinduer og rum** med rumtype, fx baderum, køkken eller udendørs. Areal beregnes automatisk.
- **Ca. 50 installationssymboler**:
  - stikkontakter, afbrydere, belysning, tavler og dåser
  - data og svagstrøm, sikkerhed, varme og apparater
  - Vægsymboler sætter sig selv på væggen.
- **Kabler** tegnes fra symbol til symbol og følger med, når symbolerne flyttes. For hvert kabel kan du angive:
  - type, ledere og tværsnit
  - føringsvej og installationsmetode (A1–G)
  - fastgørelse og afstand mellem fastgørelser
  - omgivelsestemperatur, samlet førte kredse og varmeisolering
  - Længden beregnes ud fra føringshøjden og symbolernes montagehøjder, plus spild.
- **Grupper** med sikring (MCB/RCBO/smeltesikring, karakteristik, mærkestrøm), RCD og fase. Symboler og kabler farves efter gruppe.
- **3D-visning** (2D, 2D | 3D eller 3D):
  - vægge, døre, vinduer, rum, symboler i montagehøjde og kabler i føringshøjde
  - røntgen, så kabler i væggene kan ses, og alle etager stablet
  - tagflade, spær og gavle/udhæng kan slås til og fra hver for sig
  - klik for at vælge; træk symboler langs væggen og op/ned og kabler op/ned
  - gem billede som PNG
- **Komponenter i 3D:** stikkontakter, afbrydere og udtag får deres rigtige dele – indsats, tangent, ramme og underlag (indmuringsdåse, hulmursdåse, panelunderlag eller påvægsunderlag) – og vises som de ser ud i 3D.
  - Standardsæt pr. symbol (LK FUGA som udgangspunkt; Opus 66, ELKO, Exxact og generisk kan vælges). Egne standardsæt gemmes på computeren.
  - Flere komponenter kan samles i én fælles ramme (fx stikkontakt + afbryder).
  - Mangler der en del (fx ramme), bliver komponenten rød i 3D, får et rødt mærke i 2D og en advarsel i regeltjekket. Delene kommer med i materialelisten.
- **Saddeltag med gitterspær** lagt automatisk over ydervæggene: dåser på spærene (underflange eller skråspær) og spots, lamper og sensorer i udhænget, alt med den rigtige højde – også i 3D.
- **Inventar:** køkkenskabe med bordplade, overskabe, højskabe, køkkenø, vaskeskab, spejlskab og frie skabe – i rækker eller modul for modul, med hvidevarer og vist i 3D. Stikkontakter over bordpladen følger bordhøjden, "Foreslå el" placerer stik til hvidevarer og over bordpladen, og regeltjekket tæller stikkene ved bordpladen.
- **Ledere og simuleret strøm:** alle ledere forbindes automatisk (fase, nul, jord, tilbageledere, trappeledere, Shelly) og kan rettes pr. dåse i et forbindelsesvindue. Siden Strømveje viser skemaet pr. gruppe. Med strøm på kan du trykke på afbryderne og se lamperne lyse – kortslutning, jordfejl, løse ledere, forkerte farver og afbryder i nullen bliver fundet.
- **Flere ark** (etager/bygninger), tekst og mål.
- **Redigering:** fortryd/gentag, kopiér/sæt ind, flyt, drej og markér med træk.
- **Gem løbende:** ikke-gemt arbejde gemmes jævnligt, så det kan gendannes efter et nedbrud.
- **Udskriv/PDF** i A4/A3 med målestok, signaturforklaring og gruppeoversigt.

## Tavle, beregning og materialeliste (fase 2)

- **Fastgørelse og føringsveje:** clips, bøjler og binder tælles ud fra afstanden. Kabelkanal tælles i meter (fælles for kabler i samme kanal) med hjørner, T-stykker, endestykker, skruer og rawlplugs samt tjek af fyldning. Installationsrør tælles i meter pr. Ø med rørclips, og kabelbakke i meter med ophæng.

- **Samtidighed:** hvert apparat har maks. og typisk effekt. Gruppens belastning regnes af den typiske, og begge tal vises. Belastningen pr. fase sammenlignes med stikledningens sikring, og programmet foreslår en bedre fasefordeling.

- **Tavle:**
  - gruppefortegnelse med dimensionering pr. gruppe: Ib ≤ In ≤ Iz, spændingsfald, Zs/Ik og udkobling
  - fælles fejlstrømsafbrydere og enstregsskema
  - udskrift/PDF
- **Materialeliste:**
  - laves automatisk af tegningen og tavlen
  - EL-nr. og betegnelser kan rettes, og egne linjer kan tilføjes
  - CSV og PDF
- **Tabelværdier:**
  - værdierne fra DS/HD 60364, som beregningerne bruger
  - de skal gennemgås og markeres som verificeret mod din egen udgave af standarden

## Regeltjek (fase 3)

- **Automatiske tjek** efter BEK 1082 og DS/HD 60364 (DS-håndbog 183:2019) ud fra det, der er tegnet og angivet:
  - RCD
  - stikkontakter og grupper i boligen
  - baderum (områder 0/1/2 og IP)
  - kabelføring og fastgørelse
  - jordkabler
  - elbil og gulvvarme
  - dimensionering
- **Tjekliste** til det, der ikke kan ses på tegningen.
- Udskrift/PDF af det hele.

## Tavledesign

- Tavlen bygges op med DIN-skinner og komponenter fra projektet (træk rundt), plads og reserve.
- Ledere fra klemme til klemme med fire føringsstile (bundter, kabelkanaler, buede, lige) og knækpunkter.
- Vejledende varmeberegning: effekttab og temperatur inde i tavlen.
- 3D-visning, hvor man kan se lederne løbe bag DIN-skinnerne (stilen "Bag skinnen").

## Priser (fase 4)

- Fælles prisbog på computeren: nettopriser ekskl. moms pr. EL-nr. og grossist (Lemvigh-Müller, Solar, Brdr. Dahl) med dato.
- Import af prisfiler (CSV/Excel) fra grossisternes webshops med automatisk kolonnevalg.
- Materialelisten viser billigste grossist (kan låses pr. vare), beløb, total ekskl./inkl. moms og ordren delt pr. grossist.

## Lavvolt (24 V DC), sensorer og styringer

- Lavvolt-forsyninger i tavlen (fx 24 V DC på DIN-skinne) med spænding, mærkestrøm, SELV/PELV og den gruppe, der føder dem.
- Symboler for sensorer (bevægelse, temperatur/fugt, dør/vindue, lys, vand) og egne enheder, plus styringer (ESP32, Raspberry Pi, PLC).
- Programmet regner belastning og spænding ved hver sensor og tjekker kablerne og adskillelsen fra 230 V.

## Smarthome

- Shelly (indbygning, Pro DIN og energimålere), Zigbee-moduler og Hue/IKEA-pærer kan lægges i symbolerne.
- Kanaler og indgange forbindes på tegningen.
- Programmet tjekker belastning, sikring og nul, og modulerne kommer med i materialelisten.

Tryk **F1** i programmet for at se alle tastaturgenveje.

## Plan

| Fase | Indhold | Status |
| --- | --- | --- |
| 1 | Tegning | ✅ første version |
| 1b | 3D-visning med redigering | ✅ v0.2 |
| 2 | Tavle-/gruppeskema, materialeliste, dimensionering (strømværdi, spændingsfald, kortslutning) | ✅ v0.3 |
| 3 | Regeltjek efter bekendtgørelse 1082 og DS/HD 60364 + tjekliste | ✅ v0.4 |
| 4 | Priser: prisbog, import af prisfiler, links til varen hos Lemvigh-Müller, Solar og Brdr. Dahl, total, ordre delt pr. grossist | ✅ v0.8 |
| 5 | Dokumentation og tilbud | planlagt |
| senere | Byggemarkeder (Lavprisel, Jem & Fix, Harald Nyborg) | senere |

## Udvikling

```bash
npm install
npm run dev          # brugerfladen i en browser på http://localhost:5173
npm start            # byg og start skrivebordsprogrammet
npm test             # automatiske tests
npm run dist:win     # byg Windows-installation (kræver Windows eller wine)
```

GitHub bygger Windows-installationen automatisk ved hvert push til `main`. Den kan hentes under Actions.

Sådan laver du en udgivelse under Releases:
1. Vælg **Releases → Draft a new release**.
2. Skriv et nyt tag, fx `v0.1.0`, og klik **Publish release**.

GitHub bygger derefter installationsfilen og lægger den på udgivelsen efter ca. 5 minutter.
