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
  /** Lås til 90° (ortogonal) */
  ortho?: boolean;
  /** Lås til 45° (Shift) */
  angle45?: boolean;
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
  if (o.origin && (o.ortho || o.angle45)) {
    p = snapAngle(o.origin, p, o.angle45 ? 45 : 90);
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
