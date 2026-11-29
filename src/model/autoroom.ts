/**
 * Find rummet omkring et punkt ud fra væggene ("klik i rummet").
 *
 * Fremgangsmåde: væggene rasteriseres i et gitter, området omkring klikket fyldes ud,
 * omridset spores og forenkles, og til sidst rettes hver kant ind efter den nærmeste vægflade,
 * så hjørnerne ligger præcist på væggenes inderside.
 */
import { normalize, perp, polygonArea, projectOnSegment, sub } from './geometry';
import type { Point, Sheet } from './types';

interface Line {
  p: Point;
  d: Point;
}

export function roomFromWalls(sheet: Sheet, click: Point): Point[] | null {
  const walls = sheet.walls.filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 1);
  if (walls.length < 3) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of walls) {
    const h = w.thicknessMm;
    minX = Math.min(minX, w.a.x - h, w.b.x - h);
    minY = Math.min(minY, w.a.y - h, w.b.y - h);
    maxX = Math.max(maxX, w.a.x + h, w.b.x + h);
    maxY = Math.max(maxY, w.a.y + h, w.b.y + h);
  }
  if (click.x <= minX || click.x >= maxX || click.y <= minY || click.y >= maxY) return null;
  const span = Math.max(maxX - minX, maxY - minY);
  const cell = Math.max(10, Math.ceil(span / 1600));
  const x0 = minX - cell * 2;
  const y0 = minY - cell * 2;
  const nx = Math.ceil((maxX - x0) / cell) + 2;
  const ny = Math.ceil((maxY - y0) / cell) + 2;
  const blocked = new Uint8Array(nx * ny);
  // Rasterisér vægge (celle blokeret, hvis centrum ligger i væggen).
  for (const w of walls) {
    const half = w.thicknessMm / 2 + cell * 0.25;
    const i0 = Math.max(0, Math.floor((Math.min(w.a.x, w.b.x) - half - x0) / cell));
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(w.a.x, w.b.x) + half - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(w.a.y, w.b.y) - half - y0) / cell));
    const j1 = Math.min(ny - 1, Math.ceil((Math.max(w.a.y, w.b.y) + half - y0) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const c = { x: x0 + (i + 0.5) * cell, y: y0 + (j + 0.5) * cell };
        if (projectOnSegment(c, w.a, w.b).distance <= half) blocked[j * nx + i] = 1;
      }
  }
  const ci = Math.floor((click.x - x0) / cell);
  const cj = Math.floor((click.y - y0) / cell);
  if (blocked[cj * nx + ci]) return null;
  // Udfyld (4-naboskab). Rammer vi kanten, er området ikke lukket.
  const filled = new Uint8Array(nx * ny);
  const stack = [cj * nx + ci];
  filled[cj * nx + ci] = 1;
  while (stack.length) {
    const k = stack.pop()!;
    const i = k % nx;
    const j = (k - i) / nx;
    if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) return null;
    for (const n of [k - 1, k + 1, k - nx, k + nx]) {
      if (!blocked[n] && !filled[n]) {
        filled[n] = 1;
        stack.push(n);
      }
    }
  }
  const ring = traceOutline(filled, nx, ny);
  if (!ring) return null;
  const pts = ring.map(([i, j]) => ({ x: x0 + i * cell, y: y0 + j * cell }));
  const simple = simplifyRing(removeCollinear(pts), cell * 1.6);
  if (simple.length < 3) return null;
  const snapped = snapToWallFaces(simple, sheet, cell);
  return polygonArea(snapped) > 0.1 * 1e6 ? snapped : null;
}

/** Spor omridset af det udfyldte område som en ring af gitterpunkter. */
function traceOutline(filled: Uint8Array, nx: number, ny: number): [number, number][] | null {
  const out = new Map<number, number[]>();
  const W = nx + 1;
  const key = (i: number, j: number) => j * W + i;
  const addEdge = (a: number, b: number) => {
    const arr = out.get(a);
    if (arr) arr.push(b);
    else out.set(a, [b]);
  };
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      if (!filled[j * nx + i]) continue;
      if (!filled[(j - 1) * nx + i]) addEdge(key(i, j), key(i + 1, j));
      if (!filled[j * nx + i + 1]) addEdge(key(i + 1, j), key(i + 1, j + 1));
      if (!filled[(j + 1) * nx + i]) addEdge(key(i + 1, j + 1), key(i, j + 1));
      if (!filled[j * nx + i - 1]) addEdge(key(i, j + 1), key(i, j));
    }
  let best: number[] | null = null;
  let bestArea = 0;
  const used = new Set<string>();
  for (const [start, targets] of out) {
    for (const first of targets) {
      if (used.has(start + '>' + first)) continue;
      const loop = [start];
      let prev = start;
      let cur = first;
      used.add(start + '>' + first);
      let guard = 0;
      while (cur !== start && guard++ < 2_000_000) {
        loop.push(cur);
        const cands = (out.get(cur) ?? []).filter((n) => !used.has(cur + '>' + n));
        if (cands.length === 0) break;
        // Ved sammenfald: vælg den kant, der drejer mest til højre (holder ringen enkel).
        const dx = (cur % W) - (prev % W);
        const dy = Math.floor(cur / W) - Math.floor(prev / W);
        const next = cands.sort((a, b) => turn(dx, dy, cur, a, W) - turn(dx, dy, cur, b, W))[0];
        used.add(cur + '>' + next);
        prev = cur;
        cur = next;
      }
      if (cur !== start) continue;
      let area = 0;
      for (let k = 0; k < loop.length; k++) {
        const a = loop[k];
        const b = loop[(k + 1) % loop.length];
        area += (a % W) * Math.floor(b / W) - (b % W) * Math.floor(a / W);
      }
      if (Math.abs(area) > bestArea) {
        bestArea = Math.abs(area);
        best = loop;
      }
    }
  }
  return best ? best.map((k) => [k % W, Math.floor(k / W)] as [number, number]) : null;
}

function turn(dx: number, dy: number, cur: number, next: number, W: number): number {
  const ex = (next % W) - (cur % W);
  const ey = Math.floor(next / W) - Math.floor(cur / W);
  return -(dx * ey - dy * ex);
}

function removeCollinear(pts: Point[]): Point[] {
  const out: Point[] = [];
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[(k - 1 + n) % n];
    const b = pts[k];
    const c = pts[(k + 1) % n];
    const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cr) > 1e-6) out.push(b);
  }
  return out;
}

function dp(pts: Point[], tol: number): Point[] {
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  let idx = -1;
  let maxD = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const d = projectOnSegment(pts[k], a, b).distance;
    if (d > maxD) (maxD = d), (idx = k);
  }
  if (maxD <= tol) return [a, b];
  const left = dp(pts.slice(0, idx + 1), tol);
  const right = dp(pts.slice(idx), tol);
  return [...left.slice(0, -1), ...right];
}

function simplifyRing(pts: Point[], tol: number): Point[] {
  if (pts.length <= 4) return pts;
  // Del ringen ved de to punkter, der ligger længst fra hinanden.
  let i0 = 0;
  let i1 = 0;
  let best = -1;
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      const d = (pts[i].x - pts[j].x) ** 2 + (pts[i].y - pts[j].y) ** 2;
      if (d > best) (best = d), (i0 = i), (i1 = j);
    }
  const first = dp(pts.slice(i0, i1 + 1), tol);
  const second = dp([...pts.slice(i1), ...pts.slice(0, i0 + 1)], tol);
  return removeCollinear([...first.slice(0, -1), ...second.slice(0, -1)]);
}

/** Ret kanterne ind efter vægfladerne og beregn hjørnerne som skæringspunkter. */
function snapToWallFaces(input: Point[], sheet: Sheet, cell: number): Point[] {
  let poly = input;
  const faces: (Line & { a: Point; b: Point })[] = [];
  for (const w of sheet.walls) {
    const d = normalize(sub(w.b, w.a));
    const n = perp(d);
    const h = w.thicknessMm / 2;
    for (const s of [1, -1]) {
      const a = { x: w.a.x + n.x * h * s, y: w.a.y + n.y * h * s };
      const b = { x: w.b.x + n.x * h * s, y: w.b.y + n.y * h * s };
      faces.push({ p: a, d, a, b });
    }
  }
  let n = poly.length;
  const snapped: boolean[] = [];
  let lines: Line[] = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const d = normalize(sub(q, p));
    const m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    let best: Line | null = null;
    let bestD = cell * 3;
    for (const f of faces) {
      const par = Math.abs(d.x * f.d.y - d.y * f.d.x);
      if (par > 0.08) continue;
      // Afstand fra midtpunktet til fladens linje
      const rel = sub(m, f.p);
      const dist = Math.abs(rel.x * f.d.y - rel.y * f.d.x);
      if (dist >= bestD) continue;
      // Midtpunktet skal ligge ud for fladen (med lidt tillæg).
      const t = rel.x * f.d.x + rel.y * f.d.y;
      const L = Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y);
      if (t < -cell * 4 || t > L + cell * 4) continue;
      bestD = dist;
      best = { p: f.p, d: f.d };
    }
    snapped[i] = !!best;
    return best ?? { p, d };
  });
  // Korte kanter, der ikke ligger langs en væg (fx afrundede hjørner fra rasteret), fjernes,
  // så naboerne mødes i et skarpt hjørne.
  const lens = poly.map((p, i) => Math.hypot(poly[(i + 1) % n].x - p.x, poly[(i + 1) % n].y - p.y));
  const keep = lines.map((_, i) => {
    if (snapped[i] || lens[i] > cell * 5) return true;
    const a = lines[(i - 1 + n) % n];
    const b = lines[(i + 1) % n];
    return Math.abs(a.d.x * b.d.y - a.d.y * b.d.x) < 0.05;
  });
  if (keep.some((k) => !k)) {
    poly = poly.filter((_, i) => keep[(i - 1 + n) % n] || keep[i]);
    lines = lines.filter((_, i) => keep[i]);
    // Hjørnepunkter til parallelle tilfælde: brug starten af hver bevaret kant.
    const starts = poly.filter((_, i) => keep[i]);
    poly = starts.length === lines.length ? starts : poly.slice(0, lines.length);
    n = lines.length;
  }
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const l1 = lines[(i - 1 + n) % n];
    const l2 = lines[i];
    const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x;
    if (Math.abs(den) < 1e-6) {
      out.push(poly[i]);
      continue;
    }
    const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / den;
    out.push({ x: Math.round((l1.p.x + l1.d.x * t) * 10) / 10, y: Math.round((l1.p.y + l1.d.y * t) * 10) / 10 });
  }
  return removeCollinear(out);
}
