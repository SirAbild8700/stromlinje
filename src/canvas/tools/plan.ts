/** Tegneværktøj: Hus → Indvendige mål (rumplanen) (flyttet fra controller.ts i v0.27). */
import type { Point } from '../../model/types';
import { cellRects, formatM, ghostRect, planHit, roomName, usePlanDialog } from '../../plan/actions';
import { SIDE_NAME } from '../../plan/actions';
import type { PointerInfo, ToolController } from '../controller';

export function planPreview(tc: ToolController, p: Point) {
  const plan = tc.sheet?.plan;
  if (!plan || plan.rooms.length === 0) {
    const at = tc.snap(p).point;
    tc.setStatus('Klik hvor det første rum skal ligge (rummets nordvestlige hjørne – øverst til venstre).');
    return tc.api.setPreview({ shapes: [{ t: 'marker', at }, { t: 'label', at, text: 'Første rum' }] });
  }
  const hit = planHit(plan, p);
  if (!hit) {
    tc.setStatus('Klik ved siden af et rum for at sætte et nyt rum ind på den side, eller klik i et rum for at rette det.');
    return tc.api.setPreview(null);
  }
  const rect = (r: { x: number; y: number; w: number; d: number }) => [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.d },
    { x: r.x, y: r.y + r.d },
  ];
  if (hit.kind === 'cell') {
    const r = cellRects(plan).get(hit.cellId)!;
    tc.setStatus(`Klik for at rette ${roomName(plan, hit.cellId)}.`);
    return tc.api.setPreview({
      shapes: [
        { t: 'polyline', points: rect(r), closed: true, color: 'var(--d-draft)', width: 2.5 },
        { t: 'label', at: p, text: `${roomName(plan, hit.cellId)} ${formatM(r.w)} × ${formatM(r.d)}` },
      ],
    });
  }
  const last = usePlanDialog.getState().last;
  const g = ghostRect(plan, hit.cellId, hit.side, last.w, last.d)!;
  const where = `${SIDE_NAME[hit.side].split(' (')[0]} ${roomName(plan, hit.cellId)}`;
  tc.setStatus(`Klik for at sætte et nyt rum ind ${where}.`);
  return tc.api.setPreview({
    shapes: [
      { t: 'polyline', points: rect(g), closed: true, color: 'var(--d-draft)', dashed: true, width: 2 },
      { t: 'label', at: { x: g.x + g.w / 2, y: g.y + g.d / 2 }, text: `+ Nyt rum ${where}` },
    ],
  });
}

export function planClick(tc: ToolController, e: PointerInfo) {
  const plan = tc.sheet?.plan;
  const dlg = usePlanDialog.getState();
  if (!plan || plan.rooms.length === 0) {
    const at = tc.snap(e.world).point;
    dlg.open({ mode: 'new', origin: { x: Math.round(at.x), y: Math.round(at.y) } });
    return;
  }
  const hit = planHit(plan, e.world);
  if (!hit) return;
  tc.api.setPreview(null);
  if (hit.kind === 'cell') dlg.open({ mode: 'edit', roomId: hit.roomId });
  else dlg.open({ mode: 'new', anchor: { cellId: hit.cellId, side: hit.side } });
}
