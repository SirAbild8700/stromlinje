/**
 * "Senest brugt" øverst i paletten (v0.38): de seneste symboler og varer, der er sat på tegningen. Pladserne ligger
 * fast, så man kan huske, hvor et symbol er: bruges et symbol igen, bliver det stående, og et nyt overtager pladsen
 * fra det, der er længst siden. Huskes på computeren (kun en bekvemmelighed – virker også uden).
 */
import { create } from 'zustand';

/** To rækker felter i paletten. */
export const MAX_RECENT = 6;
const KEY = 'stromlinje.senest-brugt.v1';

export interface RecentSymbol {
  /** Symbolets id eller 'vare:<id>' for en vare fra kataloget. */
  id: string;
  /** Tæller: den højeste er brugt sidst. */
  used: number;
}

export const itemKey = (catalogId: string) => `vare:${catalogId}`;

export function noteUsed(list: RecentSymbol[], id: string): RecentSymbol[] {
  const used = Math.max(0, ...list.map((r) => r.used)) + 1;
  if (list.some((r) => r.id === id)) return list.map((r) => (r.id === id ? { id, used } : r));
  if (list.length < MAX_RECENT) return [...list, { id, used }];
  const oldest = list.reduce((a, b) => (b.used < a.used ? b : a));
  return list.map((r) => (r === oldest ? { id, used } : r));
}

export function parseRecent(raw: string | null): RecentSymbol[] {
  try {
    const v = JSON.parse(raw ?? '[]');
    if (!Array.isArray(v)) return [];
    const ok = v.filter((r): r is RecentSymbol => typeof r?.id === 'string' && Number.isFinite(r?.used));
    return ok.filter((r, i) => ok.findIndex((x) => x.id === r.id) === i).slice(0, MAX_RECENT).map(({ id, used }) => ({ id, used }));
  } catch {
    return [];
  }
}

function read(): RecentSymbol[] {
  try {
    return parseRecent(localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export const useRecentSymbols = create<{ list: RecentSymbol[] }>(() => ({ list: read() }));

export function noteSymbolUsed(id: string) {
  const list = noteUsed(useRecentSymbols.getState().list, id);
  useRecentSymbols.setState({ list });
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ikke vigtigt */
  }
}
