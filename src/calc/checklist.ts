/**
 * Tjekliste til de krav, som programmet ikke kan se på tegningen.
 * Teksterne er skrevet med egne ord og henviser til BEK 1082 og DS/HD 60364.
 */
import type { Project } from '../model/types';

export type ChecklistArea =
  | 'Tavle og mærkning'
  | 'Kabler og fastgørelse'
  | 'Forbindelser og jording'
  | 'Bad og bruser'
  | 'Jordkabler'
  | 'Særlige installationer'
  | 'Smarthome'
  | 'Lavvolt (SELV/PELV)'
  | 'Tag og udhæng'
  | 'Bolig'
  | 'Ændringer af eksisterende installation'
  | 'Verifikation';

export interface ChecklistItem {
  id: string;
  area: ChecklistArea;
  text: string;
  ref: string;
  /** Hvornår punktet er relevant. Mangler: altid. */
  when?: (p: Project) => boolean;
}

const hasRouting = (p: Project, r: string) => p.sheets.some((s) => s.cables.some((c) => c.routing === r));
const hasSymbol = (p: Project, pred: (id: string) => boolean) => p.sheets.some((s) => s.devices.some((d) => pred(d.symbolId)));
const hasRoom = (p: Project, t: string) => p.sheets.some((s) => s.rooms.some((r) => r.type === t));
const isDwelling = (p: Project) => (p.settings.building?.kind ?? 'enfamiliehus') !== 'andet';
const isChange = (p: Project) => p.settings.building?.installation === 'ændring';
const hasLv = (p: Project) => (p.dcSupplies?.length ?? 0) > 0 || p.sheets.some((s) => s.devices.some((d) => d.dcSupplyId));
const hasRoof = (p: Project) => p.sheets.some((s) => !!s.roof);
const hasTrussBoxes = (p: Project) => p.sheets.some((s) => s.devices.some((d) => d.roofMount === 'underflange' || d.roofMount === 'overflange'));
const hasSoffit = (p: Project) => p.sheets.some((s) => s.devices.some((d) => d.roofMount === 'udhæng'));
const hasPart = (p: Project, kind: string) => (p.boardParts ?? []).some((x) => x.kind === kind);
const hasSmart = (p: Project) => p.sheets.some((s) => s.devices.some((d) => (d.smart?.length ?? 0) > 0 || d.symbolId.startsWith('smart-')));

export const CHECKLIST: ChecklistItem[] = [
  // Tavle og mærkning
  { id: 'tavle-plads', area: 'Tavle og mærkning', text: 'Er tavlen over 1 m bred eller høj, er der mindst 1 m fri plads foran den i hele bredden og op til mindst 2 m.', ref: 'BEK 1082 § 29' },
  { id: 'tavle-maerkning', area: 'Tavle og mærkning', text: 'Koblings- og beskyttelsesudstyr er mærket entydigt med, hvilke dele af installationen det betjener (gruppefortegnelse).', ref: 'BEK 1082 §§ 30 og 36, stk. 2' },
  { id: 'tavle-maks-in', area: 'Tavle og mærkning', text: 'Ved hver overstrømsbeskyttelse er største tilladte mærkestrøm (eller indstilling) mærket holdbart.', ref: 'BEK 1082 § 31' },
  { id: 'adskillelse', area: 'Tavle og mærkning', text: 'Hele installationen og hver strømkreds kan afbrydes og adskilles fra alle spændingsførende ledere.', ref: 'BEK 1082 § 33; DS/HD 60364-4-46' },
  { id: 'advarselsskilte', area: 'Tavle og mærkning', text: 'Der er opsat advarselsskilte, hvor det er nødvendigt af sikkerhedsgrunde.', ref: 'BEK 1082 § 36, stk. 1' },
  { id: 'tn-c', area: 'Tavle og mærkning', text: 'Efter første tavle/fordelingspunkt er PE og N adskilt (ikke TN-C i bygningen).', ref: 'BEK 1082 § 28' },
  { id: 'tavle-spd-data', area: 'Tavle og mærkning', text: "Overspændingsbeskyttelsens data passer til installationen: spændingen den tåler (Uc), beskyttelsesniveauet (Up) og den forsikring, databladet kræver foran den.", ref: 'DS/HD 60364-5-534, 534.4.4 og 534.4.5', when: (p) => hasPart(p, 'spd') },
  { id: 'tavle-omskifter-type', area: 'Tavle og mærkning', text: 'Omskifteren mellem nettet og den anden forsyning bryder, før den slutter (0-stilling mellem I og II), eller er tvangskoblet, så forsyningerne aldrig kan komme i parallel.', ref: 'DS/HD 60364-5-551, 551.6.1; DS/HD 60364-4-46, 463.1.4', when: (p) => hasPart(p, 'omskifter') },
  { id: 'tavle-generator-jord', area: 'Tavle og mærkning', text: 'Ved drift fra den anden forsyning (fx generator) er der stadig fejlbeskyttelse: nul og jord er forbundet som planlagt, og fejlstrømsafbryderne virker – også uden falske udkoblinger fra parallelle nul-jord-forbindelser.', ref: 'DS/HD 60364-5-551, 551.4 og 551.6.2', when: (p) => hasPart(p, 'omskifter') },
  { id: 'tavle-omskifter-maerkning', area: 'Tavle og mærkning', text: 'Omskifterens stillinger er mærket (I = nettet, 0 = fra, II = den anden forsyning), og der er skilt om, at tavlen kan have spænding fra to forsyninger.', ref: 'DS/HD 60364-5-51, 514.1; BEK 1082 § 36, stk. 1', when: (p) => hasPart(p, 'omskifter') },

  // Kabler og fastgørelse
  { id: 'fast-understoettet', area: 'Kabler og fastgørelse', text: 'Kabler, der ikke er understøttet i hele længden, er fastgjort med passende mellemrum efter producentens anvisning, så de ikke beskadiges af egen vægt.', ref: 'DS/HD 60364-5-52, 522.8.4; BEK 1082 § 18, stk. 2' },
  { id: 'fast-lodret', area: 'Kabler og fastgørelse', text: 'Lodrette forløb er fastgjort, så kablerne ikke udsættes for skadeligt træk fra egen vægt.', ref: 'DS/HD 60364-5-52, 522.8.5' },
  { id: 'fast-materiel', area: 'Kabler og fastgørelse', text: 'Fastgørelsesmateriellet (clips, bøjler, binder) beskadiger ikke kablerne, og kabelbæringer har ingen skarpe kanter.', ref: 'DS/HD 60364-5-52, 522.8.11 og 522.8.12' },
  { id: 'boejeradius', area: 'Kabler og fastgørelse', text: 'Alle bøjninger har så stor radius, at kabler og afslutninger ikke beskadiges.', ref: 'DS/HD 60364-5-52, 522.8.3' },
  { id: 'gulv-loft', area: 'Kabler og fastgørelse', text: 'Kabler under gulve og over lofter ligger, så de ikke beskadiges af gulv, loft eller deres fastgørelser.', ref: 'DS/HD 60364-5-52, 522.6.3' },
  { id: 'gennemfoering', area: 'Kabler og fastgørelse', text: 'Kabler gennem faste skillevægge er beskyttet mod mekanisk beskadigelse (rør, bøsning eller lignende).', ref: 'DS/HD 60364-5-52, 522.8.14' },
  { id: 'roer-foer-traek', area: 'Kabler og fastgørelse', text: 'Rør og lukkede kanaler i konstruktioner var færdigmonteret, før kablerne blev trukket. Der er ikke brugt silikoneholdigt glidemiddel.', ref: 'DS/HD 60364-5-52, 522.8.1 og 522.8.2' },
  { id: 'nedhaengt', area: 'Kabler og fastgørelse', text: 'Fast installation til nedhængte armaturer er udført med bøjelige ledere (medmindre der hverken er vibration eller bevægelse).', ref: 'DS/HD 60364-5-52, 522.7.2' },
  { id: 'kapsling-bibeholdt', area: 'Kabler og fastgørelse', text: 'Materiellets kapslingsklasse er bibeholdt efter indføring af kabler.', ref: 'DS/HD 60364-5-52, 522.6.4' },
  { id: 'braendspredning', area: 'Kabler og fastgørelse', text: 'Gennemføringer i brandadskillelser er tætnet, så brandmodstanden bevares.', ref: 'DS/HD 60364-5-52, 527' },
  { id: 'naerfoering', area: 'Kabler og fastgørelse', text: 'Afstand til andre installationer (vand, varme, gas, data) er passende, så de ikke påvirker hinanden.', ref: 'BEK 1082 §§ 21–22; DS/HD 60364-5-52, 528' },

  // Forbindelser og jording
  { id: 'forbindelser', area: 'Forbindelser og jording', text: 'Alle samlinger giver varig kontakt, har tilstrækkelig mekanisk styrke og sidder i egnede kapslinger, der er tilgængelige for eftersyn.', ref: 'BEK 1082 §§ 23 og 37; DS/HD 60364-5-52, 526' },
  { id: 'afslutning', area: 'Forbindelser og jording', text: 'Ved tilslutningssteder slutter den faste installation i en dåse, roset, afbryder, stikkontakt eller lukket forbindelsesrum.', ref: 'BEK 1082 § 38' },
  { id: 'groen-gul', area: 'Forbindelser og jording', text: 'Beskyttelseslederen er grøn/gul, og grøn/gul bruges kun til beskyttelsesleder.', ref: 'BEK 1082 § 39' },
  { id: 'hovedjord', area: 'Forbindelser og jording', text: 'Der er en hovedjordklemme med udligningsforbindelser, jordingsleder og beskyttelsesledere.', ref: 'BEK 1082 § 40; DS/HD 60364-5-54' },
  { id: 'lampeudtag', area: 'Forbindelser og jording', text: 'Lampeudtag til ikke-fastmonterede armaturer har faste klemmer, DCL eller lampestik/stikkontakt.', ref: 'BEK 1082 § 58', when: (p) => hasSymbol(p, (id) => id.startsWith('lampe')) },

  // Bad og bruser
  { id: 'bad-udligning', area: 'Bad og bruser', text: 'Der er lokal supplerende potentialudligning, der forbinder beskyttelseslederen med tilgængelige fremmede ledende dele (fx metalrør).', ref: 'DS/HD 60364-7-701, 701.415.2', when: (p) => hasRoom(p, 'baderum') },
  { id: 'bad-kabeldybde', area: 'Bad og bruser', text: 'Kabler i vægge, der afgrænser område 0, 1 og 2, ligger på overfladen eller mindst 5 cm inde i væggen (ellers med RCD 30 mA og PE, jordet metalkappe eller mekanisk beskyttelse).', ref: 'DS/HD 60364-7-701, 701.512.3', when: (p) => hasRoom(p, 'baderum') },
  { id: 'bad-omraade1-kabel', area: 'Bad og bruser', text: 'Kabler til materiel i område 1 er ført lodret fra oven eller vandret gennem væggen bag apparatet (over karret), eller nedefra/gennem tilstødende væg (under karret).', ref: 'DS/HD 60364-7-701, 701.512.3 a)', when: (p) => hasRoom(p, 'baderum') },
  { id: 'bad-gulvvarme', area: 'Bad og bruser', text: 'Gulvvarme i baderum har metalkappe, metalkapsling eller finmasket net forbundet til beskyttelseslederen (separat strømkreds må ikke bruges).', ref: 'DS/HD 60364-7-701, 701.753', when: (p) => hasRoom(p, 'baderum') && hasSymbol(p, (id) => id === 'gulvvarme') },

  // Jordkabler
  { id: 'jord-roed', area: 'Jordkabler', text: 'Dækplader, rør og U-profiler af plast og markeringsbånd er røde. Dækplader mindst 100 mm brede og bånd mindst 25 mm brede og 0,3 mm tykke, med teksten ELKABEL (mindst 10 mm høje bogstaver, højst 200 mm mellem teksterne).', ref: 'BEK 1082 § 42', when: (p) => hasRouting(p, 'i jord') },
  { id: 'jord-opfoering', area: 'Jordkabler', text: 'Kabler, der føres op af jorden, er beskyttet over og under jorden med jern-/stålrør, kabeljern eller plastrør for mindst 0,6 MPa.', ref: 'BEK 1082 § 41, stk. 4', when: (p) => hasRouting(p, 'i jord') },

  // Særlige installationer
  { id: 'elbil-ladestroem', area: 'Særlige installationer', text: 'Ladestanderens maksimale ladestrøm kan kun ændres med nøgle eller værktøj.', ref: 'DS/HD 60364-7-722, 722.311', when: (p) => hasSymbol(p, (id) => id === 'elbil') },
  { id: 'elbil-alle-poler', area: 'Særlige installationer', text: 'RCD’en til ladestanderen afbryder alle spændingsførende ledere.', ref: 'DS/HD 60364-7-722, 722.531.3.1', when: (p) => hasSymbol(p, (id) => id === 'elbil') },
  { id: 'varme-skaerm', area: 'Særlige installationer', text: 'Varmekabler/-måtter uden fabriksmonteret jordet skærm har fået et jordet metalnet (højst 30 mm masker i gulv/loft).', ref: 'DS/HD 60364-7-753, 753.411.1', when: (p) => hasSymbol(p, (id) => id === 'gulvvarme') },
  { id: 'varme-rcd-forsinket', area: 'Særlige installationer', text: 'RCD’en til varmeenhederne er ikke tidsforsinket, og kredsene er opdelt, så normal lækstrøm ikke giver unødig udkobling.', ref: 'DS/HD 60364-7-753, 753.411.1 og 753.415.1.1', when: (p) => hasSymbol(p, (id) => id === 'gulvvarme') },

  // Smarthome
  { id: 'smart-vejledning', area: 'Smarthome', text: 'Modulerne er installeret efter producentens installationsvejledning (forsyning, tilslutning, sikring foran, omgivelsestemperatur).', ref: 'BEK 1082 § 18, stk. 2', when: hasSmart },
  { id: 'smart-plads', area: 'Smarthome', text: 'Der er plads til modulerne i dåserne (dyb dåse eller samledåse), og forbindelserne belastes ikke mekanisk.', ref: 'BEK 1082 § 37; DS/HD 60364-5-52, 526', when: hasSmart },
  { id: 'smart-varme', area: 'Smarthome', text: 'Moduler i dåser og tavle får ikke for høj temperatur (tæt pakkede dåser, høj belastning, varmeisolering).', ref: 'BEK 1082 § 8; producentens data', when: hasSmart },
  { id: 'smart-maerkning', area: 'Smarthome', text: 'Gruppefortegnelsen og mærkningen viser, hvilke kredse der styres af moduler, så de kan gøres spændingsløse ved arbejde.', ref: 'BEK 1082 §§ 30 og 36', when: hasSmart },
  { id: 'smart-net', area: 'Smarthome', text: 'Wi-Fi-dækningen er god ved alle Shelly-moduler, og Zigbee-nettet har nok strømforsynede enheder til at nå alle enheder.', ref: '—', when: hasSmart },
  { id: 'smart-ct', area: 'Smarthome', text: 'Strømtransformere til energimåling sidder om den rigtige leder og vender rigtigt, og de kan ikke berøres i tavlen.', ref: 'Producentens vejledning; BEK 1082 § 6', when: (p) => p.sheets.some((s) => s.devices.some((d) => d.smart?.some((m) => m.productId.includes('em')))) },

  // Lavvolt (SELV/PELV)
  { id: 'lv-kilde', area: 'Lavvolt (SELV/PELV)', text: 'Lavvolt-forsyningerne er sikkerhedstransformere eller strømforsyninger med sikker adskillelse (fx mærket EN 61558-2-6 eller EN 61558-2-16).', ref: 'DS/HD 60364-4-41, 414.3', when: hasLv },
  { id: 'lv-tavle', area: 'Lavvolt (SELV/PELV)', text: 'I tavlen er lavvoltledere og -klemmer adskilt fra 230 V (egen klemrække, skillevæg eller ledere isoleret for 230 V), også ved relæer og moduler med begge spændinger.', ref: 'DS/HD 60364-4-41, 414.4.1 og 414.4.2', when: hasLv },
  { id: 'lv-daaser', area: 'Lavvolt (SELV/PELV)', text: 'Lavvoltkabler og 230 V-kabler deler ikke dåser, rør eller kanaler – eller lavvoltkablerne har kappe og isolation for 230 V, eller der er skillevæg.', ref: 'DS/HD 60364-4-41, 414.4.2; DS/HD 60364-5-52, 528.1', when: hasLv },
  { id: 'lv-jord', area: 'Lavvolt (SELV/PELV)', text: 'SELV-kredse er ikke forbundet til jord eller beskyttelsesleder (heller ikke udsatte dele). PELV-kredse er jordet som planlagt.', ref: 'DS/HD 60364-4-41, 414.4.1 og 414.4.4', when: hasLv },
  { id: 'lv-overstroem', area: 'Lavvolt (SELV/PELV)', text: 'DC-siden er beskyttet mod overbelastning: forsyningens strømbegrænsning eller en DC-sikring passer til det tyndeste kabel.', ref: 'DS/HD 60364-4-43, 433.1', when: hasLv },
  { id: 'lv-maerkning', area: 'Lavvolt (SELV/PELV)', text: 'Lavvolt-forsyningerne er mærket i tavlen (navn, spænding, hvad de forsyner) og står i gruppefortegnelsen under den gruppe, der føder dem.', ref: 'BEK 1082 §§ 30 og 36', when: hasLv },
  { id: 'lv-stik', area: 'Lavvolt (SELV/PELV)', text: 'Eventuelle stik til lavvoltkredsene kan ikke sættes i stikkontakter til andre spændinger, og SELV-stik har ingen jordkontakt.', ref: 'DS/HD 60364-4-41, 414.4.3', when: hasLv },

  // Tag og udhæng
  { id: 'loft-adgang', area: 'Tag og udhæng', text: 'Der er adgang til loftrummet (lem og gangbro/fast underlag), så dåserne på spærene kan efterses.', ref: 'DS/HD 60364-5-52, 526.3', when: hasTrussBoxes },
  { id: 'loft-daaser-fast', area: 'Tag og udhæng', text: 'Dåserne er skruet fast på spærene, og kablerne er fastgjort og ført ind med aflastning.', ref: 'BEK 1082 § 18, stk. 2; DS/HD 60364-5-52, 522.8 og 526', when: hasTrussBoxes },
  { id: 'loft-kabler', area: 'Tag og udhæng', text: 'Kabler i loftrummet ligger, så de ikke beskadiges af færdsel, isolering eller spærenes samlinger (fx over gangzoner er de beskyttet).', ref: 'DS/HD 60364-5-52, 522.6 og 522.8', when: hasRoof },
  { id: 'loft-isolering', area: 'Tag og udhæng', text: 'Kabler, der er dækket af isolering, er dimensioneret for det (installationsmetode/korrektion for varmeisolering).', ref: 'DS/HD 60364-5-52, 523 og tabel B.52.1 (varmeisolering)', when: hasRoof },
  { id: 'loft-damp', area: 'Tag og udhæng', text: 'Gennemføringer i loftets dampspærre (loftudtag, spots, kabler) er tætnet efter producentens anvisning.', ref: 'Producentens anvisning; byggeriets fugtkrav', when: hasRoof },
  { id: 'udhaeng-kapsling', area: 'Tag og udhæng', text: 'Spots, sensorer og stik i udhænget er egnet til udendørs brug (kapslingsklasse, UV-bestandighed), og kabelindføringen holder vandet ude.', ref: 'DS/HD 60364-5-51, 512.2; DS/HD 60364-5-52, 522.3', when: hasSoffit },
  { id: 'udhaeng-spot-varme', area: 'Tag og udhæng', text: 'Indbyggede spots i udhænget har den afstand til brændbart materiale og isolering, som producenten kræver.', ref: 'DS/HD 60364-4-42, 421; producentens montagevejledning', when: hasSoffit },

  // Bolig
  { id: 'bolig-placering', area: 'Bolig', text: 'Beskyttelsesudstyret sidder i den bolig, det hører til (eller i et rum, der hører til boligen, uden adgang via fællesarealer).', ref: 'BEK 1082 § 55, stk. 1 og 3', when: isDwelling },
  { id: 'bolig-pe', area: 'Bolig', text: 'Beskyttelseslederen er ført frem til transportabelt stikkontakttilsluttet klasse I-materiel (krav i boliger opført efter 1. juli 2017).', ref: 'BEK 1082 § 54', when: isDwelling },
  { id: 'bolig-tilledning', area: 'Bolig', text: 'Antallet og placeringen af tilslutningssteder gør unødigt lange tilledninger unødvendige.', ref: 'BEK 1082 § 50', when: isDwelling },

  // Ændringer
  { id: 'aendring-belastning', area: 'Ændringer af eksisterende installation', text: 'Eksisterende materiel, der får ekstra belastning, kan klare den, og jordings- og udligningsforbindelser er tilstrækkelige.', ref: 'BEK 1082 § 62', when: isChange },
  { id: 'aendring-regler', area: 'Ændringer af eksisterende installation', text: 'De ændrede dele er udført efter de regler, der gælder nu.', ref: 'BEK 1082 § 25, stk. 2', when: isChange },
  { id: 'aendring-sikkerhed', area: 'Ændringer af eksisterende installation', text: 'Ændringerne forringer ikke sikkerheden i den eksisterende installation.', ref: 'BEK 1082 § 67', when: isChange },
  { id: 'aendring-tavle', area: 'Ændringer af eksisterende installation', text: 'Udvidelser uden for den eksisterende tavles kapsling, eller en flyttet tavle, følger de nugældende krav.', ref: 'BEK 1082 § 68', when: isChange },
  { id: 'aendring-rcd', area: 'Ændringer af eksisterende installation', text: 'Eksisterende stikkontakter op til 16 A og andre tilslutningssteder op til 20 A er omfattet af RCD ≤ 30 mA.', ref: 'BEK 1082 § 61', when: isChange },

  // Verifikation
  { id: 'verifikation', area: 'Verifikation', text: 'Installationen er verificeret med eftersyn, afprøvning og rapportering, før den tages i brug.', ref: 'BEK 1082 § 75; DS/HD 60364-6' },
];

export const CHECKLIST_AREAS: ChecklistArea[] = [
  'Tavle og mærkning',
  'Kabler og fastgørelse',
  'Forbindelser og jording',
  'Bad og bruser',
  'Jordkabler',
  'Særlige installationer',
  'Smarthome',
  'Lavvolt (SELV/PELV)',
  'Tag og udhæng',
  'Bolig',
  'Ændringer af eksisterende installation',
  'Verifikation',
];

export function applicableChecklist(p: Project): ChecklistItem[] {
  return CHECKLIST.filter((i) => !i.when || i.when(p));
}
