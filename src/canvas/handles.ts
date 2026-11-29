import { dimensionGeometry } from '../model/dimension';
import { dist } from '../model/geometry';
import type { ItemRef, Point, Sheet } from '../model/types';
import type { Handle } from './preview';

export function handlesForSelection(sheet: Sheet | undefined, selection: ItemRef[]): Handle[] {
  if (!sheet || selection.length !== 1) return [];
  const r = selection[0];
  const out: Handle[] = [];
  switch (r.kind) {
    case 'wall': {
      const w = sheet.walls.find((x) => x.id === r.id);
      // Vægge fra rumplanen styres af målene.
      if (w && !(sheet.plan && w.fromPlan)) {
        out.push({ kind: 'wall-a', id: w.id, index: 0, at: w.a });
        out.push({ kind: 'wall-b', id: w.id, index: 1, at: w.b });
      }
      break;
    }
    case 'cable': {
      const c = sheet.cables.find((x) => x.id === r.id);
      c?.points.forEach((p, i) => out.push({ kind: 'cable-vertex', id: c.id, index: i, at: p }));
      break;
    }
    case 'room': {
      const rm = sheet.rooms.find((x) => x.id === r.id);
      if (rm && sheet.plan?.rooms.some((pr) => pr.roomId === rm.id)) break;
      rm?.points.forEach((p, i) => out.push({ kind: 'room-vertex', id: rm.id, index: i, at: p }));
      break;
    }
    case 'dimension': {
      const d = sheet.dimensions.find((x) => x.id === r.id);
      if (d) {
        const g = dimensionGeometry(d);
        out.push({ kind: 'dim-a', id: d.id, index: 0, at: d.a });
        out.push({ kind: 'dim-b', id: d.id, index: 1, at: d.b });
        out.push({ kind: 'dim-offset', id: d.id, index: 2, at: g.mid });
      }
      break;
    }
  }
  return out;
}

export function hitHandle(handles: Handle[], p: Point, radius: number): Handle | null {
  let best: Handle | null = null;
  let bestD = radius;
  for (const h of handles) {
    const d = dist(h.at, p);
    if (d <= bestD) {
      bestD = d;
      best = h;
    }
  }
  return best;
}
