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
