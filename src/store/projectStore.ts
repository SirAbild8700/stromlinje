import { produce, type Draft } from 'immer';
import { syncAllRoofs } from '../roof/sync';
import { syncFurnitureDevices } from '../furniture/geometry';
import { RI, tablesFrom, useTables } from '../calc/tables';
import { syncCatalogDevices } from '../catalog/catalog';
import { syncBoardItems } from '../board/parts';
import { currentCatalog } from '../catalog/store';

/** Symboler ved inventaret: højden følger inventaret. */
function syncAllFurniture(d: Draft<Project>) {
  let off: number | undefined;
  for (const s of d.sheets) {
    if (!s.furniture?.length && !s.devices.some((x) => x.furniturePlace)) continue;
    off ??= tablesFrom(useTables.getState()).get('inventar').values[RI.overWorktop][0];
    syncFurnitureDevices(s, d.settings, off);
  }
}
import { create } from 'zustand';
import { newProject } from '../model/defaults';
import { drafting } from '../model/drafting';
import type { Project, Sheet } from '../model/types';

const HISTORY_LIMIT = 200;

interface ProjectState {
  project: Project;
  past: Project[];
  future: Project[];
  /** Ændret siden sidste gem. */
  dirty: boolean;
  /** Hvornår projektet sidst blev gemt i denne omgang (null = ikke gemt, siden det blev åbnet). */
  savedAt: string | null;
  filePath: string | null;
  fileName: string | null;
  gestureBase: Project | null;
  /** Projektet er åbnet fra en fil i et ældre format: første gem lægger en kopi af den gamle fil i Mine data\Backup\Projekter (v0.27). */
  oldFormat: { from: number; savedWith: string | null } | null;

  /** Ændr projektet og læg det i fortryd-historikken. */
  mutate: (fn: (draft: Draft<Project>) => void) => void;
  /** Opdatér projektet udefra (fx når en katalogvare rettes) – uden fortryd-historik. */
  syncExternal: (fn: (draft: Draft<Project>) => void, markDirty?: boolean) => void;
  /** Ændr projektet uden historik (bruges under træk; afsluttes med endGesture). */
  mutateTransient: (fn: (draft: Draft<Project>) => void) => void;
  beginGesture: () => void;
  endGesture: () => void;
  cancelGesture: () => void;
  undo: () => void;
  redo: () => void;
  load: (project: Project, filePath: string | null, fileName: string | null) => void;
  markSaved: (filePath: string | null, fileName: string | null) => void;
}

function touch(p: Project): Project {
  return drafting(() =>
    produce(p, (d) => {
      d.modifiedAt = new Date().toISOString();
    }),
  );
}

export const useProject = create<ProjectState>((set, get) => ({
  project: newProject(),
  past: [],
  future: [],
  dirty: false,
  savedAt: null,
  filePath: null,
  fileName: null,
  gestureBase: null,
  oldFormat: null,

  mutate: (fn) => {
    const { project, past } = get();
    const next = drafting(() =>
      produce(project, (d) => {
        fn(d);
        syncCatalogDevices(d as Project, project, currentCatalog());
        syncBoardItems(d as Project, currentCatalog());
        syncAllRoofs(d);
        syncAllFurniture(d);
      }),
    );
    if (next === project) return;
    set({
      project: touch(next),
      past: [...past, project].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
    });
  },

  mutateTransient: (fn) => {
    const { project } = get();
    const next = drafting(() =>
      produce(project, (d) => {
        fn(d);
        syncCatalogDevices(d as Project, project, currentCatalog());
        syncBoardItems(d as Project, currentCatalog());
        syncAllRoofs(d);
        syncAllFurniture(d);
      }),
    );
    if (next === project) return;
    set({ project: next });
  },

  syncExternal: (fn, markDirty = true) => {
    const { project } = get();
    const next = drafting(() =>
      produce(project, (d) => {
        fn(d);
        syncAllRoofs(d);
        syncAllFurniture(d);
      }),
    );
    if (next === project) return;
    set({ project: next, ...(markDirty ? { dirty: true } : {}) });
  },

  beginGesture: () => {
    set({ gestureBase: get().project });
  },

  endGesture: () => {
    const { gestureBase, project, past } = get();
    if (!gestureBase) return;
    if (gestureBase === project) {
      set({ gestureBase: null });
      return;
    }
    set({
      gestureBase: null,
      project: touch(project),
      past: [...past, gestureBase].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
    });
  },

  cancelGesture: () => {
    const { gestureBase } = get();
    if (!gestureBase) return;
    set({ project: gestureBase, gestureBase: null });
  },

  undo: () => {
    const { past, project, future } = get();
    if (past.length === 0) return;
    const prev = past[past.length - 1];
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future], dirty: true });
  },

  redo: () => {
    const { past, project, future } = get();
    if (future.length === 0) return;
    const next = future[0];
    set({ project: next, past: [...past, project], future: future.slice(1), dirty: true });
  },

  load: (project, filePath, fileName) => {
    set({ project, past: [], future: [], dirty: false, savedAt: null, filePath, fileName, gestureBase: null, oldFormat: null });
  },

  markSaved: (filePath, fileName) => set({ dirty: false, savedAt: new Date().toISOString(), filePath, fileName }),
}));

export function findSheet(p: Project, sheetId: string | null): Sheet | undefined {
  return p.sheets.find((s) => s.id === sheetId);
}

export function draftSheet(d: Draft<Project>, sheetId: string | null): Draft<Sheet> | undefined {
  return d.sheets.find((s) => s.id === sheetId);
}
