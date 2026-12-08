/**
 * Dimensionering pr. gruppe: belastning, strømværdi, spændingsfald og udkobling.
 * Rene funktioner – bruges af tavlesiden, egenskabspanelet og tests.
 */
import { cableLength } from '../model/cable';
import { dcInputW } from './dc';
import { cableSpecLabel } from '../model/catalog';
import type { Cable, CircuitKind, Device, Group, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { inGroup, sheetUnits } from '../assembly/units';
import { CS_VALUES, IZ_METHODS, PARAM, TYPICAL_OTHER, TYPICAL_ROW, type Tables } from './tables';

export type CheckLevel = 'ok' | 'advarsel' | 'fejl' | 'info';

export interface Check {
  id: string;
  level: CheckLevel;
  title: string;
  detail: string;
  /** Henvisning til regel/afsnit. */
  ref?: string;
}

export interface IzResult {
  cableId: string;
  sheetId: string;
  label: string;
  insulation: 'PVC' | 'XLPE';
  loaded: 2 | 3;
  method: string;
  iz0: number | null;
  kTemp: number;
  kGroup: number;
  kInsulation: number;
  iz: number | null;
  notes: string[];
}

export interface PathResult {
  /** Længde fra tavle til fjerneste symbol (m, uden spild). */
  lengthM: number;
  /** Σ L/S for fase-lederen (m/mm²). */
  lOverS: number;
  /** Σ L/S for beskyttelseslederen (m/mm²). */
  lOverSPe: number;
  conductor: 'Cu' | 'Al';
  connected: boolean;
  farthestDeviceId?: string;
  sheetId?: string;
  /** Kablerne på vejen fra tavlen til det fjerneste symbol (tavlen først). */
  cableIds?: string[];
}

export interface GroupCalc {
  groupId: string;
  kind: CircuitKind;
  kindDerived: boolean;
  devices: number;
  /** Summen af maks. effekt (W). */
  powerW: number;
  /** Summen af typisk effekt (W) – Ib regnes af den. */
  typicalW: number;
  devicesWithPower: number;
  /** Belastningsstrøm pr. fase (typisk effekt, eller angivet). */
  ib: number | null;
  /** Strøm pr. fase, hvis alle apparater kører med maks. effekt på én gang. */
  ibMax: number | null;
  ibSource: 'angivet' | 'effekt' | 'ukendt';
  inA: number;
  rcd: string | null;
  cables: IzResult[];
  weakest: IzResult | null;
  path: PathResult | null;
  vdropPct: number | null;
  vdropLimitPct: number;
  zsOhm: number | null;
  ikMinA: number | null;
  iaA: number | null;
  checks: Check[];
  status: CheckLevel;
}

const CEILING_SYMBOLS = new Set(['lampe', 'spot', 'armatur-led', 'noedlys', 'lampe-vaeg', 'lampe-ude']);
const SWITCH_PREFIX = 'afb-';
export const BOARD_SYMBOLS = new Set(['tavle', 'tavle-under']);

export function insulationOf(c: Cable): 'PVC' | 'XLPE' {
  if (c.spec.insulation) return c.spec.insulation;
  const t = c.spec.type.toUpperCase();
  if (t.includes('N1XV') || t.includes('NOIKLX') || t.includes('PFXP') || t.includes('XLPE') || t.includes('PEX')) return 'XLPE';
  return 'PVC';
}

export function loadedConductors(g: Group | undefined): 2 | 3 {
  return g && (g.phase === '3-faset' || g.protection.poles >= 3) ? 3 : 2;
}

function interpolate(rows: number[], values: number[], x: number): number {
  if (x <= rows[0]) return values[0];
  for (let i = 1; i < rows.length; i++) {
    if (x <= rows[i]) {
      const t = (x - rows[i - 1]) / (rows[i] - rows[i - 1]);
      return values[i - 1] + (values[i] - values[i - 1]) * t;
    }
  }
  return values[values.length - 1];
}

export function cableIz(c: Cable, sheetId: string, g: Group | undefined, T: Tables): IzResult {
  const insulation = insulationOf(c);
  const loaded = loadedConductors(g);
  const notes: string[] = [];
  let method: string = c.installMethod;
  if (method === 'F' || method === 'G') {
    method = 'E';
    notes.push('Metode F/G (enlederkabler) regnes som E.');
  }
  if (c.inThermalInsulation && !method.startsWith('A')) {
    // DS/HD 60364-5-52, tabel A.52.3 nr. 1–3: kabler i termisk isoleret væg regnes efter metode A1/A2.
    method = c.routing === 'i installationsrør' && c.spec.cores > 1 ? 'A2' : 'A1';
    notes.push(`Ført i varmeisolering: regnet som metode ${method} (tabel A.52.3).`);
  }
  const table = T.get(`iz-${insulation.toLowerCase()}-${loaded}-${c.spec.conductor === 'Al' ? 'al' : 'cu'}`);
  const col = IZ_METHODS.indexOf(method as any);
  const row = CS_VALUES.indexOf(c.spec.crossSectionMm2);
  let iz0: number | null = col >= 0 && row >= 0 ? table.values[row][col] : null;
  if (row < 0) notes.push(`Tværsnit ${c.spec.crossSectionMm2.toLocaleString('da-DK')} mm² findes ikke i tabellen.`);
  if (iz0 !== null && Number.isNaN(iz0)) {
    iz0 = null;
    notes.push(`Tabellen har ingen værdi for ${c.spec.crossSectionMm2.toLocaleString('da-DK')} mm² ${c.spec.conductor} ved metode ${method}.`);
  }
  const ground = method === 'D1' || method === 'D2';
  const tempTable = T.get(ground ? 'k-temp-jord' : 'k-temp-luft');
  const ambient = c.ambientTempC ?? (ground ? 20 : 30);
  const tcol = insulation === 'PVC' ? 0 : 1;
  const tRows = tempTable.rows.map(Number).filter((_, i) => !Number.isNaN(tempTable.values[i][tcol]));
  const tVals = tempTable.values.map((r) => r[tcol]).filter((v) => !Number.isNaN(v));
  const kTemp = interpolate(tRows, tVals, ambient);
  if (ambient > tRows[tRows.length - 1]) notes.push(`Omgivelsestemperaturen ${ambient} °C ligger uden for tabellen.`);
  const grp = T.get('k-samlet');
  const n = Math.max(1, c.groupedCircuits ?? 1);
  const kGroup = interpolate(
    grp.rows.map(Number),
    grp.values.map((r) => r[0]),
    n,
  );
  const kInsulation = 1;
  const iz = iz0 === null ? null : Math.round(iz0 * kTemp * kGroup * 10) / 10;
  return {
    cableId: c.id,
    sheetId,
    label: c.label || cableSpecLabel(c.spec),
    insulation,
    loaded,
    method,
    iz0,
    kTemp: Math.round(kTemp * 1000) / 1000,
    kGroup: Math.round(kGroup * 1000) / 1000,
    kInsulation,
    iz,
    notes,
  };
}

export function deriveCircuitKind(devices: Device[]): CircuitKind {
  if (devices.length === 0) return 'andet';
  if (devices.some((d) => (d.symbolId.startsWith('stik') && d.symbolId !== 'stik-cee') || d.symbolId === 'shaver')) return 'stikkontakter';
  if (devices.every((d) => CEILING_SYMBOLS.has(d.symbolId) || d.symbolId.startsWith(SWITCH_PREFIX) || d.symbolId === 'daase'))
    return 'belysning';
  if (devices.some((d) => d.symbolId === 'motor' || d.symbolId === 'ventilator')) return 'motor';
  if (devices.some((d) => ['varmepanel', 'gulvvarme', 'termostat', 'vandvarmer', 'varmepumpe'].includes(d.symbolId))) return 'varme';
  return 'fast tilslutning';
}

const isPower = (c: Cable) => c.spec.kind === 'stærkstrøm';

function peCrossSection(c: Cable): number {
  const s = c.spec.crossSectionMm2;
  if (!c.spec.hasEarth) return s;
  if (s <= 16) return s;
  if (s <= 35) return 16;
  return s / 2;
}

/**
 * Korteste vej (efter længde) fra en tavle til hvert af gruppens symboler gennem gruppens kabler.
 * Returnerer den længste af disse veje (dvs. vejen til det fjerneste symbol).
 */
/** Gruppens kabler på ét ark som graf over symbolerne, med korteste vej (efter længde) fra tavlen til hvert symbol. */
export interface SheetTree {
  sheet: Sheet;
  /** Gruppens stærkstrømskabler på arket. */
  cables: Cable[];
  /** Kablets længde i m (vandret + lodret, uden spild). */
  lengthM: Map<string, number>;
  boards: string[];
  dist: Map<string, { len: number; ls: number; lsPe: number; al: boolean }>;
  /** Forrige symbol og kablet derfra på den korteste vej fra tavlen. */
  prev: Map<string, { node: string; cableId: string }>;
}

export function groupSheetTree(project: Project, sheet: Sheet, groupId: string): SheetTree | null {
  const cables = sheet.cables.filter((c) => c.groupId === groupId && isPower(c));
  if (cables.length === 0) return null;
  const lengthM = new Map<string, number>();
  for (const c of cables) {
    const l = cableLength(c, project.settings, sheet);
    lengthM.set(c.id, (l.planMm + l.verticalMm) / 1000);
  }
  const boards = sheet.devices.filter((d) => BOARD_SYMBOLS.has(d.symbolId)).map((d) => d.id);
  const dist: SheetTree['dist'] = new Map();
  const prev: SheetTree['prev'] = new Map();
  if (boards.length) {
    // Dijkstra over symboler
    type E = { to: string; cableId: string; len: number; ls: number; lsPe: number; al: boolean };
    const adj = new Map<string, E[]>();
    for (const c of cables) {
      if (!c.fromDeviceId || !c.toDeviceId) continue;
      const m = lengthM.get(c.id)!;
      const e = { cableId: c.id, len: m, ls: m / c.spec.crossSectionMm2, lsPe: m / peCrossSection(c), al: c.spec.conductor === 'Al' };
      (adj.get(c.fromDeviceId) ?? adj.set(c.fromDeviceId, []).get(c.fromDeviceId)!).push({ to: c.toDeviceId, ...e });
      (adj.get(c.toDeviceId) ?? adj.set(c.toDeviceId, []).get(c.toDeviceId)!).push({ to: c.fromDeviceId, ...e });
    }
    const queue: string[] = [];
    for (const b of boards) {
      dist.set(b, { len: 0, ls: 0, lsPe: 0, al: false });
      queue.push(b);
    }
    // Lille graf: simpel Dijkstra med lineær søgning.
    const done = new Set<string>();
    while (queue.length) {
      queue.sort((a, b) => dist.get(a)!.len - dist.get(b)!.len);
      const u = queue.shift()!;
      if (done.has(u)) continue;
      done.add(u);
      const du = dist.get(u)!;
      for (const e of adj.get(u) ?? []) {
        const nd = { len: du.len + e.len, ls: du.ls + e.ls, lsPe: du.lsPe + e.lsPe, al: du.al || e.al };
        const cur = dist.get(e.to);
        if (!cur || nd.len < cur.len) {
          dist.set(e.to, nd);
          prev.set(e.to, { node: u, cableId: e.cableId });
          queue.push(e.to);
        }
      }
    }
  }
  return { sheet, cables, lengthM, boards, dist, prev };
}

/** Kablerne på vejen fra tavlen til symbolet (tavlen først). */
export function pathCables(tree: SheetTree, deviceId: string): string[] {
  const out: string[] = [];
  let n = deviceId;
  for (let guard = 0; guard < 10000; guard++) {
    const p = tree.prev.get(n);
    if (!p) break;
    out.unshift(p.cableId);
    n = p.node;
  }
  return out;
}

/**
 * Korteste vej (efter længde) fra en tavle til hvert af gruppens symboler gennem gruppens kabler.
 * Returnerer den længste af disse veje (dvs. vejen til det fjerneste symbol).
 */
export function worstPath(project: Project, groupId: string): PathResult | null {
  let best: PathResult | null = null;
  let anyCable = false;
  const fallback = { len: 0, ls: 0, lsPe: 0, conductor: 'Cu' as 'Cu' | 'Al' };
  for (const sheet of project.sheets) {
    const tree = groupSheetTree(project, sheet, groupId);
    if (!tree) continue;
    anyCable = true;
    for (const c of tree.cables) {
      const m = tree.lengthM.get(c.id)!;
      fallback.len += m;
      fallback.ls += m / c.spec.crossSectionMm2;
      fallback.lsPe += m / peCrossSection(c);
      if (c.spec.conductor === 'Al') fallback.conductor = 'Al';
    }
    if (tree.boards.length === 0) continue;
    // Symboler i gruppen – også dem, hvor kun en indsats hører til gruppen (v0.26)
    for (const d of sheet.devices) {
      if (!inGroup(d, groupId)) continue;
      const r = tree.dist.get(d.id);
      if (!r || tree.boards.includes(d.id)) continue;
      if (!best || !best.connected || r.len > best.lengthM) {
        best = {
          lengthM: r.len,
          lOverS: r.ls,
          lOverSPe: r.lsPe,
          conductor: r.al ? 'Al' : 'Cu',
          connected: true,
          farthestDeviceId: d.id,
          sheetId: sheet.id,
          cableIds: pathCables(tree, d.id),
        };
      }
    }
  }
  if (best) return best;
  if (!anyCable) return null;
  return { lengthM: fallback.len, lOverS: fallback.ls, lOverSPe: fallback.lsPe, conductor: fallback.conductor, connected: false };
}

/** Spændingsfald i % ved strømmen i (A) for en vej – den formel, gruppeskemaet bruger (DS/HD 60364-5-52, anneks G). */
export function vdropPctFor(path: Pick<PathResult, 'lOverS' | 'lengthM' | 'conductor'>, g: Group, i: number, U0: number, T: Tables): number {
  const rho = path.conductor === 'Al' ? T.param(PARAM.rhoAlVd) : T.param(PARAM.rhoCuVd);
  const lambda = T.param(PARAM.reactance) / 1000;
  const cosPhi = g.cosPhi ?? 1;
  const b = g.phase === '3-faset' ? 1 : 2;
  const sin = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
  const u = b * (rho * path.lOverS * cosPhi + lambda * path.lengthM * sin) * i;
  return Math.round((u / U0) * 1000) / 10;
}

export function iaFor(g: Group, T: Tables, tDisconnect: number): number | null {
  const p = g.protection;
  if (p.type === 'MCB' || p.type === 'RCBO') {
    const t = T.get('ia-mcb');
    const i = t.rows.indexOf(p.curve.toUpperCase());
    return i >= 0 ? t.values[i][0] * p.ratingA : null;
  }
  if (p.type === 'smeltesikring') {
    const t = T.get('ia-gg');
    const i = t.rows.indexOf(String(p.ratingA));
    if (i < 0) return null;
    const v = t.values[i][tDisconnect <= 0.4 ? 0 : 1];
    return Number.isNaN(v) ? null : v;
  }
  return null;
}

/** Apparatets typiske effekt (W): angivet på symbolet, ellers maks. × procent fra tabellen 'typisk-effekt'. */
/** I2 = faktor × In: den strøm, der sikkert får sikringen til at bryde (tabel 'i2'). */
export function i2Factor(g: Group, T: Tables): number {
  const i2t = T.get('i2');
  const inA = g.protection.ratingA;
  return g.protection.type === 'smeltesikring' ? (inA <= 4 ? i2t.values[1][0] : inA < 16 ? i2t.values[2][0] : i2t.values[3][0]) : i2t.values[0][0];
}

/** Kablet er beskyttet mod overbelastning af gruppens sikring: In ≤ Iz og I2 ≤ 1,45 × Iz. */
export function overloadOk(iz: number, g: Group, T: Tables): boolean {
  const inA = g.protection.ratingA;
  return inA <= iz + 1e-9 && i2Factor(g, T) * inA <= 1.45 * iz + 1e-9;
}

export function typicalPowerW(d: Device, T: Tables): number {
  if (d.props.typicalPowerW !== undefined) return d.props.typicalPowerW;
  const max = d.props.powerW ?? 0;
  if (!max) return 0;
  const pct = T.get('typisk-effekt').values[TYPICAL_ROW[d.symbolId] ?? TYPICAL_OTHER][0];
  return (max * (Number.isFinite(pct) ? pct : 100)) / 100;
}

/** Den procent af maks. effekt, tabellen giver for symbolet. */
export function typicalPct(symbolId: string, T: Tables): number {
  return T.get('typisk-effekt').values[TYPICAL_ROW[symbolId] ?? TYPICAL_OTHER][0];
}

/** Strøm pr. fase for en effekt (W) på gruppen. */
export function phaseCurrent(powerW: number, g: Group, U0: number): number {
  const cosPhi = g.cosPhi ?? 1;
  const n = g.phase === '3-faset' ? 3 : g.phase === '2-faset' ? 2 : 1;
  return powerW / (n * U0 * cosPhi);
}

const fmt = (n: number, d = 1): string => n.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });

export function calcGroup(project: Project, g: Group, T: Tables): GroupCalc {
  const s = project.settings;
  const U0 = s.supply.voltageV || 230;
  const checks: Check[] = [];
  const devices: Device[] = [];
  const cables: IzResult[] = [];
  for (const sheet of project.sheets) {
    // Indsatser med funktion tæller med som egne "symboler" (fx en stikkontakt i en afbryder-komponent, v0.26)
    for (const d of sheetUnits(sheet)) if (d.groupId === g.id && !BOARD_SYMBOLS.has(d.symbolId)) devices.push(d);
    for (const c of sheet.cables) if (c.groupId === g.id && isPower(c)) cables.push(cableIz(c, sheet.id, g, T));
  }
  const derivedKind = deriveCircuitKind(devices);
  const kind = g.circuitKind ?? derivedKind;
  // Lavvolt-forsyninger i tavlen, der fødes fra gruppen, regnes med deres største optagne effekt.
  const psuW = (project.dcSupplies ?? []).filter((x) => x.groupId === g.id).reduce((sum, x) => sum + dcInputW(x), 0);
  // Maks. effekt (alt kører fuldt) og typisk effekt (samtidighed i gruppen).
  const powerW = devices.reduce((sum, d) => sum + (d.props.powerW ?? d.props.typicalPowerW ?? 0), 0) + psuW;
  const typicalW = devices.reduce((sum, d) => sum + typicalPowerW(d, T), 0) + psuW;
  const devicesWithPower = devices.filter((d) => d.props.powerW || d.props.typicalPowerW).length;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  let ib: number | null = null;
  let ibMax: number | null = null;
  let ibSource: GroupCalc['ibSource'] = 'ukendt';
  if (g.designCurrentA !== undefined) {
    ib = g.designCurrentA;
    ibMax = g.designCurrentA;
    ibSource = 'angivet';
  } else if (typicalW > 0) {
    ib = r1(phaseCurrent(typicalW, g, U0));
    ibMax = r1(phaseCurrent(powerW, g, U0));
    ibSource = 'effekt';
  }
  const both = ibSource === 'effekt' && ibMax !== null && ib !== null && ibMax > ib + 0.05;
  const inA = g.protection.ratingA;
  const rcdUnit = g.rcdUnitId ? project.rcdUnits?.find((r) => r.id === g.rcdUnitId) : undefined;
  const hasRcd = !!rcdUnit || g.rcd.present || g.protection.type === 'RCBO';
  const rcdMa = rcdUnit?.ratingMa ?? g.rcd.ratingMa;
  const rcd = hasRcd ? `${rcdUnit ? rcdUnit.name + ' ' : ''}${rcdMa} mA type ${rcdUnit?.type ?? g.rcd.type}` : null;

  const weakest = cables.filter((c) => c.iz !== null).sort((a, b) => a.iz! - b.iz!)[0] ?? null;

  // --- Overbelastning: Ib ≤ In ≤ Iz
  const ref433 = 'DS/HD 60364-4-43, 433.1';
  if (g.protection.type === 'ingen') {
    checks.push({ id: 'beskyttelse', level: 'advarsel', title: 'Ingen overstrømsbeskyttelse angivet', detail: 'Gruppen har ingen sikring.', ref: ref433 });
  } else {
    if (ib === null) {
      checks.push({
        id: 'ib',
        level: 'info',
        title: 'Belastning ukendt',
        detail: 'Angiv effekt på symbolerne eller Ib på gruppen for at kontrollere Ib ≤ In.',
        ref: ref433,
      });
    } else if (ib > inA) {
      checks.push({
        id: 'ib',
        level: 'fejl',
        title: 'Belastningen er større end sikringen',
        detail: both ? `Ib = ${fmt(ib)} A med typisk effekt > In = ${inA} A (${fmt(ibMax!)} A hvis alt kører maks.).` : `Ib = ${fmt(ib)} A > In = ${inA} A.`,
        ref: ref433,
      });
    } else {
      checks.push({
        id: 'ib',
        level: 'ok',
        title: 'Ib ≤ In',
        detail: both
          ? `Ib = ${fmt(ib)} A med typisk effekt (${fmt(ibMax!)} A hvis alt kører maks.) ≤ In = ${inA} A.`
          : `Ib = ${fmt(ib)} A ≤ In = ${inA} A (${ibSource === 'angivet' ? 'angivet' : 'ud fra effekt'}).`,
        ref: ref433,
      });
    }
    if (cables.length === 0) {
      checks.push({ id: 'iz', level: 'info', title: 'Ingen kabler i gruppen', detail: 'Tegn kablerne og giv dem gruppen for at kontrollere strømværdien.' });
    } else if (!weakest) {
      checks.push({ id: 'iz', level: 'advarsel', title: 'Strømværdi kunne ikke findes', detail: cables.flatMap((c) => c.notes).join(' ') || 'Tjek kablernes tværsnit og installationsmetode.' });
    } else if (inA > weakest.iz!) {
      checks.push({
        id: 'iz',
        level: 'fejl',
        title: 'Sikringen er større end kablets strømværdi',
        detail: `In = ${inA} A > Iz = ${fmt(weakest.iz!)} A for ${weakest.label} (metode ${weakest.method}).`,
        ref: ref433,
      });
    } else {
      checks.push({
        id: 'iz',
        level: 'ok',
        title: 'In ≤ Iz',
        detail: `In = ${inA} A ≤ Iz = ${fmt(weakest.iz!)} A for ${weakest.label} (metode ${weakest.method}).`,
        ref: ref433,
      });
    }
    if (weakest) {
      const f = i2Factor(g, T);
      const i2 = f * inA;
      if (i2 > 1.45 * weakest.iz! + 1e-9) {
        checks.push({
          id: 'i2',
          level: 'fejl',
          title: 'I2 > 1,45 × Iz',
          detail: `I2 = ${fmt(f, 2)} × ${inA} A = ${fmt(i2)} A > 1,45 × Iz = ${fmt(1.45 * weakest.iz!)} A.`,
          ref: ref433,
        });
      }
    }
  }

  // --- Spændingsfald
  const path = worstPath(project, g.id);
  const vdLimit = kind === 'belysning' ? T.param(PARAM.vdLighting) : T.param(PARAM.vdOther);
  let vdropPct: number | null = null;
  if (path) {
    const i = ib ?? inA;
    vdropPct = vdropPctFor(path, g, i, U0, T);
    const basis = `${fmt(path.lengthM)} m${path.connected ? ' fra tavlen til fjerneste symbol' : ' (samlet kabellængde – gruppen er ikke forbundet til en tavle)'}, I = ${fmt(i)} A${ib === null ? ' (= In, da Ib er ukendt)' : ''}`;
    checks.push({
      id: 'du',
      level: vdropPct > vdLimit ? 'fejl' : path.connected ? 'ok' : 'advarsel',
      title: vdropPct > vdLimit ? `Spændingsfald ${fmt(vdropPct)} % > ${fmt(vdLimit)} %` : `Spændingsfald ${fmt(vdropPct)} % ≤ ${fmt(vdLimit)} %`,
      detail: basis + '. Regnet fra tavlen (spændingsfald før tavlen er ikke medregnet).',
      ref: 'DS/HD 60364-5-52, 525 og anneks G',
    });
  }

  // --- Udkobling ved fejl (DS/HD 60364-4-41, 411.3.2 og 411.4.4)
  let zsOhm: number | null = null;
  let ikMinA: number | null = null;
  let iaA: number | null = null;
  const ref411 = 'DS/HD 60364-4-41, 411.3.2.2, tabel 41.1 og 411.4.4';
  const hasSockets = devices.some((d) => d.symbolId.startsWith('stik') || d.symbolId === 'komfur');
  // 411.3.2.2: tabellens tider gælder grupper ≤ 63 A med stikkontakter og ≤ 32 A kun med fast materiel.
  const finalCircuit = hasSockets ? inA <= 63 : inA <= 32;
  const tn = s.supply.system.startsWith('TN');
  const tMax = tn ? T.param(finalCircuit ? PARAM.tTnFinal : PARAM.tTnOther) : T.param(finalCircuit ? PARAM.tTtFinal : PARAM.tTtOther);
  if (path && tn && g.protection.type !== 'ingen') {
    const rho = path.conductor === 'Al' ? T.param(PARAM.rhoAlFault) : T.param(PARAM.rhoCuFault);
    const ze = s.supply.zeOhm;
    zsOhm = Math.round(((ze ?? 0) + rho * (path.lOverS + path.lOverSPe)) * 1000) / 1000;
    ikMinA = Math.round(U0 / zsOhm);
    iaA = iaFor(g, T, tMax);
    if (ze === undefined)
      checks.push({
        id: 'ze',
        level: 'advarsel',
        title: 'Ze er ikke angivet',
        detail: 'Angiv forsyningens impedans Ze på tavlesiden. Zs er kun regnet for installationens kabler.',
        ref: ref411,
      });
    const rcdA = rcdMa / 1000;
    const viaRcd = hasRcd && zsOhm * rcdA <= U0;
    if (iaA === null) {
      checks.push({
        id: 'ia',
        level: viaRcd ? 'ok' : 'info',
        title: viaRcd ? 'Fejlbeskyttelse via RCD' : 'Udløsestrøm ukendt',
        detail: viaRcd
          ? `Zs × IΔn = ${fmt(zsOhm, 2)} Ω × ${fmt(rcdA, 3)} A ≤ U₀. Ia for sikringen kunne ikke findes – tjek tabelværdierne.`
          : 'Ia kunne ikke findes for denne sikring. Tjek tabelværdierne.',
        ref: ref411,
      });
    } else if (zsOhm * iaA <= U0) {
      checks.push({
        id: 'ia',
        level: 'ok',
        title: 'Udkobling ved fejl: Zs × Ia ≤ U₀',
        detail: `Zs × Ia = ${fmt(zsOhm, 2)} Ω × ${Math.round(iaA)} A = ${Math.round(zsOhm * iaA)} V ≤ ${U0} V (Ik ≈ ${ikMinA} A, maks. ${fmt(tMax)} s).`,
        ref: ref411,
      });
    } else if (viaRcd) {
      checks.push({
        id: 'ia',
        level: 'advarsel',
        title: 'Fejlbeskyttelse via RCD – sikringen udkobler ikke momentant',
        detail: `Med RCD er Ia = IΔn, så Zs × IΔn ≤ U₀ er opfyldt. Men Zs × Ia for sikringen = ${Math.round(zsOhm * iaA)} V > ${U0} V (Ik ≈ ${ikMinA} A < Ia = ${Math.round(iaA)} A). Vurder kortslutningsbeskyttelsen af kablet (DS/HD 60364-4-43, 434).`,
        ref: ref411,
      });
    } else {
      checks.push({
        id: 'ia',
        level: 'fejl',
        title: 'Sikringen udkobler ikke hurtigt nok ved fejl',
        detail: `Zs × Ia = ${fmt(zsOhm, 2)} Ω × ${Math.round(iaA)} A = ${Math.round(zsOhm * iaA)} V > ${U0} V (Ik ≈ ${ikMinA} A, maks. ${fmt(tMax)} s).`,
        ref: ref411,
      });
    }
  } else if (path && s.supply.system === 'TT') {
    checks.push({ id: 'tt', level: hasRcd ? 'info' : 'advarsel', title: 'TT-system', detail: hasRcd ? 'Fejlbeskyttelse via RCD (tjek RA × IΔn ≤ 50 V).' : 'I TT-systemer anvendes normalt RCD til fejlbeskyttelse.', ref: 'DS/HD 60364-4-41, 411.5' });
  }

  if (!hasRcd && inA <= 32)
    checks.push({
      id: 'rcd',
      level: hasSockets || kind === 'belysning' ? 'fejl' : 'advarsel',
      title: 'Gruppen mangler RCD ≤ 30 mA',
      detail: hasSockets
        ? 'Stikkontakter skal have supplerende beskyttelse med RCD ≤ 30 mA.'
        : 'Tilslutningssteder med sikring ≤ 32 A skal have RCD ≤ 30 mA, medmindre undtagelserne i § 35, stk. 5 gælder.',
      ref: 'BEK 1082 § 35; DS/HD 60364-4-41, 411.3.3 og 411.3.4',
    });
  else if (hasRcd && rcdMa > 30 && inA <= 32)
    checks.push({ id: 'rcd', level: 'fejl', title: `RCD på ${rcdMa} mA er for stor`, detail: 'Supplerende beskyttelse kræver RCD med mærkeudløsestrøm højst 30 mA.', ref: 'BEK 1082 § 35, stk. 2' });

  const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
  const status = checks.reduce<CheckLevel>((acc, c) => (order.indexOf(c.level) < order.indexOf(acc) ? c.level : acc), 'ok');
  return {
    groupId: g.id,
    kind,
    kindDerived: g.circuitKind === undefined,
    devices: devices.length,
    powerW,
    typicalW,
    devicesWithPower,
    ib,
    ibMax,
    ibSource,
    inA,
    rcd,
    cables,
    weakest,
    path,
    vdropPct,
    vdropLimitPct: vdLimit,
    zsOhm,
    ikMinA,
    iaA,
    checks,
    status: cables.length === 0 && status === 'ok' ? 'info' : status === 'info' && checks.some((c) => c.level === 'ok') ? 'ok' : status,
  };
}

export function calcAll(project: Project, T: Tables): Map<string, GroupCalc> {
  return new Map(project.groups.map((g) => [g.id, calcGroup(project, g, T)]));
}

export function groupDevices(project: Project, groupId: string): { device: Device; sheet: Sheet }[] {
  const out: { device: Device; sheet: Sheet }[] = [];
  for (const sheet of project.sheets) for (const d of sheet.devices) if (inGroup(d, groupId)) out.push({ device: d, sheet });
  return out;
}

export function symbolName(id: string) {
  return getSymbol(id).name;
}
