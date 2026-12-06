import type { Point } from './types';

export const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s });
export const len = (a: Point) => Math.hypot(a.x, a.y);
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
export const normalize = (a: Point): Point => {
  const l = len(a);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
/** Venstre normal (i SVG-koordinater med y nedad er det "højre" visuelt; bruges konsekvent). */
export const perp = (a: Point): Point => ({ x: -a.y, y: a.x });
export const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const deg2rad = (d: number) => (d * Math.PI) / 180;
export const rad2deg = (r: number) => (r * 180) / Math.PI;
export const angleDeg = (a: Point, b: Point) => rad2deg(Math.atan2(b.y - a.y, b.x - a.x));

export function rotate(p: Point, deg: number, origin: Point = { x: 0, y: 0 }): Point {
  const r = deg2rad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  return { x: origin.x + dx * c - dy * s, y: origin.y + dx * s + dy * c };
}

export function normalizeAngle(deg: number): number {
  let d = deg % 360;
  if (d < 0) d += 360;
  return Math.round(d * 1000) / 1000;
}

export function polylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist(points[i - 1], points[i]);
  return total;
}

/** Nærmeste punkt på linjestykket ab og parameter t i [0,1]. */
export function projectOnSegment(p: Point, a: Point, b: Point): { point: Point; t: number; distance: number } {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  let t = l2 === 0 ? 0 : dot(sub(p, a), ab) / l2;
  t = Math.max(0, Math.min(1, t));
  const point = lerp(a, b, t);
  return { point, t, distance: dist(p, point) };
}

export function distanceToPolyline(p: Point, points: Point[]): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    best = Math.min(best, projectOnSegment(p, points[i - 1], points[i]).distance);
  }
  if (points.length === 1) best = dist(p, points[0]);
  return best;
}

export function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Polygonareal i mm² (altid positivt). */
export function polygonArea(poly: Point[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  }
  return Math.abs(a / 2);
}

export function polygonCentroid(poly: Point[]): Point {
  let cx = 0, cy = 0, a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j].x * poly[i].y - poly[i].x * poly[j].y;
    cx += (poly[j].x + poly[i].x) * f;
    cy += (poly[j].y + poly[i].y) * f;
    a += f;
  }
  if (Math.abs(a) < 1e-9) {
    const n = poly.length || 1;
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n };
  }
  a *= 0.5;
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boundsOfPoints(points: Point[]): Rect | null {
  if (points.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

export function rectContainsPoint(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function normalizeRect(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
}

export function snapToGrid(p: Point, grid: number): Point {
  if (grid <= 0) return p;
  return { x: Math.round(p.x / grid) * grid, y: Math.round(p.y / grid) * grid };
}

/** Lås vinklen fra origin til p til nærmeste multiplum af stepDeg. */
/** Lås retningen fra origin til p til trin af stepDeg. Punktet projiceres ind på den låste retning (fx x bevares ved vandret). */
export function snapAngle(origin: Point, p: Point, stepDeg = 45): Point {
  const d = dist(origin, p);
  if (d === 0) return p;
  const ang = angleDeg(origin, p);
  const snapped = Math.round(ang / stepDeg) * stepDeg;
  const r = deg2rad(snapped);
  // Vandret/lodret præcist (ingen afrundingsstøj som 1e-13)
  const q = ((snapped % 360) + 360) % 360;
  const u = q % 90 === 0 ? { x: [1, 0, -1, 0][q / 90], y: [0, 1, 0, -1][q / 90] } : { x: Math.cos(r), y: Math.sin(r) };
  const l = Math.max(0, (p.x - origin.x) * u.x + (p.y - origin.y) * u.y);
  return { x: origin.x + u.x * l, y: origin.y + u.y * l };
}

export function segmentIntersectsRect(a: Point, b: Point, r: Rect): boolean {
  if (rectContainsPoint(r, a) || rectContainsPoint(r, b)) return true;
  const corners = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ];
  for (let i = 0; i < 4; i++) {
    if (segmentsIntersect(a, b, corners[i], corners[(i + 1) % 4])) return true;
  }
  return false;
}

export function segmentsIntersect(p1: Point, p2: Point, p3: Point, p4: Point): boolean {
  const d1 = cross(sub(p4, p3), sub(p1, p3));
  const d2 = cross(sub(p4, p3), sub(p2, p3));
  const d3 = cross(sub(p2, p1), sub(p3, p1));
  const d4 = cross(sub(p2, p1), sub(p4, p1));
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export const formatMeters = (mm: number, decimals = 2) =>
  (mm / 1000).toLocaleString('da-DK', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + ' m';

export const formatNumber = (n: number, decimals = 0) =>
  n.toLocaleString('da-DK', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
