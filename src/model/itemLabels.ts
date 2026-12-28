/** Navne på det, der kan markeres på tegningen: ental (som overskrift) og flertal. */
import type { ItemKind, ItemRef } from './types';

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

/** Fx "2 symboler, 1 kabel". */
export function itemsText(refs: readonly ItemRef[]): string {
  const counts = new Map<ItemKind, number>();
  for (const r of refs) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  return [...counts].map(([k, n]) => `${n} ${n === 1 ? KIND_LABEL[k][0].toLowerCase() : KIND_LABEL[k][1]}`).join(', ');
}
