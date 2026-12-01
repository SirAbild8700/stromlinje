/** Inventarets geometri: fodaftryk, moduler, højder – og hvor el-symboler ved inventaret sidder. */
import type { Draft } from 'immer';
import { deg2rad, pointInPolygon } from '../model/geometry';
import { deviceMountPoint } from '../model/heights';
import type { Device, FurniturePlace, FurnitureRun, Point, ProjectSettings, Sheet } from '../model/types';
import { getSymbol } from '../symbols/library';
import { FURNITURE_KINDS } from './catalog';

export interface RunFrame {
  /** Retning langs rækken og ind i rummet (dybden). */
  u: Point;
  n: Point;
  length: number;
  corners: Point[];
  /** Modulernes start langs rækken (mm). */
  starts: number[];
}

export const runLength = (r: FurnitureRun) => r.modules.reduce((s, m) => s + m.widthMm, 0);

export function runFrame(r: FurnitureRun): RunFrame {
  const a = deg2rad(r.rotationDeg);
  const u = { x: Math.cos(a), y: Math.sin(a) };
  const n = { x: -u.y * r.side, y: u.x * r.side };
  const L = runLength(r);
  const P = (s: number, d: number) => ({ x: r.x + u.x * s + n.x * d, y: r.y + u.y * s + n.y * d });
  const starts: number[] = [];
  let acc = 0;
  for (const m of r.modules) {
    starts.push(acc);
    acc += m.widthMm;
  }
  return { u, n, length: L, corners: [P(0, 0), P(L, 0), P(L, r.depthMm), P(0, r.depthMm)], starts };
}

/** Punkt i rækkens lokale koordinater (s langs, d i dybden). */
export function runPoint(r: FurnitureRun, s: number, d: number): Point {
  const f = runFrame(r);
  return { x: r.x + f.u.x * s + f.n.x * d, y: r.y + f.u.y * s + f.n.y * d };
}

export function toRunLocal(r: FurnitureRun, p: Point): { s: number; d: number } {
  const f = runFrame(r);
  const dx = p.x - r.x;
  const dy = p.y - r.y;
  return { s: dx * f.u.x + dy * f.u.y, d: dx * f.n.x + dy * f.n.y };
}

export const worktopTop = (r: FurnitureRun) => r.topMm + (r.worktopMm ?? 0);
export const hasWorktop = (r: FurnitureRun) => (r.worktopMm ?? 0) > 0 && (r.kind === 'underskab' || r.kind === 'oe' || r.kind === 'vaskeskab');

/** Modulet ved positionen s langs rækken. */
export function moduleAt(r: FurnitureRun, s: number): number {
  const f = runFrame(r);
  for (let i = 0; i < r.modules.length; i++) if (s >= f.starts[i] - 1 && s <= f.starts[i] + r.modules[i].widthMm + 1) return i;
  return -1;
}

const BACK_TOL = 80;

/** Rækker, hvis bagkant (mod væggen) går gennem punktet p – fx et vægsymbol på væggen bag skabene. */
export function runsAtWallPoint(sheet: Sheet, p: Point): { run: FurnitureRun; s: number; module: number }[] {
  const out: { run: FurnitureRun; s: number; module: number }[] = [];
  for (const r of sheet.furniture ?? []) {
    const { s, d } = toRunLocal(r, p);
    const L = runLength(r);
    if (s >= -1 && s <= L + 1 && Math.abs(d) <= BACK_TOL) out.push({ run: r, s, module: moduleAt(r, s) });
  }
  return out;
}

/** Rækker, hvis fodaftryk indeholder punktet p. */
export function runsContaining(sheet: Sheet, p: Point): { run: FurnitureRun; s: number; module: number }[] {
  const out: { run: FurnitureRun; s: number; module: number }[] = [];
  for (const r of sheet.furniture ?? []) {
    if (!pointInPolygon(p, runFrame(r).corners)) continue;
    const { s } = toRunLocal(r, p);
    out.push({ run: r, s, module: moduleAt(r, s) });
  }
  return out;
}

/** Rækker ved symbolet: vægsymboler ved bagkanten, øvrige inden for fodaftrykket. */
export function runsAtDevice(sheet: Sheet, d: Device, settings: ProjectSettings) {
  const sym = getSymbol(d.symbolId);
  return sym.wallMounted ? runsAtWallPoint(sheet, deviceMountPoint(d, settings)) : runsContaining(sheet, { x: d.x, y: d.y });
}

const isBase = (r: FurnitureRun) => r.kind === 'underskab' || r.kind === 'oe' || r.kind === 'vaskeskab';
const isWallCab = (r: FurnitureRun) => r.kind === 'overskab' || r.kind === 'spejlskab';

/** Muligheder for et symbol ved inventaret, og hvilken der er standard. */
export function placeOptions(sheet: Sheet, d: Device, settings: ProjectSettings): { options: FurniturePlace[]; def: FurniturePlace | null } {
  const runs = runsAtDevice(sheet, d, settings).map((x) => x.run);
  if (!runs.length) return { options: [], def: null };
  const sym = getSymbol(d.symbolId);
  const opts = new Set<FurniturePlace>();
  if (runs.some((r) => hasWorktop(r))) (opts.add('over-bord'), opts.add('under-bordkant'));
  if (runs.some(isBase)) opts.add('i-underskab');
  if (runs.some(isWallCab)) (opts.add('i-overskab'), opts.add('under-overskab'));
  if (runs.some((r) => r.kind === 'hoejskab')) opts.add('i-hoejskab');
  if (runs.some((r) => r.kind !== 'oe' && r.kind !== 'underskab' && r.kind !== 'vaskeskab')) opts.add('oven-paa');
  opts.add('fri');
  const options = [...opts];
  const lamp = sym.category === 'Belysning';
  let def: FurniturePlace | null = null;
  if (sym.wallMounted) {
    if (lamp) def = opts.has('under-overskab') ? 'under-overskab' : opts.has('oven-paa') ? 'oven-paa' : null;
    else if (opts.has('over-bord')) def = runs.some((r) => r.kind === 'oe') && !runs.some((r) => r.kind === 'underskab') ? 'under-bordkant' : 'over-bord';
    else if (opts.has('i-hoejskab')) def = 'i-hoejskab';
    else if (opts.has('i-overskab')) def = 'i-overskab';
  } else {
    if (lamp) def = opts.has('under-overskab') ? 'under-overskab' : null;
    else if (d.symbolId.startsWith('daase')) def = opts.has('oven-paa') ? 'oven-paa' : opts.has('i-underskab') ? 'i-underskab' : null;
  }
  return { options, def };
}

/** Højden for et symbol ved inventaret (null hvis stedet ikke findes her). */
export function furnitureHeight(sheet: Sheet, d: Device, place: FurniturePlace, settings: ProjectSettings, overWorktopMm = 200): number | null {
  const runs = runsAtDevice(sheet, d, settings).map((x) => x.run);
  const pick = (f: (r: FurnitureRun) => boolean) => runs.filter(f).sort((a, b) => b.topMm - a.topMm)[0];
  switch (place) {
    case 'over-bord': {
      const r = pick(hasWorktop);
      return r ? worktopTop(r) + overWorktopMm : null;
    }
    case 'under-bordkant': {
      const r = pick(hasWorktop);
      return r ? worktopTop(r) - 120 : null;
    }
    case 'i-underskab': {
      const r = pick(isBase);
      return r ? Math.round(r.bottomMm + (r.topMm - r.bottomMm) * 0.4) : null;
    }
    case 'i-overskab': {
      const r = pick(isWallCab);
      return r ? Math.round((r.bottomMm + r.topMm) / 2) : null;
    }
    case 'under-overskab': {
      const r = pick(isWallCab);
      return r ? r.bottomMm : null;
    }
    case 'i-hoejskab': {
      const r = pick((x) => x.kind === 'hoejskab');
      return r ? r.topMm - 300 : null;
    }
    case 'oven-paa': {
      const r = pick((x) => !isBase(x));
      return r ? r.topMm + 100 : null;
    }
    default:
      return null;
  }
}

/** Ret højden på symboler ved inventaret. Flyttes et symbol væk fra inventaret, mister det tilknytningen. */
export function syncFurnitureDevices(sheet: Draft<Sheet>, settings: ProjectSettings, overWorktopMm = 200) {
  if (!sheet.furniture?.length && !sheet.devices.some((d) => d.furniturePlace)) return;
  for (const d of sheet.devices) {
    const place = d.furniturePlace;
    if (!place || place === 'fri') continue;
    const h = furnitureHeight(sheet as Sheet, d as Device, place, settings, overWorktopMm);
    if (h === null) {
      delete d.furniturePlace;
      const def = getSymbol(d.symbolId).defaults?.mountingHeightMm;
      if (def !== undefined) d.props.mountingHeightMm = def;
      else delete d.props.mountingHeightMm;
      continue;
    }
    if (d.props.mountingHeightMm !== h) d.props.mountingHeightMm = h;
  }
}

/** Find væggens flade nær p, så en række kan sættes med bagkanten mod væggen. */
export function snapRunToWall(
  sheet: Sheet,
  p: Point,
  maxDist = 400,
): { point: Point; rotationDeg: number; side: 1 | -1 } | null {
  let best: { point: Point; rotationDeg: number; side: 1 | -1; dist: number } | null = null;
  for (const w of sheet.walls) {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const L = Math.hypot(dx, dy);
    if (L < 1) continue;
    const ux = dx / L;
    const uy = dy / L;
    const t = (p.x - w.a.x) * ux + (p.y - w.a.y) * uy;
    if (t < -50 || t > L + 50) continue;
    const off = -(p.x - w.a.x) * uy + (p.y - w.a.y) * ux; // fortegn: hvilken side af væggen
    const sideSign = off >= 0 ? 1 : -1;
    const faceDist = Math.abs(off) - w.thicknessMm / 2;
    if (faceDist < -5 || faceDist > maxDist) continue;
    if (!best || faceDist < best.dist) {
      // Punkt på væggens flade ud for p
      const q = { x: w.a.x + ux * t - uy * sideSign * (w.thicknessMm / 2), y: w.a.y + uy * t + ux * sideSign * (w.thicknessMm / 2) };
      // Normalen mod rummet = (−uy, ux)·sideSign; rækken går langs væggen (ux, uy) med side, så n = sideSign·(−uy, ux).
      best = { point: q, rotationDeg: (Math.atan2(uy, ux) * 180) / Math.PI, side: sideSign as 1 | -1, dist: faceDist };
    }
  }
  return best ? { point: best.point, rotationDeg: best.rotationDeg, side: best.side } : null;
}

/** Kanter at "klæbe" nye moduler til: enderne af eksisterende rækker af samme type. */
export function runEnds(sheet: Sheet, kind: FurnitureRun['kind']): { run: FurnitureRun; end: 'start' | 'slut'; at: Point }[] {
  return (sheet.furniture ?? [])
    .filter((r) => r.kind === kind)
    .flatMap((r) => {
      const f = runFrame(r);
      return [
        { run: r, end: 'start' as const, at: f.corners[0] },
        { run: r, end: 'slut' as const, at: f.corners[1] },
      ];
    });
}

/** Er rækken hængende (vist stiplet)? */
export const isHanging = (r: FurnitureRun) => !!FURNITURE_KINDS[r.kind].hanging;
