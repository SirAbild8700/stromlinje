/**
 * Rum i fri hånd (v0.21): hjørnerne er rummets indvendige mål, og væggene lægges udenom. Ligger rummet op ad en
 * side af rumplanen (genbruger planens væg), hænges det på den side og følger med, når planen ændres.
 */
import { newId } from '../model/ids';
import { wallsAroundOutline } from '../model/outline';
import type { Point, Room, RoomType, Sheet, WallKind } from '../model/types';
import { parseSideRef } from './solve';

export function addFreeRoom(sheet: Sheet, pts: Point[], o: { name: string; type: RoomType; kind: WallKind; thicknessMm: number; id?: string }): Room {
  const r = wallsAroundOutline(sheet, pts, { closed: true, kind: o.kind, thicknessMm: o.thicknessMm });
  const ids = r.walls.map(() => newId('wall'));
  r.walls.forEach((w, i) => sheet.walls.push({ ...w, id: ids[i] }));
  const room: Room = { id: o.id ?? newId('room'), name: o.name, type: o.type, points: pts.map((p) => ({ ...p })), wallIds: ids };
  const plan = sheet.plan;
  if (plan?.cells)
    for (const wid of r.reused) {
      const ref = (plan.wallRefs?.[wid] ?? []).map(parseSideRef).find((x) => !!x);
      if (!ref) continue;
      const c = plan.cells[ref.cell];
      const w = sheet.walls.find((x) => x.id === wid);
      if (!c || !w) continue;
      const sd = ref.side;
      const t = w.thicknessMm;
      const face = sd === 'e' ? c.x + c.w + t : sd === 'w' ? c.x - t : sd === 'n' ? c.y - t : c.y + c.d + t;
      room.anchor = { cell: ref.cell, side: sd, face, along: sd === 'e' || sd === 'w' ? c.y : c.x };
      break;
    }
  sheet.rooms.push(room);
  return room;
}
