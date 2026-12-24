/**
 * Teksterne på tegningen (v0.36): hvilke slags der vises, mens man tegner. Udskriften er ikke med her – den viser altid
 * navne og numre. Valget huskes på computeren (kun en bekvemmelighed – virker også uden).
 */
export type TextKind = 'names' | 'numbers' | 'rooms' | 'other' | 'cables' | 'walls' | 'notes';

export type TextKinds = Record<TextKind, boolean>;

export const TEXT_KINDS: { id: TextKind; label: string; hint: string }[] = [
  { id: 'names', label: 'Navne på symboler', hint: 'Betegnelsen ved lamper, stikkontakter og andre symboler' },
  { id: 'numbers', label: 'Gruppenumre', hint: 'Gruppens nummer (eller lavvolt-forsyningens navn) ved symbolerne' },
  { id: 'rooms', label: 'Rumnavne og areal', hint: 'Navn, areal og type midt i rummene' },
  { id: 'other', label: 'Skabe, tag og områder i bad', hint: 'Teksterne på inventar, tag og områderne i baderum' },
  { id: 'notes', label: 'Egne tekster', hint: 'Tekster, du selv har skrevet på tegningen (T)' },
  { id: 'cables', label: 'Kabelbetegnelser', hint: 'Kabeltype eller betegnelse langs kablerne' },
  { id: 'walls', label: 'Væglængder', hint: 'Væggenes længde langs væggene' },
];

export const DEFAULT_TEXT: TextKinds = { names: true, numbers: true, rooms: true, other: true, notes: true, cables: false, walls: false };

export const anyText = (t: TextKinds): boolean => TEXT_KINDS.some((k) => t[k.id]);

export const NO_TEXT: TextKinds = { names: false, numbers: false, rooms: false, other: false, notes: false, cables: false, walls: false };

/** Vis/skjul alt: skjuler det, der vises, og viser næste gang præcis det samme igen. */
export function toggleText(now: TextKinds, before: TextKinds | null): { now: TextKinds; before: TextKinds } {
  if (anyText(now)) return { now: NO_TEXT, before: now };
  const back = before && anyText(before) ? before : DEFAULT_TEXT;
  return { now: back, before: back };
}

const KEY = 'stromlinje.tekst.v1';

function parseKinds(v: unknown): TextKinds | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return Object.fromEntries(TEXT_KINDS.map(({ id }) => [id, typeof o[id] === 'boolean' ? o[id] : DEFAULT_TEXT[id]])) as TextKinds;
}

export function readTextPrefs(raw?: string | null): { now: TextKinds; before: TextKinds | null } {
  try {
    const v = JSON.parse((raw !== undefined ? raw : localStorage.getItem(KEY)) ?? '{}');
    return { now: parseKinds(v.now) ?? DEFAULT_TEXT, before: parseKinds(v.before) };
  } catch {
    return { now: DEFAULT_TEXT, before: null };
  }
}

export function saveTextPrefs(now: TextKinds, before: TextKinds | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ now, before }));
  } catch {
    /* ikke vigtigt */
  }
}
