import { add, dist, normalize, perp, scale, sub } from './geometry';
import type { Dimension, Point } from './types';

export interface DimensionGeometry {
  p1: Point;
  p2: Point;
  dir: Point;
  normal: Point;
  length: number;
  mid: Point;
  angleDeg: number;
}

export function dimensionGeometry(d: Dimension): DimensionGeometry {
  const dir = normalize(sub(d.b, d.a));
  const normal = perp(dir);
  const off = scale(normal, d.offsetMm);
  const p1 = add(d.a, off);
  const p2 = add(d.b, off);
  let angleDeg = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  // Hold teksten læsbar (ikke på hovedet).
  if (angleDeg > 90) angleDeg -= 180;
  if (angleDeg <= -90) angleDeg += 180;
  return { p1, p2, dir, normal, length: dist(d.a, d.b), mid: scale(add(p1, p2), 0.5), angleDeg };
}

/** Beregn forskydning, så målelinjen går gennem punktet p. */
export function offsetThrough(a: Point, b: Point, p: Point): number {
  const dir = normalize(sub(b, a));
  const n = perp(dir);
  const rel = sub(p, a);
  return rel.x * n.x + rel.y * n.y;
}
