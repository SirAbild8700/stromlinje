/**
 * Rumplan → vægge og rum på arket.
 *
 * Væggene findes som "bånd" langs rummenes sider (mellem to rum eller ydervæg ud mod det fri).
 * Båndene forlænges gennem vægområdet, samles og får gering i hjørner og lige ender ved T-samlinger.
 * Når planen ændres, flyttes symboler, kabler, tekster, døre og vinduer med deres rum.
 */
import { getSymbol } from '../symbols/library';
import { newId } from '../model/ids';
import { pointOnWall, wallFrame, clampOpeningOffset } from '../model/walls';
import { distanceToPolyline, pointInPolygon } from '../model/geometry';
import type { PlanSide, Point, Room, RoomPlan, Sheet, Wall, WallKind } from '../model/types';
import { OPPOSITE, planCells, solvePlan, type CellRect, type PlanSolution } from './solve';

const EPS = 0.5;

interface Strip {
  /** 'v': lodret væg (bånd i x), 'h': vandret væg (bånd i y). */
  o: 'h' | 'v';
  c0: number;
  c1: number;
  s0: number;
  s1: number;
  kind: WallKind;
  /** Hvor væggen kommer fra: 'link:<id>' eller 'side:<celle>:<side>'. */
  src: string[];
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function uniqSorted(vals: number[]): number[] {
  const s = [...vals].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of s) if (!out.length || v - out[out.length - 1] > EPS) out.push(v);
  return out;
}

function nearestIdx(arr: number[], v: number): number {
  let lo = 0;
  let hi = arr.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= v) lo = mid;
    else hi = mid;
  }
  return Math.abs(arr[lo] - v) <= Math.abs(arr[hi] - v) ? lo : hi;
}

/** Klassificering af planen i et komprimeret gitter: rum, væg eller udenfor. */
class PlanGrid {
  xs: number[];
  ys: number[];
  cls: Uint8Array; // 0 = udenfor, 1 = væg, 2 = rum
  constructor(foot: Box[], rooms: Box[]) {
    this.xs = uniqSorted([...foot, ...rooms].flatMap((b) => [b.x0, b.x1]));
    this.ys = uniqSorted([...foot, ...rooms].flatMap((b) => [b.y0, b.y1]));
    const nx = Math.max(0, this.xs.length - 1);
    const ny = Math.max(0, this.ys.length - 1);
    this.cls = new Uint8Array(nx * ny);
    const inside = (b: Box, x: number, y: number) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (this.xs[i] + this.xs[i + 1]) / 2;
        const y = (this.ys[j] + this.ys[j + 1]) / 2;
        this.cls[j * nx + i] = rooms.some((b) => inside(b, x, y)) ? 2 : foot.some((b) => inside(b, x, y)) ? 1 : 0;
      }
  }
  get nx() {
    return this.xs.length - 1;
  }
  at(i: number, j: number): number {
    if (i < 0 || j < 0 || i >= this.nx || j >= this.ys.length - 1) return 0;
    return this.cls[j * this.nx + i];
  }
  classify(p: Point): number {
    if (p.x <= this.xs[0] || p.x >= this.xs[this.xs.length - 1] || p.y <= this.ys[0] || p.y >= this.ys[this.ys.length - 1]) return 0;
    let i = 0;
    while (i < this.nx - 1 && this.xs[i + 1] <= p.x) i++;
    let j = 0;
    while (j < this.ys.length - 2 && this.ys[j + 1] <= p.y) j++;
    return this.at(i, j);
  }
  claimed: Int32Array | null = null;
  private idxRange(arr: number[], a: number, b: number): [number, number] {
    return [nearestIdx(arr, a), nearestIdx(arr, b)];
  }
  /** Ledigt vægfelt? */
  free(i: number, j: number): boolean {
    return this.at(i, j) === 1 && this.claimed![j * this.nx + i] < 0;
  }
  /** Er en række/søjle af båndet ledig væg? k = indeks langs båndet. */
  private sliceFree(o: 'h' | 'v', k: number, c0: number, c1: number): boolean {
    if (c1 <= c0) return false;
    for (let c = c0; c < c1; c++) if (!(o === 'h' ? this.free(k, c) : this.free(c, k))) return false;
    return true;
  }
  private claimSlice(o: 'h' | 'v', k: number, c0: number, c1: number, id: number) {
    for (let c = c0; c < c1; c++) this.claimed![o === 'h' ? c * this.nx + k : k * this.nx + c] = id;
  }
  /**
   * Hvert bånd får de ledige vægfelter langs sig og forlænges gennem ledigt vægområde.
   * Et bånd, hvor dele allerede er taget, deles op.
   */
  claimAll(seeds: Strip[]): Strip[] {
    this.claimed = new Int32Array(this.cls.length).fill(-1);
    const out: Strip[] = [];
    for (const seed of seeds) {
      const cross = seed.o === 'h' ? this.ys : this.xs;
      const along = seed.o === 'h' ? this.xs : this.ys;
      const [c0, c1] = this.idxRange(cross, seed.c0, seed.c1);
      const [k0, k1] = this.idxRange(along, seed.s0, seed.s1);
      // Del i ledige stykker
      const parts: [number, number][] = [];
      let start = -1;
      for (let k = k0; k <= k1; k++) {
        const ok = k < k1 && this.sliceFree(seed.o, k, c0, c1);
        if (ok && start < 0) start = k;
        if (!ok && start >= 0) {
          parts.push([start, k]);
          start = -1;
        }
      }
      for (const [p0, p1] of parts) {
        const id = out.length;
        for (let k = p0; k < p1; k++) this.claimSlice(seed.o, k, c0, c1, id);
        let a = p0;
        let b = p1;
        while (a > 0 && this.sliceFree(seed.o, a - 1, c0, c1)) this.claimSlice(seed.o, --a, c0, c1, id);
        while (b < along.length - 1 && this.sliceFree(seed.o, b, c0, c1)) this.claimSlice(seed.o, b++, c0, c1, id);
        out.push({ o: seed.o, c0: cross[c0], c1: cross[c1], s0: along[a], s1: along[b], kind: seed.kind, src: [...seed.src] });
      }
    }
    return out;
  }
  /** Vægfelter, som intet bånd har taget – samles i rektangler. */
  leftovers(): Strip[] {
    const out: Strip[] = [];
    const nx = this.nx;
    const ny = this.ys.length - 1;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (!this.free(i, j)) continue;
        let i1 = i + 1;
        while (i1 < nx && this.free(i1, j)) i1++;
        let j1 = j + 1;
        const rowFree = (jj: number) => {
          for (let ii = i; ii < i1; ii++) if (!this.free(ii, jj)) return false;
          return true;
        };
        while (j1 < ny && rowFree(j1)) j1++;
        let outside = false;
        for (let jj = j; jj < j1; jj++) for (let ii = i; ii < i1; ii++) {
          this.claimed![jj * nx + ii] = 1e9;
          if (this.at(ii - 1, jj) === 0 || this.at(ii + 1, jj) === 0 || this.at(ii, jj - 1) === 0 || this.at(ii, jj + 1) === 0) outside = true;
        }
        const w = this.xs[i1] - this.xs[i];
        const h = this.ys[j1] - this.ys[j];
        const kind: WallKind = outside ? 'ydervæg' : 'indervæg';
        out.push(
          w >= h
            ? { o: 'h', c0: this.ys[j], c1: this.ys[j1], s0: this.xs[i], s1: this.xs[i1], kind, src: [] }
            : { o: 'v', c0: this.xs[i], c1: this.xs[i1], s0: this.ys[j], s1: this.ys[j1], kind, src: [] },
        );
      }
    return out;
  }
}

/** Trækker intervaller fra et interval. */
function subtractIntervals(from: [number, number], cut: [number, number][]): [number, number][] {
  let parts: [number, number][] = [from];
  for (const [c0, c1] of cut) {
    const next: [number, number][] = [];
    for (const [a, b] of parts) {
      if (c1 <= a + EPS || c0 >= b - EPS) next.push([a, b]);
      else {
        if (c0 > a + EPS) next.push([a, c0]);
        if (c1 < b - EPS) next.push([c1, b]);
      }
    }
    parts = next;
  }
  return parts.filter(([a, b]) => b - a > 1);
}

const box = (r: CellRect, grow = 0): Box => ({ x0: r.x - grow, y0: r.y - grow, x1: r.x + r.w + grow, y1: r.y + r.d + grow });

/** Find væggene (som bånd) ud fra en løsning. Båndene overlapper ikke hinanden. */
export function planStrips(sol: PlanSolution): Strip[] {
  const T = sol.exteriorMm;
  const cells = [...sol.cells.entries()];
  if (!cells.length) return [];
  // Sider uden nabo kan have egen væg (fx indervæg mod et rum i fri hånd)
  const sideT = (id: string, sd: PlanSide) => sol.sides?.get(id)?.[sd]?.t ?? T;
  const sideK = (id: string, sd: PlanSide): WallKind => sol.sides?.get(id)?.[sd]?.kind ?? 'ydervæg';
  const foot: Box[] = cells.map(([id, r]) => ({ x0: r.x - sideT(id, 'w'), y0: r.y - sideT(id, 'n'), x1: r.x + r.w + sideT(id, 'e'), y1: r.y + r.d + sideT(id, 's') }));
  const linkSeeds: Strip[] = [];
  // Bånd mellem rum
  for (const { link, thicknessMm } of sol.links) {
    if (link.open || thicknessMm < 1) continue;
    const A = sol.cells.get(link.a)!;
    const B = sol.cells.get(link.b)!;
    const kind: WallKind = link.wallKind;
    if (link.side === 'e' || link.side === 'w') {
      const [L, R] = link.side === 'e' ? [A, B] : [B, A];
      const s0 = Math.max(A.y, B.y);
      const s1 = Math.min(A.y + A.d, B.y + B.d);
      if (s1 - s0 < 1) continue;
      const st: Strip = { o: 'v', c0: L.x + L.w, c1: R.x, s0, s1, kind, src: [`link:${link.id}`] };
      linkSeeds.push(st);
      foot.push({ x0: st.c0, x1: st.c1, y0: s0, y1: s1 });
    } else {
      const [U, D] = link.side === 's' ? [A, B] : [B, A];
      const s0 = Math.max(A.x, B.x);
      const s1 = Math.min(A.x + A.w, B.x + B.w);
      if (s1 - s0 < 1) continue;
      const st: Strip = { o: 'h', c0: U.y + U.d, c1: D.y, s0, s1, kind, src: [`link:${link.id}`] };
      linkSeeds.push(st);
      foot.push({ x0: s0, x1: s1, y0: st.c0, y1: st.c1 });
    }
  }
  const grid = new PlanGrid(foot, cells.map(([, r]) => box(r)));
  // Ydervægge: de dele af siderne, der ikke ligger op ad et andet rum.
  const facadeSeeds: Strip[] = [];
  for (const [id, r] of cells) {
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const covered: [number, number][] = [];
      for (const { link } of sol.links) {
        let other: string | null = null;
        if (link.a === id && link.side === side) other = link.b;
        if (link.b === id && OPPOSITE[link.side] === side) other = link.a;
        if (!other) continue;
        const o = sol.cells.get(other)!;
        if (side === 'n' || side === 's') covered.push([Math.max(r.x, o.x), Math.min(r.x + r.w, o.x + o.w)]);
        else covered.push([Math.max(r.y, o.y), Math.min(r.y + r.d, o.y + o.d)]);
      }
      const range: [number, number] = side === 'n' || side === 's' ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
      for (const [s0, s1] of subtractIntervals(range, covered)) {
        let st: Strip;
        const t = sideT(id, side);
        const kind = sideK(id, side);
        const src = [`side:${id}:${side}`];
        if (side === 'n') st = { o: 'h', c0: r.y - t, c1: r.y, s0, s1, kind, src };
        else if (side === 's') st = { o: 'h', c0: r.y + r.d, c1: r.y + r.d + t, s0, s1, kind, src };
        else if (side === 'w') st = { o: 'v', c0: r.x - t, c1: r.x, s0, s1, kind, src };
        else st = { o: 'v', c0: r.x + r.w, c1: r.x + r.w + t, s0, s1, kind, src };
        // Kun en ydervæg, hvis der er fri luft på den anden side (ellers er det en samling mellem andre vægge).
        const far = side === 'n' || side === 'w' ? st.c0 - 1 : st.c1 + 1;
        let outside = false;
        const along = st.o === 'h' ? grid.xs : grid.ys;
        for (let k = 0; k < along.length - 1 && !outside; k++) {
          const m = (along[k] + along[k + 1]) / 2;
          if (m <= s0 || m >= s1) continue;
          const p = st.o === 'h' ? { x: m, y: far } : { x: far, y: m };
          if (grid.classify(p) === 0) outside = true;
        }
        if (outside) facadeSeeds.push(st);
      }
    }
  }
  // Ydervægge først (vandrette før lodrette), derefter tykke før tynde indervægge.
  const order = [
    ...facadeSeeds.filter((s) => s.o === 'h'),
    ...facadeSeeds.filter((s) => s.o === 'v'),
    ...linkSeeds.sort((a, b) => b.c1 - b.c0 - (a.c1 - a.c0)),
  ];
  const strips = grid.claimAll(order);
  // Rester af vægområdet (fx ved skæve samlinger) bliver små vægstykker.
  strips.push(...grid.leftovers());
  // Saml bånd på samme linje
  const merged: Strip[] = [];
  const sorted = [...strips].sort((a, b) => (a.o === b.o ? a.c0 - b.c0 || a.s0 - b.s0 : a.o < b.o ? -1 : 1));
  for (const st of sorted) {
    const m = merged.find(
      (o) => o.o === st.o && o.kind === st.kind && Math.abs(o.c0 - st.c0) < 1 && Math.abs(o.c1 - st.c1) < 1 && st.s0 <= o.s1 + EPS && st.s1 >= o.s0 - EPS,
    );
    if (m) {
      m.s0 = Math.min(m.s0, st.s0);
      m.s1 = Math.max(m.s1, st.s1);
      m.src = [...new Set([...m.src, ...st.src])];
    } else merged.push({ ...st, src: [...st.src] });
  }
  return merged.filter((s) => s.s1 - s.s0 > 1 && s.c1 - s.c0 > 1);
}

function stripToWall(st: Strip): Omit<Wall, 'id'> & { src: string[] } {
  const c = (st.c0 + st.c1) / 2;
  const r = (v: number) => Math.round(v * 10) / 10;
  const a = st.o === 'h' ? { x: r(st.s0), y: r(c) } : { x: r(c), y: r(st.s0) };
  const b = st.o === 'h' ? { x: r(st.s1), y: r(c) } : { x: r(c), y: r(st.s1) };
  return { a, b, thicknessMm: r(st.c1 - st.c0), kind: st.kind, fromPlan: true, src: st.src };
}

/** Omrids af en samling rektangler, der hænger sammen (fx et L-formet rum). */
export function rectUnionOutline(rects: CellRect[]): Point[] {
  if (rects.length === 1) {
    const r = rects[0];
    return [
      { x: r.x, y: r.y },
      { x: r.x + r.w, y: r.y },
      { x: r.x + r.w, y: r.y + r.d },
      { x: r.x, y: r.y + r.d },
    ];
  }
  const xs = uniqSorted(rects.flatMap((r) => [r.x, r.x + r.w]));
  const ys = uniqSorted(rects.flatMap((r) => [r.y, r.y + r.d]));
  const filled = (i: number, j: number) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return false;
    const x = (xs[i] + xs[i + 1]) / 2;
    const y = (ys[j] + ys[j + 1]) / 2;
    return rects.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.d);
  };
  const key = (i: number, j: number) => i + ',' + j;
  const next = new Map<string, [number, number]>();
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      if (!filled(i, j)) continue;
      if (!filled(i, j - 1)) next.set(key(i, j), [i + 1, j]);
      if (!filled(i + 1, j)) next.set(key(i + 1, j), [i + 1, j + 1]);
      if (!filled(i, j + 1)) next.set(key(i + 1, j + 1), [i, j + 1]);
      if (!filled(i - 1, j)) next.set(key(i, j + 1), [i, j]);
    }
  const startKey = next.keys().next().value;
  if (!startKey) return [];
  const pts: [number, number][] = [];
  let cur = startKey.split(',').map(Number) as [number, number];
  for (let guard = 0; guard < 10000; guard++) {
    pts.push(cur);
    const n = next.get(key(cur[0], cur[1]));
    if (!n || key(n[0], n[1]) === startKey) break;
    cur = n;
  }
  // Fjern punkter på lige linjer
  const out: Point[] = [];
  for (let k = 0; k < pts.length; k++) {
    const p = pts[(k - 1 + pts.length) % pts.length];
    const q = pts[k];
    const r = pts[(k + 1) % pts.length];
    const straight = (p[0] === q[0] && q[0] === r[0]) || (p[1] === q[1] && q[1] === r[1]);
    if (!straight) out.push({ x: xs[q[0]], y: ys[q[1]] });
  }
  return out;
}

/** Flyt et punkt med det rum, det ligger i/ved (hver akse følger nærmeste side). */
function makeMapper(oldCells: Record<string, CellRect> | undefined, sol: PlanSolution) {
  if (!oldCells) return null;
  const pairs: [CellRect, CellRect][] = [];
  for (const [id, n] of sol.cells) {
    const o = oldCells[id];
    if (o) pairs.push([o, n]);
  }
  if (!pairs.length) return null;
  const moved = pairs.some(([o, n]) => Math.abs(o.x - n.x) > 0.05 || Math.abs(o.y - n.y) > 0.05 || Math.abs(o.w - n.w) > 0.05 || Math.abs(o.d - n.d) > 0.05);
  if (!moved) return null;
  const distTo = (r: CellRect, p: Point) => {
    const dx = Math.max(r.x - p.x, 0, p.x - (r.x + r.w));
    const dy = Math.max(r.y - p.y, 0, p.y - (r.y + r.d));
    return Math.hypot(dx, dy);
  };
  return (p: Point, maxDist = 1500): Point => {
    let best: [CellRect, CellRect] | null = null;
    let bd = Infinity;
    for (const pr of pairs) {
      const d = distTo(pr[0], p);
      if (d < bd) {
        bd = d;
        best = pr;
      }
    }
    if (!best || bd > maxDist) return p;
    const [o, n] = best;
    const x = p.x < o.x + o.w / 2 ? n.x + (p.x - o.x) : n.x + n.w + (p.x - (o.x + o.w));
    const y = p.y < o.y + o.d / 2 ? n.y + (p.y - o.y) : n.y + n.d + (p.y - (o.y + o.d));
    return { x, y };
  };
}

export interface ApplyResult {
  solution: PlanSolution;
}

/**
 * Beregn planen og opdatér arkets vægge og rum (kaldes inde i en mutate).
 * Vægge og rum, der ikke stammer fra planen, røres ikke.
 */
export function applyPlan(sheet: Sheet): ApplyResult {
  const plan = sheet.plan as RoomPlan;
  const sol = solvePlan(plan);
  const map = makeMapper(plan.cells, sol);

  // 1. Nye vægge – genbrug id'er fra de gamle planvægge, hvor de passer.
  const oldIds = new Set(plan.wallIds);
  const oldWalls = sheet.walls.filter((w) => oldIds.has(w.id));
  const fresh = planStrips(sol).map(stripToWall);
  const used = new Set<string>();
  const refs: Record<string, string[]> = {};
  const newWalls: Wall[] = fresh.map((nw) => {
    const nf = wallFrame({ ...nw, id: '' });
    let best: Wall | null = null;
    let bestScore = 0;
    for (const ow of oldWalls) {
      if (used.has(ow.id)) continue;
      const of = wallFrame(ow);
      if (Math.abs(of.dir.x * nf.dir.y - of.dir.y * nf.dir.x) > 0.01) continue;
      // Afstand mellem centerlinjerne og overlap på langs
      const horiz = Math.abs(nf.dir.x) > 0.5;
      const oa = map ? map(ow.a) : ow.a;
      const ob = map ? map(ow.b) : ow.b;
      const off = horiz ? Math.abs((oa.y + ob.y) / 2 - nw.a.y) : Math.abs((oa.x + ob.x) / 2 - nw.a.x);
      if (off > Math.max(ow.thicknessMm, nw.thicknessMm) / 2 + 100) continue;
      const [n0, n1] = horiz ? [Math.min(nw.a.x, nw.b.x), Math.max(nw.a.x, nw.b.x)] : [Math.min(nw.a.y, nw.b.y), Math.max(nw.a.y, nw.b.y)];
      const [o0, o1] = horiz ? [Math.min(oa.x, ob.x), Math.max(oa.x, ob.x)] : [Math.min(oa.y, ob.y), Math.max(oa.y, ob.y)];
      const ov = Math.min(n1, o1) - Math.max(n0, o0);
      if (ov > bestScore) {
        bestScore = ov;
        best = ow;
      }
    }
    const { src, ...wall } = nw;
    const id = best ? best.id : newId('wall');
    refs[id] = src;
    if (best) {
      used.add(best.id);
      return { ...wall, id, heightMm: best.heightMm };
    }
    return { ...wall, id };
  });
  plan.wallRefs = refs;

  // 2. Døre og vinduer følger med.
  const byNew = new Map(newWalls.map((w) => [w.id, w]));
  const keepOpenings = [];
  for (const op of sheet.openings) {
    const ow = oldWalls.find((w) => w.id === op.wallId);
    if (!ow) {
      keepOpenings.push(op);
      continue;
    }
    const c0 = pointOnWall(ow, op.offsetMm);
    const c = map ? map(c0) : c0;
    let target = byNew.get(ow.id);
    if (!target) {
      const of = wallFrame(ow);
      let bd = Infinity;
      for (const nw of newWalls) {
        const nf = wallFrame(nw);
        if (Math.abs(of.dir.x * nf.dir.y - of.dir.y * nf.dir.x) > 0.01) continue;
        const t = (c.x - nw.a.x) * nf.dir.x + (c.y - nw.a.y) * nf.dir.y;
        if (t < 0 || t > nf.length) continue;
        const d = Math.abs((c.x - nw.a.x) * nf.normal.x + (c.y - nw.a.y) * nf.normal.y);
        if (d < bd && d < nw.thicknessMm / 2 + 300) {
          bd = d;
          target = nw;
        }
      }
    }
    if (!target) continue;
    const tf = wallFrame(target);
    // Retningen kan være vendt – bevar hængsel/åbneretning i verden.
    const flipped = tf.dir.x * wallFrame(ow).dir.x + tf.dir.y * wallFrame(ow).dir.y < 0;
    const t = (c.x - target.a.x) * tf.dir.x + (c.y - target.a.y) * tf.dir.y;
    keepOpenings.push({
      ...op,
      wallId: target.id,
      offsetMm: Math.round(clampOpeningOffset(target, op.widthMm, t) * 10) / 10,
      hingeRight: flipped ? !op.hingeRight : op.hingeRight,
      swingRight: flipped ? !op.swingRight : op.swingRight,
    });
  }
  sheet.openings = keepOpenings;
  sheet.walls = [...sheet.walls.filter((w) => !oldIds.has(w.id)), ...newWalls];
  plan.wallIds = newWalls.map((w) => w.id);

  // 3. Symboler, kabler, tekster og mål flytter med rummene – og rum i fri hånd med den side af planen, de hænger på.
  const free = freeRoomMoves(sheet, sol);
  if (map || free.length) {
    const mv = (p: Point, maxDist: number): Point => {
      for (const f of free) if (f.contains(p)) return { x: p.x + f.delta.x, y: p.y + f.delta.y };
      return map ? map(p, maxDist) : p;
    };
    for (const d of sheet.devices) {
      const p = mv({ x: d.x, y: d.y }, getSymbol(d.symbolId).wallMounted ? 1500 : 600);
      d.x = Math.round(p.x * 10) / 10;
      d.y = Math.round(p.y * 10) / 10;
    }
    for (const c of sheet.cables) c.points = c.points.map((p) => mv(p, 600));
    for (const t of sheet.texts) {
      const p = mv({ x: t.x, y: t.y }, 600);
      t.x = p.x;
      t.y = p.y;
    }
    for (const dm of sheet.dimensions) {
      dm.a = mv(dm.a, 600);
      dm.b = mv(dm.b, 600);
    }
    for (const f of free) {
      const sh = (p: Point) => ({ x: Math.round((p.x + f.delta.x) * 10) / 10, y: Math.round((p.y + f.delta.y) * 10) / 10 });
      f.room.points = f.room.points.map(sh);
      for (const w of sheet.walls)
        if (f.room.wallIds?.includes(w.id)) {
          w.a = sh(w.a);
          w.b = sh(w.b);
        }
    }
  }

  // 4. Rum
  for (const pr of plan.rooms) {
    const rects = [sol.cells.get(pr.id), sol.cells.get(pr.id + ':ext')].filter((r): r is CellRect => !!r);
    const points = rectUnionOutline(rects).map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }));
    const room = pr.roomId ? sheet.rooms.find((r) => r.id === pr.roomId) : undefined;
    if (room) {
      room.points = points;
      room.name = pr.name;
      room.type = pr.type;
    } else {
      const nr: Room = { id: newId('room'), name: pr.name, type: pr.type, points };
      sheet.rooms.push(nr);
      pr.roomId = nr.id;
    }
  }
  plan.cells = Object.fromEntries([...sol.cells].map(([id, r]) => [id, { ...r }]));
  return { solution: sol };
}

/** Sidens ydre flade og start (til at hænge et rum i fri hånd på planen). */
export function anchorFace(sol: Pick<PlanSolution, 'cells' | 'sides' | 'exteriorMm'>, cell: string, side: PlanSide): { face: number; along: number } | null {
  const c = sol.cells.get(cell);
  if (!c) return null;
  const t = sol.sides?.get(cell)?.[side]?.t ?? sol.exteriorMm;
  const face = side === 'e' ? c.x + c.w + t : side === 'w' ? c.x - t : side === 'n' ? c.y - t : c.y + c.d + t;
  return { face, along: side === 'e' || side === 'w' ? c.y : c.x };
}

/** Rum i fri hånd, der hænger på en side af planen: hvor meget de skal flyttes. Opdaterer ankrene. */
function freeRoomMoves(sheet: Sheet, sol: PlanSolution) {
  const out: { room: Room; delta: Point; contains: (p: Point) => boolean }[] = [];
  for (const room of sheet.rooms) {
    const a = room.anchor;
    if (!a) continue;
    const f = anchorFace(sol, a.cell, a.side);
    if (!f) continue;
    const df = f.face - a.face;
    const da = f.along - a.along;
    a.face = f.face;
    a.along = f.along;
    const delta = a.side === 'e' || a.side === 'w' ? { x: df, y: da } : { x: da, y: df };
    if (Math.abs(delta.x) < 0.05 && Math.abs(delta.y) < 0.05) continue;
    const poly = room.points.map((p) => ({ ...p }));
    const walls = sheet.walls.filter((w) => room.wallIds?.includes(w.id));
    const grow = Math.max(150, ...walls.map((w) => w.thicknessMm + 50));
    const ring = [...poly, poly[0]];
    out.push({ room: room as Room, delta, contains: (p) => pointInPolygon(p, poly) || distanceToPolyline(p, ring) <= grow });
  }
  return out;
}

/** Gør planens vægge og rum til almindelige vægge og rum og fjern planen. */
export function releasePlan(sheet: Sheet) {
  for (const w of sheet.walls) delete w.fromPlan;
  delete sheet.plan;
}

/** Fjern et rum fra planen (og rummet på arket). Rum, der var placeret ud fra det, hænges på en anden nabo. */
export function removePlanRoom(plan: RoomPlan, sheet: Sheet, roomId: string) {
  const r = plan.rooms.find((x) => x.id === roomId);
  if (!r) return;
  const gone = new Set([roomId, roomId + ':ext']);
  const orphans = plan.links.filter((l) => gone.has(l.a) && !gone.has(l.b)).map((l) => l.b);
  plan.links = plan.links.filter((l) => !gone.has(l.a) && !gone.has(l.b));
  plan.rooms = plan.rooms.filter((x) => x.id !== roomId);
  if (r.roomId) sheet.rooms = sheet.rooms.filter((x) => x.id !== r.roomId);
  const cells = plan.cells ?? {};
  for (const id of gone) delete cells[id];
  for (const child of orphans) {
    const c = cells[child];
    if (!c || plan.links.some((l) => l.b === child)) continue;
    // Find den nærmeste nabo, rummet ligger op ad.
    let best: { a: string; side: PlanSide; gap: number } | null = null;
    for (const [id, o] of Object.entries(cells)) {
      if (id === child || id === child + ':ext' || child === id + ':ext') continue;
      const ox = Math.min(c.x + c.w, o.x + o.w) - Math.max(c.x, o.x);
      const oy = Math.min(c.y + c.d, o.y + o.d) - Math.max(c.y, o.y);
      const tries: [PlanSide, number, number][] = [
        ['e', c.x - (o.x + o.w), oy],
        ['w', o.x - (c.x + c.w), oy],
        ['s', c.y - (o.y + o.d), ox],
        ['n', o.y - (c.y + c.d), ox],
      ];
      for (const [side, gap, ov] of tries)
        if (gap > -250 && gap < 800 && ov >= 200 && (!best || gap < best.gap)) best = { a: id, side, gap };
    }
    if (best) plan.links.push({ id: newId('plink'), a: best.a, b: child, side: best.side, align: 'free', wallKind: 'indervæg' });
  }
}

export function newPlan(origin: Point): RoomPlan {
  return { rooms: [], links: [], interiorMm: 110, exteriorMm: 350, rectangular: true, origin, wallIds: [] };
}

export { planCells };
