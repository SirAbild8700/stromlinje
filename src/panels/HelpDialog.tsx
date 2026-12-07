import { useEffect, useState } from 'react';
import { platform } from '../platform/platform';
import { useEditor } from '../store/editorStore';

const KEYS: [string, string][] = [
  ['V', 'Vælg og flyt'],
  ['H / mellemrum + træk / midterste musetast', 'Panorér'],
  ['Musehjul', 'Zoom'],
  ['W', 'Væg – klik punkter, skriv længde + Enter'],
  ['D / N', 'Dør / vindue'],
  ['U', 'Rum – klik inde mellem væggene (eller tegn hjørnerne)'],
  ['P', 'Rumplan – rum ud fra indvendige mål (klik ved siden af et rum for at tilføje det næste)'],
  ['S', 'Symbol (vælg i paletten)'],
  ['I', 'Inventar – klik start og slut langs væggen (række) eller ét klik pr. modul'],
  ['K', 'Kabel – klik fra symbol til symbol'],
  ['T', 'Tekst'],
  ['M', 'Mål'],
  ['L', 'Kalibrér plantegning'],
  ['Esc', 'Afbryd / tilbage til Vælg'],
  ['Enter / dobbeltklik / højreklik', 'Afslut væg, kabel eller rum'],
  ['Vægge, kabler, rum, mål', 'Låst til vandret/lodret (nord-syd/øst-vest) fra start'],
  ['Shift (mens du tegner)', 'Vinkel i trin af 15° (fx 30°, 45°, 60°)'],
  ['Tast 3,6m<30 + Enter', 'Præcis længde og vinkel (0° = øst, 90° = nord). Kun vinkel: <30. Kun længde: 3,6m'],
  ['F8 / F9 / F3', 'Fri vinkel ↔ vandret/lodret / gitter-snap / objekt-snap'],
  ['F4', 'Skjul/vis panelet til højre (egenskaber m.m.)'],
  ['R / Shift+R', 'Drej valgte 90° / −90°'],
  ['Piletaster (Shift)', 'Flyt valgte et gitterspring (10×)'],
  ['Delete', 'Slet valgte'],
  ['Ctrl+Z / Ctrl+Y', 'Fortryd / annuller fortryd'],
  ['Ctrl+C / Ctrl+X / Ctrl+V / Ctrl+D', 'Kopiér / klip / sæt ind / dupliker'],
  ['Ctrl+A', 'Vælg alt'],
  ['Ctrl+S / Ctrl+Shift+S', 'Gem / gem som'],
  ['Ctrl+O / Ctrl+N', 'Åbn / nyt projekt'],
  ['Ctrl+P', 'Udskriv / gem som PDF'],
  ['Home / Z', 'Zoom til alt / zoom til valgte'],
  ['3D: venstre træk / højre træk / hjul', 'Drej / panorér / zoom'],
  ['3D: træk i symbol', 'Flyt langs væggen og op/ned (Alt: kun højde)'],
  ['3D: træk i kabel', 'Ændr føringshøjden'],
];

export function HelpDialog() {
  const show = useEditor((s) => s.showHelp);
  const [version, setVersion] = useState('');
  useEffect(() => {
    void platform.getVersion().then(setVersion);
  }, []);
  if (!show) return null;
  const close = () => useEditor.getState().set({ showHelp: false });
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal wide" role="dialog" aria-label="Hjælp">
        <h3>Strømlinje – hjælp</h3>
        <div className="help-grid">
          <div>
            <h4>Kom i gang</h4>
            <ol>
              <li>
                Fanerne øverst følger arbejdsgangen: Tegning, Tavle (gruppeskema, tavledesign og strømveje), Kontrol (regeltjek) og Indkøb
                (materialeliste og varer). Tallene ved fanerne viser fejl og advarsler i regeltjekket og linjer uden pris. Egenskaber for et symbol er
                delt i faner – Generelt, Komponenter, Ledere, Smarthome og Vare – og en prik betyder fejl eller advarsel. Træk i panelets venstre kant
                for at gøre det bredere (dobbeltklik: standardbredde), og skjul det med › eller F4, så tegningen får hele bredden.
              </li>
              <li>Indlæs plantegningen (Fil → Indlæs plantegning) og angiv målestok, eller tegn væggene selv med W.</li>
              <li>
                Har du målt rummene op indvendigt, så brug Rumplan (P): skriv hvert rums mål (fx 4,1 x 2,3) og hvilken side af det forrige rum, det
                ligger på. Programmet tegner væggene og retter tykkelserne, så de indvendige mål passer. Udvendige mål og kendte vægtykkelser kan
                skrives i fanen Rumplan. En side uden nabo-rum kan gøres til fx indervæg (i rummets dialog, i tabellen "Sider uden nabo-rum" eller
                ved at klikke på væggen).
              </li>
              <li>
                Rum i fri hånd med indvendige mål: vælg Rum → "Hjørner" og sæt flueben ved "Lav vægge udenom", og klik eller tast de indvendige
                hjørner (fx 3,6m og 2,4m&lt;30). Væggene lægges udenom, og ligger rummet op ad rumplanen, følger det med, når planen rettes. Med
                væg-værktøjet kan du vælge "Indvendige mål" i stedet for "Mål til midte".
              </li>
              <li>Sæt døre og vinduer i med D og N.</li>
              <li>Tryk U og klik inde mellem væggene for at oprette et rum. Angiv rumtype (fx baderum) – det bruges til regeltjekket.</li>
              <li>Opret grupperne under fanen Grupper, og gør den gruppe aktiv, du arbejder på.</li>
              <li>Placér symboler fra paletten. Vægsymboler sætter sig selv på væggen.</li>
              <li>Tegn kabler med K fra symbol til symbol. Angiv føring og fastgørelse i Egenskaber.</li>
              <li>Se det hele i 3D med knapperne 2D / 2D | 3D / 3D øverst til højre. Træk i symboler og kabler i 3D for at ændre højder.</li>
              <li>
                Tag: Fil → "Opret saddeltag" lægger et saddeltag med gitterspær over ydervæggene. Ret hældning, udhæng og spærafstand under
                Egenskaber (intet valgt). Sæt dåser på spærene ved at vælge "Underflange" eller "Skråspær" i værktøjslinjen. Alt, du placerer under
                udhænget, sidder i beklædningen med den rigtige højde.
              </li>
              <li>
                Komponenter: stikkontakter og afbrydere får automatisk et standardsæt af dele (indsats, tangent, ramme og underlag), som vises i 3D.
                Ret delene under Egenskaber → Komponenter – fx panelunderlag i stedet for indmuringsdåse – og gem dem som dit standardsæt. Vælg flere og
                tryk "Saml i fælles ramme" for fx stikkontakt + afbryder i én ramme, eller brug "+ Symbol i samme ramme" for fx en trykknap under en
                korrespondanceafbryder. Modulerne sidder under hinanden som efter dansk standard (kan ændres). Symboler i samme ramme deler dåse, så
                lederne imellem dem forbindes uden kabel. Med "+ Indsats med funktion" (fx en afbryder i en stikkontakt) får indsatsen egne klemmer
                i samme symbol, og "Saml til ét symbol" lægger en fælles ramme sammen. Mangler en del, bliver komponenten rød i 3D og får et rødt "!" i 2D.
              </li>
              <li>Smarthome: vælg en afbryder, et lampeudtag, en dåse eller tavlen, og tilføj et Shelly-/Zigbee-modul under Egenskaber → Smarthome. Forbind kanaler og indgange ved at klikke på tegningen.</li>
              <li>
                Lavvolt (fx 24 V DC): opret forsyningen under Grupper → Lavvolt-forsyninger, placér sensorer og styringer fra gruppen "Lavvolt og
                styring", og tegn 24 V-kablerne (fx LiYY) fra tavlen ud til sensorerne. Programmet regner belastning og spænding ved hver sensor.
              </li>
              <li>
                Grossister: knapperne LM / Solar / Dahl i materialelisten åbner varen i din browser (gemt link, EL-nr., EAN eller betegnelse). Med 🔗
                kan du sætte adressen og teksten fra en vareside ind, så går knappen direkte til varen. Priser kan skrives i listen eller importeres
                under Indkøb → Varer → Alle priser; materialelisten viser beløb og total ekskl. og inkl. moms.
              </li>
              <li>
                Tavle → Tavledesign: opret tavlen ud fra projektet, træk komponenterne rundt på skinnerne, og tryk "Foreslå ledninger". Vælg lederføring
                (bundter, kabelkanaler, bag skinnen, buede eller lige), og træk i knækpunkterne. Pladsen og et vejledende varmetab vises til højre. Med 3D
                ser du tavlen i dybden – gør komponenterne gennemsigtige for at se lederne bag DIN-skinnen.
              </li>
              <li>
                Samtidighed: skriv maks. effekt og evt. typisk effekt på apparaterne. Gruppens belastning regnes af den typiske effekt, og
                tavlesiden viser belastningen pr. fase mod stikledningen – med forslag til en bedre fasefordeling.
              </li>
              <li>
                Fastgørelse: vælg føringsvej og fastgørelse på kablet. Antal clips, meter kanal (med hjørner, T-stykker, endestykker og skruer), rør
                med rørclips og kabelbakke med ophæng står ved kablet og kommer med i materialelisten.
              </li>
              <li>
                Inventar (I): vælg fx "Underskabe med bordplade", og klik ved rækkens start og slut langs væggen – eller ét modul ad gangen. Ret
                modulerne (skuffer, opvasker, vask, kogeplade, ovn …) under Egenskaber, og tryk "Foreslå el". Stikkontakter over bordpladen følger
                bordhøjden, og regeltjekket tæller stikkene ved bordpladen.
              </li>
              <li>
                Ledere og strøm: programmet forbinder lederne automatisk. Vælg et symbol, og tryk "Forbind ledere…" under Egenskaber → Ledere for at se ind i
                dåsen og rette forbindelserne. Under Tavle → Strømveje ses skemaet; tryk "Sæt strøm på" (eller "Strøm" nederst på tegningen), og klik på afbryderne for at se
                lamperne lyse. Kortslutninger, jordfejl og løse eller forkerte ledere vises med det samme.
              </li>
              <li>
                Find ting på tegningen: tryk "⌖ Vis" ud for en linje i materialelisten – så markeres kablerne/symbolerne, der zoomes ind, og
                resten nedtones. Med "Filter" nederst kan du vise kun bestemte kabeltyper, symboler, grupper eller materialelinjer (resten nedtonet
                eller skjult, også i 3D og ved udskrift, hvis du vil). "Find alle" i Egenskaber markerer alle af samme slags.
              </li>
              <li>
                Varer: dine faste varer (afbrydere, stik, sikringer, kabler …) med EL-nr., priser og data ligger under Indkøb → Varer → Mine varer, og
                alle priser under Varer → Alle priser. Det, du retter i materialelisten (navn, EL-nr., pris …), gemmes som vare og gælder alle projekter
                – vælg "Rettelser kun i dette projekt" under ⋯ for at rette en linje kun her. En vare kan være standard for sit symbol; er den et sæt
                af dele, er den symbolets standardsæt ("Gem som standardsæt" under Komponenter). Når du retter en vare, følger symbolerne med; felter
                rettet på det enkelte symbol bliver, som de er.
              </li>
              <li>
                Mine data (Fil → Mine data): prisbog, katalog (med standardsæt), tabelværdier og smarthome-produkter ligger i én mappe (standard
                Dokumenter\Strømlinje). Den første ændring hver dag gemmer en backup (30 dage), som kan gendannes. "Eksportér alt" gemmer alt i én
                fil; "Indlæs og flet" lægger en fil sammen med dine data – det nyeste vinder.
              </li>
              <li>Udskriv eller gem som PDF med Ctrl+P.</li>
              <li>Under Tavle → Gruppeskema ser du gruppefortegnelsen med beregninger, under Indkøb → Materialeliste hvad der skal købes. Tjek tabelværdierne under Fil → Tabelværdier.</li>
              <li>Under Kontrol ser du, om installationen overholder BEK 1082 og DS/HD 60364, og du kan gå tjeklisten igennem. Tegn badekar/brusebassin som rum (eller placér symbolet Bruser) for at få tjekket baderummet.</li>
            </ol>
          </div>
          <div>
            <h4>Tastaturgenveje</h4>
            <table className="keys">
              <tbody>
                {KEYS.map(([k, v]) => (
                  <tr key={k}>
                    <td>
                      <kbd>{k}</kbd>
                    </td>
                    <td>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="muted small">
          Version {version}. Projekter gemmes som .strl-filer på din computer. Ikke-gemte ændringer gemmes løbende til gendannelse.
        </p>
        <div className="modal-buttons">
          <button className="primary" onClick={close}>
            Luk
          </button>
        </div>
      </div>
    </div>
  );
}
