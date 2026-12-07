/**
 * Etaper (v0.28): hvilken etape hvert symbol, kabel og hver gruppe hører til, og projektet skåret til én etape (til
 * materialeliste, budget og tilbud).
 *
 * - Et rum hører til den etape, der har rummet på sin liste (den første, hvis flere).
 * - Et symbol hører til rummets etape; tavler og symboler uden for etapernes rum hører til det fælles. `Device.stageId`
 *   vælger i hånden.
 * - Et kabel følger symbolet i den ende, der er længst fra tavlen (målt i kabler), eller `Cable.stageId`.
 * - En gruppe hører til en etape, når alle dens symboler gør; ellers til det fælles (sikringen sidder i tavlen).
 * - Tavledesign, fejlstrømsafbrydere, lavvolt-forsyninger og linjer tilføjet i hånden uden etape er fælles.
 */
import { deviceGroupIds } from '../assembly/units';
import { ZONE_ROOM_TYPES } from '../model/catalog';
import { distanceToPolyline, pointInPolygon, polygonArea } from '../model/geometry';
import type { Cable, Device, Point, Project, Room, Sheet, Stage } from '../model/types';

/** Det fælles: tavle, hovedledninger og det, der ikke ligger i en etapes rum. */
export const FAELLES = 'faelles';
export const FAELLES_LABEL = 'Fælles';

/** Farver til nye etaper (på tegningen og i oversigterne). */
export const STAGE_COLORS = ['#2f7d32', '#1d5fd1', '#b25b00', '#8e24aa', '#00838f', '#c62828', '#6d4c41', '#5c6bc0'];

export const stagesOf = (p: Project): Stage[] => p.stages ?? [];

export function stageName(p: Project, id: string | null | undefined): string {
  if (!id || id === FAELLES) return FAELLES_LABEL;
  return stagesOf(p).find((s) => s.id === id)?.name ?? FAELLES_LABEL;
}

export function stageColor(p: Project, id: string | null | undefined): string {
  if (!id || id === FAELLES) return '#69707c';
  const i = stagesOf(p).findIndex((s) => s.id === id);
  return stagesOf(p)[i]?.color ?? STAGE_COLORS[Math.max(0, i) % STAGE_COLORS.length];
}

/** Gyldigt etape-id (en etape, der findes, eller det fælles) – ellers undefined (= automatisk). */
function valid(p: Project, id: string | undefined): string | undefined {
  if (!id) return undefined;
  if (id === FAELLES) return FAELLES;
  return stagesOf(p).some((s) => s.id === id) ? id : undefined;
}

/** Rummet et punkt ligger i: det mindste almindelige rum (badekar/brusebassin kun, hvis intet andet). */
export function roomAt(sheet: Sheet, p: Point, toleranceMm = 400): Room | undefined {
  const inside = sheet.rooms.filter((r) => r.points.length >= 3 && pointInPolygon(p, r.points));
  const pick = (rs: Room[]) => rs.sort((a, b) => Math.abs(polygonArea(a.points)) - Math.abs(polygonArea(b.points)))[0];
  const normal = inside.filter((r) => !ZONE_ROOM_TYPES.has(r.type));
  if (normal.length) return pick(normal);
  if (inside.length) return pick(inside);
  // Lige uden for (fx et symbol tegnet ude i væggen): nærmeste rum inden for tolerancen
  let best: Room | undefined;
  let bestD = toleranceMm;
  for (const r of sheet.rooms) {
    if (r.points.length < 3 || ZONE_ROOM_TYPES.has(r.type)) continue;
    const d = distanceToPolyline(p, [...r.points, r.points[0]]);
    if (d < bestD) (bestD = d), (best = r);
  }
  return best;
}

/** Rum-id → etape-id. */
export function roomStages(p: Project): Map<string, string> {
  const m = new Map<string, string>();
  for (const st of stagesOf(p)) for (const id of st.roomIds) if (!m.has(id)) m.set(id, st.id);
  return m;
}

const isBoard = (d: Device) => d.symbolId.startsWith('tavle');

export interface StageIndex {
  /** '<ark>|<symbol>' → etape. */
  devices: Map<string, string>;
  /** '<ark>|<kabel>' → etape. */
  cables: Map<string, string>;
  /** Automatisk etape (uden valg i hånden) – til "Automatisk (Køkken)". */
  autoDevices: Map<string, string>;
  autoCables: Map<string, string>;
  groups: Map<string, string>;
}

const key = (s: Sheet, id: string) => `${s.id}|${id}`;

/** Antal kabler fra nærmeste tavle til hvert symbol på arket. */
function boardDistances(sheet: Sheet): Map<string, number> {
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
  for (const c of sheet.cables)
    if (c.fromDeviceId && c.toDeviceId) {
      link(c.fromDeviceId, c.toDeviceId);
      link(c.toDeviceId, c.fromDeviceId);
    }
  const dist = new Map<string, number>();
  const queue: string[] = [];
  for (const d of sheet.devices)
    if (isBoard(d)) {
      dist.set(d.id, 0);
      queue.push(d.id);
    }
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of adj.get(id) ?? [])
      if (!dist.has(n)) {
        dist.set(n, dist.get(id)! + 1);
        queue.push(n);
      }
  }
  return dist;
}

/** Hvilket symbol et kabel følger: enden længst fra tavlen (ved lige: kablets til-ende). */
export function cableFollows(sheet: Sheet, c: Cable, dist: Map<string, number> = boardDistances(sheet)): Device | undefined {
  const byId = (id?: string) => (id ? sheet.devices.find((d) => d.id === id) : undefined);
  const a = byId(c.fromDeviceId);
  const b = byId(c.toDeviceId);
  if (!a || !b) return b ?? a;
  if (isBoard(a) && !isBoard(b)) return b;
  if (isBoard(b) && !isBoard(a)) return a;
  const da = dist.get(a.id) ?? -1;
  const db = dist.get(b.id) ?? -1;
  return da > db ? a : b;
}

export function stageIndex(p: Project): StageIndex {
  const rooms = roomStages(p);
  const idx: StageIndex = { devices: new Map(), cables: new Map(), autoDevices: new Map(), autoCables: new Map(), groups: new Map() };
  const groupStages = new Map<string, Set<string>>();
  for (const s of p.sheets) {
    for (const d of s.devices) {
      const room = isBoard(d) ? undefined : roomAt(s, d);
      const auto = (room && rooms.get(room.id)) || FAELLES;
      const st = valid(p, d.stageId) ?? auto;
      idx.autoDevices.set(key(s, d.id), auto);
      idx.devices.set(key(s, d.id), st);
      if (!isBoard(d))
        for (const g of deviceGroupIds(d)) {
          const set = groupStages.get(g) ?? groupStages.set(g, new Set()).get(g)!;
          set.add(st);
        }
    }
    const dist = boardDistances(s);
    for (const c of s.cables) {
      const follow = cableFollows(s, c, dist);
      let auto = FAELLES;
      if (follow) auto = idx.devices.get(key(s, follow.id)) ?? FAELLES;
      else if (c.points.length) {
        const room = roomAt(s, c.points[c.points.length - 1]);
        auto = (room && rooms.get(room.id)) || FAELLES;
      }
      idx.autoCables.set(key(s, c.id), auto);
      idx.cables.set(key(s, c.id), valid(p, c.stageId) ?? auto);
    }
  }
  for (const g of p.groups) {
    const set = groupStages.get(g.id);
    idx.groups.set(g.id, set && set.size === 1 ? [...set][0] : FAELLES);
  }
  return idx;
}

export const deviceStageOf = (idx: StageIndex, s: Sheet, id: string) => idx.devices.get(key(s, id)) ?? FAELLES;
export const cableStageOf = (idx: StageIndex, s: Sheet, id: string) => idx.cables.get(key(s, id)) ?? FAELLES;
export const autoDeviceStageOf = (idx: StageIndex, s: Sheet, id: string) => idx.autoDevices.get(key(s, id)) ?? FAELLES;
export const autoCableStageOf = (idx: StageIndex, s: Sheet, id: string) => idx.autoCables.get(key(s, id)) ?? FAELLES;

/** Etaperne, der faktisk bruges (med det fælles sidst, hvis noget hører til det). */
export function stageChoices(p: Project): { id: string; name: string }[] {
  return [...stagesOf(p).map((s) => ({ id: s.id, name: s.name })), { id: FAELLES, name: FAELLES_LABEL }];
}

/**
 * Projektet skåret til én etape: kun etapens symboler, kabler, grupper og tilføjede linjer. Det fælles får desuden
 * tavledesign, fejlstrømsafbrydere og lavvolt-forsyninger. Summen af alle etaper er hele projektet.
 */
export function projectForStage(p: Project, stageId: string, idx: StageIndex = stageIndex(p)): Project {
  const common = stageId === FAELLES;
  const extraStage = (id?: string) => valid(p, id) ?? FAELLES;
  return {
    ...p,
    sheets: p.sheets.map((s) => ({
      ...s,
      devices: s.devices.filter((d) => deviceStageOf(idx, s, d.id) === stageId),
      cables: s.cables.filter((c) => cableStageOf(idx, s, c.id) === stageId),
    })),
    groups: p.groups.filter((g) => (idx.groups.get(g.id) ?? FAELLES) === stageId),
    rcdUnits: common ? p.rcdUnits : [],
    dcSupplies: common ? p.dcSupplies : [],
    boards: common ? p.boards : [],
    materials: p.materials ? { ...p.materials, extra: (p.materials.extra ?? []).filter((e) => extraStage(e.stageId) === stageId) } : p.materials,
  };
}

/** Rummene, der kan vælges til en etape (almindelige rum med punkter), pr. ark. */
export function stageRooms(p: Project): { sheet: Sheet; rooms: Room[] }[] {
  return p.sheets.map((sheet) => ({ sheet, rooms: sheet.rooms.filter((r) => r.points.length >= 3 && !ZONE_ROOM_TYPES.has(r.type)) })).filter((x) => x.rooms.length);
}
