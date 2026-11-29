# Ændringer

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
