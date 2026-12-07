/** Etaper (v0.28): oprette, omdøbe, slette, rum og symboler/kabler i etaper, og "vis på tegningen". */
import { showOnDrawing } from '../app/commands';
import { stageIdx } from '../calc/cache';
import { newId } from '../model/ids';
import type { ItemKind } from '../model/types';
import { useProject } from '../store/projectStore';
import { cableStageOf, deviceStageOf, STAGE_COLORS } from './stages';

/** Ny etape med de valgte rum (fx de markerede). Giver etapens id. */
export function addStage(name?: string, roomIds: string[] = []): string {
  const id = newId('etape');
  useProject.getState().mutate((d) => {
    const list = (d.stages ??= []);
    // Rum kan kun være i én etape
    for (const s of list) s.roomIds = s.roomIds.filter((r) => !roomIds.includes(r));
    list.push({ id, name: name || `Etape ${list.length + 1}`, roomIds: [...roomIds], color: STAGE_COLORS[list.length % STAGE_COLORS.length] });
  });
  return id;
}

export function renameStage(id: string, name: string) {
  useProject.getState().mutate((d) => {
    const s = d.stages?.find((x) => x.id === id);
    if (s && name.trim()) s.name = name.trim();
  });
}

export function setStageColor(id: string, color: string) {
  useProject.getState().mutate((d) => {
    const s = d.stages?.find((x) => x.id === id);
    if (s) s.color = color;
  });
}

/** Flyt en etape op/ned i rækkefølgen. */
export function moveStage(id: string, dir: -1 | 1) {
  useProject.getState().mutate((d) => {
    const list = d.stages ?? [];
    const i = list.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
  });
}

/** Slet en etape: rummene bliver fælles, og valg i hånden af etapen fjernes. */
export function deleteStage(id: string) {
  useProject.getState().mutate((d) => {
    d.stages = (d.stages ?? []).filter((x) => x.id !== id);
    for (const s of d.sheets) {
      for (const x of s.devices) if (x.stageId === id) delete x.stageId;
      for (const x of s.cables) if (x.stageId === id) delete x.stageId;
    }
    for (const e of d.materials?.extra ?? []) if (e.stageId === id) delete e.stageId;
    if (d.quote?.stageIds) d.quote.stageIds = d.quote.stageIds.filter((x) => x !== id);
  });
}

/** Læg rum i en etape (null = ingen etape, dvs. fælles). */
export function setRoomsStage(roomIds: string[], stageId: string | null) {
  useProject.getState().mutate((d) => {
    for (const s of d.stages ?? []) s.roomIds = s.roomIds.filter((r) => !roomIds.includes(r));
    const st = stageId ? d.stages?.find((x) => x.id === stageId) : undefined;
    if (st) st.roomIds.push(...roomIds);
  });
}

/** Etape valgt i hånden for symboler eller kabler på arket (undefined = automatisk). */
export function setItemsStage(sheetId: string, kind: Extract<ItemKind, 'device' | 'cable'>, ids: string[], stageId: string | undefined) {
  useProject.getState().mutate((d) => {
    const s = d.sheets.find((x) => x.id === sheetId);
    if (!s) return;
    const list = kind === 'device' ? s.devices : s.cables;
    for (const it of list)
      if (ids.includes(it.id)) {
        if (stageId) it.stageId = stageId;
        else delete it.stageId;
      }
  });
}

/** Vis etapens symboler og kabler på tegningen (resten nedtones). */
export function showStage(stageId: string) {
  const p = useProject.getState().project;
  const idx = stageIdx(p);
  const refs: { sheetId: string; kind: 'device' | 'cable'; id: string }[] = [];
  for (const s of p.sheets) {
    for (const d of s.devices) if (deviceStageOf(idx, s, d.id) === stageId) refs.push({ sheetId: s.id, kind: 'device', id: d.id });
    for (const c of s.cables) if (cableStageOf(idx, s, c.id) === stageId) refs.push({ sheetId: s.id, kind: 'cable', id: c.id });
  }
  showOnDrawing(refs, { stageIds: [stageId] });
}

