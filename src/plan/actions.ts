/** Rumplan: ændringer fra brugerfladen og hjælpere til tegning/valg. */
import { create } from 'zustand';
import type { Draft } from 'immer';
import { cacheable } from '../model/drafting';
import { newId } from '../model/ids';
import type { PlanAlign, PlanLink, PlanRoom, PlanSide, PlanSideWall, Point, RoomPlan, RoomType, Sheet, WallKind } from '../model/types';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { applyPlan, newPlan, removePlanRoom } from './generate';
export { removePlanRoom };
import { cellRoomId, parseSideRef, sideKey, solvePlan, type CellRect, type PlanSolution } from './solve';

/** Læs et mål: "4,1" eller "4.1m" → 4100 mm, "4100" eller "4100mm" → 4100 mm. Tal ≤ 50 opfattes som meter. */
export function parseDim(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '').replace(',', '.');
  const m = /^(\d+(?:\.\d+)?)(mm|cm|m)?$/.exec(t);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (!Number.isFinite(v) || v <= 0) return null;
  const unit = m[2] ?? (v <= 50 ? 'm' : 'mm');
  const mm = unit === 'm' ? v * 1000 : unit === 'cm' ? v * 10 : v;
  return Math.round(mm * 10) / 10;
}

/** "4,1 x 2,3", "4,1*2,3", "4,1×2,3" → [4100, 2300]. */
export function parseDimPair(text: string): [number, number] | null {
  const parts = text.split(/[x*×X]/);
  if (parts.length !== 2) return null;
  const a = parseDim(parts[0]);
  const b = parseDim(parts[1]);
  return a && b ? [a, b] : null;
}

/** 4100 → "4,10" (meter med to decimaler; flere hvis nødvendigt). */
export function formatM(mm: number): string {
  const r = Math.round(mm);
  const s = r % 10 === 0 ? (r / 1000).toFixed(2) : (r / 1000).toFixed(3);
  return s.replace('.', ',');
}

export const SIDE_NAME: Record<PlanSide, string> = { n: 'nord for (over)', s: 'syd for (under)', e: 'øst for (til højre for)', w: 'vest for (til venstre for)' };

export function alignOptions(side: PlanSide): { id: PlanAlign; label: string }[] {
  const ew = side === 'e' || side === 'w';
  return [
    { id: 'start', label: ew ? 'Flugter foroven (nordvæg)' : 'Flugter til venstre (vestvæg)' },
    { id: 'end', label: ew ? 'Flugter forneden (sydvæg)' : 'Flugter til højre (østvæg)' },
    { id: 'center', label: 'Midt for' },
    { id: 'offset', label: ew ? 'Forskudt nedad (mm)' : 'Forskudt mod højre (mm)' },
    { id: 'free', label: 'Fri (bestemmes af de andre rum)' },
  ];
}

/** Ændr rumplanen på det aktive ark og opdatér vægge og rum (ét fortryd-trin). */
export function mutatePlan(fn: (plan: Draft<RoomPlan>, sheet: Draft<Sheet>) => void) {
  const id = useEditor.getState().activeSheetId;
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, id);
    if (!s) return;
    if (!s.plan) s.plan = newPlan({ x: 0, y: 0 });
    fn(s.plan, s);
    applyPlan(s as Sheet);
  });
}

export function activePlan(): RoomPlan | undefined {
  const st = useProject.getState();
  return findSheet(st.project, useEditor.getState().activeSheetId)?.plan;
}

/** Løsning for det aktive ark (gemmes, så den kun regnes én gang pr. plan). */
let cache: { plan: RoomPlan; sol: PlanSolution } | null = null;
export function solutionFor(plan: RoomPlan): PlanSolution {
  if (cache && cache.plan === plan) return cache.sol;
  const sol = solvePlan(plan);
  if (cacheable(plan)) cache = { plan, sol }; // ikke en kladde midt i en ændring (model/drafting.ts)
  return sol;
}

export function cellRects(plan: RoomPlan): Map<string, CellRect> {
  if (plan.cells) return new Map(Object.entries(plan.cells));
  return solutionFor(plan).cells;
}

export type PlanHit = { kind: 'cell'; cellId: string; roomId: string } | { kind: 'side'; cellId: string; side: PlanSide; dist: number };

/** Hvad peger musen på: et rum (indeni) eller siden af et rum (udenfor)? */
export function planHit(plan: RoomPlan, p: Point, maxDist = 3000): PlanHit | null {
  const cells = cellRects(plan);
  let best: PlanHit | null = null;
  for (const [id, r] of cells) {
    const roomId = id.endsWith(':ext') ? id.slice(0, -4) : id;
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.d) return { kind: 'cell', cellId: id, roomId };
    const cand: [PlanSide, number, boolean][] = [
      ['n', r.y - p.y, p.x >= r.x - 300 && p.x <= r.x + r.w + 300],
      ['s', p.y - (r.y + r.d), p.x >= r.x - 300 && p.x <= r.x + r.w + 300],
      ['w', r.x - p.x, p.y >= r.y - 300 && p.y <= r.y + r.d + 300],
      ['e', p.x - (r.x + r.w), p.y >= r.y - 300 && p.y <= r.y + r.d + 300],
    ];
    for (const [side, d, within] of cand) {
      if (!within || d < 0 || d > maxDist) continue;
      if (!best || (best.kind === 'side' && d < best.dist)) best = { kind: 'side', cellId: id, side, dist: d };
    }
  }
  return best;
}

/** Foreslået placering af et nyt rum ved siden af en celle (til forhåndsvisning). */
export function ghostRect(plan: RoomPlan, cellId: string, side: PlanSide, w: number, d: number): CellRect | null {
  const r = cellRects(plan).get(cellId);
  if (!r) return null;
  const t = plan.interiorMm;
  if (side === 'e') return { x: r.x + r.w + t, y: r.y, w, d };
  if (side === 'w') return { x: r.x - t - w, y: r.y, w, d };
  if (side === 's') return { x: r.x, y: r.y + r.d + t, w, d };
  return { x: r.x, y: r.y - t - d, w, d };
}

export function roomName(plan: RoomPlan, cellId: string): string {
  const id = cellId.endsWith(':ext') ? cellId.slice(0, -4) : cellId;
  return plan.rooms.find((r) => r.id === id)?.name ?? '?';
}

// --- Dialog -----------------------------------------------------------------

export type PlanDialogReq =
  | { mode: 'new'; origin?: Point; anchor?: { cellId: string; side: PlanSide } }
  | { mode: 'edit'; roomId: string };

interface PlanDialogState {
  req: PlanDialogReq | null;
  /** Senest brugte mål (forslag til næste rum). */
  last: { w: number; d: number };
  open: (r: PlanDialogReq) => void;
  close: () => void;
}

export const usePlanDialog = create<PlanDialogState>((set) => ({
  req: null,
  last: { w: 3000, d: 3000 },
  open: (req) => set({ req }),
  close: () => set({ req: null }),
}));

export function isPlanDialogOpen() {
  return usePlanDialog.getState().req !== null;
}

export interface RoomForm {
  name: string;
  type: RoomType;
  widthMm: number;
  depthMm: number;
  ext?: PlanRoom['ext'];
  placement?: { a: string; side: PlanSide; align: PlanAlign; offsetMm?: number; wallKind: WallKind; lockedMm?: number };
  /** Væggene på siderne uden nabo-rum ('n', 'ext-n' …). */
  sideWalls?: Record<string, PlanSideWall>;
}

/** Linket, der placerer rummet (rummet er b). */
export function placementLink(plan: RoomPlan, roomId: string): PlanLink | undefined {
  return plan.links.find((l) => l.b === roomId);
}

export function saveRoom(req: PlanDialogReq, f: RoomForm) {
  usePlanDialog.setState({ last: { w: f.widthMm, d: f.depthMm } });
  mutatePlan((plan, sheet) => {
    let room: Draft<PlanRoom>;
    if (req.mode === 'edit') {
      const r = plan.rooms.find((x) => x.id === req.roomId);
      if (!r) return;
      room = r;
    } else {
      room = { id: newId('prum'), name: f.name, type: f.type, widthMm: f.widthMm, depthMm: f.depthMm };
      plan.rooms.push(room);
      if (plan.rooms.length === 1 && req.origin) {
        plan.origin = { ...req.origin };
        plan.cells = undefined;
      }
    }
    room.name = f.name;
    room.type = f.type;
    room.widthMm = f.widthMm;
    room.depthMm = f.depthMm;
    if (f.sideWalls && Object.keys(f.sideWalls).length) room.sideWalls = { ...f.sideWalls };
    else delete room.sideWalls;
    if (f.ext) room.ext = { ...f.ext };
    else {
      delete room.ext;
      // Forbindelser til en fjernet L-del forsvinder.
      plan.links = plan.links.filter((l) => l.a !== room.id + ':ext' && l.b !== room.id + ':ext');
    }
    if (f.placement) {
      const pl = f.placement;
      let link = plan.links.find((l) => l.b === room.id);
      if (!link) {
        link = { id: newId('plink'), a: pl.a, b: room.id, side: pl.side, align: pl.align, wallKind: pl.wallKind };
        plan.links.push(link);
      }
      link.a = pl.a;
      link.side = pl.side;
      link.align = pl.align;
      link.wallKind = pl.wallKind;
      if (pl.align === 'offset') link.offsetMm = pl.offsetMm ?? 0;
      else delete link.offsetMm;
      if (pl.lockedMm !== undefined) link.lockedMm = pl.lockedMm;
      else delete link.lockedMm;
    }
    // Rummet på arket hedder det samme
    const sr = room.roomId ? sheet.rooms.find((r) => r.id === room.roomId) : undefined;
    if (sr) {
      sr.name = room.name;
      sr.type = room.type;
    }
  });
}

export function deletePlanRoom(roomId: string) {
  mutatePlan((plan, sheet) => {
    const r = plan.rooms.find((x) => x.id === roomId);
    if (!r) return;
    removePlanRoom(plan, sheet, r.id);
  });
}

/** Lås/frigør en væg mellem to rum. Automatisk fundne vægge bliver til faste forbindelser, når de låses. */
export function setWallLock(linkId: string, auto: { a: string; b: string; side: PlanSide } | null, lockedMm: number | undefined, wallKind?: WallKind) {
  mutatePlan((plan) => {
    let link = plan.links.find((l) => l.id === linkId);
    if (!link && auto) {
      link = { id: newId('plink'), a: auto.a, b: auto.b, side: auto.side, align: 'free', wallKind: wallKind ?? 'indervæg' };
      plan.links.push(link);
    }
    if (!link) return;
    if (lockedMm === undefined) delete link.lockedMm;
    else link.lockedMm = lockedMm;
    if (wallKind) link.wallKind = wallKind;
  });
}

/** Sæt en sides væg (sider uden nabo-rum). null = standard (ydervæg). */
function applySideChange(plan: Draft<RoomPlan>, cellId: string, side: PlanSide, change: { kind?: WallKind; lockedMm?: number | null }) {
  const room = plan.rooms.find((r) => r.id === cellRoomId(cellId));
  if (!room) return;
  const key = sideKey(cellId, side);
  const next: PlanSideWall = { ...(room.sideWalls?.[key] ?? { kind: 'ydervæg' }) };
  if (change.kind) next.kind = change.kind;
  if (change.lockedMm === null) delete next.lockedMm;
  else if (change.lockedMm !== undefined) next.lockedMm = change.lockedMm;
  const sw = { ...(room.sideWalls ?? {}) };
  if (next.kind === 'ydervæg' && next.lockedMm === undefined) delete sw[key];
  else sw[key] = next;
  if (Object.keys(sw).length) room.sideWalls = sw;
  else delete room.sideWalls;
}

export function setSideWall(cellId: string, side: PlanSide, change: { kind?: WallKind; lockedMm?: number | null }) {
  mutatePlan((plan) => applySideChange(plan, cellId, side, change));
}

/**
 * Ret en væg fra rumplanen (klik på væggen på tegningen): vægtype og/eller kendt tykkelse.
 * `refs` er væggens kilder i planen ('link:<id>' eller 'side:<celle>:<side>').
 */
export function setPlanWall(refs: string[], change: { kind?: WallKind; lockedMm?: number | null }) {
  const plan = activePlan();
  const sol = plan ? solutionFor(plan) : null;
  mutatePlan((p) => {
    for (const ref of refs) {
      const sr = parseSideRef(ref);
      if (sr) {
        applySideChange(p, sr.cell, sr.side, change);
        continue;
      }
      if (!ref.startsWith('link:')) continue;
      const id = ref.slice(5);
      let link = p.links.find((l) => l.id === id);
      if (!link) {
        // Væg mellem rum, som planen har fundet selv: gem den som en rigtig forbindelse
        const auto = sol?.links.find((x) => x.link.id === id)?.link;
        if (!auto) continue;
        link = { id: newId('plink'), a: auto.a, b: auto.b, side: auto.side, align: 'free', wallKind: auto.wallKind };
        p.links.push(link);
      }
      if (change.kind) link.wallKind = change.kind;
      if (change.lockedMm === null) delete link.lockedMm;
      else if (change.lockedMm !== undefined) link.lockedMm = change.lockedMm;
    }
  });
}

/** Den låste tykkelse for en planvæg (første kilde med lås), ellers undefined. */
export function planWallLock(plan: RoomPlan, refs: string[]): number | undefined {
  for (const ref of refs) {
    const sr = parseSideRef(ref);
    if (sr) {
      const v = plan.rooms.find((r) => r.id === cellRoomId(sr.cell))?.sideWalls?.[sideKey(sr.cell, sr.side)]?.lockedMm;
      if (v !== undefined) return v;
    } else if (ref.startsWith('link:')) {
      const v = plan.links.find((l) => l.id === ref.slice(5))?.lockedMm;
      if (v !== undefined) return v;
    }
  }
  return undefined;
}
