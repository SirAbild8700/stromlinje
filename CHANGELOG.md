# Ændringer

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
