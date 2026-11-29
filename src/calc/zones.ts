/**
 * Områder (zoner) i rum med bad eller bruser efter DS/HD 60364-7-701, 701.30.
 *
 * - Badekar/brusebassin tegnes som rum af typen 'badekar' eller 'brusebassin' (fodaftryk).
 *   Område 1 = fodaftrykket op til højden H, område 2 = 600 mm uden om område 1.
 * - Bruser uden bassin: symbolet 'bruser' (fast vandaftapning). Område 1 = 1200 mm fra udtaget, intet område 2.
 * - H = det højeste af 2250 mm og brusehovedets højde.
 * - Zonerne afgrænses af baderummets vægge (rummet, de ligger i).
 */
import { ZONE_ROOM_TYPES } from '../model/catalog';
import { add, dist, distanceToPolyline, normalize, perp, pointInPolygon, polygonCentroid, scale, sub } from '../model/geometry';
import { deviceHeight, deviceMountPoint } from '../model/heights';
import type { Point, Project, Room, Sheet } from '../model/types';
import { RP, type Tables } from './tables';

export interface BathZone {
  id: string;
  sheetId: string;
  /** Baderummet, zonen ligger i (kan mangle). */
  roomId?: string;
  source: { kind: 'room' | 'device'; id: string };
  basin: 'badekar' | 'brusebassin' | 'uden bassin';
  zone1: Point[];
  zone2: Point[] | null;
  /** Højde for område 1 og 2 over gulv (mm). */
  heightMm: number;
  /** Højde for område 0 (mm over gulv). */
  zone0HeightMm: number;
}

// --- Geometri ---------------------------------------------------------------------

export function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Konveks polygon forskudt d udad med afrundede hjørner. */
export function offsetConvex(poly: Point[], d: number, arcSteps = 8): Point[] {
  const hull = convexHull(poly);
  const n = hull.length;
  if (n < 3) return hull;
  const c = polygonCentroid(hull);
  const normals = hull.map((a, i) => {
    const b = hull[(i + 1) % n];
    let nn = perp(normalize(sub(b, a)));
    const mid = scale(add(a, b), 0.5);
    if (dist(add(mid, nn), c) < dist(mid, c)) nn = scale(nn, -1);
    return nn;
  });
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p = hull[i];
    const n0 = normals[(i - 1 + n) % n];
    const n1 = normals[i];
    let a0 = Math.atan2(n0.y, n0.x);
    let a1 = Math.atan2(n1.y, n1.x);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= arcSteps; k++) {
      const a = a0 + (da * k) / arcSteps;
      out.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d });
    }
  }
  return out;
}

export function circlePolygon(c: Point, r: number, steps = 48): Point[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
}

/** Sutherland–Hodgman: klip polygon med et konvekst polygon. */
export function clipConvex(subject: Point[], clip: Point[]): Point[] {
  const c = convexHull(clip);
  if (c.length < 3) return subject;
  const center = polygonCentroid(c);
  let out = subject;
  for (let i = 0; i < c.length && out.length; i++) {
    const a = c[i];
    const b = c[(i + 1) % c.length];
    const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const inSign = Math.sign(side(center)) || 1;
    const inside = (p: Point) => side(p) * inSign >= -1e-6;
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const pin = inside(p);
      const qin = inside(q);
      if (pin) out.push(p);
      if (pin !== qin) {
        const sp = side(p);
        const sq = side(q);
        const t = sp / (sp - sq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

const isBathRoom = (r: Room) => r.type === 'baderum' || r.type === 'vådrum';

function containingBathroom(sheet: Sheet, p: Point): Room | undefined {
  return sheet.rooms.find((r) => isBathRoom(r) && r.points.length >= 3 && pointInPolygon(p, r.points));
}

// --- Zoner ------------------------------------------------------------------------

export function bathZones(project: Project, sheet: Sheet, T: Tables): BathZone[] {
  const s = project.settings;
  const baseH = T.rule(RP.bathZoneHeight);
  const z2 = T.rule(RP.bathZone2);
  const radius = T.rule(RP.bathShowerRadius);
  const zones: BathZone[] = [];
  const basins = sheet.rooms.filter((r) => ZONE_ROOM_TYPES.has(r.type) && r.points.length >= 3);
  const showers = sheet.devices.filter((d) => d.symbolId === 'bruser');
  const usedShowers = new Set<string>();
  for (const b of basins) {
    const c = polygonCentroid(b.points);
    const room = containingBathroom(sheet, c);
    // Brusehoved tæt på bassinet hæver eventuelt højden.
    let head = 0;
    for (const sh of showers) {
      const m = deviceMountPoint(sh, s);
      if (pointInPolygon(m, b.points) || distanceToPolyline(m, [...b.points, b.points[0]]) <= z2) {
        head = Math.max(head, deviceHeight(sh, s));
        usedShowers.add(sh.id);
      }
    }
    const clip = (poly: Point[]) => (room ? clipConvex(poly, room.points) : poly);
    zones.push({
      id: 'z-' + b.id,
      sheetId: sheet.id,
      roomId: room?.id,
      source: { kind: 'room', id: b.id },
      basin: b.type === 'badekar' ? 'badekar' : 'brusebassin',
      zone1: b.points,
      zone2: clip(offsetConvex(b.points, z2)),
      heightMm: Math.max(baseH, head),
      zone0HeightMm: b.type === 'badekar' ? 600 : 150,
    });
  }
  for (const sh of showers) {
    if (usedShowers.has(sh.id)) continue;
    const m = deviceMountPoint(sh, s);
    const room = containingBathroom(sheet, { x: sh.x, y: sh.y });
    const circle = circlePolygon(m, radius);
    zones.push({
      id: 'z-' + sh.id,
      sheetId: sheet.id,
      roomId: room?.id,
      source: { kind: 'device', id: sh.id },
      basin: 'uden bassin',
      zone1: room ? clipConvex(circle, room.points) : circle,
      zone2: null,
      heightMm: Math.max(baseH, deviceHeight(sh, s)),
      zone0HeightMm: 100,
    });
  }
  return zones;
}

/** Hvilket område et punkt (plan + højde over gulv) ligger i. 0/1/2 eller null. */
export function zoneAt(zones: BathZone[], p: Point, heightMm: number, tolerance = 30): { zone: 0 | 1 | 2; bath: BathZone } | null {
  let best: { zone: 0 | 1 | 2; bath: BathZone } | null = null;
  const inside = (poly: Point[]) => poly.length >= 3 && (pointInPolygon(p, poly) || distanceToPolyline(p, [...poly, poly[0]]) <= tolerance);
  for (const z of zones) {
    if (heightMm > z.heightMm) continue;
    let zone: 0 | 1 | 2 | null = null;
    if (inside(z.zone1)) zone = heightMm <= z.zone0HeightMm && z.basin !== 'uden bassin' && pointInPolygon(p, z.zone1) ? 0 : z.basin === 'uden bassin' && heightMm <= z.zone0HeightMm ? 0 : 1;
    else if (z.zone2 && inside(z.zone2)) zone = 2;
    if (zone !== null && (!best || zone < best.zone)) best = { zone, bath: z };
  }
  return best;
}
