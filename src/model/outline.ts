/**
 * Vægge ud fra et indvendigt omrids (v0.21): rum i fri hånd tegnes med de indvendige mål, og væggene lægges udenom,
 * så deres inderside følger omridset. Står der allerede en væg langs en side (fx fra rumplanen), genbruges den.
 */
import type { Point, Sheet, Wall, WallKind } from './types';

export interface OutlineWalls {
  /** Nye vægge (uden id). */
  walls: Omit<Wall, 'id'>[];
  /** Eksisterende vægge, der genbruges som en side. */
  reused: string[];
  /** Pr. side af omridset: den genbrugte væg (eller undefined). */
  edgeWall: (string | undefined)[];
}

/** Dobbelt fortegnsareal (y nedad): > 0 betyder med uret på skærmen. */
function signedArea2(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a;
}

function intersect(p1: Point, d1: Point, p2: Point, d2: Point): Point | null {
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
  return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
}

/** Fjern punkter, der ligger oven i hinanden. */
export function cleanOutline(pts: Point[], closed: boolean): Point[] {
  const out: Point[] = [];
  for (const p of pts) if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.y - out[out.length - 1].y) > 1) out.push(p);
  if (closed && out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <= 1) out.pop();
  return out;
}

/**
 * Vægge udenom et indvendigt omrids. Indersiden er den side, figuren bøjer imod (for en åben kæde regnes den,
 * som om den var lukket; for én enkelt væg: til højre for tegneretningen).
 */
export function wallsAroundOutline(sheet: Pick<Sheet, 'walls'>, raw: Point[], o: { closed: boolean; kind: WallKind; thicknessMm: number; exclude?: Set<string> }): OutlineWalls {
  const pts = cleanOutline(raw, o.closed);
  const closed = o.closed && pts.length >= 3;
  const n = pts.length;
  if (n < 2) return { walls: [], reused: [], edgeWall: [] };
  const m = closed ? n : n - 1;
  // Med uret (på skærmen) ligger rummet til højre for hver side → udad = venstre normal
  const cw = n >= 3 ? signedArea2(pts) > 0 : true;
  const edges = Array.from({ length: m }, (_, i) => {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const out = cw ? { x: d.y, y: -d.x } : { x: -d.y, y: d.x };
    return { a, b, len, d, out };
  });
  // Genbrug en eksisterende væg, hvis dens flade ligger langs siden (næsten hele længden)
  const edgeWall: (string | undefined)[] = [];
  const offs = edges.map((e) => {
    for (const w of sheet.walls) {
      if (o.exclude?.has(w.id)) continue;
      const wl = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      if (wl < 1) continue;
      const wd = { x: (w.b.x - w.a.x) / wl, y: (w.b.y - w.a.y) / wl };
      if (Math.abs(wd.x * e.d.y - wd.y * e.d.x) > 0.02) continue;
      const s = (w.a.x - e.a.x) * e.out.x + (w.a.y - e.a.y) * e.out.y;
      if (Math.abs(s - w.thicknessMm / 2) > 20) continue;
      const t0 = (w.a.x - e.a.x) * e.d.x + (w.a.y - e.a.y) * e.d.y;
      const t1 = (w.b.x - e.a.x) * e.d.x + (w.b.y - e.a.y) * e.d.y;
      const ov = Math.min(e.len, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1));
      if (ov < e.len * 0.9 - 5) continue;
      edgeWall.push(w.id);
      return s;
    }
    edgeWall.push(undefined);
    return o.thicknessMm / 2;
  });
  // Væggenes midterlinjer og hjørnerne (skæringen mellem nabosidernes midterlinjer)
  const lineP = edges.map((e, i) => ({ x: e.a.x + e.out.x * offs[i], y: e.a.y + e.out.y * offs[i] }));
  const corner = (i: number): Point => {
    // Hjørnet mellem side i-1 og side i (ved pts[i])
    const prev = (i - 1 + m) % m;
    const viaPrev = closed || i > 0;
    const viaNext = closed || i < m;
    if (viaPrev && viaNext) {
      const p = intersect(lineP[prev], edges[prev].d, lineP[i % m], edges[i % m].d);
      if (p) return p;
    }
    if (!viaNext) return { x: pts[i].x + edges[m - 1].out.x * offs[m - 1], y: pts[i].y + edges[m - 1].out.y * offs[m - 1] };
    return { x: pts[i].x + edges[i % m].out.x * offs[i % m], y: pts[i].y + edges[i % m].out.y * offs[i % m] };
  };
  const V = Array.from({ length: closed ? n : n }, (_, i) => corner(i));
  const r = (v: number) => Math.round(v * 10) / 10;
  const walls: Omit<Wall, 'id'>[] = [];
  for (let i = 0; i < m; i++) {
    if (edgeWall[i]) continue;
    const a = V[i];
    const b = V[closed ? (i + 1) % n : i + 1];
    walls.push({ a: { x: r(a.x), y: r(a.y) }, b: { x: r(b.x), y: r(b.y) }, thicknessMm: o.thicknessMm, kind: o.kind });
  }
  return { walls, reused: [...new Set(edgeWall.filter((x): x is string => !!x))], edgeWall };
}
