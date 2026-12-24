/**
 * Rumnavnenes plads på tegningen (v0.37). Navnet står midt i rummet, når der er plads; ellers flytter det til den
 * nærmeste ledige plads uden om symboler, kabler, skabe, døre og tekster. Er det trukket et andet sted hen
 * (`Room.labelOffset`), bliver det der. Rene funktioner – samme plads på skærm og udskrift. Resultatet gemmes i
 * `calc/cache.roomLabels`.
 */
import { glyphHalfWidth } from '../assembly/units';
import { ZONE_ROOM_TYPES } from './catalog';
import { dimensionGeometry } from './dimension';
import { add, boundsOfPoints, formatNumber, pointInPolygon, polygonArea, polygonCentroid, segmentIntersectsRect, sub, type Rect } from './geometry';
import { furnitureCorners, textBounds } from './ops';
import type { Point, Room, Sheet } from './types';
import { openingGeometry } from './walls';

export interface LabelSettings {
  textSizeMm: number;
  symbolSizeMm: number;
}

export interface LabelLine {
  text: string;
  size: number;
  /** Fra navnets punkt ned til skriftens grundlinje. */
  dy: number;
  bold: boolean;
}

export interface RoomLabel {
  /** Navnets punkt (midt for vandret); linjerne ligger ud fra det. */
  x: number;
  y: number;
  lines: LabelLine[];
  /** Det område, teksten fylder. */
  box: Rect;
  /** Trukket på plads af brugeren. */
  manual: boolean;
  /** Uden rumtypen, fordi der er trangt. */
  short: boolean;
}

/** Bogstavbredder i Arial (‰ af skriftstørrelsen). */
const WIDTHS: Record<string, number> = { ' ': 278, '.': 278, ',': 278, '·': 333, '²': 333, '-': 333, '–': 556, '/': 278, '(': 333, ')': 333, f: 278, i: 222, j: 222, l: 222, m: 833, r: 333, s: 500, t: 278, c: 500, k: 500, v: 500, x: 500, y: 500, z: 500, w: 722, æ: 889, ø: 611, I: 278, M: 833, W: 944, Æ: 1000, J: 500 };

export function textWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) w += WIDTHS[ch] ?? (/[A-ZØÅ]/.test(ch) ? 690 : 556);
  return (w / 1000) * size * (bold ? 1.07 : 1);
}

/** Teksten i rummet: navn og "16,7 m² · køkken" (`short`: uden typen, når der er trangt). */
export function roomLines(r: Room, ts: number, short = false): LabelLine[] {
  if (ZONE_ROOM_TYPES.has(r.type)) return [{ text: r.name, size: ts * 0.6, dy: ts * 0.2, bold: true }];
  const area = `${formatNumber(polygonArea(r.points) / 1e6, 1)} m²`;
  return [
    { text: r.name, size: ts, dy: -ts * 0.15, bold: true },
    { text: area + (r.type !== 'almindeligt' && !short ? ` · ${r.type}` : ''), size: ts * 0.75, dy: ts * 1.05, bold: false },
  ];
}

/** Linjernes rektangler ud fra navnets punkt. */
function lineRects(lines: LabelLine[]): Rect[] {
  return lines.filter((l) => l.text).map((l) => ({ x: -textWidth(l.text, l.size, l.bold) / 2, y: l.dy - l.size * 0.78, w: textWidth(l.text, l.size, l.bold), h: l.size }));
}

const shift = (r: Rect, p: Point): Rect => ({ x: r.x + p.x, y: r.y + p.y, w: r.w, h: r.h });
const grow = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
const union = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Noget, teksten helst ikke skal stå oven i. `weight`: hvor slemt det er (1 = symboler og tekster). */
export interface Obstacle {
  weight: number;
  box: Rect;
  rect?: Rect;
  seg?: [Point, Point];
  poly?: Point[];
}

const ofRect = (rect: Rect, weight = 1): Obstacle => ({ weight, rect, box: rect });
const ofPoly = (poly: Point[], weight: number): Obstacle => ({ weight, poly, box: boundsOfPoints(poly)! });

/** Symboler, deres navne, kabler, skabe, dørslag, egne tekster og mål på arket. */
export function labelObstacles(sheet: Sheet, set: LabelSettings): Obstacle[] {
  const S = set.symbolSizeMm;
  const out: Obstacle[] = [];
  for (const d of sheet.devices) {
    const half = Math.max(S * 0.55, glyphHalfWidth(d, S));
    out.push(ofRect({ x: d.x - half, y: d.y - half, w: half * 2, h: half * 2 }));
    // Gruppenummer og navn øverst til højre for symbolet
    const tag = [d.groupId || d.dcSupplyId ? '00' : '', d.label].filter(Boolean).join(' · ');
    if (tag) out.push(ofRect({ x: d.x + S * 0.45, y: d.y - S * 0.8, w: textWidth(tag, S * 0.4, true), h: S * 0.42 }));
    if (d.smart?.length) out.push(ofRect({ x: d.x - S * 0.85, y: d.y + S * 0.3, w: S * 0.7, h: S * 0.55 }));
  }
  for (const c of sheet.cables)
    for (let i = 1; i < c.points.length; i++) out.push({ weight: 0.8, seg: [c.points[i - 1], c.points[i]], box: boundsOfPoints([c.points[i - 1], c.points[i]])! });
  for (const f of sheet.furniture ?? []) out.push(ofPoly(furnitureCorners(f), 0.6));
  for (const t of sheet.texts) out.push(ofRect(textBounds(t)));
  for (const d of sheet.dimensions) {
    const g = dimensionGeometry(d);
    out.push({ weight: 0.8, seg: [g.p1, g.p2], box: boundsOfPoints([g.p1, g.p2])! });
  }
  for (const o of sheet.openings) {
    const w = o.kind === 'dør' && sheet.walls.find((x) => x.id === o.wallId);
    if (!w) continue;
    // Dørslaget: kvart cirkel fra hængslet
    const g = openingGeometry(w, o);
    const side = o.swingRight ? 1 : -1;
    const n = { x: g.normal.x * side, y: g.normal.y * side };
    const [h, e] = o.hingeRight ? [g.end, g.start] : [g.start, g.end];
    const H = { x: h.x + n.x * g.halfThickness, y: h.y + n.y * g.halfThickness };
    const u = { x: (e.x - h.x) / (o.widthMm || 1), y: (e.y - h.y) / (o.widthMm || 1) };
    const arc = [0, 30, 60, 90].map((deg) => {
      const a = (deg * Math.PI) / 180;
      return { x: H.x + (u.x * Math.cos(a) + n.x * Math.sin(a)) * o.widthMm, y: H.y + (u.y * Math.cos(a) + n.y * Math.sin(a)) * o.widthMm };
    });
    out.push(ofPoly([H, ...arc], 0.5));
  }
  return out;
}

const corners = (r: Rect): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.w, y: r.y },
  { x: r.x + r.w, y: r.y + r.h },
  { x: r.x, y: r.y + r.h },
];
const touches = (r: Rect, poly: Point[]) =>
  corners(r).some((p) => pointInPolygon(p, poly)) || poly.some((_, i) => segmentIntersectsRect(poly[i], poly[(i + 1) % poly.length], r));

/** Hvor meget en tekstlinje rammer noget (0 = fri). */
function hits(r: Rect, o: Obstacle): number {
  if (o.box.x > r.x + r.w || o.box.x + o.box.w < r.x || o.box.y > r.y + r.h || o.box.y + o.box.h < r.y) return 0;
  if (o.rect) {
    const a = overlap(r, o.rect);
    return a > 0 ? o.weight * (0.4 + a / Math.min(r.w * r.h, o.rect.w * o.rect.h)) : 0;
  }
  if (o.seg) return segmentIntersectsRect(o.seg[0], o.seg[1], r) ? o.weight : 0;
  return touches(r, o.poly!) ? o.weight : 0;
}

export interface Placement {
  at: Point;
  /** 0 = helt fri plads. */
  cost: number;
}

/**
 * Den plads nærmest `start`, hvor teksten (rektangler ud fra dens punkt) er inde i området og ikke rammer noget. Findes
 * der ingen, bruges den plads, der rammer mindst.
 */
export function placeText(rects: Rect[], start: Point, area: Rect, inside: (p: Point) => boolean, obstacles: Obstacle[], pad: number): Placement {
  if (!rects.length) return { at: start, cost: 0 };
  const near = obstacles.filter((o) => overlap(grow(o.box, 1), grow(area, pad)) > 0);
  const padded = rects.map((r) => grow(r, pad));
  const cost = (at: Point) => {
    let c = 0;
    for (const p of padded) {
      const r = shift(p, at);
      const cs = corners(r);
      // Også midt på siderne, så hjørnet i et L-formet rum ikke stikker ind i teksten
      const probes = [...cs, { x: r.x + r.w / 2, y: r.y }, { x: r.x + r.w / 2, y: r.y + r.h }];
      c += (probes.filter((q) => !inside(q)).length / probes.length) * 6;
      for (const o of near) c += hits(r, o);
    }
    return c;
  };
  let best: Placement = { at: start, cost: cost(start) };
  if (best.cost === 0) return best;
  const step = Math.max(40, Math.max(area.w, area.h) / 36);
  const spots: { at: Point; d: number }[] = [];
  for (let x = start.x - Math.floor((start.x - area.x) / step) * step; x <= area.x + area.w; x += step)
    for (let y = start.y - Math.floor((start.y - area.y) / step) * step; y <= area.y + area.h; y += step) spots.push({ at: { x, y }, d: Math.hypot(x - start.x, y - start.y) });
  spots.sort((a, b) => a.d - b.d);
  const diag = Math.hypot(area.w, area.h) || 1;
  let bestScore = best.cost;
  for (const s of spots) {
    const c = cost(s.at);
    // Den første frie plads er også den nærmeste
    if (c === 0) return { at: s.at, cost: 0 };
    const score = c + (s.d / diag) * 0.5;
    if (score < bestScore) (bestScore = score), (best = { at: s.at, cost: c });
  }
  return best;
}

function labelAt(at: Point, lines: LabelLine[], manual: boolean, short: boolean): RoomLabel {
  const rects = lineRects(lines);
  return { x: at.x, y: at.y, lines, box: shift(rects.length ? union(rects) : { x: 0, y: 0, w: 0, h: 0 }, at), manual, short };
}

/** Rummets navn et bestemt sted i forhold til rummets midte (mens rummet eller navnet trækkes). */
export function roomLabelAt(r: Room, offset: Point, set: LabelSettings, short = false): RoomLabel {
  return labelAt(add(polygonCentroid(r.points), offset), roomLines(r, set.textSizeMm, short), !!r.labelOffset, short);
}

/** Alle rumnavne på arket med deres plads. */
export function placeRoomLabels(sheet: Sheet, set: LabelSettings): Map<string, RoomLabel> {
  const out = new Map<string, RoomLabel>();
  const ts = set.textSizeMm;
  const rooms = sheet.rooms.filter((r) => r.points.length >= 3);
  let common: Obstacle[] | null = null;
  // Badekar og brusebassiner først: rummets navn skal gå uden om dem
  const zones = rooms.filter((r) => ZONE_ROOM_TYPES.has(r.type));
  for (const r of [...zones, ...rooms.filter((x) => !zones.includes(x))]) {
    if (r.labelOffset) {
      out.set(r.id, roomLabelAt(r, r.labelOffset, set));
      continue;
    }
    common ??= labelObstacles(sheet, set);
    const zone = zones.includes(r);
    const obstacles = [...common, ...(zone ? [] : zones.map((z) => ofPoly(z.points, 0.9)))];
    const c = polygonCentroid(r.points);
    const area = boundsOfPoints(r.points)!;
    const inside = (p: Point) => pointInPolygon(p, r.points);
    const place = (lines: LabelLine[]) => placeText(lineRects(lines), c, area, inside, obstacles, ts * (zone ? 0.05 : 0.15));
    let lines = roomLines(r, ts);
    let best = place(lines);
    let isShort = false;
    if (best.cost > 0 && !zone && r.type !== 'almindeligt') {
      // Trangt: prøv uden rumtypen
      const short = roomLines(r, ts, true);
      const b = place(short);
      if (b.cost < best.cost * 0.7) (best = b), (lines = short), (isShort = true);
    }
    out.set(r.id, labelAt(best.at, lines, false, isShort));
  }
  return out;
}

/** Navnets plads i forhold til rummets midte. */
export const labelOffsetOf = (r: Room, l: RoomLabel): Point => sub({ x: l.x, y: l.y }, polygonCentroid(r.points));

/** Rummet, hvis navn er under punktet (øverste først). */
export function hitRoomLabel(sheet: Sheet, labels: Map<string, RoomLabel>, p: Point, tol: number): string | null {
  for (let i = sheet.rooms.length - 1; i >= 0; i--) {
    const l = labels.get(sheet.rooms[i].id);
    if (l && l.box.w > 0 && p.x >= l.box.x - tol && p.x <= l.box.x + l.box.w + tol && p.y >= l.box.y - tol && p.y <= l.box.y + l.box.h + tol) return sheet.rooms[i].id;
  }
  return null;
}
