import { add, dist, len, normalize, perp, projectOnSegment, scale, sub } from './geometry';
import type { Opening, Point, Sheet, Wall } from './types';

export interface WallFrame {
  dir: Point;
  normal: Point;
  length: number;
}

export function wallFrame(w: Wall): WallFrame {
  const v = sub(w.b, w.a);
  const length = len(v);
  const dir = length === 0 ? { x: 1, y: 0 } : normalize(v);
  return { dir, normal: perp(dir), length };
}

export function pointOnWall(w: Wall, offsetMm: number): Point {
  const { dir } = wallFrame(w);
  return add(w.a, scale(dir, offsetMm));
}

export interface OpeningGeometry {
  center: Point;
  start: Point;
  end: Point;
  dir: Point;
  normal: Point;
  halfThickness: number;
}

export function openingGeometry(w: Wall, o: Opening): OpeningGeometry {
  const { dir, normal } = wallFrame(w);
  const center = pointOnWall(w, o.offsetMm);
  const half = o.widthMm / 2;
  return {
    center,
    start: add(center, scale(dir, -half)),
    end: add(center, scale(dir, half)),
    dir,
    normal,
    halfThickness: w.thicknessMm / 2,
  };
}

export function clampOpeningOffset(w: Wall, widthMm: number, offsetMm: number): number {
  const { length } = wallFrame(w);
  const half = widthMm / 2;
  if (length <= widthMm) return length / 2;
  return Math.min(Math.max(offsetMm, half), length - half);
}

export interface WallHit {
  wall: Wall;
  t: number;
  point: Point;
  distance: number;
  /** +1 hvis punktet ligger på normalens side, ellers -1. */
  side: 1 | -1;
  offsetMm: number;
}

export function nearestWall(sheet: Sheet, p: Point, maxDist: number): WallHit | null {
  let best: WallHit | null = null;
  for (const w of sheet.walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    if (pr.distance > maxDist) continue;
    if (best && pr.distance >= best.distance) continue;
    const { normal } = wallFrame(w);
    const rel = sub(p, pr.point);
    const side: 1 | -1 = rel.x * normal.x + rel.y * normal.y >= 0 ? 1 : -1;
    best = { wall: w, t: pr.t, point: pr.point, distance: pr.distance, side, offsetMm: dist(w.a, pr.point) };
  }
  return best;
}

/** Placering og rotation af et vægmonteret symbol, så det sidder på væggens overflade. */
export function attachToWall(hit: WallHit, symbolSizeMm: number): { x: number; y: number; rotationDeg: number } {
  const { normal } = wallFrame(hit.wall);
  const n = scale(normal, hit.side);
  const faceOffset = hit.wall.thicknessMm / 2 + symbolSizeMm / 2;
  const pos = add(hit.point, scale(n, faceOffset));
  // Symbolets +y skal pege ind mod væggen, dvs. i retning -n.
  const into = scale(n, -1);
  const rotationDeg = (Math.atan2(into.y, into.x) * 180) / Math.PI - 90;
  return { x: pos.x, y: pos.y, rotationDeg: Math.round(rotationDeg * 100) / 100 };
}

/**
 * Vægge som polygoner med geringssamlinger, hvor præcis to vægge mødes i et endepunkt.
 * Frie ender er lige; samlinger med flere vægge får en firkantet forlængelse.
 */
export function wallPolygons(walls: Wall[]): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  const eps = 1;
  const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < eps && Math.abs(p.y - q.y) < eps;
  const intersect = (p1: Point, d1: Point, p2: Point, d2: Point): Point | null => {
    const den = d1.x * d2.y - d1.y * d2.x;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((p2.x - p1.x) * d2.y - (p2.y - p1.y) * d2.x) / den;
    return { x: p1.x + d1.x * t, y: p1.y + d1.y * t };
  };
  for (const w of walls) {
    const { dir, length } = wallFrame(w);
    if (length < 0.5) continue;
    const h = w.thicknessMm / 2;
    const corners = (end: 'a' | 'b'): [Point, Point] => {
      const p = w[end];
      // Retning væk fra samlingen
      const away = end === 'a' ? dir : scale(dir, -1);
      const n = perp(away);
      const others = walls.filter((o) => o !== w && (near(o.a, p) || near(o.b, p)));
      const left = add(p, scale(n, h));
      const right = add(p, scale(n, -h));
      if (others.length === 1) {
        const o = others[0];
        const of = wallFrame(o);
        const oAway = near(o.a, p) ? of.dir : scale(of.dir, -1);
        const on = perp(oAway);
        const oh = o.thicknessMm / 2;
        const l = intersect(left, away, add(p, scale(on, -oh)), oAway);
        const r = intersect(right, away, add(p, scale(on, oh)), oAway);
        // Meget spidse vinkler giver lange spidser – brug så en lige ende.
        if (l && r && dist(l, p) < h * 6 + oh * 6 && dist(r, p) < h * 6 + oh * 6) return [l, r];
        return [left, right];
      }
      if (others.length >= 2) return [add(left, scale(away, -h)), add(right, scale(away, -h))];
      return [left, right];
    };
    const [la, ra] = corners('a');
    const [lb, rb] = corners('b');
    // Ved b peger "away" modsat, så venstre/højre er byttet om.
    out.set(w.id, [la, rb, lb, ra]);
  }
  return out;
}
