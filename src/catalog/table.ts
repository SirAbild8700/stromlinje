/**
 * Mine varer som tabel (v0.31): priser pr. forhandler, kolonner, sortering og filter. Ren kode – ingen stores.
 */
import type { CatalogItem } from '../model/types';
import { isOld, normEl, pickQuote, visibleSuppliers, type PriceBook, type PriceQuote, type SupplierId } from '../prices/pricebook';
import { getSymbol } from '../symbols/library';
import { KIND_SHORT } from './catalog';
import { categoryOf, categoryPath, fieldText, type CatalogCategory, type CatalogField } from './categories';

export interface SupplierPrice {
  /** Pris (kr. ekskl. moms). For et sæt: delene med pris lagt sammen. */
  price: number | null;
  /** Sættets dele uden pris hos forhandleren (0 for en enkelt vare med pris). */
  missing: number;
  date?: string;
  old?: boolean;
}

/** Priserne for en enkelt vare (uden dele): prisbogen ved EL-nr., ellers varens egne priser. */
export function singleQuotes(it: Pick<CatalogItem, 'elNumber' | 'quotes'>, book: PriceBook): Partial<Record<SupplierId, PriceQuote>> {
  const el = normEl(it.elNumber);
  return el ? (book.items[el]?.quotes ?? {}) : (it.quotes ?? {});
}

/** Varens pris hos én forhandler. */
export function priceAt(it: CatalogItem, book: PriceBook, sid: SupplierId): SupplierPrice {
  if (it.parts?.length) {
    let sum = 0;
    let missing = 0;
    let old = false;
    let date = '';
    for (const p of it.parts) {
      const el = normEl(p.elNumber);
      const q = el ? book.items[el]?.quotes[sid] : undefined;
      if (!q) {
        missing++;
        continue;
      }
      sum += q.price * (p.qty ?? 1);
      old ||= isOld(q, book.settings.maxAgeMonths);
      if (!date || q.date < date) date = q.date;
    }
    return { price: missing === it.parts.length ? null : Math.round(sum * 100) / 100, missing, ...(date ? { date } : {}), old };
  }
  const q = singleQuotes(it, book)[sid];
  return q ? { price: q.price, missing: 0, date: q.date, old: isOld(q, book.settings.maxAgeMonths) } : { price: null, missing: 1 };
}

/** Den billigste forhandler med en hel pris (alle dele), blandt de viste. */
export function cheapestAt(it: CatalogItem, book: PriceBook): SupplierId | null {
  let best: SupplierId | null = null;
  let bestPrice = Infinity;
  for (const s of visibleSuppliers(book)) {
    const p = priceAt(it, book, s.id);
    if (p.price !== null && p.missing === 0 && p.price < bestPrice) {
      best = s.id;
      bestPrice = p.price;
    }
  }
  return best;
}

export interface UsedPrice {
  price: number | null;
  /** Sættets dele uden pris. */
  missing: number;
  /** Forhandleren (låst eller billigste); null = pris uden forhandler eller ingen pris. */
  supplier: SupplierId | null;
  locked: boolean;
}

/**
 * Den pris, materialelisten bruger: den låste forhandler, ellers den billigste blandt de viste (et sæt: pr. del),
 * ellers prisen uden forhandler.
 */
export function usedPrice(it: CatalogItem, book: PriceBook): UsedPrice {
  const locked = !!it.supplier;
  if (it.parts?.length) {
    let sum = 0;
    let missing = 0;
    const sups = new Set<string>();
    for (const p of it.parts) {
      const el = normEl(p.elNumber);
      const q = el ? pickQuote(book, book.items[el]?.quotes, it.supplier) : null;
      if (q?.quote) {
        sum += q.quote.price * (p.qty ?? 1);
        if (q.supplier) sups.add(q.supplier);
      } else missing++;
    }
    return {
      price: missing === it.parts.length ? null : Math.round(sum * 100) / 100,
      missing,
      supplier: sups.size === 1 ? [...sups][0] : null,
      locked,
    };
  }
  const q = pickQuote(book, singleQuotes(it, book), it.supplier);
  if (q.quote) return { price: q.quote.price, missing: 0, supplier: q.supplier, locked };
  const price = normEl(it.elNumber) ? null : (it.price ?? null);
  return { price, missing: price === null ? 1 : 0, supplier: null, locked };
}

// --- Kolonner ------------------------------------------------------------------------------------------

export type FixedCol = 'kategori' | 'maerke' | 'elnr' | 'type' | 'symbol' | 'enhed' | 'pris';
export const FIXED_COLS: FixedCol[] = ['kategori', 'maerke', 'elnr', 'type', 'symbol', 'enhed', 'pris'];
export const COL_LABEL: Record<FixedCol, string> = {
  kategori: 'Kategori',
  maerke: 'Mærke',
  elnr: 'EL-nr.',
  type: 'Type',
  symbol: 'Symbol',
  enhed: 'Enhed',
  pris: 'Pris',
};
/** Vises fra start. */
export const DEFAULT_COLS: Record<string, boolean> = { kategori: true, maerke: true, elnr: true, type: false, symbol: false, enhed: false, pris: true };

/** Kolonne-id: en fast kolonne, 'sup:<forhandler>' eller 'felt:<felt-id>'. Sortering: også 'navn'. */
export type SortCol = 'navn' | FixedCol | `sup:${string}` | `felt:${string}`;

export interface TableCtx {
  book: PriceBook;
  cats: CatalogCategory[];
  fields: CatalogField[];
}

/** Værdien, der sorteres efter (null sorteres altid sidst). */
export function sortValue(it: CatalogItem, col: SortCol, ctx: TableCtx): string | number | null {
  switch (col) {
    case 'navn':
      return it.name;
    case 'kategori':
      return categoryPath(ctx.cats, categoryOf(it, ctx.cats)?.id) || null;
    case 'maerke':
      return it.brand?.trim() || null;
    case 'elnr':
      return normEl(it.elNumber) || null;
    case 'type':
      return KIND_SHORT[it.kind];
    case 'symbol':
      return it.symbolId ? getSymbol(it.symbolId).name : null;
    case 'enhed':
      return it.unit || null;
    case 'pris':
      return usedPrice(it, ctx.book).price;
  }
  if (col.startsWith('sup:')) {
    const p = priceAt(it, ctx.book, col.slice(4));
    return p.missing ? null : p.price;
  }
  if (col.startsWith('felt:')) {
    const v = it.fields?.[col.slice(5)];
    return v === undefined || v === '' ? null : v;
  }
  return null;
}

export function sortItems(items: CatalogItem[], col: SortCol, dir: 1 | -1, ctx: TableCtx): CatalogItem[] {
  const vals = new Map(items.map((it) => [it.id, sortValue(it, col, ctx)]));
  return [...items].sort((a, b) => {
    const x = vals.get(a.id) ?? null;
    const y = vals.get(b.id) ?? null;
    if (x === null && y === null) return a.name.localeCompare(b.name, 'da');
    if (x === null) return 1;
    if (y === null) return -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'da', { numeric: true });
    return c * dir || a.name.localeCompare(b.name, 'da');
  });
}

/** Feltets værdi som tekst til tabellen. */
export const fieldCell = (it: CatalogItem, f: CatalogField) => fieldText(f, it.fields?.[f.id]);

/** De værdier, et felt har blandt varerne (til filteret). */
export function fieldValues(items: CatalogItem[], f: CatalogField): string[] {
  const set = new Set<string>();
  for (const it of items) {
    const v = it.fields?.[f.id];
    if (v !== undefined && v !== '') set.add(String(v));
  }
  if (f.type === 'valg') for (const o of f.options ?? []) set.add(o);
  return [...set].sort((a, b) => a.localeCompare(b, 'da', { numeric: true }));
}

/** Søgning i navn, EL-nr., EAN, mærke, felter og dele. */
export function matchesQuery(it: CatalogItem, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  const hay = [
    it.name,
    it.elNumber ?? '',
    normEl(it.elNumber),
    it.ean ?? '',
    it.brand ?? '',
    it.notes ?? '',
    it.symbolId ? getSymbol(it.symbolId).name : '',
    ...Object.values(it.fields ?? {}).map(String),
    ...(it.parts ?? []).map((p) => `${p.name} ${p.elNumber ?? ''}`),
  ]
    .join(' ')
    .toLowerCase();
  return t.split(/\s+/).every((w) => hay.includes(w));
}
