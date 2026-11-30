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

/** Søgeadresserne er et bedste bud – de kan rettes under Priser, hvis en grossist ændrer sin hjemmeside. */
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
