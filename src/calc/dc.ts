/**
 * Lavvolt-kredse (fx 24 V DC fra en forsyning på DIN-skinne i tavlen).
 *
 * For hver forsyning findes et træ fra tavlen ud over forsyningens kabler (korteste vej).
 * Strømmen i hvert kabel er summen af enhederne bagved, og spændingen ved hver enhed er
 * forsyningens spænding minus faldet i frem- og returleder hele vejen ud.
 */
import { cableLength } from '../model/cable';
import { distanceToPolyline } from '../model/geometry';
import type { Cable, DcSupply, Device, Point, Project, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { LV, LV_IZ_CS, type Tables } from './tables';

const BOARDS = new Set(['tavle', 'tavle-under']);

export interface DcCableResult {
  cableId: string;
  sheetId: string;
  /** Strøm i kablet (A). */
  currentA: number;
  lengthM: number;
  /** Fald i frem- og returleder (V). */
  dropV: number;
  /** Vejledende strømværdi for lederen (A). */
  capacityA: number | null;
  /** Kablet indgår i vejen fra tavlen. */
  inTree: boolean;
}

export interface DcDeviceResult {
  deviceId: string;
  sheetId: string;
  currentA: number;
  /** Spænding ved enheden (V) – null, hvis den ikke er forbundet til tavlen. */
  voltageV: number | null;
  minV: number | null;
  pathLengthM: number;
}

export interface DcSupplyCalc {
  supply: DcSupply;
  loadA: number;
  loadPct: number;
  /** Største effekt på 230 V-siden (ved mærkestrøm). */
  inputW: number;
  devices: DcDeviceResult[];
  cables: DcCableResult[];
  /** Enheden med laveste spænding. */
  lowest: DcDeviceResult | null;
  /** Der er en tavle på arket at regne fra. */
  boardFound: boolean;
}

export const isLowVoltageSymbol = (symbolId: string) => !!getSymbol(symbolId).lowVoltage;
export const isControllerSymbol = (symbolId: string) => !!getSymbol(symbolId).controller;

/** Enhedens strømforbrug (A). */
export function deviceCurrentA(d: Device): number {
  const ma = d.props.currentMa ?? getSymbol(d.symbolId).defaults?.currentMa ?? 0;
  return (ma * (d.props.quantity ?? 1)) / 1000;
}

/** Forsyningens største optagne effekt på 230 V-siden (W). */
export function dcInputW(s: DcSupply): number {
  return (s.outputV * s.ratedA) / (s.efficiency && s.efficiency > 0 ? s.efficiency : 0.88);
}

/** Vejledende strømværdi for en tynd leder – største tabelrække, der ikke er større end tværsnittet. */
export function lvCapacityA(cs: number, T: Tables): number | null {
  const t = T.get('iz-lavvolt');
  let best: number | null = null;
  LV_IZ_CS.forEach((v, i) => {
    if (v <= cs + 1e-9) best = t.values[i][0];
  });
  return best;
}

function electricalLengthM(c: Cable, project: Project, sheet: Sheet): number {
  const l = cableLength(c, project.settings, sheet);
  return (l.overridden ? l.totalMm : l.planMm + l.verticalMm) / 1000;
}

export function calcDcSupply(project: Project, supply: DcSupply, T: Tables): DcSupplyCalc {
  const rho = T.get('lavvolt').values[LV.rho][0];
  const devices: DcDeviceResult[] = [];
  const cables: DcCableResult[] = [];
  let boardFound = false;
  for (const sheet of project.sheets) {
    const devs = sheet.devices.filter((d) => d.dcSupplyId === supply.id && !BOARDS.has(d.symbolId));
    const cabs = sheet.cables.filter((c) => c.dcSupplyId === supply.id);
    if (!devs.length && !cabs.length) continue;
    let roots = sheet.devices.filter((d) => BOARDS.has(d.symbolId));
    if (supply.boardDeviceId) roots = roots.filter((d) => d.id === supply.boardDeviceId);
    if (roots.length) boardFound = true;
    // Graf over symboler
    type E = { to: string; cable: Cable; len: number; r: number };
    const adj = new Map<string, E[]>();
    const lens = new Map<string, number>();
    for (const c of cabs) {
      const len = electricalLengthM(c, project, sheet);
      lens.set(c.id, len);
      if (!c.fromDeviceId || !c.toDeviceId || c.fromDeviceId === c.toDeviceId) continue;
      const r = c.spec.crossSectionMm2 > 0 ? (2 * rho * len) / c.spec.crossSectionMm2 : Infinity;
      (adj.get(c.fromDeviceId) ?? adj.set(c.fromDeviceId, []).get(c.fromDeviceId)!).push({ to: c.toDeviceId, cable: c, len, r });
      (adj.get(c.toDeviceId) ?? adj.set(c.toDeviceId, []).get(c.toDeviceId)!).push({ to: c.fromDeviceId, cable: c, len, r });
    }
    // Korteste vej fra tavlen
    const dist = new Map<string, number>();
    const parent = new Map<string, E & { from: string }>();
    const order: string[] = [];
    const queue: string[] = [];
    for (const b of roots) {
      dist.set(b.id, 0);
      queue.push(b.id);
    }
    const done = new Set<string>();
    while (queue.length) {
      queue.sort((a, b) => dist.get(a)! - dist.get(b)!);
      const u = queue.shift()!;
      if (done.has(u)) continue;
      done.add(u);
      order.push(u);
      for (const e of adj.get(u) ?? []) {
        if (done.has(e.to)) continue;
        const nd = dist.get(u)! + e.len;
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd);
          parent.set(e.to, { ...e, from: u });
          queue.push(e.to);
        }
      }
    }
    // Strøm i kablerne: hver enheds strøm lægges på vejen tilbage til tavlen.
    const cableI = new Map<string, number>();
    for (const d of devs) {
      const i = deviceCurrentA(d);
      if (!i || !done.has(d.id)) continue;
      let cur = d.id;
      for (let guard = 0; guard < 10000 && parent.has(cur); guard++) {
        const p = parent.get(cur)!;
        cableI.set(p.cable.id, (cableI.get(p.cable.id) ?? 0) + i);
        cur = p.from;
      }
    }
    // Spænding i rækkefølge ud fra tavlen
    const volt = new Map<string, number>();
    for (const u of order) {
      const p = parent.get(u);
      if (!p) volt.set(u, supply.outputV);
      else volt.set(u, volt.get(p.from)! - (cableI.get(p.cable.id) ?? 0) * p.r);
    }
    const inTree = new Set([...parent.values()].map((p) => p.cable.id));
    for (const c of cabs) {
      const i = cableI.get(c.id) ?? 0;
      const len = lens.get(c.id) ?? 0;
      const r = c.spec.crossSectionMm2 > 0 ? (2 * rho * len) / c.spec.crossSectionMm2 : 0;
      cables.push({ cableId: c.id, sheetId: sheet.id, currentA: i, lengthM: len, dropV: i * r, capacityA: lvCapacityA(c.spec.crossSectionMm2, T), inTree: inTree.has(c.id) });
    }
    for (const d of devs) {
      const v = volt.get(d.id);
      devices.push({
        deviceId: d.id,
        sheetId: sheet.id,
        currentA: deviceCurrentA(d),
        voltageV: v === undefined ? null : Math.round(v * 1000) / 1000,
        minV: d.props.minVoltageV ?? null,
        pathLengthM: dist.get(d.id) ?? 0,
      });
    }
  }
  const loadA = devices.reduce((s, d) => s + d.currentA, 0);
  const connected = devices.filter((d) => d.voltageV !== null);
  const lowest = connected.length ? connected.reduce((a, b) => (b.voltageV! < a.voltageV! ? b : a)) : null;
  return {
    supply,
    loadA: Math.round(loadA * 1000) / 1000,
    loadPct: supply.ratedA > 0 ? (loadA / supply.ratedA) * 100 : 0,
    inputW: dcInputW(supply),
    devices,
    cables,
    lowest,
    boardFound,
  };
}

export function calcAllDc(project: Project, T: Tables): Map<string, DcSupplyCalc> {
  return new Map((project.dcSupplies ?? []).map((s) => [s.id, calcDcSupply(project, s, T)]));
}

/** Længde (mm), hvor polylinjen a ligger tættere end maxDist på polylinjen b. */
export function parallelLengthMm(a: Point[], b: Point[], maxDist: number, step = 50): number {
  if (a.length < 2 || b.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < a.length - 1; i++) {
    const p = a[i];
    const q = a[i + 1];
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const pt = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
      if (distanceToPolyline(pt, b) <= maxDist) total += len / n;
    }
  }
  return total;
}
