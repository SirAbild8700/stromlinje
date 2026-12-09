/** Priser på materialelisten: pris pr. linje, totaler, opdeling pr. forhandler og sammenligning af forhandlerne. */
import type { MaterialLine } from '../calc/materials';
import { isOld, normEl, pickQuote, priceFor, visibleSuppliers, type LinePrice, type PriceBook, type PriceQuote, type Quotes, type SupplierId } from './pricebook';

export interface PricedLine {
  line: MaterialLine;
  price: LinePrice;
  /** Stykpris (kr. ekskl. moms) eller null. */
  unitPrice: number | null;
  amount: number | null;
  /** Forhandlerens enhed afviger fra listens (fx RL mod m). */
  unitMismatch: string | null;
}

export interface PriceTotals {
  net: number;
  vat: number;
  gross: number;
  /** Pr. forhandler (alle forhandlere i prisbogen; også en skjult, som en linje er låst til). */
  bySupplier: Record<SupplierId, { net: number; lines: number }>;
  /** Linjer med pris, men uden valgt forhandler. */
  unassigned: { net: number; lines: number };
  missing: number;
  old: number;
  mismatch: number;
}

const normUnit = (u: string) => {
  const t = u.trim().toLowerCase().replace(/\.$/, '');
  if (['stk', 'st', 'pcs', 'styk', 'pc'].includes(t)) return 'stk';
  if (['m', 'mtr', 'meter'].includes(t)) return 'm';
  return t;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Linjens priser pr. forhandler: prisbogen (EL-nr.) eller varens egne priser (uden EL-nr.). */
export function lineQuotes(line: MaterialLine, book: PriceBook): Quotes {
  const p = priceFor(book, line.elNumber);
  return p.el ? (p.item?.quotes ?? {}) : (line.quotes ?? {});
}

export function priceLines(lines: MaterialLine[], book: PriceBook): PricedLine[] {
  return lines.map((line) => {
    const price = priceFor(book, line.elNumber, line.supplier);
    if (!price.el) {
      // Uden EL-nr.: varens priser pr. forhandler, ellers prisen uden forhandler (skrevet i hånden)
      const fromItem = line.quotes ? pickQuote(book, line.quotes, line.supplier) : null;
      if (fromItem?.quote) {
        const unitPrice = fromItem.quote.price;
        return { line, price: { ...price, ...fromItem }, unitPrice, amount: round2(unitPrice * line.quantity), unitMismatch: null };
      }
      const unitPrice = line.manualPrice ?? null;
      const p: LinePrice = { ...price, ...(fromItem ?? {}), quote: null, supplier: line.supplier ?? null, locked: !!line.supplier, lockedMissing: false, old: false };
      return { line, price: p, unitPrice, amount: unitPrice === null ? null : round2(unitPrice * line.quantity), unitMismatch: null };
    }
    const unitPrice = price.quote?.price ?? null;
    const gUnit = price.quote?.unit || price.item?.unit;
    const unitMismatch = gUnit && normUnit(gUnit) !== normUnit(line.unit) ? gUnit : null;
    return { line, price, unitPrice, amount: unitPrice === null ? null : round2(unitPrice * line.quantity), unitMismatch };
  });
}

export function priceTotals(priced: PricedLine[], book: PriceBook): PriceTotals {
  const bySupplier: PriceTotals['bySupplier'] = Object.fromEntries(book.suppliers.map((s) => [s.id, { net: 0, lines: 0 }]));
  const unassigned = { net: 0, lines: 0 };
  let net = 0;
  let missing = 0;
  let old = 0;
  let mismatch = 0;
  for (const p of priced) {
    if (p.line.hidden) continue;
    if (p.amount === null) {
      missing++;
      continue;
    }
    net += p.amount;
    const b = p.price.supplier ? (bySupplier[p.price.supplier] ??= { net: 0, lines: 0 }) : unassigned;
    b.net += p.amount;
    b.lines++;
    if (p.price.old) old++;
    if (p.unitMismatch) mismatch++;
  }
  net = round2(net);
  const vat = Math.round(net * book.settings.vatPct) / 100;
  unassigned.net = round2(unassigned.net);
  for (const b of Object.values(bySupplier)) b.net = round2(b.net);
  return { net, vat, gross: round2(net + vat), bySupplier, unassigned, missing, old, mismatch };
}

// --- Sammenlign forhandlere (v0.31) ------------------------------------------------------------------

export interface SupplierColumn {
  supplier: SupplierId;
  /** Alt, der har en pris her, købt her (kr. ekskl. moms). */
  net: number;
  lines: number;
  /** Linjer uden pris hos forhandleren. */
  missing: number;
  /** Linjer, hvor forhandleren er (blandt) de billigste. */
  cheapestLines: number;
  old: number;
}

export interface CompareLine {
  line: MaterialLine;
  /** Stykpris pr. viste forhandler. */
  quotes: Partial<Record<SupplierId, PriceQuote>>;
  cheapest: SupplierId | null;
  /** Den dyreste minus den billigste pris × antal (0, hvis kun én har prisen). */
  saving: number;
}

export interface SupplierComparison {
  columns: SupplierColumn[];
  /** Billigste fra hver forhandler (uden låsning). */
  mix: { net: number; lines: number; missing: number; bySupplier: Record<SupplierId, { net: number; lines: number }> };
  /** Linjer med pris uden forhandler (ikke med i kolonnerne). */
  manual: { net: number; lines: number };
  /** Linjer uden nogen pris. */
  noPrice: number;
  lines: CompareLine[];
}

/** Hvad materialelisten koster hos hver af de viste forhandlere – og ved at købe det billigste hvert sted. */
export function compareSuppliers(lines: MaterialLine[], book: PriceBook): SupplierComparison {
  const shown = visibleSuppliers(book);
  const cols = new Map<SupplierId, SupplierColumn>(shown.map((s) => [s.id, { supplier: s.id, net: 0, lines: 0, missing: 0, cheapestLines: 0, old: 0 }]));
  const mix: SupplierComparison['mix'] = { net: 0, lines: 0, missing: 0, bySupplier: {} };
  const manual = { net: 0, lines: 0 };
  let noPrice = 0;
  const out: CompareLine[] = [];
  for (const line of lines) {
    if (line.hidden) continue;
    const all = lineQuotes(line, book);
    const quotes: CompareLine['quotes'] = {};
    for (const s of shown) if (all[s.id]) quotes[s.id] = all[s.id];
    const ids = Object.keys(quotes);
    let cheapest: SupplierId | null = null;
    for (const id of ids) if (!cheapest || quotes[id]!.price < quotes[cheapest]!.price) cheapest = id;
    const min = cheapest ? quotes[cheapest]!.price : 0;
    const max = ids.reduce((m, id) => Math.max(m, quotes[id]!.price), 0);
    for (const c of cols.values()) {
      const q = quotes[c.supplier];
      if (!q) {
        c.missing++;
        continue;
      }
      c.net += q.price * line.quantity;
      c.lines++;
      if (Math.abs(q.price - min) < 0.005) c.cheapestLines++;
      if (isOld(q, book.settings.maxAgeMonths)) c.old++;
    }
    if (cheapest) {
      const amount = min * line.quantity;
      mix.net += amount;
      mix.lines++;
      const b = (mix.bySupplier[cheapest] ??= { net: 0, lines: 0 });
      b.net += amount;
      b.lines++;
    } else if (!normEl(line.elNumber) && line.manualPrice !== undefined) {
      manual.net += line.manualPrice * line.quantity;
      manual.lines++;
    } else {
      mix.missing++;
      noPrice++;
    }
    out.push({ line, quotes, cheapest, saving: ids.length > 1 ? round2((max - min) * line.quantity) : 0 });
  }
  for (const c of cols.values()) c.net = round2(c.net);
  mix.net = round2(mix.net);
  for (const b of Object.values(mix.bySupplier)) b.net = round2(b.net);
  manual.net = round2(manual.net);
  return { columns: [...cols.values()], mix, manual, noPrice, lines: out };
}
