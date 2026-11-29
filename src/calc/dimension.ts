/**
 * Dimensionering pr. gruppe: belastning, strømværdi, spændingsfald og udkobling.
 * Rene funktioner – bruges af tavlesiden, egenskabspanelet og tests.
 */
import { cableLength } from '../model/cable';
import { cableSpecLabel } from '../model/catalog';
import type { Cable, CircuitKind, Device, Group, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { CS_VALUES, IZ_METHODS, PARAM, type Tables } from './tables';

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
}

export interface GroupCalc {
  groupId: string;
  kind: CircuitKind;
  kindDerived: boolean;
  devices: number;
  powerW: number;
  devicesWithPower: number;
  ib: number | null;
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
const BOARD_SYMBOLS = new Set(['tavle', 'tavle-under']);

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
  let methodCol: string = c.installMethod;
  if (methodCol === 'D1' || methodCol === 'D2') methodCol = 'D';
  if (methodCol === 'F' || methodCol === 'G') {
    methodCol = 'E';
    notes.push('Metode F/G regnes som E.');
  }
  const table = T.get(`iz-${insulation.toLowerCase()}-${loaded}`);
  const col = IZ_METHODS.indexOf(methodCol as any);
  const row = CS_VALUES.indexOf(c.spec.crossSectionMm2);
  let iz0: number | null = col >= 0 && row >= 0 ? table.values[row][col] : null;
  if (row < 0) notes.push(`Tværsnit ${c.spec.crossSectionMm2} mm² findes ikke i tabellen.`);
  if (iz0 !== null && Number.isNaN(iz0)) iz0 = null;
  if (iz0 !== null && c.spec.conductor === 'Al') {
    iz0 *= 0.78;
    notes.push('Aluminium: omregnet med faktor 0,78 (omtrentlig).');
  }
  const ground = methodCol === 'D';
  const tempTable = T.get(ground ? 'k-temp-jord' : 'k-temp-luft');
  const ambient = c.ambientTempC ?? (ground ? 20 : 30);
  const kTemp = interpolate(
    tempTable.rows.map(Number),
    tempTable.values.map((r) => r[insulation === 'PVC' ? 0 : 1]),
    ambient,
  );
  const grp = T.get('k-samlet');
  const n = Math.max(1, c.groupedCircuits ?? 1);
  const kGroup = interpolate(
    grp.rows.map(Number),
    grp.values.map((r) => r[0]),
    n,
  );
  const kInsulation = c.inThermalInsulation ? T.param(PARAM.insulationFactor) : 1;
  const iz = iz0 === null ? null : Math.round(iz0 * kTemp * kGroup * kInsulation * 10) / 10;
  return {
    cableId: c.id,
    sheetId,
    label: c.label || cableSpecLabel(c.spec),
    insulation,
    loaded,
    method: c.installMethod,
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
  if (devices.some((d) => d.symbolId.startsWith('stik') && d.symbolId !== 'stik-cee')) return 'stikkontakter';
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
export function worstPath(project: Project, groupId: string): PathResult | null {
  let best: PathResult | null = null;
  let anyCable = false;
  let fallback = { len: 0, ls: 0, lsPe: 0, conductor: 'Cu' as 'Cu' | 'Al' };
  for (const sheet of project.sheets) {
    const cables = sheet.cables.filter((c) => c.groupId === groupId && isPower(c));
    if (cables.length === 0) continue;
    anyCable = true;
    for (const c of cables) {
      const l = cableLength(c, project.settings, sheet);
      const m = (l.planMm + l.verticalMm) / 1000;
      fallback.len += m;
      fallback.ls += m / c.spec.crossSectionMm2;
      fallback.lsPe += m / peCrossSection(c);
      if (c.spec.conductor === 'Al') fallback.conductor = 'Al';
    }
    const boards = sheet.devices.filter((d) => BOARD_SYMBOLS.has(d.symbolId)).map((d) => d.id);
    if (boards.length === 0) continue;
    // Dijkstra over symboler
    type E = { to: string; len: number; ls: number; lsPe: number; al: boolean };
    const adj = new Map<string, E[]>();
    for (const c of cables) {
      if (!c.fromDeviceId || !c.toDeviceId) continue;
      const l = cableLength(c, project.settings, sheet);
      const m = (l.planMm + l.verticalMm) / 1000;
      const e = { len: m, ls: m / c.spec.crossSectionMm2, lsPe: m / peCrossSection(c), al: c.spec.conductor === 'Al' };
      (adj.get(c.fromDeviceId) ?? adj.set(c.fromDeviceId, []).get(c.fromDeviceId)!).push({ to: c.toDeviceId, ...e });
      (adj.get(c.toDeviceId) ?? adj.set(c.toDeviceId, []).get(c.toDeviceId)!).push({ to: c.fromDeviceId, ...e });
    }
    const dist = new Map<string, { len: number; ls: number; lsPe: number; al: boolean }>();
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
          queue.push(e.to);
        }
      }
    }
    for (const d of sheet.devices) {
      if (d.groupId !== groupId) continue;
      const r = dist.get(d.id);
      if (!r || boards.includes(d.id)) continue;
      if (!best || !best.connected || r.len > best.lengthM) {
        best = {
          lengthM: r.len,
          lOverS: r.ls,
          lOverSPe: r.lsPe,
          conductor: r.al ? 'Al' : 'Cu',
          connected: true,
          farthestDeviceId: d.id,
          sheetId: sheet.id,
        };
      }
    }
  }
  if (best) return best;
  if (!anyCable) return null;
  return { lengthM: fallback.len, lOverS: fallback.ls, lOverSPe: fallback.lsPe, conductor: fallback.conductor, connected: false };
}

function iaFor(g: Group, T: Tables, tDisconnect: number): number | null {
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

const fmt = (n: number, d = 1) => n.toLocaleString('da-DK', { minimumFractionDigits: d, maximumFractionDigits: d });

export function calcGroup(project: Project, g: Group, T: Tables): GroupCalc {
  const s = project.settings;
  const U0 = s.supply.voltageV || 230;
  const checks: Check[] = [];
  const devices: Device[] = [];
  const cables: IzResult[] = [];
  for (const sheet of project.sheets) {
    for (const d of sheet.devices) if (d.groupId === g.id && !BOARD_SYMBOLS.has(d.symbolId)) devices.push(d);
    for (const c of sheet.cables) if (c.groupId === g.id && isPower(c)) cables.push(cableIz(c, sheet.id, g, T));
  }
  const derivedKind = deriveCircuitKind(devices);
  const kind = g.circuitKind ?? derivedKind;
  const powerW = devices.reduce((sum, d) => sum + (d.props.powerW ?? 0), 0);
  const devicesWithPower = devices.filter((d) => d.props.powerW).length;
  const cosPhi = g.cosPhi ?? 1;
  const threePhase = g.phase === '3-faset';
  let ib: number | null = null;
  let ibSource: GroupCalc['ibSource'] = 'ukendt';
  if (g.designCurrentA !== undefined) {
    ib = g.designCurrentA;
    ibSource = 'angivet';
  } else if (powerW > 0) {
    ib = threePhase ? powerW / (Math.sqrt(3) * U0 * Math.sqrt(3) * cosPhi) : powerW / (U0 * cosPhi);
    ib = Math.round(ib * 10) / 10;
    ibSource = 'effekt';
  }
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
      checks.push({ id: 'ib', level: 'fejl', title: 'Belastningen er større end sikringen', detail: `Ib = ${fmt(ib)} A > In = ${inA} A.`, ref: ref433 });
    } else {
      checks.push({ id: 'ib', level: 'ok', title: 'Ib ≤ In', detail: `Ib = ${fmt(ib)} A ≤ In = ${inA} A (${ibSource === 'angivet' ? 'angivet' : 'ud fra effekt'}).`, ref: ref433 });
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
    if (g.protection.type === 'smeltesikring' && weakest && inA * 1.6 > 1.45 * weakest.iz!) {
      checks.push({
        id: 'i2',
        level: 'advarsel',
        title: 'Tjek I2 ≤ 1,45 Iz',
        detail: `For smeltesikringer er I2 typisk 1,6 × In = ${fmt(inA * 1.6)} A > 1,45 × Iz = ${fmt(1.45 * weakest.iz!)} A.`,
        ref: ref433,
      });
    }
  }

  // --- Spændingsfald
  const path = worstPath(project, g.id);
  const vdLimit = kind === 'belysning' ? T.param(PARAM.vdLighting) : T.param(PARAM.vdOther);
  let vdropPct: number | null = null;
  if (path) {
    const rho = path.conductor === 'Al' ? T.param(PARAM.rhoAlVd) : T.param(PARAM.rhoCuVd);
    const lambda = T.param(PARAM.reactance) / 1000;
    const i = ib ?? inA;
    const b = threePhase ? 1 : 2;
    const sin = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const u = b * (rho * path.lOverS * cosPhi + lambda * path.lengthM * sin) * i;
    vdropPct = Math.round((u / U0) * 1000) / 10;
    const basis = `${fmt(path.lengthM)} m${path.connected ? ' fra tavlen til fjerneste symbol' : ' (samlet kabellængde – gruppen er ikke forbundet til en tavle)'}, I = ${fmt(i)} A${ib === null ? ' (= In, da Ib er ukendt)' : ''}`;
    checks.push({
      id: 'du',
      level: vdropPct > vdLimit ? 'fejl' : path.connected ? 'ok' : 'advarsel',
      title: vdropPct > vdLimit ? `Spændingsfald ${fmt(vdropPct)} % > ${fmt(vdLimit)} %` : `Spændingsfald ${fmt(vdropPct)} % ≤ ${fmt(vdLimit)} %`,
      detail: basis + '. Regnet fra tavlen (spændingsfald før tavlen er ikke medregnet).',
      ref: 'DS/HD 60364-5-52, 525 og anneks G',
    });
  }

  // --- Udkobling ved fejl (TN)
  let zsOhm: number | null = null;
  let ikMinA: number | null = null;
  let iaA: number | null = null;
  const ref411 = 'DS/HD 60364-4-41, 411.4.4 og tabel 41.1';
  if (path && s.supply.system.startsWith('TN') && g.protection.type !== 'ingen') {
    const rho = path.conductor === 'Al' ? T.param(PARAM.rhoAlFault) : T.param(PARAM.rhoCuFault);
    const ze = s.supply.zeOhm;
    zsOhm = Math.round(((ze ?? 0) + rho * (path.lOverS + path.lOverSPe)) * 1000) / 1000;
    ikMinA = Math.round((T.param(PARAM.cMin) * U0) / zsOhm);
    const tMax = inA <= 32 ? T.param(PARAM.tDisconnectSmall) : T.param(PARAM.tDisconnectLarge);
    iaA = iaFor(g, T, tMax);
    if (ze === undefined)
      checks.push({
        id: 'ze',
        level: 'advarsel',
        title: 'Ze er ikke angivet',
        detail: 'Angiv forsyningens impedans Ze under Projekt (eller på tavlesiden). Zs er kun regnet for installationens kabler.',
        ref: ref411,
      });
    if (iaA === null) {
      checks.push({ id: 'ia', level: 'info', title: 'Udløsestrøm ukendt', detail: 'Ia kunne ikke findes for denne sikring. Tjek tabelværdierne.', ref: ref411 });
    } else if (ikMinA < iaA) {
      checks.push({
        id: 'ia',
        level: hasRcd ? 'advarsel' : 'fejl',
        title: hasRcd ? 'Sikringen udkobler ikke hurtigt nok – RCD skal sikre udkoblingen' : 'Sikringen udkobler ikke hurtigt nok ved fejl',
        detail: `Ik,min = ${ikMinA} A < Ia = ${Math.round(iaA)} A (Zs = ${fmt(zsOhm, 2)} Ω, maks. ${fmt(tMax)} s).${hasRcd ? ' Fejlbeskyttelsen kan opnås med RCD, men kortslutningsbeskyttelsen mellem L og N bør vurderes.' : ''}`,
        ref: ref411,
      });
    } else {
      checks.push({
        id: 'ia',
        level: 'ok',
        title: 'Udkobling ved fejl',
        detail: `Ik,min = ${ikMinA} A ≥ Ia = ${Math.round(iaA)} A (Zs = ${fmt(zsOhm, 2)} Ω, maks. ${fmt(tMax)} s).`,
        ref: ref411,
      });
    }
  } else if (path && s.supply.system === 'TT') {
    checks.push({ id: 'tt', level: hasRcd ? 'info' : 'advarsel', title: 'TT-system', detail: hasRcd ? 'Fejlbeskyttelse via RCD.' : 'I TT-systemer kræves normalt RCD.', ref: 'DS/HD 60364-4-41, 411.5' });
  }

  if (kind === 'stikkontakter' && !hasRcd)
    checks.push({ id: 'rcd', level: 'advarsel', title: 'Stikkontakter uden RCD', detail: 'Stikkontakter skal normalt have supplerende beskyttelse med RCD ≤ 30 mA.', ref: 'DS/HD 60364-4-41, 411.3.3' });

  const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
  const status = checks.reduce<CheckLevel>((acc, c) => (order.indexOf(c.level) < order.indexOf(acc) ? c.level : acc), 'ok');
  return {
    groupId: g.id,
    kind,
    kindDerived: g.circuitKind === undefined,
    devices: devices.length,
    powerW,
    devicesWithPower,
    ib,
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
  for (const sheet of project.sheets) for (const d of sheet.devices) if (d.groupId === groupId) out.push({ device: d, sheet });
  return out;
}

export function symbolName(id: string) {
  return getSymbol(id).name;
}
