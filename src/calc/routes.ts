/**
 * Føringsveje og fastgørelse: kabelclips/-bøjler/-binder, kabelkanal (fælles for kabler i samme kanal,
 * hjørner, T-stykker, endestykker, skruer og rawlplugs, størrelse og fyldning), installationsrør (meter pr. Ø
 * og rørclips ved synlig føring) og kabelbakke (fælles meter og ophæng). Værdierne i tabellen 'foeringsveje'.
 */
import { cableLength } from '../model/cable';
import { cableRouteHeight, deviceHeight } from '../model/heights';
import type { Cable, CableSpec, Point, ProjectSettings, Sheet } from '../model/types';
import { RP, type Tables } from './tables';

// --- Kataloger ------------------------------------------------------------------------

/** Kabelkanaler (udvendig bredde × højde, mm). Indvendigt areal regnes med 1 mm gods. */
export const DUCT_SIZES = [
  { id: '15×15', w: 15, h: 15 },
  { id: '20×20', w: 20, h: 20 },
  { id: '15×30', w: 15, h: 30 },
  { id: '30×30', w: 30, h: 30 },
  { id: '20×40', w: 20, h: 40 },
  { id: '40×40', w: 40, h: 40 },
  { id: '40×60', w: 40, h: 60 },
  { id: '60×60', w: 60, h: 60 },
  { id: '60×90', w: 60, h: 90 },
];
export const ductInnerArea = (id: string) => {
  const d = DUCT_SIZES.find((x) => x.id === id);
  return d ? (d.w - 2) * (d.h - 2) : 0;
};

/** Installationsrør (flex): udvendig Ø → indvendig Ø (mm), vejledende. */
export const CONDUIT_SIZES = [
  { d: 16, inner: 11.3 },
  { d: 20, inner: 14.5 },
  { d: 25, inner: 18.6 },
  { d: 32, inner: 24.6 },
  { d: 40, inner: 31.6 },
];
export const DEFAULT_CONDUIT_MM = 20;
export const conduitInner = (d: number) => CONDUIT_SIZES.find((x) => x.d === d)?.inner ?? d * 0.72;

/** Tabellen 'foeringsveje'. */
export const RF = {
  ductPieceM: 0,
  ductScrewMm: 1,
  ductFillPct: 2,
  conduitClipMm: 3,
  conduitRatioPct: 4,
  trayPieceM: 5,
  trayHangerMm: 6,
  sameRunMm: 7,
} as const;

/** Kablets ydre diameter (mm): angivet, ellers et vejledende skøn ud fra ledere og tværsnit. */
export function cableOuterDiameter(spec: CableSpec): number {
  if (spec.outerDiameterMm) return spec.outerDiameterMm;
  if (spec.kind === 'data') return 6.5;
  if (spec.kind === 'antenne') return 7;
  const A = Math.max(0.05, spec.crossSectionMm2);
  const n = Math.max(1, Math.round(spec.cores));
  const weak = spec.kind === 'svagstrøm';
  const ins = weak ? 0.5 : A <= 6 ? 0.8 : A <= 25 ? 1.0 : 1.2;
  const core = 1.13 * Math.sqrt(A) + 2 * ins;
  const bundle = n <= 7 ? [1, 1, 2, 2.15, 2.42, 2.7, 3, 3][n] : 3 + (n - 7) * 0.2;
  const sheath = weak ? 0.6 : 1.5;
  return Math.round((core * bundle + 2 * sheath) * 10) / 10;
}
const cableArea = (spec: CableSpec) => (Math.PI / 4) * cableOuterDiameter(spec) ** 2;

// --- Kabelclips m.m. -------------------------------------------------------------------

export const CLIP_METHODS = new Set(['kabelclips', 'sømclips', 'kabelbøjle', 'kabelbinder']);

export interface ClipCount {
  count: number;
  horizontalMm: number;
  verticalMm: number;
  /** Afstandene er standard (tabellens største afstand), fordi de ikke er angivet. */
  defaultH: boolean;
  defaultV: boolean;
}

/** Antal fastgørelser for et kabel (null, hvis metoden ikke tælles). Uden afstand bruges tabellens største afstand. */
export function clipCount(c: Cable, settings: ProjectSettings, sheet: Sheet, T: Tables): ClipCount | null {
  if (!CLIP_METHODS.has(c.fastening.method)) return null;
  const l = cableLength(c, settings, sheet);
  const h = c.fastening.horizontalSpacingMm || T.rule(RP.fixMaxHorizontal);
  const v = c.fastening.verticalSpacingMm || T.rule(RP.fixMaxVertical);
  let count = Math.ceil(l.planMm / h) + 1;
  if (l.verticalMm > 0) count += Math.ceil(l.verticalMm / v);
  return { count, horizontalMm: h, verticalMm: v, defaultH: !c.fastening.horizontalSpacingMm, defaultV: !c.fastening.verticalSpacingMm };
}

// --- Fælles løb (kanal og bakke) --------------------------------------------------------

interface Seg {
  cable: Cable;
  a: Point;
  b: Point;
}

interface Line {
  ux: number;
  uy: number;
  off: number;
  items: { cable: Cable; s: number; e: number }[];
}

/** Lodret nedføring i kanalen ved et symbol. */
interface Drop {
  at: Point;
  lengthMm: number;
  cables: Cable[];
}

export interface DuctNetwork {
  size: string;
  /** Vandrette løb + nedføringer (mm). */
  lengthMm: number;
  corners: number;
  tees: number;
  crosses: number;
  ends: number;
  screws: number;
  /** Største fyldning (%) og antal kredse samme sted. */
  fillPct: number;
  circuits: number;
}

export interface DuctResult {
  networks: DuctNetwork[];
  /** Pr. kabel: kanalens størrelse, største fyldning og antal kredse langs kablet. */
  perCable: Map<string, { size: string; fillPct: number; circuits: number; auto: boolean }>;
}

export interface TrayResult {
  lengthMm: number;
  hangers: number;
  perCable: Map<string, { sharedMm: number; cables: number }>;
}

function groupLines(segs: Seg[], tol: number): Line[] {
  const lines: Line[] = [];
  for (const sg of segs) {
    let dx = sg.b.x - sg.a.x;
    let dy = sg.b.y - sg.a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    dx /= len;
    dy /= len;
    // Retning uden fortegn
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) (dx = -dx), (dy = -dy);
    const off = -dy * sg.a.x + dx * sg.a.y;
    let line = lines.find((l) => Math.abs(l.ux * dy - l.uy * dx) < 0.02 && l.ux * dx + l.uy * dy > 0 && Math.abs(-l.uy * sg.a.x + l.ux * sg.a.y - l.off) < tol);
    if (!line) lines.push((line = { ux: dx, uy: dy, off, items: [] }));
    const s0 = line.ux * sg.a.x + line.uy * sg.a.y;
    const s1 = line.ux * sg.b.x + line.uy * sg.b.y;
    line.items.push({ cable: sg.cable, s: Math.min(s0, s1), e: Math.max(s0, s1) });
  }
  return lines;
}

/** Sammenhængende stykker af en linje og de kabler, der ligger i hvert delstykke. */
function lineRuns(line: Line, tol: number) {
  const runs: { s: number; e: number; parts: { s: number; e: number; cables: Cable[] }[] }[] = [];
  const items = [...line.items].sort((a, b) => a.s - b.s);
  for (const it of items) {
    const last = runs[runs.length - 1];
    if (last && it.s <= last.e + tol) last.e = Math.max(last.e, it.e);
    else runs.push({ s: it.s, e: it.e, parts: [] });
  }
  for (const r of runs) {
    const cuts = [...new Set(items.filter((i) => i.e >= r.s && i.s <= r.e).flatMap((i) => [i.s, i.e]))].sort((a, b) => a - b);
    for (let k = 0; k < cuts.length - 1; k++) {
      const m = (cuts[k] + cuts[k + 1]) / 2;
      const cables = items.filter((i) => i.s <= m && i.e >= m).map((i) => i.cable);
      if (cables.length) r.parts.push({ s: cuts[k], e: cuts[k + 1], cables });
    }
  }
  return runs;
}

const circuitsOf = (cables: Cable[]) => new Set(cables.filter((c) => c.spec.kind === 'stærkstrøm').map((c) => c.groupId ?? c.id)).size;

/** Kabelkanal: fælles løb, størrelse, fittings og fyldning for et ark. */
export function ductPlan(sheet: Sheet, settings: ProjectSettings, T: Tables): DuctResult {
  const F = (i: number) => T.get('foeringsveje').values[i][0];
  const tol = F(RF.sameRunMm);
  const maxFill = F(RF.ductFillPct) / 100;
  const cables = sheet.cables.filter((c) => c.routing === 'i kabelkanal' && c.points.length >= 2);
  const perCable: DuctResult['perCable'] = new Map();
  if (!cables.length) return { networks: [], perCable };
  const segs: Seg[] = cables.flatMap((c) => c.points.slice(1).map((b, i) => ({ cable: c, a: c.points[i], b })));
  const lines = groupLines(segs, tol);
  // Størrelse pr. linje: den største valgte, ellers den mindste, der kan rumme kablerne.
  const sizeFor = (cs: Cable[], maxArea: number) => {
    const chosen = cs.map((c) => c.containment?.ductSize).filter((x): x is string => !!x && ductInnerArea(x) > 0);
    if (chosen.length) return { id: chosen.sort((a, b) => ductInnerArea(b) - ductInnerArea(a))[0], auto: false };
    const fit = [...DUCT_SIZES].sort((a, b) => ductInnerArea(a.id) - ductInnerArea(b.id)).find((d) => ductInnerArea(d.id) * maxFill >= maxArea);
    return { id: fit?.id ?? DUCT_SIZES[DUCT_SIZES.length - 1].id, auto: true };
  };
  type Run = { size: string; a: Point; b: Point; len: number; fill: number; circuits: number };
  const runs: Run[] = [];
  const note = (c: Cable, size: string, fill: number, circuits: number, auto: boolean) => {
    const p = perCable.get(c.id);
    if (!p || fill > p.fillPct) perCable.set(c.id, { size, fillPct: fill, circuits: Math.max(circuits, p?.circuits ?? 0), auto });
    else if (circuits > p.circuits) p.circuits = circuits;
  };
  for (const line of lines) {
    for (const r of lineRuns(line, tol)) {
      const maxArea = Math.max(...r.parts.map((p) => p.cables.reduce((s, c) => s + cableArea(c.spec), 0)));
      const all = [...new Set(r.parts.flatMap((p) => p.cables))];
      const size = sizeFor(all, maxArea);
      const inner = ductInnerArea(size.id);
      let fillMax = 0;
      let circMax = 0;
      for (const p of r.parts) {
        const fill = (p.cables.reduce((s, c) => s + cableArea(c.spec), 0) / inner) * 100;
        const circ = circuitsOf(p.cables);
        fillMax = Math.max(fillMax, fill);
        circMax = Math.max(circMax, circ);
        for (const c of p.cables) note(c, size.id, fill, circ, size.auto);
      }
      const pt = (s: number) => ({ x: line.ux * s - line.uy * line.off, y: line.uy * s + line.ux * line.off });
      runs.push({ size: size.id, a: pt(r.s), b: pt(r.e), len: r.e - r.s, fill: fillMax, circuits: circMax });
    }
  }
  // Nedføringer ved symbolerne (kanal fra føringshøjden ned/op til symbolet)
  const drops: Drop[] = [];
  for (const c of cables) {
    const route = cableRouteHeight(c, settings, sheet);
    for (const [id, end] of [
      [c.fromDeviceId, c.points[0]],
      [c.toDeviceId, c.points[c.points.length - 1]],
    ] as const) {
      const d = id ? sheet.devices.find((x) => x.id === id) : undefined;
      if (!d) continue;
      const v = Math.abs(route - deviceHeight(d, settings));
      if (v < tol) continue;
      const at = end;
      const hit = drops.find((x) => Math.hypot(x.at.x - at.x, x.at.y - at.y) < tol);
      if (hit) {
        hit.lengthMm = Math.max(hit.lengthMm, v);
        if (!hit.cables.includes(c)) hit.cables.push(c);
      } else drops.push({ at, lengthMm: v, cables: [c] });
    }
  }
  const horizRuns = [...runs];
  /** Vandret løb, der går gennem eller ender i punktet p (nedføringen fortsætter i samme kanal). */
  const runAt = (p: Point) =>
    horizRuns
      .filter((r) => {
        const dx = r.b.x - r.a.x;
        const dy = r.b.y - r.a.y;
        const L = Math.hypot(dx, dy) || 1;
        const t = ((p.x - r.a.x) * dx + (p.y - r.a.y) * dy) / L;
        const off = Math.abs(-(p.x - r.a.x) * dy + (p.y - r.a.y) * dx) / L;
        return off < tol && t > -tol && t < L + tol;
      })
      .sort((a, b) => ductInnerArea(b.size) - ductInnerArea(a.size))[0];
  for (const d of drops) {
    const area = d.cables.reduce((s, c) => s + cableArea(c.spec), 0);
    const chosen = d.cables.some((c) => c.containment?.ductSize);
    const host = chosen ? undefined : runAt(d.at);
    const size = host ? { id: host.size, auto: true } : sizeFor(d.cables, area);
    const fill = (area / ductInnerArea(size.id)) * 100;
    for (const c of d.cables) note(c, size.id, fill, circuitsOf(d.cables), size.auto);
    runs.push({ size: size.id, a: d.at, b: d.at, len: d.lengthMm, fill, circuits: circuitsOf(d.cables) });
  }
  // Knudepunkter: retninger, der mødes samme sted → hjørne, T, kryds eller ende.
  type Node = { p: Point; dirs: { x: number; y: number; z: number }[]; size: string; device: boolean };
  const nodes: Node[] = [];
  const nodeAt = (p: Point, size: string) => {
    let n = nodes.find((x) => Math.hypot(x.p.x - p.x, x.p.y - p.y) < tol);
    if (!n) nodes.push((n = { p, dirs: [], size, device: false }));
    if (ductInnerArea(size) > ductInnerArea(n.size)) n.size = size;
    return n;
  };
  const addDir = (n: Node, d: { x: number; y: number; z: number }) => {
    if (!n.dirs.some((x) => x.x * d.x + x.y * d.y + x.z * d.z > 0.99)) n.dirs.push(d);
  };
  const horiz = runs.filter((r) => r.a !== r.b);
  const sizeOfNode = (n: Node, size: string) => {
    if (ductInnerArea(size) > ductInnerArea(n.size)) n.size = size;
  };
  for (const r of horiz) {
    const ux = (r.b.x - r.a.x) / r.len;
    const uy = (r.b.y - r.a.y) / r.len;
    addDir(nodeAt(r.a, r.size), { x: ux, y: uy, z: 0 });
    addDir(nodeAt(r.b, r.size), { x: -ux, y: -uy, z: 0 });
  }
  for (const d of drops) addDir(nodeAt(d.at, runs.find((r) => r.a === d.at && r.b === d.at)?.size ?? DUCT_SIZES[1].id), { x: 0, y: 0, z: -1 });
  // Knuder midt på et andet løb (T-stykke)
  for (const n of nodes) {
    for (const r of horiz) {
      const ux = (r.b.x - r.a.x) / r.len;
      const uy = (r.b.y - r.a.y) / r.len;
      const t = (n.p.x - r.a.x) * ux + (n.p.y - r.a.y) * uy;
      const off = Math.abs(-(n.p.x - r.a.x) * uy + (n.p.y - r.a.y) * ux);
      if (off < tol && t > tol && t < r.len - tol) {
        addDir(n, { x: ux, y: uy, z: 0 });
        addDir(n, { x: -ux, y: -uy, z: 0 });
        sizeOfNode(n, r.size);
      }
    }
  }
  // Symboler i kanalens ende (kanalen går ind i dåsen) – ingen endestykke der.
  for (const c of cables)
    for (const [id, end] of [
      [c.fromDeviceId, c.points[0]],
      [c.toDeviceId, c.points[c.points.length - 1]],
    ] as const)
      if (id) {
        const n = nodes.find((x) => Math.hypot(x.p.x - end.x, x.p.y - end.y) < tol);
        if (n) n.device = true;
      }
  const bySize = new Map<string, DuctNetwork>();
  const net = (size: string) => {
    let x = bySize.get(size);
    if (!x) bySize.set(size, (x = { size, lengthMm: 0, corners: 0, tees: 0, crosses: 0, ends: 0, screws: 0, fillPct: 0, circuits: 0 }));
    return x;
  };
  const screwMm = F(RF.ductScrewMm);
  for (const r of runs) {
    const x = net(r.size);
    x.lengthMm += r.len;
    x.screws += Math.ceil(r.len / screwMm) + 1;
    x.fillPct = Math.max(x.fillPct, r.fill);
    x.circuits = Math.max(x.circuits, r.circuits);
  }
  for (const n of nodes) {
    const x = net(n.size);
    const k = n.dirs.length;
    if (k === 1) {
      // Et løb, der ender uden symbol (eller toppen af en nedføring uden vandret kanal) → endestykke.
      if (n.dirs[0].z !== 0 || !n.device) x.ends++;
    } else if (k === 2) {
      const [a, b] = n.dirs;
      if (a.x * b.x + a.y * b.y + a.z * b.z > -0.99) x.corners++;
    } else if (k === 3) x.tees++;
    else if (k >= 4) x.crosses++;
  }
  return { networks: [...bySize.values()].filter((x) => x.lengthMm > 0).sort((a, b) => ductInnerArea(a.size) - ductInnerArea(b.size)), perCable };
}

/** Kabelbakke: fælles vandrette løb og ophæng. */
export function trayPlan(sheet: Sheet, T: Tables): TrayResult {
  const F = (i: number) => T.get('foeringsveje').values[i][0];
  const tol = F(RF.sameRunMm);
  const cables = sheet.cables.filter((c) => c.routing === 'på kabelbakke' && c.points.length >= 2);
  const perCable: TrayResult['perCable'] = new Map();
  let lengthMm = 0;
  let hangers = 0;
  const segs: Seg[] = cables.flatMap((c) => c.points.slice(1).map((b, i) => ({ cable: c, a: c.points[i], b })));
  for (const line of groupLines(segs, tol)) {
    for (const r of lineRuns(line, tol)) {
      const len = r.e - r.s;
      lengthMm += len;
      hangers += Math.ceil(len / F(RF.trayHangerMm)) + 1;
      const all = [...new Set(r.parts.flatMap((p) => p.cables))];
      for (const c of all) {
        const p = perCable.get(c.id) ?? { sharedMm: 0, cables: 0 };
        p.sharedMm += len;
        p.cables = Math.max(p.cables, all.length);
        perCable.set(c.id, p);
      }
    }
  }
  return { lengthMm, hangers, perCable };
}

/** Installationsrør for et kabel: længde, Ø og rørclips (synlig føring). */
export function conduitFor(c: Cable, settings: ProjectSettings, sheet: Sheet, T: Tables): { d: number; lengthMm: number; clips: number; ratioPct: number } | null {
  if (c.routing !== 'i installationsrør') return null;
  const F = (i: number) => T.get('foeringsveje').values[i][0];
  const l = cableLength(c, settings, sheet);
  const lengthMm = l.planMm + l.verticalMm;
  const d = c.containment?.conduitMm ?? DEFAULT_CONDUIT_MM;
  const clips = c.containment?.conduitSurface ? Math.ceil(lengthMm / F(RF.conduitClipMm)) + 1 : 0;
  return { d, lengthMm, clips, ratioPct: (cableOuterDiameter(c.spec) / conduitInner(d)) * 100 };
}
