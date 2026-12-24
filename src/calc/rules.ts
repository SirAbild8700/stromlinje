/**
 * Automatisk regeltjek efter BEK 1082 og DS/HD 60364 (DS-håndbog 183:2019).
 * Reglerne er beskrevet med egne ord og henviser til paragraf/afsnit – standardteksten er ikke gengivet.
 */
import { sheetUnits } from '../assembly/units';
import type { BuildingSettings, ItemRef, Project } from '../model/types';
import type { CheckLevel } from './dimension';
import type { Tables } from './tables';
import type { BathZone } from './zones';
import { sheetZones } from './cache';
import type { RuleCtx } from './ruleset/context';
import { uniqItems } from './ruleset/helpers';
import { protectionRules } from './ruleset/protection';
import { roomsRules } from './ruleset/rooms';
import { bathRules } from './ruleset/bath';
import { installationRules } from './ruleset/installation';
import { smartRules } from './ruleset/smart';
import { componentsRules } from './ruleset/components';
import { roofRules } from './ruleset/roof';
import { lowvoltRules } from './ruleset/lowvolt';
import { boardRules } from './ruleset/board';
export { ipWater, roomOf } from './ruleset/helpers';

export type RuleArea =
  | 'Beskyttelse og RCD'
  | 'Grupper og stikkontakter'
  | 'Dimensionering'
  | 'Bad og bruser'
  | 'Kabler og fastgørelse'
  | 'Jordkabler'
  | 'Særlige installationer'
  | 'Smarthome'
  | 'Lavvolt (SELV/PELV)'
  | 'Komponenter'
  | 'Tag og udhæng'
  | 'Ledere og forbindelser'
  | 'Tavle og klemmer';

export const RULE_AREAS: RuleArea[] = [
  'Beskyttelse og RCD',
  'Dimensionering',
  'Grupper og stikkontakter',
  'Bad og bruser',
  'Kabler og fastgørelse',
  'Jordkabler',
  'Særlige installationer',
  'Smarthome',
  'Lavvolt (SELV/PELV)',
  'Komponenter',
  'Tag og udhæng',
  'Ledere og forbindelser',
  'Tavle og klemmer',
];

export interface RuleDef {
  id: string;
  area: RuleArea;
  title: string;
  /** Henvisning (§ eller afsnit). */
  ref: string;
  /** Kort forklaring med egne ord. */
  about: string;
}

export interface FindingItem {
  sheetId: string;
  ref: ItemRef;
}

export interface Finding {
  level: CheckLevel;
  message: string;
  items: FindingItem[];
  groupId?: string;
  /** Fund i et tavledesign (v0.32): "Vis i tavlen" markerer komponenten eller lederen. */
  board?: { boardId: string; itemId?: string; wireId?: string };
}

export interface RuleRun {
  rule: RuleDef;
  status: CheckLevel | 'ikke relevant' | 'slået fra';
  findings: Finding[];
  /** Forklaring når reglen ikke er relevant eller er slået fra. */
  note?: string;
}

export const DEFAULT_BUILDING: BuildingSettings = { installation: 'ny', kind: 'enfamiliehus' };

export const RULES: RuleDef[] = [
  {
    id: 'rcd-30',
    area: 'Beskyttelse og RCD',
    title: 'Supplerende beskyttelse med RCD ≤ 30 mA',
    ref: 'BEK 1082 § 35; DS/HD 60364-4-41, 411.3.3 og 411.3.4',
    about:
      'Stikkontakter op til 20 A og andre tilslutningssteder med sikring op til 32 A skal have RCD med højst 30 mA. I enfamiliehuse gælder det også grupper med belysning. Undtagelser findes i § 35, stk. 5.',
  },
  {
    id: 'rcd-ac',
    area: 'Beskyttelse og RCD',
    title: 'RCD type AC må ikke bruges i boliger',
    ref: 'BEK 1082 § 53',
    about: 'I boliger må RCD af type AC ikke anvendes som fejlbeskyttelse.',
  },
  {
    id: 'board-height',
    area: 'Beskyttelse og RCD',
    title: 'Placering af beskyttelsesudstyr i boligen',
    ref: 'BEK 1082 § 55, stk. 2',
    about: 'Beskyttelsesudstyr må højst sidde 2,2 m over gulv. Sidder det under 1 m, skal det være i et aflåseligt skab.',
  },
  {
    id: 'dimensioning',
    area: 'Dimensionering',
    title: 'Dimensionering af grupper',
    ref: 'DS/HD 60364-4-43, 433.1; DS/HD 60364-5-52, 523 og 525; DS/HD 60364-4-41, 411.4.4',
    about: 'Ib ≤ In ≤ Iz og I2 ≤ 1,45 Iz, spændingsfald efter anneks G og udkobling ved fejl (Zs × Ia ≤ U₀). Se detaljer på tavlesiden.',
  },
  {
    id: 'supply-load',
    area: 'Dimensionering',
    title: 'Samlet belastning og fasefordeling',
    ref: 'DS/HD 60364-1, 311.1 (største belastning og samtidighed); netselskabets stikledningssikring',
    about:
      'Grupperne lægges sammen pr. fase med deres typiske belastning og sammenlignes med stikledningens sikring. Tallet "hvis alt kører maks." viser det værste tilfælde. En jævn fasefordeling giver mindre strøm i den mest belastede fase og i nullen.',
  },
  {
    id: 'kitchen-furniture',
    area: 'Grupper og stikkontakter',
    title: 'Stikkontakter ved inventaret',
    ref: 'Hvidevarernes installationsvejledning; DS/HD 60364-5-51, 512.2 (vand); BEK 1082 § 57, stk. 2',
    about:
      'Stikkontakter over bordpladen bør ikke sidde lige over kogepladen eller vasken. Stik til indbyggede hvidevarer skal kunne nås, når hvidevaren er sat ind (fx i nabo-skabet) – ellers kræver de fleste producenter en flerpolet afbryder. Stik over bordpladen skal kunne være under overskabene.',
  },
  {
    id: 'socket-fuse',
    area: 'Grupper og stikkontakter',
    title: 'Sikring foran stikkontakter',
    ref: 'BEK 1082 § 45',
    about: 'Stikkontakter på 10 A og 13 A må højst have 13 A kortslutningsbeskyttelse foran sig; stikkontakter på 16 A højst 16 A.',
  },
  {
    id: 'socket-earth',
    area: 'Grupper og stikkontakter',
    title: 'Stikkontakter skal have virksom beskyttelseskontakt',
    ref: 'BEK 1082 § 47',
    about: 'Stikkontakter skal have jord, bortset fra fx SELV-stikkontakter og det flade topolede udtag i kombination med en stikkontakt med jord.',
  },
  {
    id: 'groups-count',
    area: 'Grupper og stikkontakter',
    title: 'Antal grupper i boligen',
    ref: 'BEK 1082 § 56',
    about:
      'Antallet af grupper til 250 V-stikkontakter og belysning skal mindst være boligarealet divideret med 50 og mindst to. En to- eller trefaset gruppe tæller som én. Grupper til stort energiforbrug tæller ikke med.',
  },
  {
    id: 'sockets-per-room',
    area: 'Grupper og stikkontakter',
    title: 'Antal stikkontakter pr. rum',
    ref: 'BEK 1082 § 57, stk. 1, 4 og 5',
    about:
      'Mindst én 250 V-stikkontakt pr. påbegyndt 4 m² gulvareal i hvert rum, dog højst krav om 10. Badeværelser og wc skal have mindst én (hvis der er plads). Garager, carporte, loftsrum og depotrum er undtaget.',
  },
  {
    id: 'kitchen',
    area: 'Grupper og stikkontakter',
    title: 'Stikkontakter i køkkenet',
    ref: 'BEK 1082 § 57, stk. 2 (og § 66 ved ændringer)',
    about: 'Mindst tre stikkontakter i køkkenregionen, hvor brugsgenstandene skal bruges, fordelt på mindst to grupper.',
  },
  {
    id: 'bath-zones',
    area: 'Bad og bruser',
    title: 'Områder i rum med bad eller bruser er tegnet',
    ref: 'DS/HD 60364-7-701, 701.30',
    about: 'For at kunne tjekke baderummet skal badekar/brusebassin tegnes som rum, eller bruseren placeres som symbol (bruser uden bassin).',
  },
  {
    id: 'bath-rcd',
    area: 'Bad og bruser',
    title: 'RCD på alle kredse i rum med bad eller bruser',
    ref: 'DS/HD 60364-7-701, 701.415.1',
    about: 'Alle strømkredse i rum med bad eller bruser skal beskyttes af RCD med højst 30 mA (undtagen SELV/PELV og separat strømkreds til ét apparat).',
  },
  {
    id: 'bath-equipment',
    area: 'Bad og bruser',
    title: 'Tilladt materiel i område 0, 1 og 2',
    ref: 'DS/HD 60364-7-701, 701.512.4 og 701.55',
    about:
      'Område 0: kun SELV ≤ 12 V-materiel egnet til området. Område 1: kun fast monteret materiel som belysning, ventilation, håndklædevarmer, vandvarmer, pumper og boblebad – ingen stikkontakter eller afbrydere (undtagen SELV ≤ 25 V). Område 2: ingen stikkontakter (undtagen SELV og shaverstikkontakter).',
  },
  {
    id: 'bath-ip',
    area: 'Bad og bruser',
    title: 'Kapslingsklasse i område 0, 1 og 2',
    ref: 'DS/HD 60364-7-701, 701.512.2',
    about: 'Materiel i område 0 skal mindst være IPX7, i område 1 og 2 mindst IPX4 (IPX5 ved vandstråler).',
  },
  {
    id: 'min-cs',
    area: 'Kabler og fastgørelse',
    title: 'Mindste ledertværsnit',
    ref: 'DS/HD 60364-5-52, 524.1 og tabel 52.2',
    about: 'Faste installationer: mindst 1,5 mm² kobber (10 mm² aluminium) til effekt og belysning og 0,5 mm² til signal og styring.',
  },
  {
    id: 'wall-routing',
    area: 'Kabler og fastgørelse',
    title: 'Skjulte kabler i vægge føres vandret eller lodret',
    ref: 'DS/HD 60364-5-52, 522.8.8',
    about: 'Kabler, der er fastgjort og skjult i vægge, skal føres vandret, lodret eller parallelt med rummets kanter. I lofter og gulve må de følge korteste praktiske vej.',
  },
  {
    id: 'duct-fill',
    area: 'Kabler og fastgørelse',
    title: 'Kabler i kanal og rør',
    ref: 'DS/HD 60364-5-52, 522.8 (kablerne må ikke beskadiges ved trækning); 523 og tabel B.52.17 (samlet førte kredse); producentens anvisning',
    about:
      'Der skal være plads nok i kabelkanaler og rør, så kablerne kan trækkes uden at blive beskadiget og ikke bliver for varme. Ligger flere kredse i samme kanal, skal strømværdien korrigeres for samlet føring. Grænserne er vejledende og kan rettes under Fil → Tabelværdier → Føringsveje.',
  },
  {
    id: 'fastening',
    area: 'Kabler og fastgørelse',
    title: 'Understøtning og fastgørelse af kabler',
    ref: 'DS/HD 60364-5-52, 522.8.4, 522.8.5 og 522.8.12; BEK 1082 § 18, stk. 2',
    about:
      'Kabler, der ikke er understøttet i hele længden, skal fastgøres med passende mellemrum, så de ikke beskadiges af egen vægt eller træk. Standarden angiver ingen talværdi – brug producentens anvisning (afstandene kan sættes under Fil → Tabelværdier).',
  },
  {
    id: 'ground-cable',
    area: 'Jordkabler',
    title: 'Kabler i jord',
    ref: 'BEK 1082 § 41; DS/HD 60364-5-52, 522.8.10',
    about:
      'Kabler skal ligge mindst 0,35 m under færdigt terræn. Under 0,7 m skal de beskyttes med rør, U-profil eller dækplade. Over 0,7 m kan de ligge uden beskyttelse, hvis der er markeringsbånd ca. 0,2 m over kablet.',
  },
  {
    id: 'ev',
    area: 'Særlige installationer',
    title: 'Ladestandere til elbil',
    ref: 'DS/HD 60364-7-722, 722.411.3.3 og 722.531.3.101',
    about:
      'Hvert tilslutningspunkt skal have sin egen RCD på højst 30 mA, mindst type A. Ved stik efter IEC 62196 kræves beskyttelse mod DC-fejlstrøm: RCD type B, eller type A/F med RCD-DD, medmindre det er indbygget i laderen.',
  },
  {
    id: 'heating',
    area: 'Særlige installationer',
    title: 'Gulv- og loftvarme',
    ref: 'DS/HD 60364-7-753, 753.415.1.1',
    about: 'Kredse til varmeenheder (varmekabler/-måtter) skal have RCD på højst 30 mA. RCD med tidsforsinkelse er ikke tilladt.',
  },
  {
    id: 'assembly',
    area: 'Komponenter',
    title: 'Komponenterne er komplette',
    ref: 'Producentens montagevejledning; BEK 1082 § 18, stk. 2',
    about:
      'Stikkontakter, afbrydere og udtag skal monteres med alle dele: indsats, tangent/knap (afbrydere), ramme og underlag/dåse. Uden ramme er indsatsens dele ikke dækket. Rammen skal passe til indsatserne – ledig plads lukkes med blindafdækning.',
  },
  {
    id: 'wiring',
    area: 'Ledere og forbindelser',
    title: 'Lederne er forbundet rigtigt',
    ref: 'BEK 1082 §§ 23 og 37; DS/HD 60364-5-51, 514.3 (farver og mærkning); DS/HD 60364-5-53, 530.3 (afbryder i fasen)',
    about:
      'Alle ledere skal være forbundet eller isoleret som reserve. Gul/grøn må kun bruges som beskyttelsesleder, blå er forbeholdt nul (brugt som andet skal den ommærkes). Afbrydere til lys skal bryde fasen, ikke nullen. Hver gruppe har sin egen nul, og stikkontakter skal have jord og rigtig polaritet. Tjekket bruger lederne, som de er forbundet (automatisk eller rettet i hånden), med alle afbrydere slået fra.',
  },
  {
    id: 'board-terminals',
    area: 'Tavle og klemmer',
    title: 'Ledere på de rigtige klemmer i tavlen',
    ref: 'DS/HD 60364-5-51, 510.3 og 514.3; DS/HD 60364-5-52, 526.1; komponentens datablad',
    about:
      'Hver klemme i tavlen har en funktion efter komponentens klemmeplan: fase, nul, jord, plus/minus eller styring. En leder må kun sidde på en klemme til samme slags leder, og den må ikke være grovere, end klemmen er lavet til. Klemmeplanen kommer fra varen i Mine varer (tastet fra databladet) eller fra en typisk plan for komponenten. Tjekket bruger lederne i tavledesignet.',
  },
  {
    id: 'board-spd',
    area: 'Tavle og klemmer',
    title: 'Overspændingsbeskyttelse (SPD) i tavlen',
    ref: 'DS/HD 60364-5-534, 534.4.7, 534.4.8 og 534.4.10',
    about:
      "SPD'en skal være forbundet til jord og til de ledere, den beskytter. Tilslutningslederne skal være så korte og lige som muligt – tilsammen (til faserne/nullen og til jord) højst ca. 0,5 m. Jordlederen og lederne til faserne skal have et mindste tværsnit, som er større for type 1 end for type 2. Sidder SPD'en efter en fejlstrømsafbryder, skal fejlstrømsafbryderen kunne tåle stødstrømme (fx type S), og en type 1 bør sidde før fejlstrømsafbryderen. Grænserne står i tabellen 'Tavle: SPD, målere og omskiftere'.",
  },
  {
    id: 'board-meter',
    area: 'Tavle og klemmer',
    title: 'Bimåler vender rigtigt og passer til grupperne',
    ref: 'DS/HD 60364-5-51, 510.3 (valg og montage efter producentens anvisning); målerens datablad',
    about:
      'En bimåler skal have forsyningen på indgangen og grupperne på udgangen – ellers måler den forkert eller slet ikke. Den skal have lige så mange faser som de grupper, den måler, og tåle gruppernes sikring. Tjekket følger lederne i tavledesignet fra måleren og op til forsyningen.',
  },
  {
    id: 'board-changeover',
    area: 'Tavle og klemmer',
    title: 'Omskifter mellem to forsyninger (1-0-2)',
    ref: 'DS/HD 60364-4-46, 463.1.4; DS/HD 60364-5-551, 551.6.1 og 551.6.2',
    about:
      'En omskifter mellem nettet og en anden forsyning (fx en generator) skal afbryde alle spændingsførende ledere, også nullen, og de to forsyninger må aldrig kunne komme i forbindelse med hinanden – heller ikke gennem en leder uden om omskifteren. En omskifter med 0-stilling, som bryder før den slutter, gør det. Mærkestrømmen skal passe til det, den skifter. Tjekket følger lederne i tavledesignet med omskifteren i 0-stilling.',
  },
  {
    id: 'roof-outdoor',
    area: 'Tag og udhæng',
    title: 'Spots, lamper og udstyr i og under udhænget',
    ref: 'DS/HD 60364-5-51, 512.2 (ydre påvirkninger); producentens montagevejledning',
    about:
      'Udstyr i udhænget og på facaden under det sidder udendørs og skal have en kapslingsklasse, der passer til fugt og slagregn (vejledende mindst IPX4). Indbyggede spots skal have plads nok over beklædningen – med vandret beklædning er der mest plads tæt på muren. Lamper på facaden skal kunne sidde under udhænget.',
  },
  {
    id: 'roof-attic',
    area: 'Tag og udhæng',
    title: 'Dåser på spær i loftrummet',
    ref: 'DS/HD 60364-5-52, 526.3; BEK 1082 § 37',
    about:
      'Samlinger skal kunne efterses og vedligeholdes. Dåser på spærene skal sidde, hvor man kan komme til dem fra loftrummet – på skråspæret tæt ved tagfoden er der ofte for lidt plads.',
  },
  {
    id: 'lv-supply',
    area: 'Lavvolt (SELV/PELV)',
    title: 'Lavvolt-forsyningerne og deres tilslutning',
    ref: 'DS/HD 60364-4-41, 414.3',
    about:
      'En SELV- eller PELV-kreds skal have en sikker strømkilde, fx en sikkerhedstransformer efter EN 61558-2-6 eller en strømforsyning med tilsvarende adskillelse (EN 61558-2-16). Forsyningen skal være tilsluttet en 230 V-gruppe, og enhederne skal have en forsyning.',
  },
  {
    id: 'lv-load',
    area: 'Lavvolt (SELV/PELV)',
    title: 'Belastning af lavvolt-forsyningerne',
    ref: 'Forsyningens datablad',
    about: 'Summen af enhedernes strømforbrug må ikke overstige forsyningens mærkestrøm. Der bør være reserve til opstart og senere udvidelser (grænsen for advarsel kan sættes under Fil → Tabelværdier).',
  },
  {
    id: 'lv-voltage',
    area: 'Lavvolt (SELV/PELV)',
    title: 'Spænding ved enhederne',
    ref: 'Enhedernes datablad (mindste driftsspænding)',
    about:
      'Ved lav spænding giver selv små strømme et mærkbart spændingsfald i frem- og returlederen. Spændingen ved hver enhed regnes ud fra kabellængder og tværsnit og sammenlignes med enhedens mindste driftsspænding – eller en vejledende grænse for spændingsfaldet.',
  },
  {
    id: 'lv-cable',
    area: 'Lavvolt (SELV/PELV)',
    title: 'Lavvoltkablernes strømværdi',
    ref: 'DS/HD 60364-4-43, 433.1 (gælder også SELV/PELV); kablets datablad',
    about:
      'Kablerne skal kunne bære den strøm, der løber i dem, og være beskyttet mod overbelastning. Kan forsyningen levere mere, end kablet tåler, skal der være en sikring på DC-siden eller et større tværsnit – medmindre forsyningen selv begrænser strømmen tilsvarende.',
  },
  {
    id: 'lv-separation',
    area: 'Lavvolt (SELV/PELV)',
    title: 'Adskillelse fra 230 V-kredse',
    ref: 'DS/HD 60364-4-41, 414.4.1 og 414.4.2; DS/HD 60364-5-52, 528.1',
    about:
      'Lavvoltkredse må kun føres sammen med 230 V-kredse, hvis de er sikkert adskilt: eget rør eller egen kanal, skillevæg i kanal eller bakke, kabel med kappe og isolation for den højeste spænding, eller jordet skærm. Programmet finder lavvoltkabler, der ligger tæt op ad 230 V-kabler på tegningen.',
  },
  {
    id: 'smart-load',
    area: 'Smarthome',
    title: 'Belastning pr. kanal',
    ref: 'Producentens datablad; BEK 1082 § 18, stk. 2',
    about: 'Den samlede effekt på hver kanal må ikke overstige modulets mærkedata. For dimmere bruges LED-grænsen, når der er belysning på kanalen. Angiv effekt på lamperne for et præcist tjek.',
  },
  {
    id: 'smart-fuse',
    area: 'Smarthome',
    title: 'Sikring i forhold til modulets mærkestrøm',
    ref: 'Producentens installationsvejledning; DS/HD 60364-4-43, 433',
    about:
      'Er gruppens sikring større end modulets mærkestrøm, er modulet ikke beskyttet mod overbelastning. Brug en mindre sikring foran modulet, eller sørg for at belastningen ikke kan overskride modulets data.',
  },
  {
    id: 'smart-neutral',
    area: 'Smarthome',
    title: 'Nul (N) til moduler, der kræver det',
    ref: 'Producentens installationsvejledning',
    about: 'De fleste relæ- og dimmermoduler kræver nul i dåsen. Afbryderdåser har ofte kun fase og returledning – brug et kabel med N frem til dåsen eller et modul uden nul.',
  },
  {
    id: 'smart-links',
    area: 'Smarthome',
    title: 'Kanaler og indgange er forbundet',
    ref: '—',
    about: 'Hver kanal bør have den last, den styrer, angivet, så belastningen kan tjekkes og forbindelserne ses på tegningen.',
  },
  {
    id: 'smart-bulb',
    area: 'Smarthome',
    title: 'Smarte pærer skal have permanent strøm',
    ref: 'Producentens anvisning',
    about: 'En smart pære bag en almindelig afbryder mister forbindelsen, når der slukkes. Brug trådløse kontakter, et modul eller sørg for at afbryderen altid er tændt.',
  },
  {
    id: 'smart-hub',
    area: 'Smarthome',
    title: 'Zigbee-enheder har en hub',
    ref: '—',
    about: 'Zigbee-moduler og -pærer skal styres af en hub/bro (fx Hue Bridge, IKEA DIRIGERA eller en Zigbee-koordinator). Placér symbolet Hub på tegningen.',
  },
  {
    id: 'smart-em',
    area: 'Smarthome',
    title: 'Energimålere og strømtransformere',
    ref: 'Producentens datablad',
    about: 'Strømtransformerne skal kunne måle den største strøm i det, de sidder på – højst deres mærkestrøm. Hovedforsyningen sammenlignes med stikledningssikringen, grupper med deres sikring.',
  },
];

export function ruleDefs(): RuleDef[] {
  return RULES;
}

// --- Kørsel -----------------------------------------------------------------------------

/** Samme besked om flere symboler (fx tre stikkontakter uden navn) bliver til ét fund med "(3 steder)" (v0.37). */
export function mergeFindings(findings: Finding[]): Finding[] {
  const by = new Map<string, Finding[]>();
  for (const f of findings) {
    // Fund i tavlen og oplysninger røres ikke
    const k = f.board || (f.level !== 'fejl' && f.level !== 'advarsel') ? `${by.size}` : `${f.level}|${f.groupId ?? ''}|${f.message}`;
    by.set(k, [...(by.get(k) ?? []), f]);
  }
  return [...by.values()].map((l) => (l.length === 1 ? l[0] : { ...l[0], message: `${l[0].message.replace(/\.$/, '')} (${l.length} steder).`, items: uniqItems(l.flatMap((f) => f.items)) }));
}

export function runRules(project: Project, T: Tables): RuleRun[] {
  const b = project.settings.building ?? DEFAULT_BUILDING;
  const groups = new Map(project.groups.map((g) => [g.id, g]));
  const overrides = project.ruleOverrides ?? {};
  const zonesBySheet = new Map<string, BathZone[]>(project.sheets.map((s) => [s.id, sheetZones(project, s, T)]));
  const allDevices = project.sheets.flatMap((s) => s.devices.map((d) => ({ s, d })));
  // Symbolerne + indsatser med funktion som egne "symboler" (stikkontakt i en afbryder-komponent osv., v0.26)
  const allUnits = project.sheets.flatMap((s) => sheetUnits(s).map((d) => ({ s, d })));
  const allCables = project.sheets.flatMap((s) => s.cables.map((c) => ({ s, c })));

  const runs: RuleRun[] = [];
  const run = (id: string, fn: () => Finding[] | { na: string }) => {
    const rule = RULES.find((r) => r.id === id)!;
    const ov = overrides[id];
    if (ov?.disabled) {
      runs.push({ rule, status: 'slået fra', findings: [], note: ov.reason });
      return;
    }
    const found = fn();
    if ('na' in found) {
      runs.push({ rule, status: 'ikke relevant', findings: [], note: found.na });
      return;
    }
    const res = mergeFindings(found);
    const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
    let status = res.reduce<CheckLevel>((acc, f) => (order.indexOf(f.level) < order.indexOf(acc) ? f.level : acc), 'ok');
    // Rene oplysninger ved siden af OK-fund gør ikke reglen til "info".
    if (status === 'info' && res.some((f) => f.level === 'ok')) status = 'ok';
    runs.push({ rule, status, findings: res });
  };

  // Reglerne ligger i ruleset/ pr. område; rækkefølgen her er rækkefølgen i regeltjekket.
  const ctx: RuleCtx = { project, T, b, groups, zonesBySheet, allDevices, allUnits, allCables, run };
  protectionRules(ctx);
  roomsRules(ctx);
  bathRules(ctx);
  installationRules(ctx);
  smartRules(ctx);
  componentsRules(ctx);
  roofRules(ctx);
  lowvoltRules(ctx);
  boardRules(ctx);

  return runs;
}
