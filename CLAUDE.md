# Strømlinje – noter til udvikling

Privat Windows-program (Electron + React + TypeScript) til el-tegninger. Ejeren er elektriker og bruger det til egne hobbyprojekter, fx renovering af eget hus. Ejeren skriver ikke selv kode: Claude bygger og retter alt.

## Aftaler med ejeren
- Al tekst i brugerfladen er på **dansk**. Kode og identifikatorer er på engelsk, kommentarer må gerne være på dansk.
- Programmet kører **kun lokalt på Windows**. Ingen server, ingen konti, og data bliver på maskinen.
- Faser:
  1. tegning (færdig v0.1) + 3D-visning med redigering (v0.2) + rumplan ud fra indvendige mål (v0.6)
  2. tavle-/gruppeskema, materialeliste, dimensionering (v0.3)
  3. regeltjek efter BEK 1082 og DS/HD 60364 + tjekliste (v0.4)
  4. priser (v0.8: prisbog, import, priser i materialelisten)
  5. dokumentation og tilbud
  - Byggemarkeder kommer senere.
- **Regeltjek:**
  - Ejeren uploadede BEK 1082 og DS-håndbog 183:2019 (DS/HD 60364-serien, bind 1+2) i nov. 2026.
  - Filerne ligger IKKE i repo'et og må ikke lægges der (ophavsret).
  - Tal i tabellerne er sammenholdt med dem; reglerne er skrevet med egne ord.
  - Hver regel får kort beskrivelse, henvisning til afsnit og redigerbare værdier.
  - Reglerne står som "ikke verificeret", indtil ejeren har tjekket dem mod standarden.
  - Standardteksten må ikke kopieres ind i programmet.
  - Der skal være automatiske tjek, hvor data findes, og en tjekliste til resten. Fastgørelse af kabler skal kunne tjekkes i detaljer.
- **Priser:**
  - Ejeren har login hos Lemvigh-Müller, Solar og Brdr. Dahl.
  - Første mål er direkte links til varen (via EL-nr) og manuel indtastning af priser, der giver en total.
  - Ordren skal kunne deles op pr. grossist; ejeren har gratis fragt fra grossisterne.
  - Besluttet (nov. 2026): fælles prisbog på computeren (pris pr. EL-nr. og grossist med dato, genbruges i alle projekter).
  - Priserne tastes som nettopris ekskl. moms; totalen vises ekskl. og inkl. 25 % moms.
  - Besluttet (nov. 2026): kun import af priser IND (ingen bestillingsfiler ud). Billigste grossist vælges automatisk, men kan låses pr. vare. Advarsel ved priser ældre end 3 måneder.
  - Ejeren finder ud af, hvilke eksportfiler grossisterne har, og sender eksempelfiler – så kan der laves faste opsætninger pr. grossist.
  - Grossisternes hjemmesider kan ikke nås fra containeren; søge-links er et bedste bud og kan rettes under Priser.
  - Besluttet (nov. 2026): INGEN scraping af grossisternes kataloger (databasebeskyttelse, ophavsretslovens § 71, og deres vilkår). I stedet LM/Solar/Dahl-knapper pr. materialelinje (gemt link → EL-nr. → EAN → betegnelse), som åbner i ejerens browser. Prisdelen beholdes synlig; priser kan tastes i hånden, også på linjer uden EL-nr. (gemmes i projektet).
  - Ejeren sendte varesider (nov. 2026): LM `https://www.lemu.dk/da/produkt/<slug>-id-<EL-nr>` viser "LM nr." = EL-nr. (10 cifre) og EAN. Solar `https://www.solar.dk/dk-webshop/.../<Solar-id>/` viser "EL-nr." og EAN. Søgeadresserne er stadig ikke bekræftet.
- **Smarthome** (besluttet nov. 2026):
  - Shelly (indbygning, Pro DIN, energimålere) og Zigbee/Hue/IKEA.
  - Funktioner: placere og forbinde, tekniske tjek og materialeliste. Ingen opsætningsplan/eksport.
  - Moduler vises som mærke på værtssymbolet.
- **Rumplan** (besluttet nov. 2026):
  - Indvendige mål tastes rum for rum på tegningen og rettes i en tabel (fanen Rumplan).
  - Udvendige mål kan angives; så beregnes ydervæggen.
  - Forskelle lægges på indervæggene. Kendte vægtykkelser (og ydervæggen) kan låses.
  - L-formede rum skal kunne laves.
- **Lavvolt** (besluttet nov. 2026): ejeren har en 24 V DC-forsyning til egne sensorer.
  - Forsyningerne sidder i tavlen (DIN-skinne).
  - Tjek: belastning, spændingsfald, adskillelse fra 230 V og materialeliste.
  - Både færdige sensortyper og et fælles "egen enhed"-symbol.
  - Forbindelser til styring (ESP32/PLC …), til Shelly-indgange og datakabel (bus).
- Ingen kopiering af eltegn.dk's kode, grafik eller navn.

## Kommandoer
- `npm run dev`: Vite på :5173. Brugerfladen virker i browser; platformlaget falder tilbage til upload/download.
- `npm test` (vitest), `npm run typecheck`, `npm run build` (typecheck + vite + esbuild af electron/).
- `npm start`: start Electron lokalt. I containeren: `xvfb-run -a ./node_modules/electron/dist/electron --no-sandbox . --selftest`.
- Windows-installationen bygges i GitHub Actions (`.github/workflows/build.yml`). NSIS kræver wine på Linux.
- Releases:
  - Claude kan ikke pushe tags herfra (403). Ejeren opretter udgivelsen i GitHub (Releases → Draft a new release).
  - Workflowet reagerer på `release: published` og vedhæfter installationsfilen.
  - Husk at opdatere `version` i package.json og CHANGELOG.md først.

## Arkitektur
- `src/model/`: rene datatyper og funktioner.
  - `types.ts` er projektformatet. Alle koordinater er virkelige mm, y nedad.
  - `ops.ts` (flyt/slet/kopiér/drej), `hittest.ts`, `walls.ts`, `cable.ts` (længde), `catalog.ts` (kabeltyper, installationsmetoder osv.).
  - `walls.ts`: `wallPolygons` giver vægpolygoner med gering. Bruges i 2D og som fodaftryk for 3D-vægge.
  - `autoroom.ts`: "klik i rummet". Rasterisering → udfyldning → omrids → forenkling → kanter rettet ind efter vægflader.
- `src/store/`:
  - `projectStore.ts`: zustand + immer, fortryd via snapshots. Brug `mutate` til ændringer og `beginGesture`/`mutateTransient`/`endGesture` ved træk.
  - `editorStore.ts`: værktøj, markering, visning, lag.
- `src/canvas/`:
  - `DrawingCanvas.tsx`: SVG, zoom/pan.
  - `controller.ts`: al musestyring pr. værktøj.
  - `render/`: lag, der også bruges til udskrift (RenderContext mode 'screen' | 'print').
- `src/symbols/library.ts`: symboler i enhedskoordinater. +y peger ind mod væggen for vægmonterede symboler. `svg.ts` laver SVG-tekst til 3D-teksturer.
- `src/model/heights.ts`:
  - Alle højderegler: gulvkote pr. ark, væg-/dør-/vindueshøjder, montagehøjde, føringshøjde.
  - Vægsymbolets fysiske punkt = tegningens midte + ½ symbolstørrelse ind mod væggen.
  - Kabellængden (`cable.ts`) bruger højderne, når arket gives med.
- `src/plan/`: rumplan (v0.6) – rum ud fra indvendige mål.
  - `Sheet.plan` (RoomPlan): rum (bredde × dybde, evt. L-del `ext`), links (side n/s/e/w, flugtning, vægtype, låst tykkelse), standard inder-/ydervæg, udvendige mål, `rectangular`.
  - `solve.ts`: vægtet mindste kvadrater. Hårde ligninger: mål, flugtning, låste vægge, facader (kun yderste sider) og udvendige mål. Bløde: vægtykkelse ≈ standard. Naboer findes automatisk. Med udvendige mål og ulåst ydervæg: trin 1 finder ydervæggen med indervægge på standard, trin 2 lægger resten på indervæggene.
  - `generate.ts` (`applyPlan`): vægbånd langs rummenes sider i et komprimeret gitter; hvert vægfelt tilhører én væg (ingen overlap). Genbruger væg-id'er, flytter døre/vinduer, symboler, kabler, tekster og mål med rummene (`plan.cells` = sidste løsning). Rum-polygoner = foreningen af rummets rektangler.
  - `actions.ts`: `mutatePlan` (ændring + applyPlan i ét fortryd-trin), dialogens store, hit-test til værktøjet 'plan'.
  - Planens vægge har `fromPlan`; de kan ikke slettes/drejes/trækkes i endepunkter. Flyttes én, flyttes hele planen. Sletning af et planrum fjerner det fra planen (`ops.deleteItems`).
- `src/view3d/`: three.js, lazy-loaded.
  - `build.ts` bygger objekter pr. element; 3D-enheder er meter, y op, plan-y → z.
  - `Scene3D.ts` genbruger objekter, hvis afhængighederne er de samme referencer (immer), og står for valg og træk (gesture → mutateTransient → endGesture).
  - `window.__strl3d` giver adgang i tests.
- Brugeren valgte (nov. 2026):
  - 3D skal bruges både til at se projektet og til at tjekke placering og kabelføring.
  - Redigering i 3D er ønsket.
  - Kabler går vandret i én føringshøjde og lodret til symbolerne.
  - Plane lofter først; skrå lofter/tagetage kommer senere.
- `src/calc/`: fase 2.
  - `tables.ts`: tabelværdier fra DS/HD 60364-5-52/4-41.
    - Rettelser og "verificeret"-status gemmes i localStorage (`stromlinje.tabeller.v1`) og gælder alle projekter.
    - Værdierne er indtastet efter bedste viden og er IKKE verificeret, før ejeren markerer dem.
  - `dimension.ts`: beregning pr. gruppe (Ib, Iz, spændingsfald via korteste vej fra tavle, Zs/Ik/Ia) og checks med henvisninger.
  - `materials.ts`: materialeliste og CSV.
  - `izData.ts`: strømværdier genereret fra DS 183, tabel B.52.2–B.52.13 (Cu/Al, A1…D2 og E).
  - `zones.ts`: områder 0/1/2 i baderum (701.30).
    - Badekar/brusebassin er rum af typen 'badekar'/'brusebassin'; symbolet 'bruser' betyder bruser uden bassin.
    - Zonerne klippes af baderummets polygon (konveks).
  - `rules.ts`: automatiske regler (id, område, henvisning, egne ord).
    - `runRules` giver fund med `items` til "Vis".
    - Regelparametre ligger i tabellen 'regel-parametre' (RP-indeks).
  - `checklist.ts`: manuelle tjeklistepunkter med `when`-betingelse. Status gemmes i `project.checklist`.
  - Regler kan slås fra pr. projekt via `project.ruleOverrides`.
- `src/calc/dc.ts`: lavvolt (v0.7).
  - `Project.dcSupplies` (DcSupply: spænding, mærkestrøm, SELV/PELV, gruppe, tavle, DC-sikring, virkningsgrad).
  - Enheder/kabler har `dcSupplyId`; sensorer har `controllerId` og `props.port/currentMa/minVoltageV`. Kabler kan have `bus`.
  - Symboler med `lowVoltage` (kategori "Lavvolt og styring"); `controller` = styring. Placering giver aktiv forsyning (`editorStore.activeDcSupplyId`), ellers den eneste.
  - `calcDcSupply`: korteste vej fra tavlen over forsyningens kabler, strøm pr. kabel = sum bagved, spænding = U − I·2ρL/A. `dcInputW` lægges til den fødende gruppes Ib.
  - Tabeller 'lavvolt' (LV-indeks) og 'iz-lavvolt'. Regler 'lv-*' i rules.ts; `parallelLengthMm` finder nærføring til 230 V.
  - Shelly Plus Uni og i4 DC er `lowVoltage`-produkter (værter: styring, sensor-*, dåse). Sensor som indgang på en 230 V-Shelly giver fejl.
- `src/prices/`: fase 4 (v0.8).
  - `pricebook.ts`: PriceBook (items pr. EL-nr. med quotes pr. grossist 'lm'|'solar'|'dahl', dato), `normEl`, `parsePrice` (dansk/engelsk), `priceFor` (låst eller billigste), `applyImport`, `searchItems`, link-skabeloner med {elnr}.
  - `store.ts` (`usePrices`): indlæses ved start, gemmes 400 ms efter ændring via `platform.writePricebook` (Electron: userData/prisbog.json + prisbog.backup.json; browser: localStorage). `flushPrices` ved lukning.
  - `importFile.ts`: CSV (separator- og tegnsæt-gæt) og .xlsx (fflate + regex-XML), `guessHeaderRow`, `guessMapping`, `rowsFromTable`. Kolonnevalg huskes pr. grossist (`book.mappings`).
  - `pricing.ts`: pris pr. materialelinje og totaler. Låst grossist i `materials.overrides[key].supplier` / `ExtraMaterial.supplier`. Linjer uden EL-nr.: `price` på override/extra.
  - Varelinks/EAN: `PriceItem.links/ean` (med EL-nr.) eller `override.links/ean` (uden). `openTarget` vælger gemt link → EL-nr. → EAN → betegnelse; `parsePastedRefs` finder link (grossist ud fra domæne), EAN og EL-nr./LM-nr. i indsat tekst.
  - Sider: `PricesPage.tsx` (+ `PriceImportDialog.tsx`), priser i `MaterialsPage.tsx`.
- `src/smart/`: smarthome.
  - `catalog.ts`: produkter med vejledende mærkedata. Ejerens rettelser ligger i localStorage `stromlinje.smartprodukter.v1`.
  - `check.ts`: belastning pr. kanal. `links.ts`: forbindelser (vært → last/indgang).
  - Moduler gemmes i `Device.smart`.
  - Valg på tegningen sker via `editorStore.smartPick` (controller.smartPickClick).
  - `ops.deleteItems`/`pasteItems` holder forbindelserne i orden.
- `src/pages/`: Tavle, Materialeliste, Regeltjek og Tabelværdier (`editorStore.section`). Tegnegenveje er slået fra uden for tegnesiden.
- Udskrift: `printDocument()` (dokumentsider, der flyder over flere sider) og arkudskrift. I Electron sættes vinduets baggrund hvid under printToPDF (ellers bliver margener grå).
- `src/panels/`: brugerfladen. `src/print/`: sidelayout og PDF via `webContents.printToPDF`.
- `src/platform/`: Electron-bro (`window.stromlinje`) med browser-fallback.
- `electron/main.ts`:
  - Filer serveres via den egne protokol `app://bundle/`.
  - User-Agent skal være ASCII (ellers fejler protokollen pga. "ø").
  - Rummer IPC til fil-dialoger, gendannelse og `--selftest`.
- Projektfil: JSON med `format: 'stromlinje-project'` og `formatVersion`. Ændres formatet, skal `parseProject` migrere ældre filer.
- `window.__strl` giver adgang til stores fra DevTools (F12) og Playwright-tests.
