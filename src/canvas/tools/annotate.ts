/** Tegneværktøj: Tekst, mål og kalibrering af plantegning (flyttet fra controller.ts i v0.27). */
import { offsetThrough } from '../../model/dimension';
import { dist, formatNumber } from '../../model/geometry';
import { newId } from '../../model/ids';
import type { Point } from '../../model/types';
import { promptText } from '../../ui/dialogs';
import type { PreviewShape } from '../preview';
import { parseLengthInput } from '../snap';
import type { PointerInfo, ToolController } from '../controller';
import { ANGLE_HINT } from './common';

export async function textClick(tc: ToolController, e: PointerInfo) {
  const at = tc.snap(e.world).point;
  tc.busy = true;
  const text = await promptText('Ny tekst', '', 'Tekst på tegningen', true);
  tc.busy = false;
  if (!text) return;
  const id = newId('txt');
  const size = tc.ed.textSizeMm ?? tc.proj.settings.textSizeMm;
  tc.mutateSheet((s) => {
    s.texts.push({ id, x: at.x, y: at.y, text, sizeMm: size, rotationDeg: 0 });
  });
}

export function dimensionPreview(tc: ToolController, cursor: Point) {
  const shapes: PreviewShape[] = [];
  if (tc.pts.length === 0) {
    const s = tc.snap(cursor);
    tc.api.setPreview({ shapes: [{ t: 'marker', at: s.point }], snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
    tc.setStatus('Klik på første målepunkt.');
    return;
  }
  if (tc.pts.length === 1) {
    const s = tc.snap(cursor, { origin: tc.pts[0] });
    shapes.push({ t: 'dimension', dim: { id: 'p', a: tc.pts[0], b: s.point, offsetMm: 0 } });
    if (tc.typed) shapes.push({ t: 'label', at: s.point, text: `${tc.typed} ↵` });
    tc.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
    tc.setStatus(`Klik på andet målepunkt · tast længde/vinkel + Enter · ${ANGLE_HINT(tc.ed.ortho)}`);
    return;
  }
  const [a, b] = tc.pts;
  shapes.push({ t: 'dimension', dim: { id: 'p', a, b, offsetMm: offsetThrough(a, b, cursor) } });
  tc.api.setPreview({ shapes });
  tc.setStatus('Klik for at placere målelinjen.');
}

export function dimensionClick(tc: ToolController, e: PointerInfo) {
  if (tc.pts.length === 0) {
    tc.pts = [tc.snap(e.world).point];
  } else if (tc.pts.length === 1) {
    const b = tc.snap(e.world, { origin: tc.pts[0] }).point;
    if (dist(tc.pts[0], b) < 1) return;
    tc.pts.push(b);
  } else {
    const [a, b] = tc.pts;
    const dim = { id: newId('dim'), a, b, offsetMm: offsetThrough(a, b, e.world) };
    tc.mutateSheet((s) => {
      s.dimensions.push(dim);
    });
    tc.pts = [];
  }
  dimensionPreview(tc, e.world);
}

// --- Kalibrering af underlag ------------------------------------------------------------

export function calibratePreview(tc: ToolController, cursor: Point) {
  const shapes: PreviewShape[] = [{ t: 'marker', at: cursor }];
  if (tc.pts.length === 1) {
    shapes.push({ t: 'polyline', points: [tc.pts[0], cursor], color: 'var(--d-live)', width: 2 });
    shapes.push({ t: 'marker', at: tc.pts[0] });
  }
  tc.api.setPreview({ shapes });
  tc.setStatus(
    tc.sheet?.underlay
      ? tc.pts.length === 0
        ? 'Kalibrering: klik på første punkt af et kendt mål på plantegningen (zoom gerne ind).'
        : 'Klik på andet punkt af det kendte mål.'
      : 'Der er ingen plantegning at kalibrere. Indlæs en via Fil → Indlæs plantegning.',
  );
}

export async function calibrateClick(tc: ToolController, e: PointerInfo) {
  if (!tc.sheet?.underlay) return;
  if (tc.pts.length === 0) {
    tc.pts = [e.world];
    calibratePreview(tc, e.world);
    return;
  }
  const a = tc.pts[0];
  const b = e.world;
  tc.pts = [];
  tc.api.setPreview(null);
  const measured = dist(a, b);
  if (measured < 1) return;
  tc.busy = true;
  const answer = await promptText(
    'Kalibrér plantegning',
    '',
    `Afstanden mellem de to punkter er nu ${formatNumber(Math.round(measured))} mm på tegningen. Hvor langt er der i virkeligheden? (mm, eller fx 3,6m)`,
  );
  tc.busy = false;
  if (!answer) return;
  const real = parseLengthInput(answer);
  if (!real || real <= 0) return;
  const f = real / measured;
  tc.mutateSheet((s) => {
    const u = s.underlay;
    if (!u) return;
    u.mmPerPx *= f;
    u.x = a.x + (u.x - a.x) * f;
    u.y = a.y + (u.y - a.y) * f;
    u.calibrated = true;
  });
  // Videre i Hus: tegn væggene ovenpå
  tc.ed.setHouseMode('vaegge');
  tc.setStatus(`Plantegningen er kalibreret (skaleret ${formatNumber(f, 3)}×). Tegn nu væggene ovenpå – eller vælg en anden måde under Hus.`);
}
