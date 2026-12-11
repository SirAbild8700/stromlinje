/**
 * Tabelværdier til dimensionering.
 *
 * Værdierne er indtastet efter IEC 60364-5-52 / DS/HD 60364-5-52 (anneks B) og
 * IEC 60364-4-41, så godt som de kendes uden adgang til standardteksten.
 * De står som "ikke verificeret", indtil ejeren har tjekket dem mod sin udgave
 * af standarden. Ejerens rettelser gemmes lokalt på computeren (gælder alle projekter).
 */
import { readDataSync, writeData } from '../userdata/io';
import { create } from 'zustand';
import { IZ_DATA } from './izData';

export interface NumTable {
  id: string;
  title: string;
  /** Henvisning til kilde (afsnit/tabel). */
  source: string;
  /** Hvad værdierne er kontrolleret mod (af Claude) – ejerens verificering er separat. */
  checked?: string;
  description?: string;
  rowLabel: string;
  rows: string[];
  cols: string[];
  /** values[r][c]; NaN = ingen værdi. */
  values: number[][];
  unit?: string;
}

export const IZ_METHODS = ['A1', 'A2', 'B1', 'B2', 'C', 'D1', 'D2', 'E'] as const;
export type IzMethodCol = (typeof IZ_METHODS)[number];
export const CS_VALUES = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300];
const CS = CS_VALUES.map((v) => v.toLocaleString('da-DK'));
const DS183 = 'DS-håndbog 183:2019';

const izTable = (ins: 'pvc' | 'xlpe', loaded: 2 | 3, mat: 'cu' | 'al'): NumTable => {
  const insName = ins === 'pvc' ? 'PVC' : 'PEX/XLPE';
  const matName = mat === 'cu' ? 'kobber' : 'aluminium';
  const bTable = { 'pvc-2': 'B.52.2', 'xlpe-2': 'B.52.3', 'pvc-3': 'B.52.4', 'xlpe-3': 'B.52.5' }[`${ins}-${loaded}`];
  const eTable = { 'pvc-cu': 'B.52.10', 'pvc-al': 'B.52.11', 'xlpe-cu': 'B.52.12', 'xlpe-al': 'B.52.13' }[`${ins}-${mat}`];
  return {
    id: `iz-${ins}-${loaded}-${mat}`,
    title: `Strømværdi – ${insName}, ${loaded} belastede ledere, ${matName}`,
    source: `DS/HD 60364-5-52, tabel ${bTable} (A1–D2) og ${eTable} (E)`,
    checked: `${DS183}, tabel ${bTable} og ${eTable}`,
    description: `Omgivelse 30 °C i luft, 20 °C i jord. Ledertemperatur ${ins === 'pvc' ? 70 : 90} °C.`,
    rowLabel: `mm² ${mat === 'cu' ? 'Cu' : 'Al'}`,
    rows: CS,
    cols: [...IZ_METHODS],
    values: IZ_DATA[`${ins}-${loaded}-${mat}`],
    unit: 'A',
  };
};

const IZ_TABLES: NumTable[] = [];
for (const ins of ['pvc', 'xlpe'] as const) for (const loaded of [2, 3] as const) for (const mat of ['cu', 'al'] as const) IZ_TABLES.push(izTable(ins, loaded, mat));

const TEMP_AIR: NumTable = {
  id: 'k-temp-luft',
  title: 'Korrektionsfaktor for omgivelsestemperatur (luft, reference 30 °C)',
  source: 'DS/HD 60364-5-52, tabel B.52.14',
  checked: `${DS183}, tabel B.52.14`,
  rowLabel: '°C',
  rows: ['10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80'],
  cols: ['PVC', 'XLPE'],
  values: [
    [1.22, 1.15],
    [1.17, 1.12],
    [1.12, 1.08],
    [1.06, 1.04],
    [1, 1],
    [0.94, 0.96],
    [0.87, 0.91],
    [0.79, 0.87],
    [0.71, 0.82],
    [0.61, 0.76],
    [0.5, 0.71],
    [NaN, 0.65],
    [NaN, 0.58],
    [NaN, 0.5],
    [NaN, 0.41],
  ],
};

const TEMP_GROUND: NumTable = {
  id: 'k-temp-jord',
  title: 'Korrektionsfaktor for jordtemperatur (reference 20 °C)',
  source: 'DS/HD 60364-5-52, tabel B.52.15',
  checked: `${DS183}, tabel B.52.15`,
  rowLabel: '°C',
  rows: ['10', '15', '20', '25', '30', '35', '40', '45', '50', '55', '60', '65', '70', '75', '80'],
  cols: ['PVC', 'XLPE'],
  values: [
    [1.1, 1.07],
    [1.05, 1.04],
    [1, 1],
    [0.95, 0.96],
    [0.89, 0.93],
    [0.84, 0.89],
    [0.77, 0.85],
    [0.71, 0.8],
    [0.63, 0.76],
    [0.55, 0.71],
    [0.45, 0.65],
    [NaN, 0.6],
    [NaN, 0.53],
    [NaN, 0.46],
    [NaN, 0.38],
  ],
};

const GROUPING: NumTable = {
  id: 'k-samlet',
  title: 'Reduktionsfaktor for samlet fremføring (bundtet i luft, på overflade, indfældet eller indkapslet)',
  source: 'DS/HD 60364-5-52, tabel B.52.17, nummer 1',
  checked: `${DS183}, tabel B.52.17`,
  rowLabel: 'Antal kredse',
  rows: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '12', '16', '20'],
  cols: ['Faktor'],
  values: [[1], [0.8], [0.7], [0.65], [0.6], [0.57], [0.54], [0.52], [0.5], [0.45], [0.41], [0.38]],
};

const MCB_IA: NumTable = {
  id: 'ia-mcb',
  title: 'Momentan udløsning for automatsikringer (multiplum af In)',
  source: 'DS/EN 60898-1 (B: 3–5 In, C: 5–10 In, D: 10–20 In) – øvre grænse bruges',
  description: 'Står ikke i DS 183; tjek producentens data.',
  rowLabel: 'Karakteristik',
  rows: ['B', 'C', 'D'],
  cols: ['× In'],
  values: [[5], [10], [20]],
};

const I2: NumTable = {
  id: 'i2',
  title: 'Konventionel udløsestrøm I2 (multiplum af In) til 433.1, betingelse 2',
  source: 'Produktstandarder: DS/EN 60898-1 (automatsikringer) og HD 60269 (gG-sikringer)',
  description: 'DS/HD 60364-4-43, 433.1 siger, at I2 oplyses af producenten eller produktstandarden.',
  rowLabel: 'Udstyr',
  rows: ['Automatsikring/RCBO', 'gG ≤ 4 A', 'gG 4–16 A', 'gG ≥ 16 A'],
  cols: ['× In'],
  values: [[1.45], [2.1], [1.9], [1.6]],
};

const GG_IA: NumTable = {
  id: 'ia-gg',
  title: 'Udløsestrøm Ia for smeltesikringer gG',
  source: 'Tid-strøm-kurver efter HD 60269 / producentens data; bruges til DS/HD 60364-4-41, 411.4.4',
  description: 'Står ikke i DS 183. Aflæs strømmen, der giver udkobling inden for tiden, fra producentens kurver.',
  rowLabel: 'In (A)',
  rows: ['6', '10', '13', '16', '20', '25', '32', '35', '40', '50', '63', '80', '100'],
  cols: ['0,4 s', '5 s'],
  values: [
    [47, 28],
    [82, 46],
    [95, 55],
    [107, 65],
    [145, 85],
    [180, 110],
    [265, 150],
    [285, 165],
    [310, 190],
    [460, 250],
    [550, 320],
    [735, 425],
    [1050, 580],
  ],
  unit: 'A',
};

const PARAMS: NumTable = {
  id: 'parametre',
  title: 'Parametre til beregning',
  source: 'DS/HD 60364-5-52, anneks G (spændingsfald); DS/HD 60364-4-41, tabel 41.1 (udløsetider)',
  checked: `${DS183}: anneks G, tabel G.52.1 og tabel 41.1`,
  rowLabel: 'Parameter',
  rows: [
    'Resistivitet Cu ved drift (Ω·mm²/m)',
    'Resistivitet Al ved drift (Ω·mm²/m)',
    'Resistivitet Cu ved fejl (Ω·mm²/m)',
    'Resistivitet Al ved fejl (Ω·mm²/m)',
    'Reaktans pr. leder λ (mΩ/m)',
    'Maks. spændingsfald, belysning (%) – offentlig forsyning',
    'Maks. spændingsfald, anden anvendelse (%) – offentlig forsyning',
    'Udløsetid TN, 230 V, grupper efter 411.3.2.2 (s)',
    'Udløsetid TN, øvrige kredse (s)',
    'Udløsetid TT, 230 V, grupper efter 411.3.2.2 (s)',
    'Udløsetid TT, øvrige kredse (s)',
  ],
  cols: ['Værdi'],
  values: [[0.0225], [0.036], [0.0225], [0.036], [0.08], [3], [5], [0.4], [5], [0.2], [1]],
};

/** Parametre for regeltjekket (BEK 1082 og DS/HD 60364-7-701 m.fl.). */
const RULE_PARAMS: NumTable = {
  id: 'regel-parametre',
  title: 'Parametre for regeltjek',
  source: 'BEK nr. 1082 af 12/07/2016; DS/HD 60364-7-701; DS/HD 60364-5-52, 522.8.4 (producentens anvisning)',
  checked: 'BEK 1082 (Lovtidende) og ' + DS183,
  rowLabel: 'Parameter',
  rows: [
    'Stikkontakter: m² gulvareal pr. stikkontakt (§ 57)',
    'Stikkontakter: højst krævet pr. rum (§ 57)',
    'Stikkontakter: mindst i køkkenregionen (§ 57, stk. 2)',
    'Stikkontakter: antal grupper i køkkenet (§ 57, stk. 2)',
    'Dobbelt stikkontakt tæller som (antal)',
    'Grupper: m² boligareal pr. gruppe (§ 56)',
    'Grupper: mindst (§ 56)',
    'Sikringsudstyr: højst over gulv (mm) (§ 55)',
    'Sikringsudstyr: under denne højde kræves aflåseligt skab (mm) (§ 55)',
    'Jordkabel: mindste dybde (mm) (§ 41)',
    'Jordkabel: dybde uden mekanisk beskyttelse (mm) (§ 41)',
    'Bad: højde for område 1 og 2 (mm) (701.30)',
    'Bad: område 2 uden for område 1 (mm) (701.30.4)',
    'Bad: bruser uden bassin, område 1 radius (mm) (701.30.3)',
    'Fastgørelse: maks. afstand vandret (mm) – producentens anvisning',
    'Fastgørelse: maks. afstand lodret (mm) – producentens anvisning',
    'Mindste tværsnit, effekt/belysning Cu (mm²) (tabel 52.2)',
    'Vinkeltolerance for skjult føring i væg (°) (522.8.8)',
  ],
  cols: ['Værdi'],
  values: [[4], [10], [3], [2], [2], [50], [2], [2200], [1000], [350], [700], [2250], [600], [1200], [300], [400], [1.5], [3]],
};

/** Lavvolt-kredse (24 V DC m.fl.). */
const LV_PARAMS: NumTable = {
  id: 'lavvolt',
  title: 'Lavvolt-kredse (SELV/PELV)',
  source: 'Egne vejledende værdier. DS/HD 60364-4-41, 414 og DS/HD 60364-5-52, 528.1 giver krav til adskillelse, men ingen tal for spændingsfald i SELV-kredse.',
  description: 'Spændingsfaldet regnes for både frem- og returleder. Brug enhedernes mindste driftsspænding, hvor den kendes.',
  rowLabel: 'Parameter',
  rows: [
    'Resistivitet Cu i lavvoltkabler (Ω·mm²/m), ca. 30 °C',
    'Maks. spændingsfald, når enhedens mindste spænding ikke er angivet (%)',
    'Advarsel ved belastning af forsyningen over (%)',
    'Nærføring: afstand til 230 V-kabel, der tæller som samme føring (mm)',
    'Nærføring: mindste fælles længde før advarsel (mm)',
  ],
  cols: ['Værdi'],
  values: [[0.0185], [5], [80], [60], [300]],
};

/** Vejledende strømværdi for tynde kabler og ledninger (signal/lavvolt). */
const LV_IZ: NumTable = {
  id: 'iz-lavvolt',
  title: 'Strømværdi for tynde ledere (lavvolt/signal)',
  source: 'Vejledende værdier for fleksible ledninger og styrekabler i luft ved 30 °C – tjek kablets datablad.',
  description: 'Bruges til at tjekke, at kablerne i lavvoltkredse kan bære strømmen fra forsyningen.',
  rowLabel: 'mm² Cu',
  rows: ['0,14', '0,25', '0,34', '0,5', '0,75', '1', '1,5', '2,5'],
  cols: ['A'],
  values: [[1], [2], [2.5], [3], [6], [10], [16], [25]],
  unit: 'A',
};
export const LV_IZ_CS = [0.14, 0.25, 0.34, 0.5, 0.75, 1, 1.5, 2.5];

export const LV = { rho: 0, maxDropPct: 1, loadWarnPct: 2, nearMm: 3, nearLenMm: 4 } as const;

/** Tavledesign: effekttab pr. komponent (vejledende – tjek databladet). */
const BOARD_LOSS: NumTable = {
  id: 'tavle-effekttab',
  title: 'Tavle: effekttab pr. komponent',
  source: 'Egne vejledende værdier ud fra typiske datablade. Brug producentens effekttab (W pr. pol ved mærkestrøm), hvor det kendes.',
  description: 'Tab pr. pol ved mærkestrøm skaleres med (I/In)². Faste tab gælder pr. komponent.',
  rowLabel: 'Komponent',
  rows: [
    'Automatsikring (MCB), W pr. pol ved In',
    'Kombiafbryder (RCBO), W pr. pol ved In',
    'Fejlstrømsafbryder (RCD), W pr. pol ved In',
    'Hovedafbryder, W pr. pol ved In',
    'Smarthome-modul (fast, W)',
    'Overspændingsbeskyttelse (fast, W)',
    'Stikkontakt til DIN-skinne (fast, W)',
    'Andet (fast, W)',
    'Strømforsyning: tomgangstab (W)',
  ],
  cols: ['W'],
  values: [[2.5], [3], [2], [2], [1.5], [0.3], [0.5], [1], [1]],
  unit: 'W',
};

/** Tavledesign: varmeafgivelse (forenklet metode: ΔT = P / (k · A_eff)). */
const BOARD_HEAT: NumTable = {
  id: 'tavle-varme',
  title: 'Tavle: varmeafgivelse',
  source: 'Forenklet beregning efter samme princip som IEC TR 60890 (k · effektiv overflade). Vejledende – tavleproducentens data går forud.',
  description: 'Overfladefaktorerne siger, hvor meget hver flade tæller ved påvægsmontage. Ved indbygning tæller kun fronten.',
  rowLabel: 'Parameter',
  rows: [
    'Varmeovergang, plastkapsling (W/m²·K)',
    'Varmeovergang, metalkapsling (W/m²·K)',
    'Belastningsgrad, når Ib ikke kendes (0–1)',
    'Grænse for temperatur inde i tavlen (°C)',
    'Overfladefaktor: front',
    'Overfladefaktor: sider',
    'Overfladefaktor: top',
    'Overfladefaktor: bund',
    'Resistivitet Cu i tavlen (Ω·mm²/m), ca. 40 °C',
  ],
  cols: ['Værdi'],
  values: [[3.5], [5.5], [0.6], [40], [0.9], [0.9], [1.4], [0.5], [0.0195]],
};

/** Komponenters mål pr. serie (3D-visning). Vejledende – tjek producentens mål. */
const ASSEMBLY_DIMS: NumTable = {
  id: 'komponent-maal',
  title: 'Komponenter: mål pr. serie (3D)',
  source: 'Egne vejledende mål til 3D-visningen. Tjek producentens målskitser.',
  description:
    'Bruges kun til at tegne indsatser, rammer og underlag i 3D og i forsidevisningen. Modulerne ligger som standard under hinanden (dansk standard): en 1½-modul stikkontakt er en bredde × 1½ modul, en 1-modul afbryder en bredde × 1 modul.',
  rowLabel: 'Mål (mm)',
  rows: ['Ét modul (mål på langs af modulerne)', 'Indsatsens bredde (på tværs af modulerne)', 'Rammekant', 'Rammetykkelse', 'Indsatsens fremspring', 'Påvægsunderlag, dybde', 'Panelunderlag, dybde'],
  cols: ['FUGA', 'Opus 66', 'ELKO', 'Exxact', 'Generisk'],
  values: [
    [33.3, 44, 36.7, 36.7, 33.3],
    [50, 66, 55, 55, 50],
    [16, 12, 14, 15, 15],
    [9, 10, 9, 9, 9],
    [4, 4, 4, 4, 4],
    [40, 40, 40, 40, 40],
    [25, 25, 25, 25, 25],
  ],
  unit: 'mm',
};
export const AD = { module: 0, insertH: 1, border: 2, frameT: 3, insertT: 4, surfaceD: 5, panelD: 6 } as const;
export const AD_COLS = ['fuga', 'opus', 'elko', 'exxact', 'generisk'] as const;

export const BL = { mcb: 0, rcbo: 1, rcd: 2, main: 3, smart: 4, surge: 5, socket: 6, other: 7, psuIdle: 8 } as const;
export const BH = { kPlast: 0, kMetal: 1, rdf: 2, limitC: 3, fFront: 4, fSide: 5, fTop: 6, fBottom: 7, rho: 8 } as const;

/** Tag og udhæng (v0.12). */
const ROOF_PARAMS: NumTable = {
  id: 'tag',
  title: 'Tag og udhæng',
  source:
    'Egne vejledende værdier. DS/HD 60364-5-51, 512.2 (ydre påvirkninger, fx vand) og DS/HD 60364-5-52, 526.3 (forbindelser skal kunne efterses) giver kravene, men ikke disse tal. Tjek producentens vejledning.',
  description: 'Bruges til tjek af spots og lamper i og under udhænget og dåser på spær i loftrummet.',
  rowLabel: 'Parameter',
  rows: [
    'Udhæng og facade: anbefalet mindste vandtæthed (X i IPX)',
    'Spot i udhæng: indbygningsdybde, når den ikke er angivet (mm)',
    'Lampe på facaden: højde over montagepunktet (mm)',
    'Lampe på facaden: mindste afstand op til udhænget (mm)',
    'Dåse på skråspær: mindste fri højde i loftrummet (mm)',
  ],
  cols: ['Værdi'],
  values: [[4], [80], [150], [50], [500]],
};
export const RT = { ipWater: 0, recessMm: 1, lampTopMm: 2, lampGapMm: 3, headroomMm: 4 } as const;

/** Typisk effekt i forhold til maks. effekt (samtidighed i gruppen, v0.13). */
const TYPICAL_POWER: NumTable = {
  id: 'typisk-effekt',
  title: 'Typisk effekt i forhold til maks. effekt',
  source:
    'Egne vejledende værdier. DS/HD 60364-1, 311.1 tillader, at der tages hensyn til samtidighed, når den største belastning bestemmes, men giver ingen tal. Brug databladets energiforbrug pr. program eller egne målinger, hvor du kan.',
  description:
    'Gruppens belastning Ib regnes af apparaternes typiske effekt: maks. effekt × procenten her – medmindre der er skrevet en typisk effekt på symbolet. Apparater med varmelegeme (vask, tørring, opvask, madlavning) bruger kun fuld effekt en del af tiden. Maks. effekt vises også, så du kan se, hvad der sker, hvis alt kører fuldt på én gang.',
  rowLabel: 'Apparat',
  rows: ['Vaskemaskine', 'Tørretumbler', 'Opvaskemaskine', 'Ovn', 'Kogeplade', 'Komfurudtag', 'Øvrige (lamper, varme, motorer m.m.)'],
  cols: ['% af maks.'],
  values: [[45], [60], [45], [50], [50], [50], [100]],
  unit: '%',
};
/** Række i 'typisk-effekt' pr. symbol; øvrige bruger TYPICAL_OTHER. */
export const TYPICAL_ROW: Record<string, number> = { vaskemaskine: 0, toerretumbler: 1, opvask: 2, ovn: 3, kogeplade: 4, komfur: 5 };
export const TYPICAL_OTHER = 6;

/** Føringsveje: kabelkanal, installationsrør og kabelbakke (v0.14). */
const ROUTE_PARAMS: NumTable = {
  id: 'foeringsveje',
  title: 'Føringsveje: kanal, rør og bakke',
  source:
    'Egne vejledende værdier – brug producentens anvisning. DS/HD 60364-5-52, 522.8 kræver, at kablerne ikke beskadiges, når de trækkes og fastgøres, men giver ikke disse tal.',
  description:
    'Bruges til materialelisten (antal længder, skruer, rørclips og ophæng) og til tjek af, om kablerne kan være i kanalen/røret. Kabelclips m.m. bruger største afstand fra "Parametre for regeltjek", når afstanden ikke er angivet på kablet.',
  rowLabel: 'Parameter',
  rows: [
    'Kabelkanal: længde pr. stk. (m)',
    'Kabelkanal: afstand mellem skruer (mm)',
    'Kabelkanal: største fyldning (%)',
    'Installationsrør: afstand mellem rørclips ved synlig føring (mm)',
    'Installationsrør: kablets Ø højst i % af rørets indvendige Ø',
    'Kabelbakke: længde pr. stk. (m)',
    'Kabelbakke: afstand mellem ophæng (mm)',
    'Kabler regnes i samme kanal/bakke inden for (mm)',
  ],
  cols: ['Værdi'],
  values: [[2], [500], [40], [600], [75], [3], [1500], [50]],
};

/** Inventar og el (v0.15). */
const FURNITURE_PARAMS: NumTable = {
  id: 'inventar',
  title: 'Inventar og el',
  source: 'Egne vejledende værdier – brug hvidevarernes installationsvejledning og egen praksis.',
  description: 'Bruges til højden på stikkontakter over bordpladen, forslag til el ved inventaret og tjek af stik nær kogeplade og vask.',
  rowLabel: 'Parameter',
  rows: [
    'Stikkontakt over bordplade: højde over bordpladen (mm)',
    'Forslag: én dobbelt stikkontakt pr. (mm) fri bordplade',
    'Stik ikke over kogeplade/vask – afstand til siden (mm)',
    'Stik over bordplade: mindste afstand op til overskab (mm)',
  ],
  cols: ['Værdi'],
  values: [[200], [1200], [100], [100]],
};
export const RI = { overWorktop: 0, socketEvery: 1, keepAway: 2, belowWallCab: 3 } as const;

/** Måleskema (v0.29): grænser til kontrol af de målte værdier ved slutkontrol. */
const VERIFY_PARAMS: NumTable = {
  id: 'maaleskema',
  title: 'Måleskema: grænseværdier',
  source:
    'DS/HD 60364-6, tabel 6.1 (isolation), 6.4.3.7 og anneks D (fejlsløjfe) samt anneks A (ledermodstand ved 30 °C); DS/HD 60364-4-41, 411.5.3 (RA × IΔn ≤ UL) og 415.1. Udløsetiderne er de sædvanlige for almindelige RCD\'er (produktstandarden).',
  checked: `${DS183}, DS/HD 60364-6, tabel 6.1, anneks A og D`,
  description:
    'Bruges til at markere målingerne i måleskemaet OK, advarsel eller fejl. Udløsetiden ved 1 × IΔn sammenlignes også med tiden for gruppeafbrydelse i parametrene (TN 0,4 s, TT 0,2 s) – den mindste gælder. Krævet Ik er Ia for værnet; margenen for varme ledere giver kun en advarsel.',
  rowLabel: 'Parameter',
  rows: [
    'Isolationsmodstand, mindst (230/400 V-kredse, prøvespænding 500 V) (MΩ)',
    'RCD: udløsetid ved 1 × IΔn, højst (ms)',
    'RCD: udløsetid ved 5 × IΔn, højst (ms)',
    'Største berøringsspænding UL til RA × IΔn (V)',
    'Margen på målt Ik for varme ledere (gange Ia)',
    'Ledermodstand kobber ved 30 °C (Ω·mm²/m)',
    'Ledermodstand aluminium ved 30 °C (Ω·mm²/m)',
    'Gennemgang: advarsel, når målt er over beregnet gange',
    'Gennemgang: tillæg for måleledninger og klemmer (Ω)',
  ],
  cols: ['Værdi'],
  values: [[1], [300], [40], [50], [1.5], [0.01886], [0.0294], [2], [0.1]],
};
export const MS = { insMin: 0, rcdT1: 1, rcdT5: 2, ul: 3, ikMargin: 4, rhoCu30: 5, rhoAl30: 6, rpeFactor: 7, rpeOffset: 8 } as const;

/** Kabelvalg (v0.30): driftstid, elpris og periode til tabet i kablerne. */
const CABLE_CHOICE: NumTable = {
  id: 'kabelvalg',
  title: 'Kabelvalg: driftstid og elpris',
  source: 'Egne vejledende værdier – ret dem til dit eget forbrug og din elpris.',
  description:
    'Bruges på Tavle → Kabelvalg til at regne tabet i kablerne om til kWh og kroner. Driftstimerne er antal timer om året, gruppen bruger sin typiske effekt; de kan rettes pr. gruppe, eller du kan taste gruppens forbrug i kWh. Elprisen er inkl. afgifter og moms – derfor regnes kabelpriserne også med moms.',
  rowLabel: 'Parameter',
  rows: [
    'Driftstimer pr. år: belysning (h)',
    'Driftstimer pr. år: stikkontakter (h)',
    'Driftstimer pr. år: fast tilslutning (h)',
    'Driftstimer pr. år: motor (h)',
    'Driftstimer pr. år: varme (h)',
    'Driftstimer pr. år: andet (h)',
    'Elpris inkl. afgifter og moms (kr./kWh)',
    'Regnes over (år)',
    'Moms på kabelpriserne (%)',
  ],
  cols: ['Værdi'],
  values: [[1500], [800], [600], [1000], [2000], [500], [2.5], [30], [25]],
};
export const CC = { hoursFirst: 0, price: 6, years: 7, vat: 8 } as const;

/** Tavlens forbindelser (v0.32): SPD, bimålere og omskiftere. */
const BOARD_CHECK: NumTable = {
  id: 'tavle-tjek',
  title: 'Tavle: SPD, målere og omskiftere',
  source: `DS/HD 60364-5-534, 534.4.8 (ledningslængde) og 534.4.10 (tværsnit) i ${DS183}. Effekttab er egne vejledende værdier. Producentens datablad går forud.`,
  checked: 'Tallene for SPD er sammenholdt med DS-håndbog 183:2019 (nov. 2026).',
  description:
    'Bruges i regeltjekket af tavlen (område "Tavle og klemmer") og i varmeberegningen. Ledningslængden er summen af lederen fra fasen/nullen til SPD\'en og lederen fra SPD\'en til jordskinnen, målt i tavledesigneren.',
  rowLabel: 'Parameter',
  rows: [
    'SPD: højst samlet længde af tilslutningslederne (m)',
    'SPD type 1: mindste tværsnit til jord (mm² Cu)',
    'SPD type 2: mindste tværsnit til jord (mm² Cu)',
    'SPD type 1: mindste tværsnit til faser og nul (mm² Cu)',
    'SPD type 2: mindste tværsnit til faser og nul (mm² Cu)',
    'Elmåler: effekttab (fast, W)',
    'Omskifter: effekttab pr. pol ved In (W)',
  ],
  cols: ['Værdi'],
  values: [[0.5], [16], [6], [6], [2.5], [1], [1.5]],
};
export const TT = { spdLeadM: 0, spdPe1: 1, spdPe2: 2, spdLine1: 3, spdLine2: 4, meterW: 5, switchPoleW: 6 } as const;
/** Rækken med driftstimer for en kredsart. */
export const CC_KIND_ROW: Record<string, number> = { belysning: 0, stikkontakter: 1, 'fast tilslutning': 2, motor: 3, varme: 4, andet: 5 };

export const DEFAULT_TABLES: NumTable[] = [...IZ_TABLES, TEMP_AIR, TEMP_GROUND, GROUPING, PARAMS, RULE_PARAMS, I2, MCB_IA, GG_IA, LV_PARAMS, LV_IZ, BOARD_LOSS, BOARD_HEAT, ASSEMBLY_DIMS, ROOF_PARAMS, TYPICAL_POWER, ROUTE_PARAMS, FURNITURE_PARAMS, VERIFY_PARAMS, CABLE_CHOICE, BOARD_CHECK];

export const PARAM = {
  rhoCuVd: 0,
  rhoAlVd: 1,
  rhoCuFault: 2,
  rhoAlFault: 3,
  reactance: 4,
  vdLighting: 5,
  vdOther: 6,
  tTnFinal: 7,
  tTnOther: 8,
  tTtFinal: 9,
  tTtOther: 10,
} as const;

export const RP = {
  m2PerSocket: 0,
  maxSocketsPerRoom: 1,
  kitchenSockets: 2,
  kitchenGroups: 3,
  doubleSocketCount: 4,
  m2PerGroup: 5,
  minGroups: 6,
  boardMaxHeight: 7,
  boardLockedBelow: 8,
  groundMinDepth: 9,
  groundUnprotectedDepth: 10,
  bathZoneHeight: 11,
  bathZone2: 12,
  bathShowerRadius: 13,
  fixMaxHorizontal: 14,
  fixMaxVertical: 15,
  minCrossSection: 16,
  wallAngleTolerance: 17,
} as const;

// --- Lokale rettelser og verifikation --------------------------------------------

export interface TableState {
  /** Rettede værdier pr. tabel (hele tabellen gemmes). */
  values: Record<string, number[][]>;
  /** Dato for verifikation pr. tabel. */
  verified: Record<string, string>;
  /** Hvornår hver tabel sidst blev rettet, nulstillet eller (af)verificeret – bruges ved fletning (v0.22). */
  changed?: Record<string, string>;
}

/** Læs tabelfilen (også det gamle format fra browserlageret). */
export function parseTableState(text: string | null): TableState {
  try {
    if (text) {
      const d = JSON.parse(text);
      return { values: d.values ?? {}, verified: d.verified ?? {}, changed: d.changed ?? {} };
    }
  } catch {
    /* ødelagt – start forfra */
  }
  return { values: {}, verified: {}, changed: {} };
}

export const serializeTableState = (s: TableState) =>
  JSON.stringify({ format: 'stromlinje-tabeller', version: 1, values: s.values, verified: s.verified, changed: s.changed ?? {} });

const load = (): TableState => parseTableState(readDataSync('tabelvaerdier'));
const save = (s: TableState) => void writeData('tabelvaerdier', serializeTableState(s));

interface TablesStore extends TableState {
  setValue: (tableId: string, r: number, c: number, v: number) => void;
  setVerified: (tableId: string, on: boolean) => void;
  reset: (tableId: string) => void;
  /** Erstat alt (indlæsning, gendannelse, ny datamappe). */
  replace: (s: TableState) => void;
}

const stamp = (s: TableState, id: string) => ({ ...s.changed, [id]: new Date().toISOString() });

export const useTables = create<TablesStore>((set, get) => ({
  ...(typeof window !== 'undefined' ? load() : { values: {}, verified: {}, changed: {} }),
  setValue: (tableId, r, c, v) => {
    const base = getTable(tableId, get());
    const values = base.values.map((row) => [...row]);
    values[r][c] = v;
    const next = { values: { ...get().values, [tableId]: values }, verified: get().verified, changed: stamp(get(), tableId) };
    save(next);
    set(next);
  },
  setVerified: (tableId, on) => {
    const verified = { ...get().verified };
    if (on) verified[tableId] = new Date().toISOString();
    else delete verified[tableId];
    const next = { values: get().values, verified, changed: stamp(get(), tableId) };
    save(next);
    set(next);
  },
  reset: (tableId) => {
    const values = { ...get().values };
    delete values[tableId];
    const next = { values, verified: get().verified, changed: stamp(get(), tableId) };
    save(next);
    set(next);
  },
  replace: (s) => {
    const next = { values: s.values, verified: s.verified, changed: s.changed ?? {} };
    save(next);
    set(next);
  },
}));

export function getTable(id: string, state: TableState = useTables.getState()): NumTable {
  const def = DEFAULT_TABLES.find((t) => t.id === id);
  if (!def) throw new Error('Ukendt tabel: ' + id);
  const ov = state.values[id];
  const sameShape = !!ov && ov.length === def.values.length && ov.every((r, i) => r.length === def.values[i].length);
  return ov && sameShape ? { ...def, values: ov } : def;
}

export function isModified(id: string, state: TableState = useTables.getState()): boolean {
  return !!state.values[id];
}

export function unverifiedTables(state: TableState = useTables.getState()): NumTable[] {
  return DEFAULT_TABLES.filter((t) => !state.verified[t.id]);
}

/** Et øjebliksbillede af alle tabeller, som beregningerne bruger. */
export interface Tables {
  get: (id: string) => NumTable;
  param: (i: number) => number;
  rule: (i: number) => number;
}

export function tablesFrom(state: TableState): Tables {
  const cache = new Map<string, NumTable>();
  const get = (id: string) => {
    let t = cache.get(id);
    if (!t) {
      t = getTable(id, state);
      cache.set(id, t);
    }
    return t;
  };
  return { get, param: (i) => get('parametre').values[i][0], rule: (i) => get('regel-parametre').values[i][0] };
}

export const defaultTables = (): Tables => tablesFrom({ values: {}, verified: {} });

/** Tabellerne, som de står nu: samme objekt, indtil en værdi ændres – så afledte data kan gemmes (v0.27). */
let lastTables: { values: TableState['values']; verified: TableState['verified']; T: Tables } | null = null;
export function currentTables(): Tables {
  const { values, verified } = useTables.getState();
  if (!lastTables || lastTables.values !== values || lastTables.verified !== verified) lastTables = { values, verified, T: tablesFrom({ values, verified }) };
  return lastTables.T;
}

/** Hook: de aktuelle tabeller (et nyt objekt, når en værdi eller "verificeret" ændres). */
export function useCurrentTables(): Tables {
  useTables((s) => s.values);
  useTables((s) => s.verified);
  return currentTables();
}
