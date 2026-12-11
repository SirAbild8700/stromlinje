/**
 * Tavlens geometri (mm, origo øverst til venstre i kassen) og lederføring.
 *
 * Stile:
 * - 'lige':  korteste streg fra klemme til klemme (skematisk).
 * - 'bue':   bløde kurver, som løse ledere.
 * - 'bundt': vinkelrette, parallelle bundter med runde bukninger i mellemrummene mellem rækkerne og i siderne.
 * - 'kanal': som bundt, men lederne løber i kabelkanaler mellem rækkerne og i siderne.
 */
import type { BoardDesign, BoardItem, BoardTerminal, BoardWire, BoardWireStyle, Point } from '../model/types';
import { MODULE_MM, wireWidthMm } from './catalog';
import { sideDefs } from './terminals';

export const BODY_H = 90;
export const TERM_OFF = 36;
const WALL = 8;

export interface BoardGeom {
  W: number;
  H: number;
  side: number;
  top: number;
  railY: (row: number) => number;
  railX0: number;
  railX1: number;
  /** Mellemrum g (0 = over første række, rows = under sidste). */
  gap: (g: number) => { y0: number; y1: number; mid: number };
  leftLane: number;
  rightLane: number;
}

export function boardGeom(b: BoardDesign): BoardGeom {
  const side = b.ducts ? Math.max(b.ductMm, 25) + 22 : 45;
  const top = 70;
  const bottom = 80;
  const railX0 = side;
  const railX1 = side + b.modulesPerRow * MODULE_MM;
  const W = railX1 + side;
  const H = top + b.rows * b.railPitchMm + bottom;
  const railY = (r: number) => top + r * b.railPitchMm + b.railPitchMm / 2;
  const gap = (g: number) => {
    const y0 = g === 0 ? WALL : railY(g - 1) + BODY_H / 2;
    const y1 = g === b.rows ? H - WALL : railY(g) - BODY_H / 2;
    return { y0, y1, mid: (y0 + y1) / 2 };
  };
  return { W, H, side, top, railY, railX0, railX1, gap, leftLane: side / 2, rightLane: W - side / 2 };
}

export function itemRect(g: BoardGeom, it: BoardItem) {
  return { x: g.railX0 + it.pos * MODULE_MM, y: g.railY(it.row) - BODY_H / 2, w: it.width * MODULE_MM, h: BODY_H };
}

/** Klemmens placering og retningen lederen går ud ad (−1 = op, +1 = ned). */
export function terminalPos(b: BoardDesign, g: BoardGeom, t: BoardTerminal): { p: Point; dir: 1 | -1; gap: number } | null {
  if ('edge' in t) return t.edge === 'top' ? { p: { x: t.x, y: 0 }, dir: 1, gap: 0 } : { p: { x: t.x, y: g.H }, dir: -1, gap: b.rows };
  const it = b.items.find((x) => x.id === t.itemId);
  if (!it) return null;
  const x = terminalX(itemRect(g, it), it, t.side, t.pole);
  const y = g.railY(it.row) + (t.side === 'top' ? -TERM_OFF : TERM_OFF);
  return t.side === 'top' ? { p: { x, y }, dir: -1, gap: it.row } : { p: { x, y }, dir: 1, gap: it.row + 1 };
}

/** Klemmens x: jævnt fordelt over komponentens bredde efter klemmeplanen for siden. */
export function terminalX(r: { x: number; w: number }, it: BoardItem, side: 'top' | 'bottom', index: number): number {
  const n = Math.max(1, sideDefs(it, side).length);
  return r.x + ((Math.max(0, Math.min(index, n - 1)) + 0.5) * r.w) / n;
}

/** Alle klemmer på en komponent. */
export function itemTerminals(b: BoardDesign, g: BoardGeom, it: BoardItem): { t: BoardTerminal; p: Point }[] {
  const out: { t: BoardTerminal; p: Point }[] = [];
  for (const side of ['top', 'bottom'] as const)
    sideDefs(it, side).forEach((_, pole) => {
      const t: BoardTerminal = { itemId: it.id, side, pole };
      out.push({ t, p: terminalPos(b, g, t)!.p });
    });
  return out;
}

/** Hvor dybt et stykke af lederen ligger: foran (ved klemmerne), bag skinnen, i en kanal eller hen over komponenterne. */
export type WireDepth = 'front' | 'back' | 'duct' | 'over';

export interface WireRoute {
  points: Point[];
  d: string;
  length: number;
  /** Stykker, der ligger inde i en kabelkanal (tegnes dæmpet). */
  inDuct: boolean;
  style: BoardWireStyle;
  /** Dybde for hvert stykke mellem to punkter. */
  seg: WireDepth[];
  /** Punkter langs lederen (kurver er samplet). */
  sample: Point[];
  /** Sti for stykkerne bag skinnen (tegnes stiplet oven på komponenterne). */
  backD?: string;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const polyLen = (pts: Point[]) => pts.reduce((s, p, i) => (i ? s + dist(pts[i - 1], p) : 0), 0);

function dedupe(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (q && Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01) continue;
    out.push(p);
  }
  // Fjern punkter på lige linje
  return out.filter((p, i) => {
    if (i === 0 || i === out.length - 1) return true;
    const a = out[i - 1];
    const c = out[i + 1];
    return !((Math.abs(a.x - p.x) < 0.01 && Math.abs(p.x - c.x) < 0.01) || (Math.abs(a.y - p.y) < 0.01 && Math.abs(p.y - c.y) < 0.01));
  });
}

/** SVG-sti med runde hjørner. */
export function roundedPath(pts: Point[], r: number): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const p = pts[i];
    const c = pts[i + 1];
    const r1 = Math.min(r, dist(a, p) / 2, dist(p, c) / 2);
    const u = { x: (a.x - p.x) / (dist(a, p) || 1), y: (a.y - p.y) / (dist(a, p) || 1) };
    const v = { x: (c.x - p.x) / (dist(p, c) || 1), y: (c.y - p.y) / (dist(p, c) || 1) };
    d += ` L ${p.x + u.x * r1} ${p.y + u.y * r1} Q ${p.x} ${p.y} ${p.x + v.x * r1} ${p.y + v.y * r1}`;
  }
  const l = pts[pts.length - 1];
  return d + ` L ${l.x} ${l.y}`;
}

/** Kurve gennem punkterne (Catmull-Rom → kubiske Bézier-stykker). */
function smoothPath(pts: Point[], dirS: number, dirE: number): { d: string; sample: Point[] } {
  if (pts.length === 2) {
    const [s, e] = pts;
    const k = Math.max(30, Math.abs(e.y - s.y) * 0.5, Math.abs(e.x - s.x) * 0.25);
    const c1 = { x: s.x, y: s.y + dirS * k };
    const c2 = { x: e.x, y: e.y + dirE * k };
    return { d: `M ${s.x} ${s.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${e.x} ${e.y}`, sample: bezierSample(s, c1, c2, e) };
  }
  let d = `M ${pts[0].x} ${pts[0].y}`;
  const sample: Point[] = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? { x: pts[0].x, y: pts[0].y - dirS * 40 };
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? { x: p2.x, y: p2.y - dirE * 40 };
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p2.x} ${p2.y}`;
    sample.push(...bezierSample(p1, c1, c2, p2).slice(1));
  }
  return { d, sample };
}

function bezierSample(a: Point, b: Point, c: Point, e: Point, n = 24): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const m = 1 - t;
    out.push({
      x: m * m * m * a.x + 3 * m * m * t * b.x + 3 * m * t * t * c.x + t * t * t * e.x,
      y: m * m * m * a.y + 3 * m * m * t * b.y + 3 * m * t * t * c.y + t * t * t * e.y,
    });
  }
  return out;
}

/**
 * Flyt et knækpunkt. Knækpunkterne er rutens indre punkter. Ved vinkelrette stile holdes
 * naboerne på linje, og stykkerne ind til klemmerne forbliver lodrette.
 */
export function dragCorner(points: Point[], index: number, to: Point, ortho: boolean): Point[] {
  const pts = points.map((p) => ({ ...p }));
  if (index <= 0 || index >= pts.length - 1) return pts.slice(1, -1);
  if (!ortho) {
    pts[index] = to;
    return pts.slice(1, -1);
  }
  const last = pts.length - 1;
  const vertical = (a: Point, b: Point) => Math.abs(a.x - b.x) < 0.01;
  const prevV = vertical(pts[index - 1], pts[index]);
  const nextV = vertical(pts[index], pts[index + 1]);
  let x = to.x;
  let y = to.y;
  // Stykker ind til en klemme er lodrette – så ligger x fast.
  if ((index - 1 === 0 && prevV) || (index + 1 === last && nextV)) x = pts[index].x;
  pts[index] = { x, y };
  if (index - 1 > 0) {
    if (prevV) pts[index - 1].x = x;
    else pts[index - 1].y = y;
  }
  if (index + 1 < last) {
    if (nextV) pts[index + 1].x = x;
    else pts[index + 1].y = y;
  }
  return pts.slice(1, -1);
}

const KIND_ORDER: Record<string, number> = { PE: 0, N: 1, L1: 2, L2: 3, L3: 4, L: 5, 'DC+': 6, 'DC-': 7, styring: 8 };

/** Rute for alle ledere – parallelle baner fordeles, så bundterne bliver pæne. */
export function routeAll(b: BoardDesign, g: BoardGeom = boardGeom(b)): Map<string, WireRoute> {
  const out = new Map<string, WireRoute>();
  type Plan = { w: BoardWire; S: Point; E: Point; dS: number; dE: number; gS: number; gE: number; side: 'l' | 'r' | null; style: BoardWireStyle };
  const plans: Plan[] = [];
  for (const w of b.wires) {
    const s = terminalPos(b, g, w.from);
    const e = terminalPos(b, g, w.to);
    if (!s || !e) continue;
    const style = w.style ?? b.style;
    let side: Plan['side'] = null;
    if (s.gap !== e.gap) {
      const dl = Math.abs(s.p.x - g.leftLane) + Math.abs(e.p.x - g.leftLane);
      const dr = Math.abs(s.p.x - g.rightLane) + Math.abs(e.p.x - g.rightLane);
      side = dl <= dr ? 'l' : 'r';
    }
    plans.push({ w, S: s.p, E: e.p, dS: s.dir, dE: e.dir, gS: s.gap, gE: e.gap, side, style });
  }
  // Baner i hvert mellemrum og i siderne (kun ledere uden egne knækpunkter, stil bundt/kanal).
  const orth = plans.filter((p) => (p.style === 'bundt' || p.style === 'kanal' || p.style === 'bag') && !p.w.waypoints?.length);
  const laneY = new Map<string, number>();
  const laneX = new Map<string, number>();
  const byGap = new Map<number, Plan[]>();
  const add = (gi: number, p: Plan) => (byGap.get(gi) ?? byGap.set(gi, []).get(gi)!).push(p);
  for (const p of orth) {
    add(p.gS, p);
    if (p.gE !== p.gS) add(p.gE, p);
  }
  for (const [gi, ps] of byGap) {
    const gp = g.gap(gi);
    const duct = ps.some((p) => p.style === 'kanal') && b.ducts;
    const sorted = [...ps].sort((a, c) => (KIND_ORDER[a.w.kind] ?? 9) - (KIND_ORDER[c.w.kind] ?? 9) || Math.min(a.S.x, a.E.x) - Math.min(c.S.x, c.E.x));
    const room = Math.max(4, gp.y1 - gp.y0 - 8);
    const step = Math.min(duct ? 2.2 : 4, room / Math.max(1, sorted.length));
    sorted.forEach((p, i) => laneY.set(`${p.w.id}:${gi}`, gp.mid + (i - (sorted.length - 1) / 2) * step));
  }
  for (const sd of ['l', 'r'] as const) {
    const ps = orth.filter((p) => p.side === sd && p.style !== 'bag').sort((a, c) => (KIND_ORDER[a.w.kind] ?? 9) - (KIND_ORDER[c.w.kind] ?? 9));
    const base = sd === 'l' ? g.leftLane : g.rightLane;
    const step = Math.min(3.5, (g.side - 12) / Math.max(1, ps.length));
    ps.forEach((p, i) => laneX.set(p.w.id, base + (sd === 'l' ? 1 : -1) * (i - (ps.length - 1) / 2) * step));
  }
  for (const p of plans) {
    const wps = p.w.waypoints ?? [];
    let pts: Point[];
    let d: string;
    let sample: Point[];
    if (p.style === 'lige') {
      pts = [p.S, ...wps, p.E];
      d = 'M ' + pts.map((q) => `${q.x} ${q.y}`).join(' L ');
      sample = pts;
    } else if (p.style === 'bue') {
      const sm = smoothPath([p.S, ...wps, p.E], p.dS, p.dE);
      pts = [p.S, ...wps, p.E];
      d = sm.d;
      sample = sm.sample;
    } else {
      if (wps.length) pts = dedupe([p.S, ...wps, p.E]);
      else {
        const yS = laneY.get(`${p.w.id}:${p.gS}`) ?? g.gap(p.gS).mid;
        const yE = laneY.get(`${p.w.id}:${p.gE}`) ?? g.gap(p.gE).mid;
        if (p.gS === p.gE) pts = dedupe([p.S, { x: p.S.x, y: yS }, { x: p.E.x, y: yS }, p.E]);
        else if (p.style === 'bag') {
          // Lodret bag skinnerne til den anden række, vandret i dens mellemrum.
          pts = dedupe([p.S, { x: p.S.x, y: yS }, { x: p.S.x, y: yE }, { x: p.E.x, y: yE }, p.E]);
        } else {
          const x = laneX.get(p.w.id) ?? (p.side === 'l' ? g.leftLane : g.rightLane);
          pts = dedupe([p.S, { x: p.S.x, y: yS }, { x, y: yS }, { x, y: yE }, { x: p.E.x, y: yE }, p.E]);
        }
      }
      d = roundedPath(pts, p.style === 'kanal' ? 3 : 7);
      sample = pts;
    }
    // Dybde pr. stykke
    const nSeg = Math.max(0, pts.length - 1);
    let seg: WireDepth[];
    if (p.style === 'lige' || p.style === 'bue') seg = Array(nSeg).fill('over');
    else if (p.style === 'kanal' && b.ducts) seg = Array.from({ length: nSeg }, (_, i) => (i === 0 || i === nSeg - 1 ? 'front' : 'duct'));
    else if (p.style === 'bag') {
      // Et lodret stykke, der krydser en skinne, ligger bag skinnen.
      seg = Array.from({ length: nSeg }, (_, i) => {
        const a = pts[i];
        const c = pts[i + 1];
        const vertical = Math.abs(a.x - c.x) < 0.01;
        const y0 = Math.min(a.y, c.y);
        const y1 = Math.max(a.y, c.y);
        const crosses = Array.from({ length: b.rows }, (_, r) => g.railY(r)).some((ry) => ry > y0 + 1 && ry < y1 - 1);
        return vertical && crosses && a.x > g.railX0 - 2 && a.x < g.railX1 + 2 ? 'back' : 'front';
      });
    } else seg = Array(nSeg).fill('front');
    const backParts = seg.map((s, i) => (s === 'back' ? `M ${pts[i].x} ${pts[i].y} L ${pts[i + 1].x} ${pts[i + 1].y}` : '')).filter(Boolean);
    out.set(p.w.id, {
      points: pts,
      d,
      length: polyLen(sample),
      inDuct: p.style === 'kanal' && b.ducts,
      style: p.style,
      seg,
      sample,
      backD: backParts.length ? backParts.join(' ') : undefined,
    });
  }
  return out;
}

/** Dybder (mm fra bagpladen) for tavlen i 3D. */
export function boardDepths(b: BoardDesign) {
  const plate = 3;
  const rail = Math.max(12, Math.min(b.railStandoffMm ?? 25, b.depthMm - 40));
  const devBase = rail + 45;
  const devFront = rail + 65;
  return {
    plate,
    /** Forsiden af DIN-skinnen. */
    rail,
    railBack: rail - 7.5,
    devBase,
    devFront,
    terminal: rail + 32,
    back: (plate + rail - 7.5) / 2,
    duct: Math.min(rail + 30, b.depthMm - 15) / 2 + plate / 2,
    ductFront: Math.min(rail + 30, b.depthMm - 15),
    over: devFront + 8,
  };
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

/** Lederens forløb i 3D (mm; y nedad som i tegningen, z fra bagpladen). */
export function wire3d(b: BoardDesign, g: BoardGeom, r: WireRoute): Point3[] {
  const D = boardDepths(b);
  const Z: Record<WireDepth, number> = { front: D.terminal, back: D.back, duct: D.duct, over: D.over };
  const pts = r.style === 'bue' ? r.sample : r.points;
  if (pts.length < 2) return [];
  const out: Point3[] = [];
  const S = pts[0];
  const E = pts[pts.length - 1];
  // Ind udefra gennem kassens top/bund
  if (S.y <= 0.01) out.push({ x: S.x, y: -40, z: D.terminal });
  if (S.y >= g.H - 0.01) out.push({ x: S.x, y: g.H + 40, z: D.terminal });
  if (r.style === 'bue' || r.style === 'lige') {
    // Ud af klemmen, hen over komponenterne og ned i den anden klemme.
    const total = polyLen(pts);
    let acc = 0;
    pts.forEach((p, i) => {
      if (i) acc += dist(pts[i - 1], p);
      const t = total ? acc / total : 0;
      const blend = Math.min(1, Math.min(t, 1 - t) / 0.12);
      out.push({ x: p.x, y: p.y, z: D.terminal + (D.over - D.terminal) * blend });
    });
  } else {
    let z = D.terminal;
    out.push({ x: S.x, y: S.y, z });
    for (let i = 0; i < pts.length - 1; i++) {
      const zi = Z[r.seg[i] ?? 'front'];
      if (Math.abs(zi - z) > 0.01) {
        out.push({ x: pts[i].x, y: pts[i].y, z: zi });
        z = zi;
      }
      out.push({ x: pts[i + 1].x, y: pts[i + 1].y, z });
    }
    if (Math.abs(z - D.terminal) > 0.01) out.push({ x: E.x, y: E.y, z: D.terminal });
  }
  if (E.y <= 0.01) out.push({ x: E.x, y: -40, z: D.terminal });
  if (E.y >= g.H - 0.01) out.push({ x: E.x, y: g.H + 40, z: D.terminal });
  // Fjern dobbelte punkter
  return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y, p.z - out[i - 1].z) > 0.01);
}

/** Kabelkanaler: vandrette i mellemrummene og lodrette i siderne. */
export function ductRects(b: BoardDesign, g: BoardGeom): { x: number; y: number; w: number; h: number }[] {
  if (!b.ducts) return [];
  const out = [];
  const w = Math.min(b.ductMm, g.side - 12);
  for (let gi = 0; gi <= b.rows; gi++) {
    const gp = g.gap(gi);
    const h = Math.min(b.ductMm, gp.y1 - gp.y0 - 6);
    if (h > 8) out.push({ x: g.leftLane - w / 2, y: gp.mid - h / 2, w: g.rightLane - g.leftLane + w, h });
  }
  out.push({ x: g.leftLane - w / 2, y: WALL + 4, w, h: g.H - 2 * WALL - 8 });
  out.push({ x: g.rightLane - w / 2, y: WALL + 4, w, h: g.H - 2 * WALL - 8 });
  return out;
}

export const wireStroke = (cs: number) => wireWidthMm(cs);
