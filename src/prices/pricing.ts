/** Priser på materialelisten: pris pr. linje, totaler og opdeling pr. grossist. */
import type { MaterialLine } from '../calc/materials';
import { priceFor, SUPPLIER_IDS, type LinePrice, type PriceBook, type SupplierId } from './pricebook';

export interface PricedLine {
  line: MaterialLine;
  price: LinePrice;
  /** Stykpris (kr. ekskl. moms) eller null. */
  unitPrice: number | null;
  amount: number | null;
  /** Grossistens enhed afviger fra listens (fx RL mod m). */
  unitMismatch: string | null;
}

export interface PriceTotals {
  net: number;
  vat: number;
  gross: number;
  bySupplier: Record<SupplierId, { net: number; lines: number }>;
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

export function priceLines(lines: MaterialLine[], book: PriceBook): PricedLine[] {
  return lines.map((line) => {
    const price = priceFor(book, line.elNumber, line.supplier);
    const unitPrice = price.quote?.price ?? null;
    const gUnit = price.quote?.unit || price.item?.unit;
    const unitMismatch = gUnit && normUnit(gUnit) !== normUnit(line.unit) ? gUnit : null;
    return { line, price, unitPrice, amount: unitPrice === null ? null : Math.round(unitPrice * line.quantity * 100) / 100, unitMismatch };
  });
}

export function priceTotals(priced: PricedLine[], book: PriceBook): PriceTotals {
  const bySupplier = Object.fromEntries(SUPPLIER_IDS.map((id) => [id, { net: 0, lines: 0 }])) as PriceTotals['bySupplier'];
  let net = 0;
  let missing = 0;
  let old = 0;
  let mismatch = 0;
  for (const p of priced) {
    if (p.line.hidden) continue;
    if (p.amount === null || !p.price.supplier) {
      missing++;
      continue;
    }
    net += p.amount;
    bySupplier[p.price.supplier].net += p.amount;
    bySupplier[p.price.supplier].lines++;
    if (p.price.old) old++;
    if (p.unitMismatch) mismatch++;
  }
  net = Math.round(net * 100) / 100;
  const vat = Math.round(net * book.settings.vatPct) / 100;
  return { net, vat, gross: Math.round((net + vat) * 100) / 100, bySupplier, missing, old, mismatch };
}
