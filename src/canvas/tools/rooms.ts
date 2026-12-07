/** Tegneværktøj: Hus → Rum (fri hånd, klik i rummet, hjørner) og navngivning (flyttet fra controller.ts i v0.27). */
import { dist, formatNumber, pointInPolygon } from '../../model/geometry';
import { newId } from '../../model/ids';
import type { Point, Sheet } from '../../model/types';
import { addFreeRoom } from '../../plan/free';
import { roomFromWalls } from '../../model/autoroom';
import { ZONE_ROOM_TYPES } from '../../model/catalog';
import { setRightHidden, useEditor } from '../../store/editorStore';
import { promptText } from '../../ui/dialogs';
import type { PreviewShape } from '../preview';
import { compassAngle } from '../snap';
import type { PointerInfo, ToolController } from '../controller';
import { ANGLE_HINT, guessRoomType } from './common';
import { innerWalls } from './walls';

/** Dobbeltklik i et rum med Vælg: nyt navn; typen vælges under Egenskaber (v0.26). */
export async function nameRoom(tc: ToolController, id: string) {
  const r = tc.sheet?.rooms.find((x) => x.id === id);
  if (!r) return;
  tc.ed.setSelection([{ kind: 'room', id }]);
  tc.busy = true;
  const name = await promptText('Rum', r.name, 'Navn på rummet (typen vælges under Egenskaber)');
  tc.busy = false;
  if (name !== null && name.trim() && name.trim() !== r.name) {
    const guessed = guessRoomType(r.name) === r.type;
    tc.mutateSheet((s) => {
      const x = s.rooms.find((y) => y.id === id);
      if (!x) return;
      x.name = name.trim();
      // Var typen gættet ud fra det gamle navn, gættes den igen (fx "Rum 3" → "Bad")
      if (guessed && !ZONE_ROOM_TYPES.has(x.type)) {
        const t = guessRoomType(x.name);
        if (!ZONE_ROOM_TYPES.has(t)) x.type = t;
      }
    });
  }
  useEditor.getState().set({ rightTab: 'egenskaber' });
  setRightHidden(false);
}

export function roomPreview(tc: ToolController, cursor: Point) {
  if (tc.ed.roomMode === 'klik' && tc.pts.length === 0) {
    tc.api.setPreview({ shapes: [{ t: 'marker', at: cursor }] });
    tc.setStatus('Klik inde i et rum, der er lukket af vægge – rummet følger væggenes inderside. (Skift til "Hjørner" for at tegne selv.)');
    return;
  }
  const s = tc.snap(cursor, { origin: tc.pts[tc.pts.length - 1] ?? null });
  const pts = [...tc.pts, s.point];
  const shapes: PreviewShape[] = [{ t: 'marker', at: s.point }];
  // Rum i fri hånd med vægge udenom: vis væggene
  if (tc.ed.roomWalls && tc.pts.length > 0)
    for (const w of innerWalls(tc, pts, pts.length > 2)) shapes.push({ t: 'wall', a: w.a, b: w.b, thicknessMm: w.thicknessMm });
  if (tc.pts.length > 0) shapes.push({ t: 'polyline', points: pts, closed: pts.length > 2, color: '#2a7', dashed: true });
  if (tc.pts.length > 0) {
    const from = tc.pts[tc.pts.length - 1];
    shapes.push({ t: 'label', at: s.point, text: tc.typed ? `${tc.typed} ↵` : `${formatNumber(Math.round(dist(from, s.point)))} mm · ${formatNumber(Math.round(compassAngle(from, s.point)))}°` });
  }
  tc.api.setPreview({ shapes, snap: s.kind !== 'none' && s.kind !== 'grid' ? s : null });
  tc.setStatus(
    tc.pts.length < 3
      ? `Klik på rummets hjørner (fx væggenes inderside) · tast længde/vinkel + Enter · ${ANGLE_HINT(tc.ed.ortho)}`
      : `Klik på første punkt, dobbeltklik eller tryk Enter for at lukke rummet · ${ANGLE_HINT(tc.ed.ortho)}`,
  );
}

export function roomClick(tc: ToolController, e: PointerInfo) {
  if (tc.ed.roomMode === 'klik' && tc.pts.length === 0) {
    const sheet = tc.sheet;
    if (!sheet) return;
    const existing = sheet.rooms.find((r) => !ZONE_ROOM_TYPES.has(r.type) && r.points.length >= 3 && pointInPolygon(e.world, r.points));
    if (existing) {
      tc.ed.setSelection([{ kind: 'room', id: existing.id }]);
      tc.setStatus(`Der er allerede et rum her (${existing.name}). Det er valgt.`);
      return;
    }
    const poly = roomFromWalls(sheet, e.world);
    if (!poly) {
      tc.setStatus('Området er ikke lukket af vægge. Luk væggene, eller skift til "Hjørner" og tegn rummet selv.');
      return;
    }
    void commitRoomPoints(tc, poly, false);
    return;
  }
  const s = tc.snap(e.world, { origin: tc.pts[tc.pts.length - 1] ?? null });
  if (tc.pts.length >= 3 && dist(s.point, tc.pts[0]) < 10 / tc.api.zoom()) {
    tc.finishCurrent();
    return;
  }
  const last = tc.pts[tc.pts.length - 1];
  if (last && dist(last, s.point) < 1) return;
  tc.pts.push(s.point);
  roomPreview(tc, e.world);
}

export async function commitRoom(tc: ToolController) {
  await commitRoomPoints(tc, [...tc.pts], tc.ed.roomMode === 'hjørner' && tc.ed.roomWalls);
}

/** Opret et rum. `withWalls`: rum i fri hånd – hjørnerne er indvendige mål, og væggene lægges udenom. */
export async function commitRoomPoints(tc: ToolController, pts: Point[], withWalls: boolean) {
  if (pts.length < 3) return;
  const n = (tc.sheet?.rooms.length ?? 0) + 1;
  tc.busy = true;
  const name = await promptText('Nyt rum', `Rum ${n}`, 'Navn på rummet');
  tc.busy = false;
  if (name === null) return;
  const id = newId('room');
  tc.mutateSheet((s) => {
    if (withWalls)
      // Rum i fri hånd: hjørnerne er indvendige mål – væggene lægges udenom; vægge langs en side genbruges,
      // og ligger rummet op ad rumplanen, følger det med, når planen ændres.
      addFreeRoom(s as Sheet, pts, { id, name: name || `Rum ${n}`, type: guessRoomType(name), kind: tc.ed.activeWallKind, thicknessMm: tc.ed.wallThicknessMm });
    else s.rooms.push({ id, name: name || `Rum ${n}`, type: guessRoomType(name), points: pts });
  });
  tc.ed.setSelection([{ kind: 'room', id }]);
}
