/** Fælles hjælpere til Egenskaber-panelet (v0.27). */
import type { Draft } from 'immer';
import type { ItemKind, Sheet } from '../../model/types';
import { draftSheet, findSheet, useProject } from '../../store/projectStore';
import { useEditor } from '../../store/editorStore';

export type Coll = 'walls' | 'openings' | 'rooms' | 'devices' | 'cables' | 'texts' | 'dimensions' | 'furniture';

export const COLL: Record<ItemKind, Coll> = {
  wall: 'walls',
  opening: 'openings',
  room: 'rooms',
  device: 'devices',
  cable: 'cables',
  text: 'texts',
  dimension: 'dimensions',
  furniture: 'furniture',
};

export const KIND_LABEL: Record<ItemKind, [string, string]> = {
  wall: ['Væg', 'vægge'],
  opening: ['Åbning', 'åbninger'],
  room: ['Rum', 'rum'],
  device: ['Symbol', 'symboler'],
  cable: ['Kabel', 'kabler'],
  text: ['Tekst', 'tekster'],
  dimension: ['Mål', 'mål'],
  furniture: ['Inventar', 'inventar'],
};

export function useSheet(): Sheet | undefined {
  const project = useProject((s) => s.project);
  const id = useEditor((s) => s.activeSheetId);
  return findSheet(project, id);
}

export function updateSheet(fn: (s: Draft<Sheet>) => void) {
  const id = useEditor.getState().activeSheetId;
  useProject.getState().mutate((d) => {
    const s = draftSheet(d, id);
    if (s) fn(s);
  });
}

export function updateItems<T>(kind: ItemKind, ids: string[], fn: (item: Draft<T>, s: Draft<Sheet>) => void) {
  const set = new Set(ids);
  updateSheet((s) => {
    for (const it of (s as any)[COLL[kind]] as Draft<T & { id: string }>[]) if (set.has(it.id)) fn(it as Draft<T>, s);
  });
}

/** Fælles værdi for flere elementer – undefined hvis de er forskellige. */
export function common<T, V>(items: T[], get: (t: T) => V): V | undefined {
  if (items.length === 0) return undefined;
  const v = get(items[0]);
  return items.every((i) => JSON.stringify(get(i)) === JSON.stringify(v)) ? v : undefined;
}

export function GroupSelect({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const groups = useProject((s) => s.project.groups);
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} onKeyDown={(e) => e.stopPropagation()}>
      <option value="">(ingen gruppe)</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.number} – {g.name}
        </option>
      ))}
    </select>
  );
}

/** Det alvorligste niveau (til prikken på en fane). */
export function worstLevel(levels: string[]): string | null {
  return levels.includes('fejl') ? 'fejl' : levels.includes('advarsel') ? 'advarsel' : levels.length ? 'info' : null;
}
