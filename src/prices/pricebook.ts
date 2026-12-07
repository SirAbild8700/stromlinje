/**
 * Fælles prisbog: nettopriser (ekskl. moms) pr. EL-nr. og grossist med dato.
 * Gemmes på computeren og bruges i alle projekter.
 */

export type SupplierId = 'lm' | 'solar' | 'dahl';

export interface Supplier {
  id: SupplierId;
  name: string;
  short: string;
  /** Link til søgning på varen. {elnr} erstattes med EL-nummeret. */
  urlTemplate: string;
}

/** Søgeadresserne er et bedste bud – de kan rettes under Varer → Grossister, hvis en grossist ændrer sin hjemmeside. */
export const DEFAULT_SUPPLIERS: Supplier[] = [
  { id: 'lm', name: 'Lemvigh-Müller', short: 'LM', urlTemplate: 'https://www.lemu.dk/da/search?q={elnr}' },
  { id: 'solar', name: 'Solar', short: 'Solar', urlTemplate: 'https://www.solar.dk/search/?text={elnr}' },
  { id: 'dahl', name: 'Brdr. Dahl', short: 'Dahl', urlTemplate: 'https://www.dahl.dk/search?q={elnr}' },
];
export const SUPPLIER_IDS: SupplierId[] = ['lm', 'solar', 'dahl'];

export interface PriceQuote {
  /** Nettopris ekskl. moms pr. enhed (kr.). */
  price: number;
  /** Dato for prisen (ÅÅÅÅ-MM-DD). */
  date: string;
  source: 'manuel' | 'import';
  /** Grossistens enhed, hvis den er kendt (fx STK, M, RL). */
  unit?: string;
}

export interface PriceItem {
  /** EL-nummer (kun cifre). */
  el: string;
  name: string;
  unit?: string;
  quotes: Partial<Record<SupplierId, PriceQuote>>;
  /** Direkte links til varen hos grossisterne (sat ind af ejeren). */
  links?: Partial<Record<SupplierId, string>>;
  /** EAN-nummer – samme hos alle grossister. */
  ean?: string;
}

/** Hvilke kolonner i en prisfil der er hvad (huskes pr. grossist). */
export interface ImportMapping {
  /** Overskrifterne i filen (til genkendelse). */
  headers: string[];
  headerRow: number;
  el: number;
  name: number | null;
  unit: number | null;
  price: number;
}

export interface PriceBook {
  version: 1;
  items: Record<string, PriceItem>;
  suppliers: Supplier[];
  settings: { maxAgeMonths: number; vatPct: number };
  mappings: Partial<Record<SupplierId, ImportMapping>>;
}

export function emptyPriceBook(): PriceBook {
  return { version: 1, items: {}, suppliers: DEFAULT_SUPPLIERS.map((s) => ({ ...s })), settings: { maxAgeMonths: 3, vatPct: 25 }, mappings: {} };
}

/** Læs en gemt prisbog og udfyld manglende felter. */
export function parsePriceBook(text: string | null): PriceBook {
  const def = emptyPriceBook();
  if (!text) return def;
  try {
    const d = JSON.parse(text);
    const suppliers = DEFAULT_SUPPLIERS.map((s) => ({ ...s, ...(Array.isArray(d.suppliers) ? d.suppliers.find((x: Supplier) => x.id === s.id) : {}) }));
    return {
      version: 1,
      items: d.items && typeof d.items === 'object' ? d.items : {},
      suppliers,
      settings: { ...def.settings, ...(d.settings ?? {}) },
      mappings: d.mappings && typeof d.mappings === 'object' ? d.mappings : {},
    };
  } catch {
    return def;
  }
}

/** EL-nummer uden mellemrum, punktummer og bindestreger. Tom streng, hvis det ikke ligner et EL-nr. */
export function normEl(s: string | number | null | undefined): string {
  const t = String(s ?? '').replace(/[\s.\-–]/g, '');
  return /^\d{4,10}$/.test(t) ? t : '';
}

/** "12 345 67" – sådan som EL-numre normalt skrives. */
export function formatEl(el: string): string {
  return el.length === 7 ? `${el.slice(0, 2)} ${el.slice(2, 5)} ${el.slice(5)}` : el;
}

/** Læs en pris: "1.234,56", "1234,56", "1234.56", "kr. 12,50" … */
export function parsePrice(s: string | number | null | undefined): number | null {
  if (typeof s === 'number') return Number.isFinite(s) && s >= 0 ? s : null;
  let t = String(s ?? '').trim();
  if (!t) return null;
  t = t.replace(/[^0-9,.\-]/g, '');
  if (!t || t === '-' || t.startsWith('-')) return null;
  const lastComma = t.lastIndexOf(',');
  const lastDot = t.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Den sidste separator er decimaltegnet.
    t = lastComma > lastDot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (lastComma >= 0) {
    t = t.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
    if ((t.match(/,/g) ?? []).length > 0) return null;
  } else if (lastDot >= 0) {
    // "1.234" og "12.345.678" er tusindtalsseparatorer; "12.5" er decimal.
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  }
  const v = parseFloat(t);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 10000) / 10000 : null;
}

export const today = () => new Date().toISOString().slice(0, 10);

/** Er prisen ældre end grænsen? */
export function isOld(q: PriceQuote, maxAgeMonths: number, now = new Date()): boolean {
  if (!maxAgeMonths) return false;
  const d = new Date(q.date + 'T00:00:00');
  const limit = new Date(now);
  limit.setMonth(limit.getMonth() - maxAgeMonths);
  return d < limit;
}

export function supplierLink(s: Supplier, el: string): string {
  return s.urlTemplate.replace(/\{elnr\}/g, encodeURIComponent(el));
}

/** Hvilken grossist hører en vareadresse til? */
export function supplierFromUrl(url: string): SupplierId | null {
  let host = '';
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)lemu\.dk$/.test(host) || host.includes('lemvigh')) return 'lm';
  if (/(^|\.)solar\.dk$/.test(host)) return 'solar';
  if (/(^|\.)dahl\.dk$/.test(host)) return 'dahl';
  return null;
}

/** EAN-nummer (8, 12, 13 eller 14 cifre), ellers tom streng. */
export function normEan(s: string | null | undefined): string {
  const t = String(s ?? '').replace(/[\s.\-]/g, '');
  return /^(\d{8}|\d{12,14})$/.test(t) ? t : '';
}

/** Find adresser, EAN og EL-nr. i indsat tekst (fx kopieret fra en vareside). LM-nr. er det samme som EL-nr. */
export function parsePastedRefs(text: string): { links: Partial<Record<SupplierId, string>>; ean: string; el: string } {
  const links: Partial<Record<SupplierId, string>> = {};
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>]+/g)) {
    const s = supplierFromUrl(m[0]);
    if (s) links[s] = m[0];
  }
  const eanLabel = /EAN[^0-9]{0,12}(\d[\d\s]{6,16}\d)/i.exec(text)?.[1];
  let ean = normEan(eanLabel);
  if (!ean) {
    const urlsRemoved = text.replace(/https?:\/\/\S+/g, ' ');
    ean = normEan(/(?<!\d)\d{13}(?!\d)/.exec(urlsRemoved)?.[0]);
  }
  const elLabel = /\bEL[\s-]*(?:nr|nummer)\.?\s*[:.]?\s*(\d[\d\s]{2,12}\d)/i.exec(text)?.[1] ?? /\bLM[\s-]*nr\.?\s*[:.]?\s*(\d[\d\s]{2,12}\d)/i.exec(text)?.[1];
  const el = normEl(elLabel);
  return { links, ean, el: el && el !== ean ? el : '' };
}

export interface OpenTarget {
  url: string;
  /** Hvad knappen bruger: gemt varelink, EL-nr., EAN eller betegnelsen. */
  how: 'vare' | 'EL-nr.' | 'EAN' | 'betegnelse';
}

/** Hvor en grossist-knap skal hen: gemt link → EL-nr. → EAN → betegnelse. */
export function openTarget(s: Supplier, refs: { el: string; ean?: string; name: string; links?: Partial<Record<SupplierId, string>> }): OpenTarget | null {
  const link = refs.links?.[s.id];
  if (link) return { url: link, how: 'vare' };
  if (refs.el) return { url: supplierLink(s, refs.el), how: 'EL-nr.' };
  if (refs.ean) return { url: supplierLink(s, refs.ean), how: 'EAN' };
  const q = refs.name.trim();
  return q ? { url: supplierLink(s, q), how: 'betegnelse' } : null;
}

export interface LinePrice {
  el: string;
  item: PriceItem | null;
  /** Valgt grossist (låst eller billigste). */
  supplier: SupplierId | null;
  quote: PriceQuote | null;
  locked: boolean;
  /** Låst til en grossist uden pris. */
  lockedMissing: boolean;
  old: boolean;
  cheapest: SupplierId | null;
}

/** Find prisen for en vare: den låste grossist, ellers den billigste kendte pris. */
export function priceFor(book: PriceBook, elNumber: string, lockedSupplier?: SupplierId): LinePrice {
  const el = normEl(elNumber);
  const item = el ? (book.items[el] ?? null) : null;
  const quotes = item ? (Object.entries(item.quotes) as [SupplierId, PriceQuote][]) : [];
  let cheapest: SupplierId | null = null;
  for (const [id, q] of quotes) if (!cheapest || q.price < item!.quotes[cheapest]!.price) cheapest = id;
  const locked = !!lockedSupplier;
  const supplier = lockedSupplier ?? cheapest;
  const quote = supplier && item ? (item.quotes[supplier] ?? null) : null;
  return {
    el,
    item,
    supplier: quote ? supplier : locked ? lockedSupplier! : null,
    quote,
    locked,
    lockedMissing: locked && !quote,
    old: quote ? isOld(quote, book.settings.maxAgeMonths) : false,
    cheapest,
  };
}

export interface ImportRow {
  el: string;
  name: string;
  unit?: string;
  price: number;
}

export interface ImportResult {
  /** Nye varer i prisbogen. */
  added: number;
  /** Nye priser fra grossisten på varer, der fandtes i forvejen. */
  newPrices: number;
  updated: number;
  unchanged: number;
  up: { el: string; name: string; from: number; to: number }[];
  down: { el: string; name: string; from: number; to: number }[];
  skipped: number;
}

/** Læg importerede priser ind i prisbogen (ændrer bogen). */
export function applyImport(book: PriceBook, supplier: SupplierId, rows: ImportRow[], date = today(), skipped = 0): ImportResult {
  const r: ImportResult = { added: 0, newPrices: 0, updated: 0, unchanged: 0, up: [], down: [], skipped };
  for (const row of rows) {
    let item = book.items[row.el];
    if (!item) {
      item = book.items[row.el] = { el: row.el, name: row.name || row.el, unit: row.unit, quotes: {} };
      r.added++;
    } else {
      if (!item.name || item.name === item.el) item.name = row.name || item.name;
      if (!item.unit && row.unit) item.unit = row.unit;
    }
    const prev = item.quotes[supplier];
    const isNewItem = Object.keys(item.quotes).length === 0;
    if (!prev && !isNewItem) r.newPrices++;
    else if (prev && Math.abs(prev.price - row.price) < 0.005) r.unchanged++;
    else if (prev) {
      r.updated++;
      (row.price > prev.price ? r.up : r.down).push({ el: row.el, name: item.name, from: prev.price, to: row.price });
    }
    item.quotes[supplier] = { price: row.price, date, source: 'import', unit: row.unit };
  }
  const by = (a: { from: number; to: number }, b: { from: number; to: number }) => Math.abs(b.to / b.from - 1) - Math.abs(a.to / a.from - 1);
  r.up.sort(by);
  r.down.sort(by);
  return r;
}

/** Søg i prisbogen på EL-nr. eller ord i betegnelsen. */
export function searchItems(book: PriceBook, query: string, limit = 200): PriceItem[] {
  const q = query.trim().toLowerCase();
  const items = Object.values(book.items);
  if (!q) return items.sort((a, b) => a.name.localeCompare(b.name, 'da')).slice(0, limit);
  const el = q.replace(/[\s.\-]/g, '');
  const words = q.split(/\s+/).filter(Boolean);
  const out: PriceItem[] = [];
  for (const it of items) {
    if (/^\d+$/.test(el) && it.el.startsWith(el)) out.push(it);
    else {
      const name = it.name.toLowerCase();
      if (words.every((w) => name.includes(w))) out.push(it);
    }
    if (out.length >= limit) break;
  }
  return out;
}

export const kr = (n: number) => n.toLocaleString('da-DK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
