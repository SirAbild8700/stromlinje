/** Tegneværktøj: Hus → Vægge (kæde, rektangel, indvendige mål) (flyttet fra controller.ts i v0.27). */
import { dist, formatNumber } from '../../model/geometry';
import { newId } from '../../model/ids';
import type { Point, Wall } from '../../model/types';
import { wallsAroundOutline } from '../../model/outline';
import { compassAngle } from '../snap';
import type { PointerInfo, ToolController } from '../controller';
import { ANGLE_HINT } from './common';

export function rectCorners(a: Point, b: Point): Point[] {
  return [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
}

export function wallPreview(tc: ToolController, cursor: Point) {
  const inner = tc.ed.wallMeasure === 'inderside';
  if (tc.ed.wallMode === 'rektangel' && tc.pts.length === 1) {
    const a = tc.pts[0];
    const s = tc.snap(cursor);
    const c = rectCorners(a, s.point);
    const t = tc.ed.wallThicknessMm;
    if (inner) {
      const ws = innerWalls(tc, c, true);
      tc.api.setPreview({
        shapes: [
          ...ws.map((w) => ({ t: 'wall' as const, a: w.a, b: w.b, thicknessMm: w.thicknessMm })),
          { t: 'polyline', points: c, closed: true, color: '#2a7', dashed: true },
          { t: 'label', at: s.point, text: `${formatNumber(Math.round(Math.abs(s.point.x - a.x)))} × ${formatNumber(Math.round(Math.abs(s.point.y - a.y)))} mm (indvendigt)` },
        ],
        snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
      });
      tc.setStatus('Klik på det modsatte indvendige hjørne. Målene er indvendige – væggene lægges udenom.');
      return;
    }
    tc.api.setPreview({
      shapes: [
        ...c.map((p, i) => ({ t: 'wall' as const, a: p, b: c[(i + 1) % 4], thicknessMm: t })),
        {
          t: 'label',
          at: s.point,
          text: `${formatNumber(Math.round(Math.abs(s.point.x - a.x)))} × ${formatNumber(Math.round(Math.abs(s.point.y - a.y)))} mm (midt i væg)`,
        },
      ],
      snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
    });
    tc.setStatus('Klik på det modsatte hjørne. Målene er til midten af væggene.');
    return;
  }
  if (tc.pts.length === 0) {
    const s = tc.snap(cursor);
    tc.api.setPreview({ shapes: [{ t: 'marker', at: s.point }], snap: s.kind !== 'none' ? s : null });
    tc.setStatus(`Klik for at starte en væg. ${tc.ed.ortho ? 'Låst til vandret/lodret – hold Shift for 15°-trin, F8 slår låsen fra.' : 'Fri vinkel (F8 låser til vandret/lodret) – hold Shift for 15°-trin.'}`);
    return;
  }
  const from = tc.pts[tc.pts.length - 1];
  let s = tc.snap(cursor, { origin: from });
  if (inner) {
    // Indvendige mål: omridset tegnes, væggene lægges udenom (først når figuren er færdig)
    const closing = tc.pts.length >= 3 && dist(s.point, tc.pts[0]) < 12 / tc.api.zoom();
    if (closing) s = { point: tc.pts[0], kind: 'endpoint' };
    const outline = closing ? [...tc.pts] : [...tc.pts, s.point];
    const ws = innerWalls(tc, outline, closing);
    const l = dist(from, s.point);
    tc.api.setPreview({
      shapes: [
        ...ws.map((w) => ({ t: 'wall' as const, a: w.a, b: w.b, thicknessMm: w.thicknessMm })),
        { t: 'polyline', points: [...tc.pts, s.point], color: '#2a7', dashed: true },
        { t: 'label', at: s.point, text: tc.typed ? `${tc.typed} ↵` : `${formatNumber(Math.round(l))} mm · ${formatNumber(Math.round(compassAngle(from, s.point) * 10) / 10)}° (indvendigt)` },
      ],
      snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
    });
    tc.setStatus(
      closing
        ? 'Klik for at lukke rummet – væggene lægges udenom.'
        : `Indvendige mål: klik på næste indvendige hjørne · tast længde/vinkel + Enter · ${ANGLE_HINT(tc.ed.ortho)} · klik på første punkt for at lukke · dobbeltklik/højreklik afslutter (åben) · Esc annullerer`,
    );
    return;
  }
  const len = dist(from, s.point);
  const label = tc.typed ? `${tc.typed} ↵` : `${formatNumber(Math.round(len))} mm · ${formatNumber(Math.round(compassAngle(from, s.point) * 10) / 10)}°`;
  tc.api.setPreview({
    shapes: [
      { t: 'wall', a: from, b: s.point, thicknessMm: tc.ed.wallThicknessMm },
      { t: 'label', at: s.point, text: label },
    ],
    snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null,
  });
  tc.setStatus(`Klik for næste punkt · skriv længde og/eller vinkel (fx 3,6m · 3,6m<30 · <30) og tryk Enter · ${ANGLE_HINT(tc.ed.ortho)} · dobbeltklik/højreklik/Esc afslutter`);
}

export function wallClick(tc: ToolController, e: PointerInfo) {
  if (tc.ed.wallMode === 'rektangel') {
    const s = tc.snap(e.world);
    if (tc.pts.length === 0) {
      tc.pts = [s.point];
      wallPreview(tc, e.world);
      return;
    }
    const a = tc.pts[0];
    if (Math.abs(s.point.x - a.x) < 1 || Math.abs(s.point.y - a.y) < 1) return;
    const c = rectCorners(a, s.point);
    const kind = tc.ed.activeWallKind;
    const t = tc.ed.wallThicknessMm;
    if (tc.ed.wallMeasure === 'inderside') commitInnerWalls(tc, c, true);
    else
      tc.mutateSheet((sh) => {
        c.forEach((p, i) => sh.walls.push({ id: newId('wall'), a: { ...p }, b: { ...c[(i + 1) % 4] }, thicknessMm: t, kind }));
      });
    tc.pts = [];
    wallPreview(tc, e.world);
    return;
  }
  const from = tc.pts[tc.pts.length - 1];
  const s = tc.snap(e.world, { origin: from });
  if (!from) {
    tc.pts = [s.point];
    wallPreview(tc, e.world);
    return;
  }
  if (tc.ed.wallMeasure === 'inderside') {
    // Indvendige mål: saml hjørnerne; luk ved klik på første punkt
    if (tc.pts.length >= 3 && dist(s.point, tc.pts[0]) < 12 / tc.api.zoom()) {
      commitInnerWalls(tc, [...tc.pts], true);
      tc.pts = [];
      tc.typed = '';
      wallPreview(tc, e.world);
      return;
    }
    if (dist(from, s.point) < 1) return;
    tc.pts.push(s.point);
    tc.typed = '';
    wallPreview(tc, e.world);
    return;
  }
  addWall(tc, from, s.point);
}

/** Vægge udenom et indvendigt omrids (væg-værktøjets type og tykkelse). */
export function innerWalls(tc: ToolController, outline: Point[], closed: boolean) {
  const sheet = tc.sheet;
  if (!sheet || outline.length < 2) return [];
  return wallsAroundOutline(sheet, outline, { closed, kind: tc.ed.activeWallKind, thicknessMm: tc.ed.wallThicknessMm }).walls;
}

export function commitInnerWalls(tc: ToolController, outline: Point[], closed: boolean) {
  const ws = innerWalls(tc, outline, closed);
  if (!ws.length) return;
  tc.mutateSheet((sh) => {
    for (const w of ws) sh.walls.push({ ...w, id: newId('wall') });
  });
  tc.setStatus(`${ws.length} vægge lagt udenom de indvendige mål.`);
}

export function addWall(tc: ToolController, a: Point, b: Point) {
  if (dist(a, b) < 1) return;
  const kind = tc.ed.activeWallKind;
  const wall: Wall = { id: newId('wall'), a: { ...a }, b: { ...b }, thicknessMm: tc.ed.wallThicknessMm, kind };
  tc.mutateSheet((s) => {
    s.walls.push(wall);
  });
  tc.pts.push({ ...b });
  tc.typed = '';
  if (tc.lastCursor) wallPreview(tc, tc.lastCursor);
}
