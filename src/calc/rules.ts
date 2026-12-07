/**
 * Automatisk regeltjek efter BEK 1082 og DS/HD 60364 (DS-håndbog 183:2019).
 * Reglerne er beskrevet med egne ord og henviser til paragraf/afsnit – standardteksten er ikke gengivet.
 */
import { sheetUnits, unitDevice } from '../assembly/units';
import { ZONE_ROOM_TYPES } from '../model/catalog';
import { cableLength } from '../model/cable';
import { cableSpecLabel } from '../model/catalog';
import { angleDeg, projectOnSegment, pointInPolygon, polygonArea } from '../model/geometry';
import { deviceHeight, deviceMountPoint } from '../model/heights';
import type { BuildingSettings, Cable, Device, Group, ItemRef, Project, Room, Sheet } from '../model/types';
import { calcAllDc, isLowVoltageSymbol, parallelLengthMm } from './dc';
import { hasAssembly } from '../assembly/catalog';
import { assemblyIssues } from '../assembly/check';
import { LV, RI, RT } from './tables';
import { planWiring } from '../wiring/auto';
import { simulate } from '../wiring/simulate';
import { isPowerCable } from '../wiring/terminals';
import { hasWorktop, runFrame, runLength, runPoint, runsAtDevice, worktopTop } from '../furniture/geometry';
import { CONTENT_LABEL, isAppliance } from '../furniture/catalog';
import { maxOf, PHASES, supplyLoad } from './supply';
import { cableOuterDiameter, conduitFor, ductPlan, RF } from './routes';
import { atticHeadroomAt, recessSpaceAt, roofGeom, soffitHeightAt, zoneAt as zoneAtRoof } from '../roof/geometry';
import { getSymbol } from '../symbols/library';
import { calcGroup, type CheckLevel } from './dimension';
import { RP, type Tables } from './tables';
import { getProduct } from '../smart/catalog';
import { channelLimitW, channelLoad } from '../smart/check';
import { bathZones, zoneAt, type BathZone } from './zones';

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
  | 'Ledere og forbindelser';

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

// --- Hjælpere ---------------------------------------------------------------------------

const isSocket = (d: Device) => d.symbolId.startsWith('stik-') && d.symbolId !== 'stik-cee';
const isSwitch = (d: Device) => d.symbolId.startsWith('afb-') || d.symbolId === 'ringetryk' || d.symbolId === 'termostat';
const isBoard = (d: Device) => d.symbolId === 'tavle' || d.symbolId === 'tavle-under';
/** Kabler i lavvolt-/signalkredse. */
const isLvCable = (c: Cable) => !!c.dcSupplyId || !!c.bus || c.spec.kind === 'svagstrøm';
const ZONE1_ALLOWED = new Set(['lampe', 'lampe-vaeg', 'spot', 'armatur-led', 'noedlys', 'lampe-ude', 'ventilator', 'vandvarmer', 'varmepanel', 'gulvvarme']);
const DWELLING_EXCLUDED_ROOMS = new Set(['garage', 'udhus', 'udendørs', 'loft', 'badekar', 'brusebassin']);
const AREA_EXCLUDED_ROOMS = new Set(['garage', 'udhus', 'udendørs', 'kælder', 'loft', 'badekar', 'brusebassin']);

// En indsats med funktion (id '<symbol>/<uid>') vises som sit symbol.
const dev = (sheet: Sheet, d: Device): FindingItem => ({ sheetId: sheet.id, ref: { kind: 'device', id: unitDevice(d.id) } });
/** Samme symbol kun én gang (symbolet og dets indsatser). */
const uniqItems = (items: FindingItem[]): FindingItem[] => {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = `${i.sheetId}|${i.ref.kind}|${i.ref.id}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
};
const fmt = (n: number, dec = 0) => n.toLocaleString('da-DK', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Kapslingsklassens anden ciffer (vandbeskyttelse). */
export function ipWater(ip?: string): number | null {
  if (!ip) return null;
  const m = /IP\s*([0-9X])\s*([0-9X])/i.exec(ip);
  if (!m || m[2].toUpperCase() === 'X') return null;
  return parseInt(m[2], 10);
}

function hasRcd30(project: Project, g: Group | undefined): { ok: boolean; ma: number | null; type: string | null; unitId?: string } {
  if (!g) return { ok: false, ma: null, type: null };
  const unit = g.rcdUnitId ? project.rcdUnits?.find((r) => r.id === g.rcdUnitId) : undefined;
  if (unit) return { ok: unit.ratingMa <= 30, ma: unit.ratingMa, type: unit.type, unitId: unit.id };
  if (g.rcd.present || g.protection.type === 'RCBO') return { ok: g.rcd.ratingMa <= 30, ma: g.rcd.ratingMa, type: g.rcd.type };
  return { ok: false, ma: null, type: null };
}

/** Det mindste ikke-zone-rum, symbolet ligger i. */
export function roomOf(sheet: Sheet, d: Device): Room | undefined {
  let best: Room | undefined;
  let bestA = Infinity;
  for (const r of sheet.rooms) {
    if (ZONE_ROOM_TYPES.has(r.type) || r.points.length < 3) continue;
    if (!pointInPolygon({ x: d.x, y: d.y }, r.points)) continue;
    const a = polygonArea(r.points);
    if (a < bestA) (bestA = a), (best = r);
  }
  return best;
}

const isDwelling = (b: BuildingSettings) => b.kind !== 'andet';

// --- Kørsel -----------------------------------------------------------------------------

export function runRules(project: Project, T: Tables): RuleRun[] {
  const b = project.settings.building ?? DEFAULT_BUILDING;
  const groups = new Map(project.groups.map((g) => [g.id, g]));
  const overrides = project.ruleOverrides ?? {};
  const zonesBySheet = new Map<string, BathZone[]>(project.sheets.map((s) => [s.id, bathZones(project, s, T)]));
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
    const res = fn();
    if ('na' in res) {
      runs.push({ rule, status: 'ikke relevant', findings: [], note: res.na });
      return;
    }
    const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
    let status = res.reduce<CheckLevel>((acc, f) => (order.indexOf(f.level) < order.indexOf(acc) ? f.level : acc), 'ok');
    // Rene oplysninger ved siden af OK-fund gør ikke reglen til "info".
    if (status === 'info' && res.some((f) => f.level === 'ok')) status = 'ok';
    runs.push({ rule, status, findings: res });
  };

  // RCD ≤ 30 mA
  run('rcd-30', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const f: Finding[] = [];
    for (const g of project.groups) {
      if (g.protection.ratingA > 32 || g.protection.type === 'ingen') continue;
      const r = hasRcd30(project, g);
      const items = uniqItems(allUnits.filter(({ d }) => d.groupId === g.id).map(({ s, d }) => dev(s, d)));
      const devs = allUnits.filter(({ d }) => d.groupId === g.id).map(({ d }) => d);
      const sockets = devs.some((d) => isSocket(d) && (d.props.ratedCurrentA ?? 13) <= 20);
      const lighting = devs.some((d) => ZONE1_ALLOWED.has(d.symbolId) && getSymbol(d.symbolId).category === 'Belysning');
      if (r.ok) continue;
      if (r.ma !== null) {
        f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number}: RCD på ${r.ma} mA – højst 30 mA er tilladt.` });
        continue;
      }
      if (sockets) f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number} (${g.name}) har stikkontakter, men ingen RCD ≤ 30 mA.` });
      else if (lighting && b.kind === 'enfamiliehus')
        f.push({ level: 'fejl', groupId: g.id, items, message: `Gruppe ${g.number} (${g.name}) forsyner belysning i et enfamiliehus uden RCD ≤ 30 mA (411.3.4).` });
      else
        f.push({
          level: 'advarsel',
          groupId: g.id,
          items,
          message: `Gruppe ${g.number} (${g.name}) har sikring ≤ 32 A uden RCD ≤ 30 mA. Kun tilladt ved undtagelserne i § 35, stk. 5 (fx kun fast tilsluttet klasse II).`,
        });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle grupper op til 32 A har RCD ≤ 30 mA.' }];
  });

  // RCD type AC
  run('rcd-ac', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const f: Finding[] = [];
    for (const u of project.rcdUnits ?? []) if (u.type === 'AC') f.push({ level: 'fejl', items: [], message: `${u.name} er type AC.` });
    for (const g of project.groups)
      if (!g.rcdUnitId && (g.rcd.present || g.protection.type === 'RCBO') && g.rcd.type === 'AC')
        f.push({ level: 'fejl', groupId: g.id, items: [], message: `Gruppe ${g.number} har RCD type AC.` });
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen RCD af type AC.' }];
  });

  // Tavlens placering
  run('board-height', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const boards = allDevices.filter(({ d }) => isBoard(d));
    if (boards.length === 0) return { na: 'Ingen tavle på tegningen.' };
    const f: Finding[] = [];
    const max = T.rule(RP.boardMaxHeight);
    const lock = T.rule(RP.boardLockedBelow);
    for (const { s, d } of boards) {
      const h = deviceHeight(d, project.settings);
      if (h > max) f.push({ level: 'fejl', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm – beskyttelsesudstyret må højst sidde ${fmt(max)} mm over gulv.` });
      else if (h < lock) f.push({ level: 'advarsel', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm (under ${fmt(lock)} mm) – den skal være i et aflåseligt skab.` });
      else f.push({ level: 'ok', items: [dev(s, d)], message: `Tavlen sidder i ${fmt(h)} mm over gulv.` });
    }
    f.push({ level: 'info', items: [], message: 'Montagehøjden på tavlesymbolet bruges. Tjek højden på det øverste og nederste beskyttelsesudstyr.' });
    return f;
  });

  // Dimensionering
  run('dimensioning', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const f: Finding[] = [];
    let zeWarned = false;
    for (const g of project.groups) {
      const c = calcGroup(project, g, T);
      for (const ch of c.checks) {
        if (ch.id === 'rcd') continue; // dækkes af rcd-30
        if (ch.level !== 'fejl' && ch.level !== 'advarsel') continue;
        if (ch.id === 'ze') {
          if (zeWarned) continue;
          zeWarned = true;
          f.push({ level: 'advarsel', items: [], message: 'Ze er ikke angivet – Zs regnes kun for installationens kabler.' });
          continue;
        }
        const items = c.cables.map((x) => ({ sheetId: x.sheetId, ref: { kind: 'cable' as const, id: x.cableId } }));
        f.push({ level: ch.level, groupId: g.id, items, message: `Gruppe ${g.number}: ${ch.title}. ${ch.detail}` });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen fejl eller advarsler i dimensioneringen.' }];
  });

  // Samlet belastning pr. fase mod stikledningen
  run('supply-load', () => {
    if (project.groups.length === 0) return { na: 'Ingen grupper endnu.' };
    const calcs = new Map(project.groups.map((g) => [g.id, calcGroup(project, g, T)]));
    const L = supplyLoad(project, calcs);
    const f: Finding[] = [];
    const main = L.mainFuseA;
    const used = L.phases === 1 ? (['L1'] as const) : PHASES;
    if (!main) f.push({ level: 'info', items: [], message: 'Angiv stikledningssikringen under Tavle → Forsyning for at tjekke den samlede belastning.' });
    for (const p of used) {
      const t = L.typical[p];
      const m = L.max[p];
      const both = m > t + 0.05 ? ` (${fmt(m, 1)} A hvis alt kører maks.)` : '';
      const name = L.phases === 1 ? 'Samlet' : p;
      if (main && t > main) f.push({ level: 'advarsel', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both} > stikledning ${main} A – overvej laststyring eller en større stikledning.` });
      else if (main) f.push({ level: 'ok', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both} ≤ stikledning ${main} A.` });
      else f.push({ level: 'info', items: [], message: `${name}: ${fmt(t, 1)} A med typisk effekt${both}.` });
    }
    if (L.suggestion) {
      const names = L.suggestion.moves.map((mv) => `gruppe ${project.groups.find((g) => g.id === mv.groupId)?.number ?? '?'} ${mv.from} → ${mv.to}`);
      f.push({
        level: 'info',
        items: [],
        message: `Bedre fasefordeling: flyt ${names.join(', ')}. Største fase bliver ${fmt(maxOf(L.suggestion.after), 1)} A i stedet for ${fmt(maxOf(L.typical), 1)} A (kan gøres på tavlesiden).`,
      });
    }
    if (L.twoPhase) f.push({ level: 'info', items: [], message: `${L.twoPhase} tofaset(e) gruppe(r) er regnet på L1 og L2.` });
    if (L.unknown.length)
      f.push({ level: 'info', items: [], message: `${L.unknown.length} gruppe(r) uden kendt belastning er ikke med (${L.unknown.map((g) => g.number).join(', ')}) – angiv effekt på symbolerne eller Ib på gruppen.` });
    return f;
  });

  // Stikkontakter ved inventaret
  run('kitchen-furniture', () => {
    const P = (i: number) => T.get('inventar').values[i][0];
    const keep = P(RI.keepAway);
    const below = P(RI.belowWallCab);
    const f: Finding[] = [];
    let n = 0;
    for (const s of project.sheets) {
      if (!s.furniture?.length) continue;
      for (const d of sheetUnits(s)) {
        if (!isSocket(d) && d.symbolId !== 'komfur') continue;
        const here = runsAtDevice(s, d, project.settings);
        if (!here.length) continue;
        n++;
        const name = d.label || getSymbol(d.symbolId).name;
        const h = d.props.mountingHeightMm ?? 0;
        const item = [dev(s, d)];
        for (const { run, s: pos, module } of here) {
          if (hasWorktop(run) && h >= worktopTop(run)) {
            // Over bordpladen: ikke lige over kogeplade eller vask
            const fr = runFrame(run);
            run.modules.forEach((m, i) => {
              if (m.content !== 'kogeplade' && m.content !== 'vask') return;
              if (pos >= fr.starts[i] - keep && pos <= fr.starts[i] + m.widthMm + keep)
                f.push({ level: 'advarsel', items: item, message: `${name} sidder over ${m.content === 'vask' ? 'vasken' : 'kogepladen'} – flyt den mindst ${keep} mm til siden.` });
            });
          }
          if (run.kind === 'overskab' && h < run.bottomMm && h > run.bottomMm - below - 40 && d.furniturePlace === 'over-bord')
            f.push({ level: 'advarsel', items: item, message: `${name} sidder kun ${Math.round(run.bottomMm - h)} mm under overskabet – mindst ${below} mm (stikket skal kunne bruges).` });
          if (run.kind === 'overskab' && h >= run.bottomMm && h <= run.topMm && d.furniturePlace === 'over-bord')
            f.push({ level: 'advarsel', items: item, message: `${name} sidder bag overskabet (${h} mm, overskabet starter ${run.bottomMm} mm).` });
          // Bag en indbygget hvidevare
          if (module >= 0 && h < (hasWorktop(run) ? run.topMm : run.topMm - 400)) {
            const c = run.modules[module].content;
            if (isAppliance(c) && c !== 'kogeplade' && d.symbolId !== 'komfur')
              f.push({
                level: 'advarsel',
                items: item,
                message: `${name} sidder bag hvidevaren (${CONTENT_LABEL[c].toLowerCase()}) i modul ${module + 1} – sæt den i nabo-skabet, så den kan nås (eller brug flerpolet afbryder).`,
              });
          }
        }
      }
      // Hvidevarer uden stik/udtag i nærheden
      for (const run of s.furniture) {
        const fr = runFrame(run);
        run.modules.forEach((m, i) => {
          if (!isAppliance(m.content)) return;
          const s0 = fr.starts[i] - 700;
          const s1 = fr.starts[i] + m.widthMm + 700;
          const near = s.devices.some((d) => {
            if (!isSocket(d) && d.symbolId !== 'komfur') return false;
            return runsAtDevice(s, d, project.settings).some((x) => x.run.id === run.id && x.s >= s0 && x.s <= s1);
          });
          if (!near)
            f.push({
              level: 'info',
              items: [{ sheetId: s.id, ref: { kind: 'furniture', id: run.id } }],
              message: `${CONTENT_LABEL[m.content]} i modul ${i + 1}: ingen stikkontakt/udtag i nærheden – brug "Foreslå el" på inventaret.`,
            });
        });
      }
    }
    if (!n && !f.length) return { na: 'Ingen stikkontakter ved inventar.' };
    if (!f.some((x) => x.level === 'advarsel' || x.level === 'fejl')) f.unshift({ level: 'ok', items: [], message: `${n} stikkontakter/udtag ved inventaret sidder fornuftigt.` });
    return f;
  });

  // Sikring foran stikkontakter
  run('socket-fuse', () => {
    const sockets = allUnits.filter(({ d }) => isSocket(d));
    if (sockets.length === 0) return { na: 'Ingen stikkontakter.' };
    const f: Finding[] = [];
    for (const { s, d } of sockets) {
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      if (!g) {
        f.push({ level: 'info', items: [dev(s, d)], message: `${getSymbol(d.symbolId).name} har ingen gruppe – kan ikke tjekkes.` });
        continue;
      }
      const rated = d.props.ratedCurrentA ?? 13;
      const max = rated <= 13 ? 13 : rated <= 16 ? 16 : rated;
      if (g.protection.ratingA > max)
        f.push({
          level: 'fejl',
          groupId: g.id,
          items: [dev(s, d)],
          message: `Stikkontakt (${rated} A${d.props.ratedCurrentA ? '' : ', antaget'}) i gruppe ${g.number} har ${g.protection.ratingA} A foran sig – højst ${max} A.`,
        });
    }
    const assumed = sockets.some(({ d }) => d.props.ratedCurrentA === undefined);
    if (assumed) f.push({ level: 'info', items: [], message: 'Stikkontakter uden angivet mærkestrøm regnes som 13 A. Angiv 16 A under Egenskaber, hvis det er 16 A-stikkontakter.' });
    if (!f.some((x) => x.level === 'fejl')) f.unshift({ level: 'ok', items: [], message: 'Sikringerne foran stikkontakterne er ikke større end tilladt.' });
    return f;
  });

  // Stikkontakter med jord
  run('socket-earth', () => {
    const bad = allUnits.filter(({ d }) => d.symbolId === 'stik-1' && !d.props.selv);
    if (!allUnits.some(({ d }) => isSocket(d))) return { na: 'Ingen stikkontakter.' };
    if (bad.length === 0) return [{ level: 'ok', items: [], message: 'Alle stikkontakter har jord (eller er SELV).' }];
    return [
      {
        level: b.installation === 'ændring' ? 'advarsel' : 'fejl',
        items: bad.map(({ s, d }) => dev(s, d)),
        message: `${bad.length} stikkontakt(er) uden jord.${b.installation === 'ændring' ? ' Ved ændringer skal stikkontakter med beskyttelseskontakt tilsluttes virksom PE (§ 64); § 63 tillader i visse tilfælde at udelade PE.' : ''}`,
      },
    ];
  });

  // Antal grupper (§ 56)
  run('groups-count', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    if (b.installation === 'ændring') return { na: 'Ved ændringer gælder kravet kun for de ændrede dele – vurder selv.' };
    const roomArea =
      project.sheets.flatMap((s) => s.rooms).filter((r) => !AREA_EXCLUDED_ROOMS.has(r.type)).reduce((sum, r) => sum + polygonArea(r.points), 0) / 1e6;
    const area = b.dwellingAreaM2 ?? roomArea;
    if (area <= 0) return { na: 'Boligarealet kendes ikke – angiv BBR-areal eller tegn rummene.' };
    const per = T.rule(RP.m2PerGroup);
    const min = T.rule(RP.minGroups);
    const required = Math.max(min, Math.ceil(area / per - 1e-9));
    const counted = project.groups.filter((g) => {
      const c = calcGroup(project, g, T);
      return c.kind === 'stikkontakter' || c.kind === 'belysning';
    });
    const src = b.dwellingAreaM2 !== undefined ? 'BBR-areal' : 'summen af de tegnede rum (angiv BBR-areal for et præcist tjek)';
    const msg = `${counted.length} grupper til stikkontakter/belysning; ${fmt(area, 1)} m² (${src}) kræver mindst ${required}.`;
    return [{ level: counted.length >= required ? 'ok' : 'fejl', items: [], message: msg }];
  });

  // Stikkontakter pr. rum (§ 57)
  run('sockets-per-room', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const rooms = project.sheets.flatMap((s) => s.rooms.filter((r) => !ZONE_ROOM_TYPES.has(r.type) && r.points.length >= 3).map((r) => ({ s, r })));
    if (rooms.length === 0) return { na: 'Ingen rum tegnet.' };
    const per = T.rule(RP.m2PerSocket);
    const max = T.rule(RP.maxSocketsPerRoom);
    const dbl = T.rule(RP.doubleSocketCount);
    const f: Finding[] = [];
    for (const { s, r } of rooms) {
      if (DWELLING_EXCLUDED_ROOMS.has(r.type)) continue;
      const sockets = sheetUnits(s).filter((d) => isSocket(d) && roomOf(s, d)?.id === r.id);
      const count = sockets.reduce((n, d) => n + (dbl > 1 ? (getSymbol(d.symbolId).defaults?.quantity ?? 1) : 1), 0);
      const roomItem = { sheetId: s.id, ref: { kind: 'room' as const, id: r.id } };
      if (r.type === 'baderum' || r.type === 'vådrum') {
        f.push({
          level: count >= 1 ? 'ok' : 'advarsel',
          items: [roomItem],
          message: count >= 1 ? `${r.name}: ${count} stikkontakt(er).` : `${r.name}: ingen stikkontakt – kræves, medmindre rummet er for lille til at andre krav kan overholdes (stk. 4).`,
        });
        continue;
      }
      const area = polygonArea(r.points) / 1e6;
      const required = Math.min(max, Math.ceil(area / per - 1e-9));
      f.push({
        level: count >= required ? 'ok' : 'fejl',
        items: [roomItem],
        message: `${r.name} (${fmt(area, 1)} m²): ${count} stikkontakter, kræver ${required}.`,
      });
    }
    return f.length ? f : { na: 'Ingen rum omfattet.' };
  });

  // Køkken (§ 57, stk. 2)
  run('kitchen', () => {
    if (!isDwelling(b)) return { na: 'Gælder kun boliger.' };
    const kitchens = project.sheets.flatMap((s) => s.rooms.filter((r) => r.type === 'køkken').map((r) => ({ s, r })));
    if (kitchens.length === 0) return { na: 'Intet rum af typen køkken.' };
    const f: Finding[] = [];
    const need = T.rule(RP.kitchenSockets);
    const needGroups = T.rule(RP.kitchenGroups);
    for (const { s, r } of kitchens) {
      // Med bordplade i køkkenet tælles kun stik ved bordpladen (køkkenregionen).
      const worktops = (s.furniture ?? []).filter((f) => hasWorktop(f) && f.kind !== 'vaskeskab' && pointInPolygon(runPoint(f, runLength(f) / 2, f.depthMm / 2), r.points));
      const atWorktop = (d: Device) => {
        const here = runsAtDevice(s, d, project.settings).map((x) => x.run);
        return here.some((f) => worktops.includes(f)) && (d.props.mountingHeightMm ?? 0) >= Math.min(...worktops.map((f) => f.topMm));
      };
      const sockets = sheetUnits(s).filter((d) => isSocket(d) && roomOf(s, d)?.id === r.id && (!worktops.length || atWorktop(d)));
      const dbl = T.rule(RP.doubleSocketCount);
      const count = sockets.reduce((n, d) => n + (dbl > 1 ? (getSymbol(d.symbolId).defaults?.quantity ?? 1) : 1), 0);
      const grp = new Set(sockets.map((d) => d.groupId).filter(Boolean));
      const items = uniqItems([{ sheetId: s.id, ref: { kind: 'room' as const, id: r.id } }, ...sockets.map((d) => dev(s, d))]);
      if (count < need)
        f.push({ level: 'fejl', items, message: `${r.name}: ${count} stikkontakter${worktops.length ? ' ved bordpladen' : ''} – mindst ${need} i køkkenregionen.` });
      if (grp.size < needGroups)
        f.push({
          level: b.installation === 'ændring' ? 'advarsel' : 'fejl',
          items,
          message: `${r.name}: stikkontakterne er på ${grp.size} gruppe(r) – mindst ${needGroups}.${b.installation === 'ændring' ? ' Ved ændringer må op til to nye stikkontakter dog tilføjes uden fordeling (§ 66).' : ''}`,
        });
      if (count >= need && grp.size >= needGroups)
        f.push({ level: 'ok', items, message: `${r.name}: ${count} stikkontakter${worktops.length ? ' ved bordpladen' : ''} på ${grp.size} grupper.` });
      if (!worktops.length) f.push({ level: 'info', items: [], message: `${r.name}: tegn bordpladen (Inventar), så tælles kun stikkontakterne ved bordpladen.` });
    }
    return f;
  });

  // Bad og bruser
  const bathRooms = project.sheets.flatMap((s) => s.rooms.filter((r) => r.type === 'baderum').map((r) => ({ s, r })));
  const anyZones = [...zonesBySheet.values()].some((z) => z.length > 0);
  run('bath-zones', () => {
    if (bathRooms.length === 0 && !anyZones) return { na: 'Intet baderum.' };
    const f: Finding[] = [];
    for (const { s, r } of bathRooms) {
      const z = (zonesBySheet.get(s.id) ?? []).filter((x) => x.roomId === r.id);
      f.push(
        z.length
          ? { level: 'ok', items: [{ sheetId: s.id, ref: { kind: 'room', id: r.id } }], message: `${r.name}: ${z.length} bad/bruser tegnet.` }
          : {
              level: 'advarsel',
              items: [{ sheetId: s.id, ref: { kind: 'room', id: r.id } }],
              message: `${r.name}: tegn badekar/brusebassin (Hus → Rum ved klik → Hjørner, type badekar/brusebassin) eller placér symbolet Bruser for at kunne tjekke områderne.`,
            },
      );
    }
    for (const [sid, zs] of zonesBySheet)
      for (const z of zs)
        if (!z.roomId)
          f.push({
            level: 'info',
            items: [{ sheetId: sid, ref: z.source.kind === 'room' ? { kind: 'room', id: z.source.id } : { kind: 'device', id: z.source.id } }],
            message: 'Et bad/en bruser ligger ikke i et rum af typen baderum – områderne afgrænses ikke af væggene.',
          });
    return f;
  });

  const zoneOfDevice = (s: Sheet, d: Device) => {
    const zs = zonesBySheet.get(s.id) ?? [];
    if (!zs.length || d.symbolId === 'bruser') return null;
    return zoneAt(zs, deviceMountPoint(d, project.settings), deviceHeight(d, project.settings));
  };

  run('bath-rcd', () => {
    const inBath = allDevices.filter(({ s, d }) => d.symbolId !== 'bruser' && (roomOf(s, d)?.type === 'baderum' || zoneOfDevice(s, d)));
    if (inBath.length === 0) return { na: 'Intet el-materiel i rum med bad eller bruser.' };
    const f: Finding[] = [];
    const byGroup = new Map<string, { s: Sheet; d: Device }[]>();
    for (const x of inBath) {
      if (x.d.props.selv || x.d.dcSupplyId) continue;
      const key = x.d.groupId ?? '';
      (byGroup.get(key) ?? byGroup.set(key, []).get(key)!).push(x);
    }
    for (const [gid, xs] of byGroup) {
      const items = xs.map(({ s, d }) => dev(s, d));
      if (!gid) {
        f.push({ level: 'advarsel', items, message: `${xs.length} symbol(er) i baderummet har ingen gruppe – RCD kan ikke tjekkes.` });
        continue;
      }
      const g = groups.get(gid)!;
      const r = hasRcd30(project, g);
      f.push(
        r.ok
          ? { level: 'ok', groupId: gid, items, message: `Gruppe ${g.number} har RCD ≤ 30 mA.` }
          : { level: 'fejl', groupId: gid, items, message: `Gruppe ${g.number} forsyner materiel i baderummet uden RCD ≤ 30 mA.` },
      );
    }
    return f;
  });

  run('bath-equipment', () => {
    if (!anyZones) return { na: 'Ingen områder tegnet.' };
    const f: Finding[] = [];
    // Pr. funktion: en stikkontakt i en afbryder-komponent vurderes som stikkontakt.
    for (const { s, d } of allUnits) {
      const z = zoneOfDevice(s, d);
      if (!z) continue;
      const name = getSymbol(d.symbolId).name;
      const it = [dev(s, d)];
      const selv = !!d.props.selv;
      const psu = d.dcSupplyId ? project.dcSupplies?.find((x) => x.id === d.dcSupplyId) : undefined;
      if (psu) {
        // Lavvolt-enhed: SELV/PELV DC fra en forsyning i tavlen (uden for område 0 og 1).
        const v = psu.outputV;
        if (z.zone === 0)
          f.push(
            psu.system === 'SELV' && v <= 30
              ? { level: 'advarsel', items: it, message: `${name} i område 0 (${psu.name}, SELV ${fmt(v)} V DC): kun fast monteret materiel, der er egnet til området.` }
              : { level: 'fejl', items: it, message: `${name} sidder i område 0 – her kræves SELV højst 30 V DC (${psu.name} er ${psu.system} ${fmt(v)} V).` },
          );
        else if (z.zone === 1)
          f.push(
            v <= 60
              ? { level: 'ok', items: it, message: `${name} i område 1 (${psu.system} ${fmt(v)} V DC, forsyning i tavlen).` }
              : { level: 'fejl', items: it, message: `${name} i område 1: lavvoltudstyr må højst have 60 V DC.` },
          );
        else f.push({ level: 'ok', items: it, message: `${name} i område 2 (${psu.system} ${fmt(v)} V DC).` });
        continue;
      }
      if (z.zone === 0) {
        f.push(selv ? { level: 'advarsel', items: it, message: `${name} i område 0: kun SELV ≤ 12 V, fast monteret og egnet til området.` } : { level: 'fejl', items: it, message: `${name} sidder i område 0 – kun SELV ≤ 12 V-materiel er tilladt.` });
      } else if (z.zone === 1) {
        if (isSocket(d) || isSwitch(d))
          f.push(selv ? { level: 'advarsel', items: it, message: `${name} i område 1: kun SELV/PELV ≤ 25 V med forsyningskilde uden for område 0 og 1.` } : { level: 'fejl', items: it, message: `${name} sidder i område 1 – stikkontakter og afbrydere er ikke tilladt.` });
        else if (d.symbolId.startsWith('daase'))
          f.push({ level: 'advarsel', items: it, message: `${name} i område 1: kun samledåser til materiel, der er tilladt i område 0 og 1.` });
        else if (!ZONE1_ALLOWED.has(d.symbolId) && !selv)
          f.push({ level: 'fejl', items: it, message: `${name} sidder i område 1 – kun fast monteret materiel som belysning, ventilation, håndklædevarmer, vandvarmer, pumper og boblebad.` });
        else f.push({ level: 'ok', items: it, message: `${name} i område 1 (tilladt materiel).` });
      } else {
        if (isSocket(d) && !selv)
          f.push({ level: 'fejl', items: it, message: `${name} sidder i område 2 – stikkontakter er ikke tilladt (undtagen SELV og shaverstikkontakter efter EN 61558-2-5).` });
        else if (d.symbolId === 'shaver') f.push({ level: 'ok', items: it, message: `${name} i område 2 (tilladt).` });
        else f.push({ level: 'ok', items: it, message: `${name} i område 2.` });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Intet materiel i område 0, 1 eller 2.' }];
  });

  run('bath-ip', () => {
    if (!anyZones) return { na: 'Ingen områder tegnet.' };
    const f: Finding[] = [];
    for (const { s, d } of allDevices) {
      const z = zoneOfDevice(s, d);
      if (!z) continue;
      const need = z.zone === 0 ? 7 : 4;
      const w = ipWater(d.props.ipRating);
      const name = getSymbol(d.symbolId).name;
      if (d.symbolId === 'shaver' && z.zone === 2) {
        f.push({ level: 'info', items: [dev(s, d)], message: `${name} i område 2: kravet om IPX4 gælder ikke, hvis den sidder, så direkte vandsprøjt fra bruseren er usandsynligt.` });
        continue;
      }
      if (w === null)
        f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} i område ${z.zone}: angiv kapslingsklasse (mindst IPX${need}).` });
      else if (w < need)
        f.push({ level: 'fejl', items: [dev(s, d)], message: `${name} i område ${z.zone} har ${d.props.ipRating} – mindst IPX${need} kræves.` });
      else f.push({ level: 'ok', items: [dev(s, d)], message: `${name} i område ${z.zone}: ${d.props.ipRating}.` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Intet materiel i område 0, 1 eller 2.' }];
  });

  // Mindste tværsnit
  run('min-cs', () => {
    if (allCables.length === 0) return { na: 'Ingen kabler.' };
    const f: Finding[] = [];
    const minCu = T.rule(RP.minCrossSection);
    for (const { s, c } of allCables) {
      const sp = c.spec;
      const min = sp.kind === 'stærkstrøm' ? (sp.conductor === 'Al' ? 10 : minCu) : sp.kind === 'svagstrøm' ? 0.5 : 0;
      if (min && sp.crossSectionMm2 < min)
        f.push({ level: 'fejl', items: [{ sheetId: s.id, ref: { kind: 'cable', id: c.id } }], message: `${cableSpecLabel(sp)}: ${fmt(sp.crossSectionMm2, 2)} mm² er under ${fmt(min, 1)} mm².` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle kabler har mindst det krævede tværsnit.' }];
  });

  // Skjult føring i væg
  run('wall-routing', () => {
    const inWall = allCables.filter(({ c }) => c.routing === 'skjult i væg');
    if (inWall.length === 0) return { na: 'Ingen kabler angivet som skjult i væg.' };
    const tol = T.rule(RP.wallAngleTolerance);
    const f: Finding[] = [];
    for (const { s, c } of inWall) {
      for (let i = 1; i < c.points.length; i++) {
        const a = c.points[i - 1];
        const p = c.points[i];
        if (Math.hypot(p.x - a.x, p.y - a.y) < 50) continue;
        const mid = { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 };
        let best: { d: number; ang: number } | null = null;
        for (const w of s.walls) {
          const pr = projectOnSegment(mid, w.a, w.b);
          if (!best || pr.distance < best.d) best = { d: pr.distance, ang: angleDeg(w.a, w.b) };
        }
        const ref = best && best.d < 2000 ? best.ang : 0;
        let dev = Math.abs(((angleDeg(a, p) - ref) % 90 + 90) % 90);
        dev = Math.min(dev, 90 - dev);
        if (dev > tol) {
          f.push({
            level: 'fejl',
            items: [{ sheetId: s.id, ref: { kind: 'cable', id: c.id } }],
            message: `${c.label || cableSpecLabel(c.spec)}: et stykke går skråt (${fmt(dev)}° i forhold til væggen) – skjulte kabler i vægge skal føres vandret, lodret eller parallelt med rummets kanter.`,
          });
          break;
        }
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: `${inWall.length} kabler skjult i væg følger væggenes retning.` }];
  });

  // Fastgørelse
  run('fastening', () => {
    const needSupport = allCables.filter(({ c }) => ['på overflade', 'i fri luft', 'skjult i loft', 'skjult i væg', 'skjult i gulv'].includes(c.routing));
    if (needSupport.length === 0) return { na: 'Ingen kabler, der kræver fastgørelse.' };
    const maxH = T.rule(RP.fixMaxHorizontal);
    const maxV = T.rule(RP.fixMaxVertical);
    const f: Finding[] = [];
    for (const { s, c } of needSupport) {
      const item = [{ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } }];
      const name = c.label || cableSpecLabel(c.spec);
      const fx = c.fastening;
      if (fx.method === 'ingen (i rør/kanal)') {
        f.push({ level: c.routing === 'på overflade' || c.routing === 'i fri luft' ? 'fejl' : 'advarsel', items: item, message: `${name} (${c.routing}): ingen fastgørelse angivet.` });
        continue;
      }
      if (fx.method === 'indmuret/indstøbt') continue;
      const len = cableLength(c, project.settings, s);
      if (!fx.horizontalSpacingMm)
        f.push({ level: 'info', items: item, message: `${name}: ingen afstand angivet – materialelisten regner med ${fmt(maxH)} mm vandret og ${fmt(maxV)} mm lodret.` });
      else if (fx.horizontalSpacingMm > maxH)
        f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(fx.horizontalSpacingMm)} mm mellem fastgørelser vandret – højst ${fmt(maxH)} mm.` });
      if (len.verticalMm > 0) {
        if (!fx.verticalSpacingMm) {
          if (fx.horizontalSpacingMm) f.push({ level: 'info', items: item, message: `${name}: har lodrette stykker – materialelisten regner med ${fmt(maxV)} mm lodret.` });
        } else if (fx.verticalSpacingMm > maxV)
          f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(fx.verticalSpacingMm)} mm mellem fastgørelser lodret – højst ${fmt(maxV)} mm.` });
      }
    }
    f.push({ level: 'info', items: [], message: `Grænserne (${fmt(maxH)} mm vandret, ${fmt(maxV)} mm lodret) er vejledende – ret dem under Fil → Tabelværdier til producentens anvisning.` });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: 'Alle kabler, der kræver det, har fastgørelse inden for grænserne.' });
    return f;
  });

  // Kabler i kanal og rør: fyldning, samlet førte kredse og rørets størrelse
  run('duct-fill', () => {
    const F = (i: number) => T.get('foeringsveje').values[i][0];
    const maxFill = F(RF.ductFillPct);
    const maxRatio = F(RF.conduitRatioPct);
    const f: Finding[] = [];
    let n = 0;
    for (const s of project.sheets) {
      const plan = ductPlan(s, project.settings, T);
      const item = (c: Cable) => ({ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } });
      for (const net of plan.networks) {
        if (net.fillPct > maxFill) {
          const over = s.cables.filter((c) => {
            const p = plan.perCable.get(c.id);
            return p && p.size === net.size && p.fillPct > maxFill;
          });
          f.push({
            level: 'advarsel',
            items: over.map(item),
            message: `Kabelkanal ${net.size}: fyldt op til ${fmt(net.fillPct)} % – højst ${fmt(maxFill)} %. Vælg en større kanal (eller "Automatisk").`,
          });
        }
      }
      for (const c of s.cables) {
        const p = plan.perCable.get(c.id);
        if (p) {
          n++;
          if (c.spec.kind === 'stærkstrøm' && p.circuits > (c.groupedCircuits ?? 1))
            f.push({
              level: 'advarsel',
              items: [item(c)],
              message: `${c.label || cableSpecLabel(c.spec)}: ${p.circuits} kredse i samme kanal – sæt "samlet førte kredse" til ${p.circuits}, så strømværdien korrigeres.`,
            });
        }
        const cond = conduitFor(c, project.settings, s, T);
        if (cond) {
          n++;
          if (cond.ratioPct > maxRatio)
            f.push({
              level: 'advarsel',
              items: [item(c)],
              message: `${c.label || cableSpecLabel(c.spec)}: kablet (ca. Ø${fmt(cableOuterDiameter(c.spec), 1)} mm) fylder ${fmt(cond.ratioPct)} % af rørets indvendige Ø (rør Ø${cond.d}) – vælg et større rør.`,
            });
        }
      }
    }
    if (!n) return { na: 'Ingen kabler i kabelkanal eller installationsrør.' };
    if (!f.length) f.push({ level: 'ok', items: [], message: `${n} kabler i kanal/rør har plads nok.` });
    return f;
  });

  // Jordkabler
  run('ground-cable', () => {
    const ground = allCables.filter(({ c }) => c.routing === 'i jord');
    if (ground.length === 0) return { na: 'Ingen kabler i jord.' };
    const minD = T.rule(RP.groundMinDepth);
    const freeD = T.rule(RP.groundUnprotectedDepth);
    const f: Finding[] = [];
    for (const { s, c } of ground) {
      const item = [{ sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } }];
      const name = c.label || cableSpecLabel(c.spec);
      const d = c.burialDepthMm;
      const prot = c.groundProtection;
      if (d === undefined) {
        f.push({ level: 'advarsel', items: item, message: `${name}: angiv nedgravningsdybde og beskyttelse.` });
        continue;
      }
      if (d < minD) f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(d)} mm dybde – mindst ${fmt(minD)} mm.` });
      else if (d < freeD && !(prot === 'rør' || prot === 'U-profil' || prot === 'dækplade'))
        f.push({ level: 'fejl', items: item, message: `${name}: ${fmt(d)} mm dybde kræver beskyttelse med rør, U-profil eller dækplade.` });
      else if (d >= freeD && (!prot || prot === 'ingen'))
        f.push({ level: 'fejl', items: item, message: `${name}: uden beskyttelse kræves markeringsbånd ca. 200 mm over kablet.` });
      else f.push({ level: 'ok', items: item, message: `${name}: ${fmt(d)} mm, ${prot}.` });
    }
    return f;
  });

  // Elbil
  run('ev', () => {
    const chargers = allDevices.filter(({ d }) => d.symbolId === 'elbil');
    if (chargers.length === 0) return { na: 'Ingen ladestander.' };
    const f: Finding[] = [];
    for (const { s, d } of chargers) {
      const it = [dev(s, d)];
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      if (!g) {
        f.push({ level: 'advarsel', items: it, message: 'Ladestanderen har ingen gruppe.' });
        continue;
      }
      const others = allDevices.filter(({ d: x }) => x.groupId === g.id && x.id !== d.id && !isBoard(x));
      if (others.length) f.push({ level: 'fejl', groupId: g.id, items: it, message: `Gruppe ${g.number} forsyner også andet materiel – hvert tilslutningspunkt skal have sin egen RCD.` });
      const r = hasRcd30(project, g);
      if (r.unitId && project.groups.some((x) => x.id !== g.id && x.rcdUnitId === r.unitId))
        f.push({ level: 'fejl', groupId: g.id, items: it, message: 'RCD’en deles med andre grupper – ladestanderen skal have sin egen RCD.' });
      if (!r.ok) f.push({ level: 'fejl', groupId: g.id, items: it, message: `Gruppe ${g.number} mangler RCD ≤ 30 mA.` });
      else if (r.type === 'AC') f.push({ level: 'fejl', groupId: g.id, items: it, message: 'RCD type AC er ikke tilladt – mindst type A.' });
      else if (r.type === 'A' || r.type === 'F')
        f.push({ level: 'advarsel', groupId: g.id, items: it, message: `RCD type ${r.type}: kræver beskyttelse mod DC-fejlstrøm (RCD-DD efter IEC 62955), medmindre den er indbygget i ladestanderen.` });
      else f.push({ level: 'ok', groupId: g.id, items: it, message: 'RCD type B ≤ 30 mA.' });
    }
    return f;
  });

  // Gulvvarme
  run('heating', () => {
    const heat = allDevices.filter(({ d }) => d.symbolId === 'gulvvarme');
    if (heat.length === 0) return { na: 'Ingen gulv-/loftvarme.' };
    const f: Finding[] = [];
    for (const { s, d } of heat) {
      const g = d.groupId ? groups.get(d.groupId) : undefined;
      const r = hasRcd30(project, g);
      f.push(
        !g
          ? { level: 'advarsel', items: [dev(s, d)], message: 'Gulvvarmen har ingen gruppe.' }
          : r.ok
            ? { level: 'ok', groupId: g.id, items: [dev(s, d)], message: `Gruppe ${g.number} har RCD ≤ 30 mA (må ikke være tidsforsinket).` }
            : { level: 'fejl', groupId: g.id, items: [dev(s, d)], message: `Gruppe ${g.number} til gulvvarme mangler RCD ≤ 30 mA.` },
      );
    }
    return f;
  });

  // --- Smarthome -------------------------------------------------------------------------
  const hosts = allDevices.filter(({ d }) => (d.smart?.length ?? 0) > 0);
  const modules = hosts.flatMap(({ s, d }) => (d.smart ?? []).map((m) => ({ s, d, m, p: getProduct(m.productId) })));
  const noSmart = { na: 'Ingen smarthome-moduler.' };
  const mName = (x: { d: Device; m: { name?: string }; p: { name: string } }) =>
    `${x.p.name}${x.m.name ? ` "${x.m.name}"` : ''} i ${getSymbol(x.d.symbolId).name.toLowerCase()}`;

  run('smart-load', () => {
    const relays = modules.filter((x) => x.p.outputs > 0);
    if (relays.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of relays) {
      let total = 0;
      x.m.channels.forEach((_, i) => {
        const l = channelLoad(x.s, x.m, i);
        total += l.watts;
        const lim = channelLimitW(x.p, l.lighting);
        const items = [dev(x.s, x.d), ...l.devices.map((d) => dev(x.s, d))];
        if (l.devices.length === 0) return;
        if (lim !== null && l.watts > lim)
          f.push({ level: 'fejl', items, message: `${mName(x)}, kanal ${i + 1}: ${l.watts} W > ${Math.round(lim)} W${x.p.kind === 'dimmer' && l.lighting ? ' (LED)' : ''}.` });
        else if (l.unknown.length)
          f.push({ level: 'info', items, message: `${mName(x)}, kanal ${i + 1}: ${l.unknown.length} last(er) uden angivet effekt – angiv effekt for at tjekke belastningen.` });
        else f.push({ level: 'ok', items, message: `${mName(x)}, kanal ${i + 1}: ${l.watts} W${lim !== null ? ` af ${Math.round(lim)} W` : ''}.` });
      });
      if (x.p.totalA && total > x.p.totalA * 230)
        f.push({ level: 'fejl', items: [dev(x.s, x.d)], message: `${mName(x)}: samlet ${total} W > ${x.p.totalA * 230} W (${x.p.totalA} A i alt).` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen kanaler har laster endnu.' }];
  });

  run('smart-fuse', () => {
    const relays = modules.filter((x) => x.p.outputs > 0 && x.p.maxA);
    if (relays.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of relays) {
      // Gruppen: værtens gruppe, ellers lasternes.
      const gids = new Set<string>();
      if (x.d.groupId) gids.add(x.d.groupId);
      for (const ch of x.m.channels) for (const id of ch.loadDeviceIds) {
        const g = x.s.devices.find((d) => d.id === id)?.groupId;
        if (g) gids.add(g);
      }
      if (gids.size === 0) {
        f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: ingen gruppe – sikringen kan ikke tjekkes.` });
        continue;
      }
      for (const gid of gids) {
        const g = groups.get(gid);
        if (!g) continue;
        const limit = x.p.dryContact ? x.p.maxA! : Math.min(x.p.maxA!, x.p.totalA ?? Infinity);
        if (g.protection.ratingA > limit)
          f.push({
            level: 'advarsel',
            groupId: gid,
            items: [dev(x.s, x.d)],
            message: `${mName(x)}: gruppe ${g.number} er sikret med ${g.protection.ratingA} A, men modulet tåler ${limit} A. Brug mindre sikring, eller sørg for at belastningen ikke kan overstige modulets data.`,
          });
        else f.push({ level: 'ok', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: ${g.protection.ratingA} A ≤ ${limit} A.` });
      }
    }
    return f;
  });

  run('smart-neutral', () => {
    const need = modules.filter((x) => x.p.needsNeutral && x.p.mount === 'indbygning');
    if (need.length === 0) return noSmart;
    return need.map((x) =>
      x.m.neutralAvailable
        ? { level: 'ok' as const, items: [dev(x.s, x.d)], message: `${mName(x)}: nul er ført frem.` }
        : {
            level: x.d.symbolId.startsWith('afb-') ? ('advarsel' as const) : ('info' as const),
            items: [dev(x.s, x.d)],
            message: `${mName(x)} kræver nul – markér "Der er nul (N) i dåsen", når det er sikret${x.d.symbolId.startsWith('afb-') ? ' (afbryderdåser har ofte ikke N)' : ''}.`,
          },
    );
  });

  run('smart-links', () => {
    if (modules.length === 0) return noSmart;
    const f: Finding[] = [];
    for (const x of modules) {
      if (x.p.kind === 'energimåler') {
        if (!x.m.measuresSupply && !(x.m.measuresGroupIds?.length))
          f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: angiv, hvad energimåleren måler.` });
        continue;
      }
      // Lavvoltsensorer på 230 V-indgange
      for (const inp of x.m.inputs) {
        const sw = inp.switchDeviceId ? x.s.devices.find((d) => d.id === unitDevice(inp.switchDeviceId!)) : undefined;
        if (sw && isLowVoltageSymbol(sw.symbolId) && !x.p.lowVoltage)
          f.push({
            level: 'fejl',
            items: [dev(x.s, x.d), dev(x.s, sw)],
            message: `${getSymbol(sw.symbolId).name} er indgang på ${mName(x)}, hvis indgange har 230 V. Brug en lavvolt-indgang (fx Shelly Plus Uni eller i4 DC), så sensorkredsen forbliver SELV.`,
          });
      }
      const empty = x.m.channels.filter((c) => c.loadDeviceIds.length === 0).length;
      if (empty) f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: ${empty} kanal(er) uden last.` });
      else if (x.p.outputs > 0) f.push({ level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: alle kanaler har last.` });
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Alle moduler er forbundet.' }];
  });

  run('smart-bulb', () => {
    const bulbs = modules.filter((x) => x.p.kind === 'pære');
    if (bulbs.length === 0) return { na: 'Ingen smarte pærer.' };
    const f: Finding[] = [];
    for (const x of bulbs) {
      const sw = x.s.cables
        .filter((c) => c.fromDeviceId === x.d.id || c.toDeviceId === x.d.id)
        .map((c) => (c.fromDeviceId === x.d.id ? c.toDeviceId : c.fromDeviceId))
        .map((id) => x.s.devices.find((d) => d.id === id))
        .filter((d): d is Device => !!d && d.symbolId.startsWith('afb-') && !(d.smart?.length));
      f.push(
        sw.length
          ? { level: 'advarsel', items: [dev(x.s, x.d), ...sw.map((d) => dev(x.s, d))], message: `${mName(x)} er forbundet til en almindelig afbryder – pæren mister forbindelsen, når der slukkes.` }
          : { level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: ingen almindelig afbryder i forbindelsen.` },
      );
    }
    return f;
  });

  run('smart-hub', () => {
    const zig = modules.filter((x) => x.p.radio === 'Zigbee');
    const zigSymbols = allDevices.filter(({ d }) => d.symbolId === 'smart-kontakt');
    if (zig.length + zigSymbols.length === 0) return { na: 'Ingen Zigbee-enheder.' };
    const hubs = allDevices.filter(({ d }) => d.symbolId === 'smart-hub');
    return hubs.length
      ? [{ level: 'ok', items: hubs.map(({ s, d }) => dev(s, d)), message: `${zig.length + zigSymbols.length} Zigbee-enhed(er) og ${hubs.length} hub(s).` }]
      : [{ level: 'advarsel', items: [], message: `${zig.length + zigSymbols.length} Zigbee-enhed(er), men ingen hub på tegningen.` }];
  });

  run('smart-em', () => {
    const ems = modules.filter((x) => x.p.kind === 'energimåler');
    if (ems.length === 0) return { na: 'Ingen energimålere.' };
    const f: Finding[] = [];
    for (const x of ems) {
      const ct = x.p.ctMaxA ?? 0;
      if (x.m.measuresSupply) {
        const main = project.settings.supply.mainFuseA;
        if (!main) f.push({ level: 'info', items: [dev(x.s, x.d)], message: `${mName(x)}: angiv stikledningssikringen på tavlesiden for at tjekke strømtransformerne.` });
        else if (main > ct) f.push({ level: 'fejl', items: [dev(x.s, x.d)], message: `${mName(x)}: stikledningen er sikret med ${main} A, men strømtransformerne måler højst ${ct} A.` });
        else f.push({ level: 'ok', items: [dev(x.s, x.d)], message: `${mName(x)}: ${main} A ≤ ${ct} A.` });
        if (x.p.phases === 1 && project.settings.supply.phases === 3)
          f.push({ level: 'advarsel', items: [dev(x.s, x.d)], message: `${mName(x)} er enfaset, men forsyningen er trefaset – brug en trefaset måler (fx Pro 3EM) til hovedforsyningen.` });
      }
      for (const gid of x.m.measuresGroupIds ?? []) {
        const g = groups.get(gid);
        if (!g) continue;
        f.push(
          g.protection.ratingA > ct
            ? { level: 'fejl', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: gruppe ${g.number} (${g.protection.ratingA} A) er større end strømtransformernes ${ct} A.` }
            : { level: 'ok', groupId: gid, items: [dev(x.s, x.d)], message: `${mName(x)}: gruppe ${g.number} (${g.protection.ratingA} A) ≤ ${ct} A.` },
        );
      }
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Energimålerne har ingen angivne målepunkter.' }];
  });

  // --- Komponenter ------------------------------------------------------------------
  run('assembly', () => {
    const relevant = allDevices.filter(({ d }) => hasAssembly(d.symbolId));
    if (!relevant.length) return { na: 'Ingen stikkontakter, afbrydere eller udtag på tegningen.' };
    const f: Finding[] = [];
    const without: FindingItem[] = [];
    for (const { s, d } of relevant) {
      const iss = assemblyIssues(d, s);
      for (const x of iss) {
        if (x.level === 'info') {
          without.push(dev(s, d));
          continue;
        }
        f.push({ level: x.level, items: [dev(s, d)], message: `${d.label || getSymbol(d.symbolId).name}: ${x.message}` });
      }
    }
    if (without.length) f.push({ level: 'info', items: without, message: `${without.length} symbol(er) har ingen dele angivet – vælg dem og tryk "Brug standardsæt".` });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel'))
      f.unshift({ level: 'ok', items: [], message: `${relevant.length - without.length} komponent(er) har indsats, ramme og underlag.` });
    return f;
  });

  // --- Ledere og forbindelser ------------------------------------------------------------
  run('wiring', () => {
    const f: Finding[] = [];
    let any = false;
    for (const s of project.sheets) {
      if (!s.cables.some((c) => isPowerCable(c))) continue;
      any = true;
      const plan = planWiring(project, s);
      const sim = simulate(project, s, plan, { switches: {}, mcbOff: [] });
      for (const x of sim.issues)
        f.push({
          level: x.level,
          items: [...(x.deviceIds ?? []).map((id) => dev(s, s.devices.find((d) => d.id === id)!)).filter((i) => i.ref.id), ...(x.cableIds ?? []).map((id) => ({ sheetId: s.id, ref: { kind: 'cable' as const, id } }))],
          message: x.message,
        });
    }
    if (!any) return { na: 'Ingen 230 V-kabler endnu.' };
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: 'Ingen løse eller forkert forbundne ledere fundet.' });
    return f;
  });

  // --- Tag og udhæng ------------------------------------------------------------------
  const roofSheets = project.sheets.map((s) => ({ s, g: roofGeom(s, project.settings) })).filter((x) => x.g);
  const rt = (i: number) => T.get('tag').values[i][0];
  run('roof-outdoor', () => {
    if (!roofSheets.length) return { na: 'Der er ikke lagt tag på tegningen.' };
    const f: Finding[] = [];
    const minIp = rt(RT.ipWater);
    let n = 0;
    for (const { s, g } of roofSheets) {
      for (const d of s.devices) {
        const sym = getSymbol(d.symbolId);
        const name = d.label || sym.name;
        const inSoffit = d.roofMount === 'udhæng';
        const zone = zoneAtRoof(g!, d);
        const onFacade = sym.wallMounted && (zone === 'tagfod' || zone === 'gavl');
        if (!inSoffit && !onFacade) continue;
        if (sym.noMaterial) continue;
        n++;
        const w = ipWater(d.props.ipRating);
        if (w === null) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} sidder udendørs ${inSoffit ? 'i udhænget' : 'under udhænget'} uden angivet kapslingsklasse – vejledende mindst IPX${minIp}.` });
        else if (w < minIp) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} har ${d.props.ipRating} udendørs – vejledende mindst IPX${minIp}.` });
        if (inSoffit) {
          const depth = d.props.recessDepthMm ?? (d.symbolId === 'spot' ? rt(RT.recessMm) : undefined);
          if (depth !== undefined) {
            const space = recessSpaceAt(g!, d);
            if (space <= 0) f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name}: åbent udhæng uden beklædning – spotten kan ikke bygges ind (vælg en påbygningsspot eller beklæd udhænget).` });
            else if (depth > space)
              f.push({ level: 'fejl', items: [dev(s, d)], message: `${name}: skal bruge ${Math.round(depth)} mm til indbygning, men der er kun ${Math.round(space)} mm over beklædningen her – flyt den tættere på muren.` });
            else f.push({ level: 'ok', items: [dev(s, d)], message: `${name}: ${Math.round(space)} mm over beklædningen (skal bruge ${Math.round(depth)} mm).` });
          }
        } else {
          const top = (d.props.mountingHeightMm ?? 0) + (sym.category === 'Belysning' ? rt(RT.lampTopMm) : 50);
          const under = soffitHeightAt(g!, d);
          if (top > under - rt(RT.lampGapMm))
            f.push({ level: 'advarsel', items: [dev(s, d)], message: `${name} når op i udhænget: toppen ca. ${Math.round(top)} mm, udhængets underside ${Math.round(under)} mm over gulv.` });
        }
      }
    }
    if (!n) return { na: 'Intet udstyr i eller under udhænget.' };
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: `${n} stk. udstyr i/under udhænget er i orden.` });
    return f;
  });
  run('roof-attic', () => {
    const on = roofSheets.flatMap(({ s, g }) => s.devices.filter((d) => d.roofMount === 'underflange' || d.roofMount === 'overflange').map((d) => ({ s, g: g!, d })));
    if (!on.length) return { na: 'Ingen dåser på spær.' };
    const f: Finding[] = [];
    const min = rt(RT.headroomMm);
    for (const { s, g, d } of on) {
      if (d.roofMount !== 'overflange') continue;
      const free = atticHeadroomAt(g, d);
      if (free < min)
        f.push({ level: 'advarsel', items: [dev(s, d)], message: `${d.label || getSymbol(d.symbolId).name} på skråspæret: kun ${Math.round(free)} mm fri højde i loftrummet her – svær at komme til.` });
    }
    if (!f.length) f.push({ level: 'ok', items: on.map((x) => dev(x.s, x.d)), message: `${on.length} dåse(r) på spær kan nås fra loftrummet.` });
    return f;
  });

  // --- Lavvolt (SELV/PELV) ---------------------------------------------------------
  const supplies = project.dcSupplies ?? [];
  const lvDevices = allDevices.filter(({ d }) => d.dcSupplyId || isLowVoltageSymbol(d.symbolId));
  const dc = calcAllDc(project, T);
  const lvT = T.get('lavvolt');
  const devById = new Map(allDevices.map((x) => [x.d.id, x]));
  const dName = (id: string) => {
    const x = devById.get(id);
    return x ? x.d.label || getSymbol(x.d.symbolId).name : '?';
  };
  const lvNa = { na: 'Ingen lavvolt-forsyninger eller -enheder.' };

  run('lv-supply', () => {
    if (!supplies.length && !lvDevices.length) return lvNa;
    const f: Finding[] = [];
    if (!supplies.length) f.push({ level: 'advarsel', items: lvDevices.map(({ s, d }) => dev(s, d)), message: `${lvDevices.length} lavvolt-enhed(er), men ingen forsyning. Opret en under Grupper → Lavvolt-forsyninger.` });
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      if (!x.groupId) f.push({ level: 'advarsel', items: [], message: `${x.name}: angiv hvilken 230 V-gruppe der føder forsyningen.` });
      else if (!groups.has(x.groupId)) f.push({ level: 'advarsel', items: [], message: `${x.name}: gruppen, der fødte forsyningen, findes ikke længere.` });
      if (c.devices.length && !c.boardFound) f.push({ level: 'advarsel', items: [], message: `${x.name}: der er ingen tavle på tegningen at regne fra – sæt tavlesymbolet ind.` });
      if (x.outputV > 120) f.push({ level: 'fejl', items: [], message: `${x.name}: ${fmt(x.outputV)} V DC er over grænsen for ekstra lav spænding (120 V ripplefri DC).` });
      else if (x.outputV > 60)
        f.push({ level: 'advarsel', items: [], message: `${x.name}: over 60 V DC skal de spændingsførende dele have grundbeskyttelse (isolation eller kapsling) – 414.4.5.` });
    }
    const missing = lvDevices.filter(({ d }) => !d.dcSupplyId || !supplies.some((x) => x.id === d.dcSupplyId));
    if (missing.length && supplies.length)
      f.push({ level: 'advarsel', items: missing.map(({ s, d }) => dev(s, d)), message: `${missing.length} lavvolt-enhed(er) har ingen forsyning angivet.` });
    if (supplies.length)
      f.push({ level: 'info', items: [], message: 'Tjek at forsyningerne er sikkerhedstransformere/SELV-strømforsyninger (fx mærket EN 61558-2-6 eller -2-16) – se tjeklisten.' });
    if (!f.some((x) => x.level === 'fejl' || x.level === 'advarsel')) f.unshift({ level: 'ok', items: [], message: `${supplies.length} forsyning(er) med gruppe og tavle.` });
    return f;
  });

  run('lv-load', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    const warnPct = lvT.values[LV.loadWarnPct][0];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      const items = c.devices.map((d) => ({ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } }));
      const txt = `${x.name}: ${fmt(c.loadA, 2)} A af ${fmt(x.ratedA, 2)} A (${fmt(c.loadPct)} %)`;
      if (!c.devices.length) f.push({ level: 'info', items: [], message: `${x.name}: ingen enheder tilknyttet endnu.` });
      else if (c.loadPct > 100) f.push({ level: 'fejl', items, message: `${txt} – forsyningen er overbelastet.` });
      else if (c.loadPct > warnPct) f.push({ level: 'advarsel', items, message: `${txt} – lidt reserve tilbage.` });
      else f.push({ level: 'ok', items, message: `${txt}.` });
      const unknown = c.devices.filter((d) => d.currentA === 0 && !(devById.get(d.deviceId)?.d.symbolId === 'sensor-door'));
      if (unknown.length)
        f.push({ level: 'info', items: unknown.map((d) => ({ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } })), message: `${x.name}: ${unknown.length} enhed(er) uden strømforbrug angivet.` });
    }
    return f;
  });

  run('lv-voltage', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    const maxDrop = lvT.values[LV.maxDropPct][0];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      for (const d of c.devices) {
        const it = [{ sheetId: d.sheetId, ref: { kind: 'device' as const, id: d.deviceId } }];
        if (d.voltageV === null) {
          f.push({ level: 'advarsel', items: it, message: `${dName(d.deviceId)} (${x.name}) er ikke forbundet til tavlen med et kabel fra forsyningen – spændingen kan ikke regnes.` });
          continue;
        }
        const drop = ((x.outputV - d.voltageV) / x.outputV) * 100;
        const vTxt = `${fmt(d.voltageV, 2)} V (fald ${fmt(drop, 1)} %, ${fmt(d.pathLengthM, 1)} m kabel)`;
        if (d.minV !== null) {
          if (d.voltageV < d.minV) f.push({ level: 'fejl', items: it, message: `${dName(d.deviceId)}: ${vTxt} – under enhedens mindste spænding ${fmt(d.minV, 1)} V.` });
          else if (drop > 0.0001) f.push({ level: 'ok', items: it, message: `${dName(d.deviceId)}: ${vTxt} ≥ ${fmt(d.minV, 1)} V.` });
        } else if (drop > maxDrop) f.push({ level: 'advarsel', items: it, message: `${dName(d.deviceId)}: ${vTxt} – mere end ${fmt(maxDrop)} %. Angiv enhedens mindste spænding, eller brug større tværsnit.` });
      }
      if (c.lowest && !f.some((y) => y.items.some((i) => i.ref.id === c.lowest!.deviceId)))
        f.push({ level: 'ok', items: [{ sheetId: c.lowest.sheetId, ref: { kind: 'device', id: c.lowest.deviceId } }], message: `${x.name}: laveste spænding ${fmt(c.lowest.voltageV!, 2)} V ved ${dName(c.lowest.deviceId)}.` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen enheder tilknyttet forsyningerne endnu.' }];
  });

  run('lv-cable', () => {
    if (!supplies.length) return { na: 'Ingen lavvolt-forsyninger.' };
    const f: Finding[] = [];
    for (const x of supplies) {
      const c = dc.get(x.id)!;
      const limit = x.fuseA ?? x.ratedA;
      for (const r of c.cables) {
        const it = [{ sheetId: r.sheetId, ref: { kind: 'cable' as const, id: r.cableId } }];
        const cab = allCables.find((y) => y.c.id === r.cableId)!.c;
        const label = `${cab.spec.type} ${fmt(cab.spec.crossSectionMm2, 2)} mm²`;
        if (r.capacityA === null) {
          f.push({ level: 'info', items: it, message: `${label}: ingen strømværdi for tværsnittet – tjek kablets datablad.` });
          continue;
        }
        if (r.currentA > r.capacityA) f.push({ level: 'fejl', items: it, message: `${label} fører ${fmt(r.currentA, 2)} A – mere end de ca. ${fmt(r.capacityA, 1)} A, lederen tåler.` });
        else if (limit > r.capacityA)
          f.push({
            level: 'advarsel',
            items: it,
            message: `${label} tåler ca. ${fmt(r.capacityA, 1)} A, men ${x.name} kan levere ${fmt(limit, 1)} A${x.fuseA ? ' (DC-sikring)' : ''}. Sæt en mindre DC-sikring, brug større tværsnit, eller sørg for at forsyningen begrænser strømmen.`,
          });
      }
      if (c.cables.length && !f.some((y) => y.items.some((i) => c.cables.some((r) => r.cableId === i.ref.id))))
        f.push({ level: 'ok', items: [], message: `${x.name}: kablerne kan bære forsyningens strøm (${fmt(limit, 1)} A).` });
    }
    return f.length ? f : [{ level: 'info', items: [], message: 'Ingen lavvoltkabler endnu.' }];
  });

  run('lv-separation', () => {
    const lv = allCables.filter(({ c }) => isLvCable(c));
    if (!lv.length) return { na: 'Ingen lavvoltkabler.' };
    const f: Finding[] = [];
    const near = lvT.values[LV.nearMm][0];
    const minLen = lvT.values[LV.nearLenMm][0];
    const shared = new Set(['i installationsrør', 'i kabelkanal', 'på kabelbakke']);
    for (const { s, c } of lv) {
      for (const p of s.cables) {
        if (p.spec.kind !== 'stærkstrøm' || p.dcSupplyId) continue;
        const len = parallelLengthMm(c.points, p.points, near);
        if (len < minLen) continue;
        const it = [
          { sheetId: s.id, ref: { kind: 'cable' as const, id: c.id } },
          { sheetId: s.id, ref: { kind: 'cable' as const, id: p.id } },
        ];
        const what = `${c.spec.type} (lavvolt) og ${p.spec.type} (230 V)`;
        if (shared.has(c.routing) && c.routing === p.routing)
          f.push({
            level: 'advarsel',
            items: it,
            message: `${what} ligger ${c.routing} sammen over ca. ${fmt(len / 1000, 1)} m. Lavvoltlederne skal være isoleret for 230 V (fx et 300/500 V-kabel med kappe), eller kredsene skal adskilles med skillevæg eller eget rør/kanal.`,
          });
        else
          f.push({
            level: 'info',
            items: it,
            message: `${what} følges ad over ca. ${fmt(len / 1000, 1)} m. Hold dem adskilt i dåser og føringer, eller brug lavvoltkabel med kappe og isolation for 230 V.`,
          });
      }
    }
    return f.length ? f : [{ level: 'ok', items: [], message: 'Ingen lavvoltkabler ligger tæt op ad 230 V-kabler på tegningen.' }];
  });

  return runs;
}
