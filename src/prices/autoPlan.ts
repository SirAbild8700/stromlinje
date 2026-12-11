/**
 * Automatiske priser (v0.34) – ren planlægning: butikkerne, hvilke varer der skal kontrolleres, og hvornår.
 * Kun varer i Mine varer (kataloget), kun byggemarkeder/webshops med "Hent priser automatisk" – aldrig grossisterne.
 */
import type { CatalogItem } from '../model/types';
import { DEFAULT_SUPPLIERS, normEan, normEl, type AutoEntry, type AutoPriceState, type AutoStatus, type PriceBook, type PriceQuote, type Supplier, type SupplierId } from './pricebook';
import { foldText } from './scrape';

/**
 * Byggemarkederne, ejeren valgte (dec. 2026). Søgeadresserne er et bedste bud – de kunne ikke prøves herfra og
 * rettes under Varer → Forhandlere, hvis en butik bruger en anden adresse.
 */
export const STORE_PRESETS: Supplier[] = [
  { id: 'bauhaus', name: 'Bauhaus', short: 'Bauhaus', urlTemplate: 'https://www.bauhaus.dk/catalogsearch/result/?q={elnr}', color: '#c0392b', kind: 'byggemarked' },
  { id: 'silvan', name: 'Silvan', short: 'Silvan', urlTemplate: 'https://www.silvan.dk/search?q={elnr}', color: '#4f8a2f', kind: 'byggemarked' },
  { id: 'stark', name: 'STARK', short: 'STARK', urlTemplate: 'https://www.stark.dk/search?text={elnr}', color: '#16879c', kind: 'byggemarked' },
  { id: 'harald-nyborg', name: 'Harald Nyborg', short: 'H. Nyborg', urlTemplate: 'https://www.harald-nyborg.dk/search?q={elnr}', color: '#b5862f', kind: 'byggemarked' },
  { id: 'lavprisel', name: 'Lavprisel.dk', short: 'Lavprisel', urlTemplate: 'https://www.lavprisel.dk/search?q={elnr}', color: '#7a4fb5', kind: 'webshop' },
].map((s) => ({ ...s, custom: true, autoPrices: true }) as Supplier);

/** Må programmet hente priser automatisk hos forhandleren? Aldrig hos grossisterne (aftale nov. 2026). */
export const canAutoFetch = (s: Supplier) => !DEFAULT_SUPPLIERS.some((d) => d.id === s.id) && s.kind !== 'grossist';

/** Butikker, der hentes fra (slået til, ikke grossist). Skjulte butikker hentes også – priserne gemmes bare. */
export const autoSuppliers = (book: Pick<PriceBook, 'suppliers'>): Supplier[] => book.suppliers.filter((s) => s.autoPrices && canAutoFetch(s));

/** Læg de manglende byggemarkeder ind (ændrer bogen). En forhandler med samme navn genbruges. Giver antal nye. */
export function addStorePresets(book: PriceBook, now = new Date().toISOString()): number {
  let added = 0;
  for (const p of STORE_PRESETS) {
    const same = book.suppliers.find((s) => s.id === p.id || foldText(s.name).replace(/[^a-z0-9]/g, '') === foldText(p.name).replace(/[^a-z0-9]/g, ''));
    if (same) {
      if (!canAutoFetch(same)) continue;
      if (!same.urlTemplate.trim()) same.urlTemplate = p.urlTemplate;
      same.autoPrices = true;
      same.kind ??= p.kind;
      same.changed = now;
      continue;
    }
    const s: Supplier = { ...p, changed: now };
    if (book.suppliers.some((x) => x.color === p.color)) delete s.color;
    book.suppliers.push(s);
    added++;
  }
  return added;
}

export const pairKey = (itemId: string, supplier: SupplierId) => `${itemId}|${supplier}`;

/** Hele dage fra a til b (ÅÅÅÅ-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(a.slice(0, 10) + 'T00:00:00Z');
  const tb = Date.parse(b.slice(0, 10) + 'T00:00:00Z');
  return Number.isFinite(ta) && Number.isFinite(tb) ? Math.round((tb - ta) / 86400000) : Infinity;
}

/** Varer, der kan kontrolleres: ikke sæt (prisen er summen af delene) og ikke metervarer (butikkerne sælger i ruller). */
export function autoItems(items: CatalogItem[]): { items: CatalogItem[]; sets: number; meters: number } {
  let sets = 0;
  let meters = 0;
  const out: CatalogItem[] = [];
  for (const it of items) {
    if (it.parts?.length) sets++;
    else if ((it.unit ?? '').trim().toLowerCase() === 'm') meters++;
    else out.push(it);
  }
  return { items: out, sets, meters };
}

/** Det, programmet ved om varen hos en butik: EL-nr., EAN, gemt link og nuværende pris. */
export function itemRefs(item: CatalogItem, book: PriceBook, supplier: SupplierId): { el: string; ean: string; link: string; quote: PriceQuote | null } {
  const el = normEl(item.elNumber);
  const pi = el ? book.items[el] : undefined;
  const ean = normEan(item.ean) || normEan(pi?.ean);
  const link = (item.links?.[supplier] || pi?.links?.[supplier] || '').trim();
  const quote = (el ? pi?.quotes[supplier] : item.quotes?.[supplier]) ?? null;
  return { el, ean, link, quote };
}

/** Dage, en butik springes over efter en blokering. */
export const BLOCK_DAYS = 3;

export interface AutoCheck {
  item: CatalogItem;
  supplier: Supplier;
}

/** Kontroller, der skal laves nu: forfaldne par (eller alle med `force`), butikker med blokering springes over. */
export function dueChecks(
  state: AutoPriceState,
  items: CatalogItem[],
  suppliers: Supplier[],
  today: string,
  opts: { force?: boolean; supplierIds?: SupplierId[]; itemIds?: string[] } = {},
): AutoCheck[] {
  const out: AutoCheck[] = [];
  const { items: list } = autoItems(items);
  for (const s of suppliers) {
    if (!s.autoPrices || !canAutoFetch(s)) continue;
    if (opts.supplierIds && !opts.supplierIds.includes(s.id)) continue;
    const b = state.blocked[s.id];
    if (b && !opts.force && daysBetween(b, today) < BLOCK_DAYS) continue;
    for (const it of list) {
      if (opts.itemIds && !opts.itemIds.includes(it.id)) continue;
      const last = state.checked[pairKey(it.id, s.id)];
      if (opts.force || opts.itemIds || !last || daysBetween(last, today) >= state.intervalDays) out.push({ item: it, supplier: s });
    }
  }
  return out;
}

/** Hvornår er der næste gang noget at hente (ÅÅÅÅ-MM-DD), eller null, hvis intet er slået til. */
export function nextDue(state: AutoPriceState, items: CatalogItem[], suppliers: Supplier[], today: string): string | null {
  const { items: list } = autoItems(items);
  let best: string | null = null;
  for (const s of suppliers) {
    if (!s.autoPrices || !canAutoFetch(s)) continue;
    for (const it of list) {
      const last = state.checked[pairKey(it.id, s.id)];
      if (!last) return today;
      const d = new Date(last.slice(0, 10) + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + state.intervalDays);
      const due = d.toISOString().slice(0, 10);
      if (!best || due < best) best = due;
    }
  }
  return best && best < today ? today : best;
}

/** Status for en ny pris i forhold til den gamle. */
export function priceStatus(from: number | undefined, to: number): { status: AutoStatus; note?: string } {
  if (from === undefined) return { status: 'ny' };
  if (Math.abs(from - to) < 0.005) return { status: 'uændret' };
  const r = to / from;
  return { status: 'ændret', ...(r > 1.5 || r < 2 / 3 ? { note: 'Stor ændring – tjek, at det er samme vare og pakningsstørrelse' } : {}) };
}

export const AUTO_STATUS_LABEL: Record<AutoStatus, string> = {
  ny: 'Ny pris',
  ændret: 'Ændret',
  uændret: 'Uændret',
  forslag: 'Forslag (godkend)',
  'ikke-fundet': 'Ikke fundet',
  afviger: 'Andet EAN på siden',
  blokeret: 'Butikken blokerede',
  robots: 'Ikke tilladt (robots.txt)',
  fejl: 'Fejl',
};

/** Antal pr. status. */
export function countStatus(entries: AutoEntry[]): Record<AutoStatus, number> {
  const out = Object.fromEntries(Object.keys(AUTO_STATUS_LABEL).map((k) => [k, 0])) as Record<AutoStatus, number>;
  for (const e of entries) out[e.status]++;
  return out;
}

/** Kort tekst til statuslinjen ("3 ændrede priser, 2 forslag, 4 ikke fundet"). */
export function runSummaryText(entries: AutoEntry[]): string {
  const c = countStatus(entries);
  const bits: string[] = [];
  const n = (x: number, one: string, many: string) => (x ? `${x} ${x === 1 ? one : many}` : '');
  bits.push(n(c['ændret'], 'ændret pris', 'ændrede priser'));
  bits.push(n(c.ny, 'ny pris', 'nye priser'));
  bits.push(n(c.forslag, 'forslag', 'forslag'));
  bits.push(n(c['ikke-fundet'] + c.afviger, 'ikke fundet', 'ikke fundet'));
  bits.push(n(c.blokeret + c.robots + c.fejl, 'fejl', 'fejl'));
  const s = bits.filter(Boolean).join(', ');
  return s || (c['uændret'] ? `${c['uændret']} uændrede priser` : 'ingen varer at kontrollere');
}
