/**
 * Område inden for en afstand målt rundt om faste vægge ("snorreglen"): korteste vej fra kilden,
 * der ikke går gennem en væg, men gerne bøjer om væggenes hjørner og ender (fx en brusevæg).
 *
 * Fremgangsmåde: afstanden til væggenes hjørner findes med Dijkstra over synlighed; derefter regnes
 * afstanden i et gitter (direkte synlig eller via et hjørne), og kurven afstand = R findes med
 * marching squares. Resultatet er ringe, der skal tolkes med lige-ulige-reglen (even-odd).
 */
import { cacheable } from '../model/drafting';
import { pointInPolygon } from '../model/geometry';
import type { Point } from '../model/types';

export type Rings = Point[][];

export interface GeodesicInput {
  /** Kilde: et punkt (vandudtag) eller et polygon (badekar/brusebassin – afstand 0 inde i det). */
  source: Point | Point[];
  radius: number;
  /** Faste vægge (polygoner). */
  obstacles: Point[][];
  /** Rummet, zonen holdes inden for (kan være ikke-konvekst). */
  clip?: Point[] | null;
  /** Gitterafstand (mm). */
  cell?: number;
}

const EPS = 1e-7;

/** Krydser AB og CD hinanden egentligt (ikke kun berøring i enderne eller langs samme linje)? */
function properCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d2 = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const d3 = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
  const d4 = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
  const s = (v: number, ref: number) => (Math.abs(v) <= ref ? 0 : Math.sign(v));
  const ab = Math.hypot(b.x - a.x, b.y - a.y);
  const cd = Math.hypot(d.x - c.x, d.y - c.y);
  const t1 = ab * 1e-6 + EPS;
  const t2 = cd * 1e-6 + EPS;
  const s1 = s(d1, t1 * cd);
  const s2 = s(d2, t1 * cd);
  const s3 = s(d3, t2 * ab);
  const s4 = s(d4, t2 * ab);
  return s1 * s2 < 0 && s3 * s4 < 0;
}

interface Edge {
  a: Point;
  b: Point;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function closestOnPolygon(p: Point, poly: Point[]): Point {
  let best = poly[0];
  let bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < bd) {
      bd = d;
      best = q;
    }
  }
  return best;
}

/**
 * Væggene regnes en anelse tykkere (mm), så der ikke kan "smutte" vand igennem, hvor to vægge støder op til hinanden
 * (fx en brusevæg, der ender på bagvæggens flade), langs selve vægfladen eller gennem en lille spalte mellem dem.
 */
export const WALL_PAD = 5;

/** Polygon forskudt d udad (negativ: indad; geringsforskydning; meget spidse hjørner begrænses). */
export function growPolygon(poly: Point[], d: number): Point[] {
  const pts = poly.filter((p, i) => {
    const q = poly[(i + poly.length - 1) % poly.length];
    return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6;
  });
  if (pts.length < 3) return poly;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  if (Math.abs(area) < 1e-6) return poly;
  const sgn = area > 0 ? 1 : -1;
  const normal = (a: Point, b: Point): Point => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (sgn * (b.y - a.y)) / l, y: (-sgn * (b.x - a.x)) / l };
  };
  return pts.map((v, i) => {
    const prev = pts[(i + pts.length - 1) % pts.length];
    const next = pts[(i + 1) % pts.length];
    const n1 = normal(prev, v);
    const n2 = normal(v, next);
    const m = { x: n1.x + n2.x, y: n1.y + n2.y };
    const dot = 1 + n1.x * n2.x + n1.y * n2.y;
    const ml = Math.hypot(m.x, m.y);
    if (dot < 1e-6 || ml < 1e-9) return v;
    const t = Math.sign(d) * Math.min(Math.abs(d) / dot, (4 * Math.abs(d)) / ml);
    return { x: v.x + m.x * t, y: v.y + m.y * t };
  });
}

const cache = new Map<string, Rings>();

/** Polygonet trukket d ind – eller null, hvis det er for lille til det. */
function shrunk(poly: Point[], d: number): Point[] | null {
  const signed = (q: Point[]) => q.reduce((a, p, i) => a + p.x * q[(i + 1) % q.length].y - q[(i + 1) % q.length].x * p.y, 0);
  const s0 = signed(poly);
  const r = growPolygon(poly, -d);
  const s1 = signed(r);
  if (r === poly || Math.sign(s1) !== Math.sign(s0) || Math.abs(s1) < Math.abs(s0) * 0.25) return null;
  return r;
}

/** Et punkt inde i en væg flyttes lige ud af den (nærmeste flade). */
function pushOut(p: Point, obstacles: Point[][]): Point {
  let q = p;
  for (let k = 0; k < 4; k++) {
    const o = obstacles.find((x) => x.length >= 3 && pointInPolygon(q, x));
    if (!o) return q;
    const c = closestOnPolygon(q, o);
    const dx = c.x - q.x;
    const dy = c.y - q.y;
    const l = Math.hypot(dx, dy) || 1;
    q = { x: c.x + (dx / l) * 1, y: c.y + (dy / l) * 1 };
  }
  return q;
}

export function geodesicRegion(input: GeodesicInput): Rings {
  const key = JSON.stringify(input);
  const hit = cache.get(key);
  if (hit) return hit;
  const res = compute(input);
  if (!cacheable()) return res; // midt i en ændring: gem ikke (model/drafting.ts)
  if (cache.size > 60) cache.clear();
  cache.set(key, res);
  return res;
}

function compute({ source, radius: R, obstacles: walls, clip, cell = 20 }: GeodesicInput): Rings {
  const obstacles = walls.map((o) => growPolygon(o, WALL_PAD));
  const poly = Array.isArray(source) ? source : null;
  const srcPts = poly ?? [pushOut(source as Point, obstacles)];
  // Et bassin ligger tit helt op ad væggen: mål fra en kontur lidt inde i det, så snoren kan følge vægfladen.
  const inset = WALL_PAD + 1;
  const core = poly ? shrunk(poly, inset) : null;
  let x0 = Math.min(...srcPts.map((p) => p.x)) - R;
  let y0 = Math.min(...srcPts.map((p) => p.y)) - R;
  let x1 = Math.max(...srcPts.map((p) => p.x)) + R;
  let y1 = Math.max(...srcPts.map((p) => p.y)) + R;
  if (clip && clip.length >= 3) {
    x0 = Math.max(x0, Math.min(...clip.map((p) => p.x)) - cell);
    y0 = Math.max(y0, Math.min(...clip.map((p) => p.y)) - cell);
    x1 = Math.min(x1, Math.max(...clip.map((p) => p.x)) + cell);
    y1 = Math.min(y1, Math.max(...clip.map((p) => p.y)) + cell);
  }
  if (x1 <= x0 || y1 <= y0) return [];
  // Vægge i nærheden
  const near = obstacles.filter((o) => {
    const ox0 = Math.min(...o.map((p) => p.x));
    const ox1 = Math.max(...o.map((p) => p.x));
    const oy0 = Math.min(...o.map((p) => p.y));
    const oy1 = Math.max(...o.map((p) => p.y));
    return ox1 >= x0 - R && ox0 <= x1 + R && oy1 >= y0 - R && oy0 <= y1 + R;
  });
  const edges: Edge[] = near.flatMap((o) =>
    o.map((a, i) => {
      const b = o[(i + 1) % o.length];
      return { a, b, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
    }),
  );
  const insideObstacle = (p: Point) => near.some((o) => pointInPolygon(p, o));
  const visible = (a: Point, b: Point) => {
    const mnx = Math.min(a.x, b.x);
    const mxx = Math.max(a.x, b.x);
    const mny = Math.min(a.y, b.y);
    const mxy = Math.max(a.y, b.y);
    for (const e of edges) {
      if (e.maxX < mnx || e.minX > mxx || e.maxY < mny || e.minY > mxy) continue;
      if (properCross(a, b, e.a, e.b)) return false;
    }
    // Diagonal gennem en væg mellem to af dens hjørner
    return !insideObstacle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  };
  /** Direkte afstand fra kilden til p (Infinity hvis skjult). */
  const direct = (p: Point): number => {
    if (!poly) return visible(srcPts[0], p) ? Math.hypot(p.x - srcPts[0].x, p.y - srcPts[0].y) : Infinity;
    if (pointInPolygon(p, poly)) return 0;
    const ring = core ?? poly;
    const less = core ? inset : 0;
    const c = closestOnPolygon(p, ring);
    if (visible(c, p)) return Math.max(0, Math.hypot(p.x - c.x, p.y - c.y) - less);
    let best = Infinity;
    for (const v of ring) if (visible(v, p)) best = Math.min(best, Math.max(0, Math.hypot(p.x - v.x, p.y - v.y) - less));
    return best;
  };
  // Afstand til væggenes hjørner (Dijkstra over synlighed)
  const pivots = near.flatMap((o) => o).filter((p) => p.x >= x0 - R && p.x <= x1 + R && p.y >= y0 - R && p.y <= y1 + R);
  const pd = pivots.map((q) => direct(q));
  const done = pivots.map(() => false);
  for (;;) {
    let k = -1;
    for (let i = 0; i < pivots.length; i++) if (!done[i] && pd[i] < R && (k < 0 || pd[i] < pd[k])) k = i;
    if (k < 0) break;
    done[k] = true;
    for (let j = 0; j < pivots.length; j++) {
      if (done[j]) continue;
      const nd = pd[k] + Math.hypot(pivots[j].x - pivots[k].x, pivots[j].y - pivots[k].y);
      if (nd < pd[j] && nd < R && visible(pivots[k], pivots[j])) pd[j] = nd;
    }
  }
  const usable = pivots.map((q, i) => ({ q, d: pd[i] })).filter((x) => x.d < R);
  // Gitter med afstand − R (negativ = inde i området)
  const nx = Math.ceil((x1 - x0) / cell) + 3;
  const ny = Math.ceil((y1 - y0) / cell) + 3;
  const gx0 = x0 - cell;
  const gy0 = y0 - cell;
  const f = new Float64Array(nx * ny);
  const BIG = R;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const idx = j * nx + i;
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) {
        f[idx] = BIG;
        continue;
      }
      const p = { x: gx0 + i * cell, y: gy0 + j * cell };
      if ((clip && clip.length >= 3 && !pointInPolygon(p, clip)) || insideObstacle(p)) {
        // Lige uden for: kurven lægges helt ude ved væggen/rummets kant.
        f[idx] = 1e-3;
        continue;
      }
      // Nedre grænse: ligefrem afstand
      let lb = Infinity;
      for (const s of srcPts) lb = Math.min(lb, Math.hypot(p.x - s.x, p.y - s.y));
      if (poly && pointInPolygon(p, poly)) lb = 0;
      if (lb > R + cell * 2 && !poly) {
        f[idx] = BIG;
        continue;
      }
      let d = direct(p);
      if (d === Infinity || d > R) {
        for (const u of usable) {
          const nd = u.d + Math.hypot(p.x - u.q.x, p.y - u.q.y);
          if (nd < d && visible(u.q, p)) d = nd;
        }
      }
      f[idx] = Math.min(BIG, d - R);
    }
  }
  return simplifyRings(marchingSquares(f, nx, ny, gx0, gy0, cell), cell * 0.12);
}

/** Konturen f = 0 (område f ≤ 0) som lukkede ringe. */
function marchingSquares(f: Float64Array, nx: number, ny: number, gx0: number, gy0: number, cell: number): Rings {
  const val = (i: number, j: number) => f[j * nx + i];
  const inside = (i: number, j: number) => val(i, j) <= 0;
  // Kantpunkt: vandret kant (i,j)-(i+1,j) = 'h', lodret (i,j)-(i,j+1) = 'v'
  const point = (key: string): Point => {
    const [t, si, sj] = key.split(':');
    const i = +si;
    const j = +sj;
    const a = val(i, j);
    const b = t === 'h' ? val(i + 1, j) : val(i, j + 1);
    const u = a === b ? 0.5 : Math.max(0, Math.min(1, a / (a - b)));
    return t === 'h' ? { x: gx0 + (i + u) * cell, y: gy0 + j * cell } : { x: gx0 + i * cell, y: gy0 + (j + u) * cell };
  };
  const next = new Map<string, string>();
  const link = (a: string, b: string) => next.set(a, b);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      // Hjørner: 0 = (i,j), 1 = (i+1,j), 2 = (i+1,j+1), 3 = (i,j+1)
      const c = (inside(i, j) ? 1 : 0) | (inside(i + 1, j) ? 2 : 0) | (inside(i + 1, j + 1) ? 4 : 0) | (inside(i, j + 1) ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const top = `h:${i}:${j}`;
      const right = `v:${i + 1}:${j}`;
      const bottom = `h:${i}:${j + 1}`;
      const left = `v:${i}:${j}`;
      // Retning: området til venstre for kurven (mod uret i skærmkoordinater er ligegyldigt; ringene lukkes)
      switch (c) {
        case 1: link(left, top); break;
        case 2: link(top, right); break;
        case 3: link(left, right); break;
        case 4: link(right, bottom); break;
        case 5: {
          const center = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4;
          if (center <= 0) { link(left, bottom); link(right, top); } else { link(left, top); link(right, bottom); }
          break;
        }
        case 6: link(top, bottom); break;
        case 7: link(left, bottom); break;
        case 8: link(bottom, left); break;
        case 9: link(bottom, top); break;
        case 10: {
          const center = (val(i, j) + val(i + 1, j) + val(i + 1, j + 1) + val(i, j + 1)) / 4;
          if (center <= 0) { link(top, left); link(bottom, right); } else { link(top, right); link(bottom, left); }
          break;
        }
        case 11: link(bottom, right); break;
        case 12: link(right, left); break;
        case 13: link(right, top); break;
        case 14: link(top, left); break;
      }
    }
  }
  const rings: Rings = [];
  const seen = new Set<string>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const ring: Point[] = [];
    let k: string | undefined = start;
    while (k && !seen.has(k)) {
      seen.add(k);
      ring.push(point(k));
      k = next.get(k);
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Fjern punkter, der næsten ligger på linje (Douglas–Peucker pr. ring). */
function simplifyRings(rings: Rings, tol: number): Rings {
  const dp = (pts: Point[]): Point[] => {
    if (pts.length < 3) return pts;
    const a = pts[0];
    const b = pts[pts.length - 1];
    let k = -1;
    let dmax = 0;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L;
      if (d > dmax) {
        dmax = d;
        k = i;
      }
    }
    if (dmax <= tol) return [a, b];
    return [...dp(pts.slice(0, k + 1)).slice(0, -1), ...dp(pts.slice(k))];
  };
  return rings
    .map((r) => {
      const half = Math.floor(r.length / 2);
      const s = [...dp([...r.slice(0, half + 1)]).slice(0, -1), ...dp([...r.slice(half), r[0]]).slice(0, -1)];
      return s.length >= 3 ? s : r;
    })
    .filter((r) => r.length >= 3);
}

/** Ligger p i området (lige-ulige over alle ringe)? */
export function inRings(p: Point, rings: Rings): boolean {
  let n = 0;
  for (const r of rings) if (r.length >= 3 && pointInPolygon(p, r)) n++;
  return n % 2 === 1;
}

/** Ringenes ydre konturer og huller (til 3D). */
export function ringsToShapes(rings: Rings): { outer: Point[]; holes: Point[][] }[] {
  const depth = rings.map((r, i) => rings.filter((o, j) => j !== i && o.length >= 3 && pointInPolygon(r[0], o)).length);
  const out: { outer: Point[]; holes: Point[][] }[] = [];
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) out.push({ outer: r, holes: [] });
  });
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 1) {
      const host = out.find((s) => pointInPolygon(r[0], s.outer));
      if (host) host.holes.push(r);
    }
  });
  return out;
}
