import { glyphHalfWidth } from '../assembly/units';
import { distanceToPolyline, normalizeRect, pointInPolygon, projectOnSegment, rotate, segmentIntersectsRect, type Rect } from './geometry';
import { furnitureCorners, itemBounds, textBounds } from './ops';
import { dimensionGeometry } from './dimension';
import { openingGeometry } from './walls';
import type { ItemKind, ItemRef, Point, Sheet } from './types';
import type { LayerId } from '../store/editorStore';

export interface HitOptions {
  tolerance: number;
  symbolSize: number;
  layers: Record<LayerId, boolean>;
  /** Skjult (af filteret eller i hånden) – kan ikke vælges. */
  hidden?: (kind: ItemKind, id: string) => boolean;
}

export function hitTest(sheet: Sheet, p: Point, o: HitOptions): ItemRef | null {
  const { tolerance: tol, symbolSize, layers } = o;
  if (layers.texts) {
    for (let i = sheet.texts.length - 1; i >= 0; i--) {
      const t = sheet.texts[i];
      if (o.hidden?.('text', t.id)) continue;
      const local = rotate(p, -t.rotationDeg, { x: t.x, y: t.y });
      const b = textBounds(t);
      if (local.x >= b.x - tol && local.x <= b.x + b.w + tol && local.y >= b.y - tol && local.y <= b.y + b.h + tol)
        return { kind: 'text', id: t.id };
    }
  }
  if (layers.devices) {
    let best: { id: string; d: number } | null = null;
    for (const d of sheet.devices) {
      if (o.hidden?.('device', d.id)) continue;
      let dd = Math.hypot(p.x - d.x, p.y - d.y);
      // Samlet komponent: tegnene står side om side langs væggen
      const hw = d.assembly?.parts.some((x) => x.fn) ? glyphHalfWidth(d, symbolSize) - symbolSize * 0.45 : 0;
      if (hw > 0) {
        const l = rotate(p, -d.rotationDeg, { x: d.x, y: d.y });
        dd = Math.hypot(Math.max(0, Math.abs(l.x - d.x) - hw), l.y - d.y);
      }
      if (dd <= symbolSize * 0.55 + tol && (!best || dd < best.d)) best = { id: d.id, d: dd };
    }
    if (best) return { kind: 'device', id: best.id };
  }
  if (layers.dimensions) {
    for (const d of sheet.dimensions) {
      if (o.hidden?.('dimension', d.id)) continue;
      const g = dimensionGeometry(d);
      if (projectOnSegment(p, g.p1, g.p2).distance <= tol * 1.5) return { kind: 'dimension', id: d.id };
    }
  }
  if (layers.cables) {
    let best: { id: string; d: number } | null = null;
    for (const c of sheet.cables) {
      if (o.hidden?.('cable', c.id)) continue;
      const dd = distanceToPolyline(p, c.points);
      if (dd <= tol && (!best || dd < best.d)) best = { id: c.id, d: dd };
    }
    if (best) return { kind: 'cable', id: best.id };
  }
  if (layers.walls) {
    for (const op of sheet.openings) {
      const w = sheet.walls.find((x) => x.id === op.wallId);
      if (!w || o.hidden?.('opening', op.id) || o.hidden?.('wall', w.id)) continue;
      const g = openingGeometry(w, op);
      const pr = projectOnSegment(p, g.start, g.end);
      if (pr.distance <= w.thicknessMm / 2 + tol && pr.t > 0 && pr.t < 1) return { kind: 'opening', id: op.id };
    }
    for (const w of sheet.walls) {
      if (o.hidden?.('wall', w.id)) continue;
      if (projectOnSegment(p, w.a, w.b).distance <= w.thicknessMm / 2 + tol) return { kind: 'wall', id: w.id };
    }
  }
  if (layers.furniture) {
    const runs = sheet.furniture ?? [];
    for (let i = runs.length - 1; i >= 0; i--)
      if (!o.hidden?.('furniture', runs[i].id) && pointInPolygon(p, furnitureCorners(runs[i]))) return { kind: 'furniture', id: runs[i].id };
  }
  if (layers.rooms) {
    for (let i = sheet.rooms.length - 1; i >= 0; i--) {
      const r = sheet.rooms[i];
      if (!o.hidden?.('room', r.id) && pointInPolygon(p, r.points)) return { kind: 'room', id: r.id };
    }
  }
  return null;
}

const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const overlaps = (a: Rect, b: Rect) => a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;

/**
 * Elementer i et rektangel. Trukket fra venstre mod højre: kun elementer helt indenfor.
 * Fra højre mod venstre: alle elementer, rektanglet rører (som i CAD).
 */
export function itemsInRect(sheet: Sheet, a: Point, b: Point, o: HitOptions): ItemRef[] {
  const rect = normalizeRect(a, b);
  const crossing = b.x < a.x;
  const out: ItemRef[] = [];
  const test = (ref: ItemRef, segs?: Point[][]) => {
    if (o.hidden?.(ref.kind, ref.id)) return;
    const bb = itemBounds(sheet, ref, o.symbolSize);
    if (!bb) return;
    if (crossing) {
      if (!overlaps(bb, rect)) return;
      if (segs) {
        const hit = segs.some((pts) => pts.some((_, i) => i > 0 && segmentIntersectsRect(pts[i - 1], pts[i], rect)));
        if (!hit) return;
      }
      out.push(ref);
    } else if (inside(bb, rect)) out.push(ref);
  };
  const L = o.layers;
  if (L.rooms) for (const r of sheet.rooms) test({ kind: 'room', id: r.id }, [[...r.points, r.points[0]]]);
  if (L.walls) for (const w of sheet.walls) test({ kind: 'wall', id: w.id }, [[w.a, w.b]]);
  if (L.cables) for (const c of sheet.cables) test({ kind: 'cable', id: c.id }, [c.points]);
  if (L.devices) for (const d of sheet.devices) test({ kind: 'device', id: d.id });
  if (L.texts) for (const t of sheet.texts) test({ kind: 'text', id: t.id });
  if (L.dimensions) for (const d of sheet.dimensions) test({ kind: 'dimension', id: d.id }, [[d.a, d.b]]);
  if (L.furniture)
    for (const f of sheet.furniture ?? []) {
      const c = furnitureCorners(f);
      test({ kind: 'furniture', id: f.id }, [[...c, c[0]]]);
    }
  return out;
}
