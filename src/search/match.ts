/**
 * Søgning (v0.25) – den rene del: normalisering og point. Hvert ord i søgningen skal findes i resultatet
 * (i navnet eller i søgeordene); ord, der står først i navnet, giver flest point.
 */

export type SearchKind =
  | 'kommando'
  | 'side'
  | 'værktøj'
  | 'visning'
  | 'symbol'
  | 'vare'
  | 'ark'
  | 'gruppe'
  | 'rum'
  | 'på tegningen'
  | 'regel'
  | 'tabel'
  | 'hjælp'
  | 'felt'
  | 'genvej';

export interface SearchEntry {
  id: string;
  kind: SearchKind;
  label: string;
  /** Kort tekst til højre/under navnet (fx menu, kategori eller ark). */
  detail?: string;
  /** Ekstra ord, der også kan søges på (fx EL-nr., symbol-id, gruppe 3). */
  keywords?: string;
  shortcut?: string;
  disabled?: boolean;
  /** Forklaring, der vises under listen, når resultatet er valgt. */
  help?: string;
  /** Symbol-id til et lille ikon. */
  symbolId?: string;
  run?: () => void;
}

export const KIND_LABEL: Record<SearchKind, string> = {
  kommando: 'Kommando',
  side: 'Side',
  værktøj: 'Værktøj',
  visning: 'Visning',
  symbol: 'Symbol',
  vare: 'Mine varer',
  ark: 'Ark',
  gruppe: 'Gruppe',
  rum: 'Rum',
  'på tegningen': 'På tegningen',
  regel: 'Regel',
  tabel: 'Tabel',
  hjælp: 'Hjælp',
  felt: 'Forklaring',
  genvej: 'Genvej',
};

/** Lidt ekstra vægt til det, man oftest leder efter. */
const KIND_WEIGHT: Record<SearchKind, number> = {
  side: 1.2,
  kommando: 1,
  værktøj: 1.1,
  visning: 0.8,
  symbol: 0.9,
  vare: 0.9,
  ark: 1,
  gruppe: 1.1,
  rum: 1,
  'på tegningen': 0.9,
  regel: 0.7,
  tabel: 0.6,
  hjælp: 0.7,
  felt: 0.6,
  genvej: 0.5,
};

/** Små bogstaver, æ/ø/å skrevet ud (så "oe" finder "ø" og omvendt), accenter væk og tegn til mellemrum. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'oe')
    .replace(/å/g, 'aa')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9,]+/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/,/g, ' ')
    .trim();
}

const words = (s: string) => (s ? s.split(' ') : []);

export interface Prepared {
  entry: SearchEntry;
  label: string;
  labelWords: string[];
  rest: string;
  restWords: string[];
  /** Ordene i forklaringen (laveste point). */
  bodyWords: Set<string>;
}

export function prepare(e: SearchEntry): Prepared {
  const label = fold(e.label);
  const rest = fold(`${e.keywords ?? ''} ${e.detail ?? ''}`);
  return { entry: e, label, labelWords: words(label), rest, restWords: words(rest), bodyWords: new Set(words(fold(e.help ?? ''))) };
}

/** Point for ét søgeord (0 = findes ikke). */
function tokenScore(t: string, p: Prepared): number {
  let best = 0;
  p.labelWords.forEach((w, i) => {
    if (w === t) best = Math.max(best, i === 0 ? 6 : 5);
    else if (w.startsWith(t)) best = Math.max(best, i === 0 ? 4.5 : 4);
  });
  if (best) return best;
  if (t.length >= 2 && p.label.includes(t)) return 2.5;
  for (const w of p.restWords) {
    if (w === t) best = Math.max(best, 2.5);
    else if (w.startsWith(t)) best = Math.max(best, 2);
  }
  if (best) return best;
  if (t.length >= 3 && p.rest.includes(t)) return 1;
  // Til sidst forklaringen: hele ord, eller begyndelsen af et ord (mindst 4 tegn).
  if (p.bodyWords.has(t)) return 0.8;
  if (t.length >= 4) for (const w of p.bodyWords) if (w.startsWith(t)) return 0.6;
  return 0;
}

/** Point for et resultat, eller null hvis ikke alle ord findes. */
export function score(query: string, p: Prepared, recent: string[] = []): number | null {
  const q = fold(query);
  if (!q) return null;
  const tokens = words(q);
  let sum = 0;
  for (const t of tokens) {
    const s = tokenScore(t, p);
    if (!s) return null;
    sum += s;
  }
  let s = sum / tokens.length;
  if (p.label === q) s += 6;
  else if (p.label.startsWith(q)) s += 3;
  s *= KIND_WEIGHT[p.entry.kind];
  const r = recent.indexOf(p.entry.id);
  if (r >= 0) s += 2 - r * 0.2;
  if (p.entry.disabled) s -= 2;
  // Korte navne foran lange ved samme point.
  s -= Math.min(p.label.length, 60) / 300;
  return s;
}

/** De bedste resultater, højeste point først. */
export function search(prepared: Prepared[], query: string, recent: string[] = [], limit = 60): SearchEntry[] {
  const hits: { e: SearchEntry; s: number }[] = [];
  for (const p of prepared) {
    const s = score(query, p, recent);
    if (s !== null) hits.push({ e: p.entry, s });
  }
  hits.sort((a, b) => b.s - a.s);
  return hits.slice(0, limit).map((h) => h.e);
}
