/**
 * Hvad der er foldet ud og sammen i sidepanelerne (v0.38): kategorierne i paletten og "Flere felter" i Egenskaber.
 * Kun afvigelser fra det normale gemmes. Valget huskes på computeren (kun en bekvemmelighed – virker også uden).
 */
import { create } from 'zustand';

const KEY = 'stromlinje.foldet.v1';

export function parseFolds(raw: string | null): string[] {
  try {
    const v = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : [];
  } catch {
    return [];
  }
}

function read(): string[] {
  try {
    return parseFolds(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export const useFolds = create<{ flipped: string[] }>(() => ({ flipped: read() }));

/** Er afsnittet åbent, og en funktion, der skifter. `normally` = åbent, før man selv har valgt. */
export function useFold(id: string, normally: boolean): [boolean, () => void] {
  const flipped = useFolds((s) => s.flipped.includes(id));
  return [flipped ? !normally : normally, () => toggleFold(id)];
}

export function toggleFold(id: string) {
  const { flipped } = useFolds.getState();
  const next = flipped.includes(id) ? flipped.filter((x) => x !== id) : [...flipped, id];
  useFolds.setState({ flipped: next });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ikke vigtigt */
  }
}
