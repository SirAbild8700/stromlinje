/** Tegneværktøj: Dør og vindue (flyttet fra controller.ts i v0.27). */
import { add, formatNumber } from '../../model/geometry';
import { newId } from '../../model/ids';
import type { Opening, Point, Wall } from '../../model/types';
import { clampOpeningOffset, nearestWall, wallFrame } from '../../model/walls';
import type { PreviewShape } from '../preview';
import type { PointerInfo, ToolController } from '../controller';

export function openingCandidate(tc: ToolController, cursor: Point): { wall: Wall; opening: Opening } | null {
  const sheet = tc.sheet;
  if (!sheet) return null;
  const hit = nearestWall(sheet, cursor, 800);
  if (!hit) return null;
  const kind = tc.ed.tool === 'door' ? 'dør' : 'vindue';
  const width = kind === 'dør' ? tc.ed.doorWidthMm : tc.ed.windowWidthMm;
  let off = hit.offsetMm;
  if (tc.ed.snapGrid) off = Math.round(off / 50) * 50;
  off = clampOpeningOffset(hit.wall, width, off);
  return {
    wall: hit.wall,
    opening: {
      id: 'preview',
      wallId: hit.wall.id,
      kind,
      offsetMm: off,
      widthMm: width,
      hingeRight: tc.ed.hingeRight,
      swingRight: hit.side > 0,
    },
  };
}

export function openingDistanceLabels(wall: Wall, op: Opening): PreviewShape[] {
  const { length, dir } = wallFrame(wall);
  const left = op.offsetMm - op.widthMm / 2;
  const right = length - op.offsetMm - op.widthMm / 2;
  const pL = add(wall.a, { x: dir.x * (left / 2), y: dir.y * (left / 2) });
  const pR = add(wall.b, { x: -dir.x * (right / 2), y: -dir.y * (right / 2) });
  return [
    { t: 'label', at: pL, text: `${formatNumber(Math.round(left))}` },
    { t: 'label', at: pR, text: `${formatNumber(Math.round(right))}` },
  ];
}

export function openingPreview(tc: ToolController, cursor: Point) {
  const c = openingCandidate(tc, cursor);
  if (!c) {
    tc.api.setPreview({ shapes: [{ t: 'marker', at: cursor }] });
    tc.setStatus('Peg på en væg for at sætte en ' + (tc.ed.tool === 'door' ? 'dør' : 'vindue') + ' ind.');
    return;
  }
  tc.api.setPreview({ shapes: [{ t: 'opening', wall: c.wall, opening: c.opening }, ...openingDistanceLabels(c.wall, c.opening)] });
  tc.setStatus(
    tc.ed.tool === 'door'
      ? 'Klik for at indsætte døren. Musens side bestemmer åbneretning · F skifter hængselside.'
      : 'Klik for at indsætte vinduet.',
  );
}

export function openingClick(tc: ToolController, e: PointerInfo) {
  const c = openingCandidate(tc, e.world);
  if (!c) return;
  const op: Opening = { ...c.opening, id: newId('open') };
  tc.mutateSheet((s) => {
    s.openings.push(op);
  });
}
