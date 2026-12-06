import { dist, snapAngle, snapToGrid } from '../model/geometry';
import type { Point, Sheet } from '../model/types';

export type SnapKind = 'grid' | 'endpoint' | 'midpoint' | 'device' | 'vertex' | 'none';

export interface SnapResult {
  point: Point;
  kind: SnapKind;
  deviceId?: string;
}

export interface SnapOptions {
  sheet: Sheet;
  grid: number;
  snapGrid: boolean;
  snapObjects: boolean;
  /** Snap-radius i verdens-mm. */
  radius: number;
  /** Startpunkt for vinkellåsning. */
  origin?: Point | null;
  /** Vinkellås i trin (90 = vandret/lodret, 15 med Shift). Mangler: fri vinkel. */
  angleStep?: number | null;
  /** Snap til symbolcentre (kabler). */
  devices?: boolean;
  /** Elementer, der ikke må snappes til (fx det der flyttes). */
  excludeIds?: Set<string>;
}

export function snapPoint(raw: Point, o: SnapOptions): SnapResult {
  // 1. Objekt-snap har forrang.
  if (o.snapObjects) {
    let best: SnapResult | null = null;
    let bestD = o.radius;
    const consider = (p: Point, kind: SnapKind, deviceId?: string) => {
      const d = dist(raw, p);
      if (d < bestD) {
        bestD = d;
        best = { point: { x: p.x, y: p.y }, kind, deviceId };
      }
    };
    if (o.devices) {
      for (const d of o.sheet.devices) {
        if (o.excludeIds?.has(d.id)) continue;
        consider({ x: d.x, y: d.y }, 'device', d.id);
      }
      if (best) return best;
    }
    for (const w of o.sheet.walls) {
      if (o.excludeIds?.has(w.id)) continue;
      consider(w.a, 'endpoint');
      consider(w.b, 'endpoint');
      consider({ x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, 'midpoint');
    }
    for (const r of o.sheet.rooms) {
      if (o.excludeIds?.has(r.id)) continue;
      r.points.forEach((p) => consider(p, 'vertex'));
    }
    for (const c of o.sheet.cables) {
      if (o.excludeIds?.has(c.id)) continue;
      c.points.forEach((p) => consider(p, 'vertex'));
    }
    if (best) return best;
  }
  let p = raw;
  let kind: SnapKind = 'none';
  // 2. Vinkellåsning.
  if (o.origin && o.angleStep) {
    p = snapAngle(o.origin, p, o.angleStep);
    if (o.snapGrid && o.grid > 0) {
      // Rund længden af til gitteret, så retningen bevares.
      const d = dist(o.origin, p);
      const l = Math.round(d / o.grid) * o.grid;
      const f = d === 0 ? 0 : l / d;
      p = { x: o.origin.x + (p.x - o.origin.x) * f, y: o.origin.y + (p.y - o.origin.y) * f };
      kind = 'grid';
    }
    return { point: p, kind };
  }
  // 3. Gitter.
  if (o.snapGrid && o.grid > 0) {
    p = snapToGrid(p, o.grid);
    kind = 'grid';
  }
  return { point: p, kind };
}

/** Fortolk en indtastet længde: tal = mm, med "m" = meter, med "cm" = centimeter. */
export function parseLengthInput(s: string): number | null {
  const t = s.trim().toLowerCase().replace(',', '.');
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!Number.isFinite(v)) return null;
  const unit = m[2] ?? 'mm';
  return unit === 'm' ? v * 1000 : unit === 'cm' ? v * 10 : v;
}

/**
 * Indtastning under tegning: længde og/eller vinkel.
 * "3600", "3,6m", "360cm" = længde; "3,6m<30" eller "3,6m v30" = længde og vinkel; "<30" eller "v30" = kun vinkel.
 * Vinklen er i grader mod uret fra øst (0 = øst/højre, 90 = nord/op, 180 = vest, 270 = syd).
 */
export function parseTypedInput(s: string): { len?: number; angle?: number } | null {
  const t = s.trim().toLowerCase().replace(/°/g, '');
  const m = t.match(/^([^<v]*)(?:[<v](.*))?$/);
  if (!m) return null;
  const lenPart = m[1].trim();
  const angPart = m[2]?.trim();
  const out: { len?: number; angle?: number } = {};
  if (lenPart) {
    const l = parseLengthInput(lenPart);
    if (l === null || l <= 0) return null;
    out.len = l;
  }
  if (angPart !== undefined) {
    if (!angPart) return out.len !== undefined ? out : null;
    const a = parseFloat(angPart.replace(',', '.'));
    if (!Number.isFinite(a)) return null;
    out.angle = ((a % 360) + 360) % 360;
  }
  return out.len !== undefined || out.angle !== undefined ? out : null;
}

/** Retningen for en vinkel (grader mod uret fra øst) i tegningens koordinater (y nedad). */
export function angleDir(deg: number): Point {
  const r = (deg * Math.PI) / 180;
  return { x: Math.cos(r), y: -Math.sin(r) };
}

/** Vinklen fra a til b i grader mod uret fra øst (0–360). */
export function compassAngle(a: Point, b: Point): number {
  const d = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
}
