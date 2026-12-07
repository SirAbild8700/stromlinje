/** Fælles hjælpere til regeltjekket (flyttet fra rules.ts i v0.27). */
import { unitDevice } from '../../assembly/units';
import { ZONE_ROOM_TYPES } from '../../model/catalog';
import { pointInPolygon, polygonArea } from '../../model/geometry';
import type { BuildingSettings, Cable, Device, Group, Project, Room, Sheet } from '../../model/types';
import type { FindingItem } from '../rules';


export const isSocket = (d: Device) => d.symbolId.startsWith('stik-') && d.symbolId !== 'stik-cee';
export const isSwitch = (d: Device) => d.symbolId.startsWith('afb-') || d.symbolId === 'ringetryk' || d.symbolId === 'termostat';
export const isBoard = (d: Device) => d.symbolId === 'tavle' || d.symbolId === 'tavle-under';
/** Kabler i lavvolt-/signalkredse. */
export const isLvCable = (c: Cable) => !!c.dcSupplyId || !!c.bus || c.spec.kind === 'svagstrøm';
export const ZONE1_ALLOWED = new Set(['lampe', 'lampe-vaeg', 'spot', 'armatur-led', 'noedlys', 'lampe-ude', 'ventilator', 'vandvarmer', 'varmepanel', 'gulvvarme']);
export const DWELLING_EXCLUDED_ROOMS = new Set(['garage', 'udhus', 'udendørs', 'loft', 'badekar', 'brusebassin']);
export const AREA_EXCLUDED_ROOMS = new Set(['garage', 'udhus', 'udendørs', 'kælder', 'loft', 'badekar', 'brusebassin']);

// En indsats med funktion (id '<symbol>/<uid>') vises som sit symbol.
export const dev = (sheet: Sheet, d: Device): FindingItem => ({ sheetId: sheet.id, ref: { kind: 'device', id: unitDevice(d.id) } });
/** Samme symbol kun én gang (symbolet og dets indsatser). */
export const uniqItems = (items: FindingItem[]): FindingItem[] => {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = `${i.sheetId}|${i.ref.kind}|${i.ref.id}`;
    return seen.has(k) ? false : (seen.add(k), true);
  });
};
export const fmt = (n: number, dec = 0) => n.toLocaleString('da-DK', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Kapslingsklassens anden ciffer (vandbeskyttelse). */
export function ipWater(ip?: string): number | null {
  if (!ip) return null;
  const m = /IP\s*([0-9X])\s*([0-9X])/i.exec(ip);
  if (!m || m[2].toUpperCase() === 'X') return null;
  return parseInt(m[2], 10);
}

export function hasRcd30(project: Project, g: Group | undefined): { ok: boolean; ma: number | null; type: string | null; unitId?: string } {
  if (!g) return { ok: false, ma: null, type: null };
  const unit = g.rcdUnitId ? project.rcdUnits?.find((r) => r.id === g.rcdUnitId) : undefined;
  if (unit) return { ok: unit.ratingMa <= 30, ma: unit.ratingMa, type: unit.type, unitId: unit.id };
  if (g.rcd.present || g.protection.type === 'RCBO') return { ok: g.rcd.ratingMa <= 30, ma: g.rcd.ratingMa, type: g.rcd.type };
  return { ok: false, ma: null, type: null };
}

/** Det mindste ikke-zone-rum, symbolet ligger i. */
export function roomOf(sheet: Sheet, d: Device): Room | undefined {
  let best: Room | undefined;
  let bestA = Infinity;
  for (const r of sheet.rooms) {
    if (ZONE_ROOM_TYPES.has(r.type) || r.points.length < 3) continue;
    if (!pointInPolygon({ x: d.x, y: d.y }, r.points)) continue;
    const a = polygonArea(r.points);
    if (a < bestA) (bestA = a), (best = r);
  }
  return best;
}

export const isDwelling = (b: BuildingSettings) => b.kind !== 'andet';
