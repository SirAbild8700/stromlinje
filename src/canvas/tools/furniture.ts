/** Tegneværktøj: Inventar (række og modul) (flyttet fra controller.ts i v0.27). */
import { formatNumber } from '../../model/geometry';
import { newId } from '../../model/ids';
import type { FurnitureRun, Point } from '../../model/types';
import { FURNITURE_KINDS, newRun, splitModules } from '../../furniture/catalog';
import { runEnds, snapRunToWall } from '../../furniture/geometry';
import type { PreviewShape } from '../preview';
import type { PointerInfo, ToolController } from '../controller';

/** Startpunkt: mod nærmeste væg (for vægtyper) eller frit. */
export function furnitureAnchor(tc: ToolController, cursor: Point): { p: Point; rotationDeg: number; side: 1 | -1; wall: boolean } {
  const kind = FURNITURE_KINDS[tc.ed.furnitureKind];
  const sheet = tc.sheet!;
  if (kind.wall) {
    const w = snapRunToWall(sheet, cursor);
    if (w) return { p: w.point, rotationDeg: w.rotationDeg, side: w.side, wall: true };
  }
  const s = tc.snap(cursor);
  return { p: s.point, rotationDeg: 0, side: 1, wall: false };
}

/** Rækken, som den ser ud med musen i `cursor` (null før første klik i rækketilstand). */
export function furnitureDraft(tc: ToolController, cursor: Point): FurnitureRun | null {
  const ed = tc.ed;
  const kind = FURNITURE_KINDS[ed.furnitureKind];
  const content = kind.contents[0];
  if (ed.furnitureMode === 'modul') {
    const a = furnitureAnchor(tc, cursor);
    const w = ed.furnitureModuleMm;
    const u = { x: Math.cos((a.rotationDeg * Math.PI) / 180), y: Math.sin((a.rotationDeg * Math.PI) / 180) };
    let start = { x: a.p.x - (u.x * w) / 2, y: a.p.y - (u.y * w) / 2 };
    // Klæb til enden af en eksisterende række af samme type
    for (const e of runEnds(tc.sheet!, ed.furnitureKind)) {
      if (Math.abs(((e.run.rotationDeg - a.rotationDeg + 540) % 360) - 180) > 1 || e.run.side !== a.side) continue;
      const target = e.end === 'slut' ? e.at : { x: e.at.x - u.x * w, y: e.at.y - u.y * w };
      if (Math.hypot(target.x - start.x, target.y - start.y) < Math.max(150, w * 0.4)) start = target;
    }
    return newRun(ed.furnitureKind, start, a.rotationDeg, a.side, [{ widthMm: w, content }], 'preview');
  }
  const st = tc.furnStart;
  if (!st) return null;
  let rot = st.rotationDeg;
  let len: number;
  let start = st.p;
  if (st.wall) {
    const u = { x: Math.cos((rot * Math.PI) / 180), y: Math.sin((rot * Math.PI) / 180) };
    const t = (cursor.x - st.p.x) * u.x + (cursor.y - st.p.y) * u.y;
    len = Math.abs(t);
    if (t < 0) start = { x: st.p.x + u.x * t, y: st.p.y + u.y * t };
  } else {
    const s = tc.snap(cursor, { origin: st.p });
    rot = (Math.atan2(s.point.y - st.p.y, s.point.x - st.p.x) * 180) / Math.PI;
    len = Math.hypot(s.point.x - st.p.x, s.point.y - st.p.y);
  }
  len = Math.round(len / 10) * 10;
  if (len < 100) return null;
  return newRun(ed.furnitureKind, start, rot, st.side, splitModules(len, kind.moduleMm, content), 'preview');
}

export function furniturePreview(tc: ToolController, cursor: Point) {
  if (!tc.sheet) return;
  const ed = tc.ed;
  const kind = FURNITURE_KINDS[ed.furnitureKind];
  const run = furnitureDraft(tc, cursor);
  const shapes: PreviewShape[] = [];
  if (run) {
    shapes.push({ t: 'furniture', run });
    const L = run.modules.reduce((x, m) => x + m.widthMm, 0);
    shapes.push({ t: 'label', at: cursor, text: `${formatNumber(L / 1000, 2)} m · ${run.modules.length} modul${run.modules.length === 1 ? '' : 'er'}` });
  } else if (ed.furnitureMode === 'række') {
    const a = furnitureAnchor(tc, cursor);
    shapes.push({ t: 'marker', at: a.p });
  }
  tc.api.setPreview({ shapes });
  tc.setStatus(
    ed.furnitureMode === 'modul'
      ? `${kind.label}: klik for at sætte et modul på ${ed.furnitureModuleMm} mm${kind.wall ? ' mod væggen' : ''} – det sætter sig i forlængelse af andre moduler · Esc afslutter`
      : tc.furnStart
        ? `${kind.label}: klik ved rækkens slutning · Esc fortryder`
        : `${kind.label}: klik ved rækkens start${kind.wall ? ' (ved væggen)' : ''}`,
  );
}

export function furnitureClick(tc: ToolController, e: PointerInfo) {
  if (!tc.sheet) return;
  const ed = tc.ed;
  if (ed.furnitureMode === 'række' && !tc.furnStart) {
    tc.furnStart = furnitureAnchor(tc, e.world);
    tc.pts = [tc.furnStart.p];
    return;
  }
  const run = furnitureDraft(tc, e.world);
  if (!run) return;
  const id = newId('inv');
  const sheet = tc.sheet;
  // Enkelt modul i forlængelse af en række af samme type → tilføj modulet til rækken.
  let mergedInto: string | null = null;
  if (ed.furnitureMode === 'modul') {
    for (const x of runEnds(sheet, run.kind)) {
      if (Math.abs(((x.run.rotationDeg - run.rotationDeg + 540) % 360) - 180) > 1 || x.run.side !== run.side) continue;
      const w = run.modules[0].widthMm;
      const u = { x: Math.cos((run.rotationDeg * Math.PI) / 180), y: Math.sin((run.rotationDeg * Math.PI) / 180) };
      const end = { x: run.x + u.x * w, y: run.y + u.y * w };
      if (x.end === 'slut' && Math.hypot(x.at.x - run.x, x.at.y - run.y) < 2) mergedInto = x.run.id + ':slut';
      else if (x.end === 'start' && Math.hypot(x.at.x - end.x, x.at.y - end.y) < 2) mergedInto = x.run.id + ':start';
      if (mergedInto) break;
    }
  }
  tc.mutateSheet((s) => {
    if (mergedInto) {
      const [rid, where] = mergedInto.split(':');
      const r = (s.furniture ?? []).find((x) => x.id === rid);
      if (r) {
        if (where === 'slut') r.modules.push(...run.modules);
        else {
          r.modules.unshift(...run.modules);
          r.x = run.x;
          r.y = run.y;
        }
        return;
      }
    }
    (s.furniture ??= []).push({ ...run, id });
  });
  tc.ed.setSelection([{ kind: 'furniture', id: mergedInto ? mergedInto.split(':')[0] : id }]);
  tc.furnStart = null;
  tc.pts = [];
  furniturePreview(tc, e.world);
}
