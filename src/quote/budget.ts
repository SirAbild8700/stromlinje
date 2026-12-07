/**
 * Budget og tilbud (v0.28): materialernes pris pr. etape (budget) og tilbuddet med avance og faste linjer.
 *
 * - Budgettet er indkøbsprisen (nettopris fra prisbogen eller tastet i hånden) pr. etape, og det fælles, ekskl. og
 *   inkl. moms. Uden etaper er der én linje for hele projektet.
 * - Tilbuddet lægger én avance i procent på materialerne og tilføjer faste linjer (fx arbejde, kørsel) med beløb.
 *   Linjer uden pris kommer ikke med i beløbene; antallet vises, så de kan prissættes først.
 */
import { materialsFor, stageScope } from '../calc/derived';
import { MATERIAL_CATEGORIES, type MaterialCategory } from '../calc/materials';
import type { Tables } from '../calc/tables';
import type { Catalog } from '../catalog/catalog';
import { newId } from '../model/ids';
import type { Project, Quote } from '../model/types';
import type { PriceBook } from '../prices/pricebook';
import { priceLines, priceTotals, type PricedLine } from '../prices/pricing';
import { FAELLES, stageChoices, stageColor } from '../stages/stages';
import type { SenderInfo } from './sender';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** En del af budgettet: en etape, det fælles eller hele projektet (id ''). */
export interface BudgetPart {
  id: string;
  name: string;
  color?: string;
  /** Synlige linjer med pris (eller uden). */
  priced: PricedLine[];
  net: number;
  missing: number;
  old: number;
}

export interface Budget {
  parts: BudgetPart[];
  net: number;
  vat: number;
  gross: number;
  vatPct: number;
  missing: number;
  old: number;
  /** Prisen, hvis alt købes på én gang (afviger lidt fra summen, når fx metre rundes op pr. etape). Kun med etaper. */
  wholeNet: number | null;
}

/** Budgettet for projektet: én del pr. etape + det fælles (eller hele projektet uden etaper). */
export function budgetFor(project: Project, book: PriceBook, T?: Tables, C?: Catalog): Budget {
  const hasStages = !!project.stages?.length;
  const ids = hasStages ? stageChoices(project) : [{ id: '', name: 'Hele projektet' }];
  const parts: BudgetPart[] = [];
  for (const { id, name } of ids) {
    const priced = priceLines(materialsFor(project, id ? stageScope(id) : null, T, C), book).filter((p) => !p.line.hidden);
    // Det fælles vises kun, når noget hører til det
    if (id === FAELLES && !priced.length) continue;
    const t = priceTotals(priced, book);
    parts.push({ id, name, ...(hasStages ? { color: stageColor(project, id) } : {}), priced, net: t.net, missing: t.missing, old: t.old });
  }
  const net = r2(parts.reduce((a, p) => a + p.net, 0));
  const vatPct = book.settings.vatPct;
  const vat = r2((net * vatPct) / 100);
  let wholeNet: number | null = null;
  if (hasStages) {
    const w = priceTotals(priceLines(materialsFor(project, null, T, C), book), book).net;
    if (Math.abs(w - net) >= 1) wholeNet = w;
  }
  return {
    parts,
    net,
    vat,
    gross: r2(net + vat),
    vatPct,
    missing: parts.reduce((a, p) => a + p.missing, 0),
    old: parts.reduce((a, p) => a + p.old, 0),
    wholeNet,
  };
}

// --- Tilbud ------------------------------------------------------------------------------------------

/** En materialelinje i tilbuddet med salgspris (indkøb + avance). */
export interface QuoteMatLine {
  key: string;
  category: MaterialCategory;
  name: string;
  elNumber: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  amount: number;
}

/** En etape (eller hele projektet) i tilbuddet. */
export interface QuoteSection {
  id: string;
  name: string;
  lines: QuoteMatLine[];
  categories: { name: MaterialCategory; amount: number }[];
  /** Materialer til salgspris. */
  amount: number;
  /** Linjer uden pris (ikke med i beløbet). */
  missing: number;
}

export interface QuoteCalc {
  sections: QuoteSection[];
  /** Materialer til indkøbspris (kun linjer med pris). */
  cost: number;
  /** Materialer til salgspris (summen af linjernes beløb). */
  materials: number;
  /** Avancen i kr. (= salgspris − indkøbspris). */
  markup: number;
  /** De faste linjer. */
  fixed: number;
  net: number;
  vat: number;
  gross: number;
  vatPct: number;
  missing: number;
  old: number;
}

/** Etaperne, tilbuddet omfatter (alle, hvis `stageIds` er null eller projektet ikke har etaper). */
export function quoteParts(budget: Budget, quote: Quote): BudgetPart[] {
  if (!quote.stageIds || budget.parts.every((p) => p.id === '')) return budget.parts;
  return budget.parts.filter((p) => quote.stageIds!.includes(p.id));
}

export function calcQuote(budget: Budget, quote: Quote): QuoteCalc {
  const f = 1 + (quote.markupPct || 0) / 100;
  let cost = 0;
  let old = 0;
  let missing = 0;
  const sections: QuoteSection[] = [];
  for (const part of quoteParts(budget, quote)) {
    const lines: QuoteMatLine[] = [];
    let partMissing = 0;
    for (const p of part.priced) {
      if (p.unitPrice === null || p.amount === null) {
        partMissing++;
        continue;
      }
      cost += p.amount;
      if (p.price.old) old++;
      const unitPrice = r2(p.unitPrice * f);
      lines.push({
        key: p.line.key,
        category: p.line.category,
        name: p.line.name,
        elNumber: p.line.elNumber,
        quantity: p.line.quantity,
        unit: p.line.unit,
        unitPrice,
        amount: r2(unitPrice * p.line.quantity),
      });
    }
    missing += partMissing;
    // En del uden priser kommer ikke på tilbuddet (linjerne tælles som manglende pris)
    if (!lines.length) continue;
    const byCat = new Map<MaterialCategory, number>();
    for (const l of lines) byCat.set(l.category, (byCat.get(l.category) ?? 0) + l.amount);
    const categories = MATERIAL_CATEGORIES.filter((c) => byCat.has(c)).map((name) => ({ name, amount: r2(byCat.get(name)!) }));
    sections.push({ id: part.id, name: part.name, lines, categories, amount: r2(lines.reduce((a, l) => a + l.amount, 0)), missing: partMissing });
  }
  cost = r2(cost);
  const materials = r2(sections.reduce((a, s) => a + s.amount, 0));
  const fixed = r2(quote.lines.reduce((a, l) => a + (Number.isFinite(l.amount) ? l.amount : 0), 0));
  const net = r2(materials + fixed);
  const vat = r2((net * budget.vatPct) / 100);
  return { sections, cost, materials, markup: r2(materials - cost), fixed, net, vat, gross: r2(net + vat), vatPct: budget.vatPct, missing, old };
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Et nyt tilbud med standardværdierne fra Mine oplysninger. */
export function newQuote(project: Project, sender: SenderInfo, number: number, today = new Date()): Quote {
  return {
    title: `Tilbud på el-arbejde – ${project.name}`,
    number: String(number),
    date: iso(today),
    validDays: sender.validDays,
    customer: { name: '', address: '' },
    stageIds: null,
    markupPct: sender.markupPct,
    lines: [{ id: newId('ql'), text: 'Arbejdsløn', amount: 0 }],
    detail: 'kategorier',
    intro: sender.quoteIntro,
    terms: sender.terms,
  };
}

/** "2026-12-07" + 30 dage → "6. januar 2027". */
export function validUntil(q: Quote): string {
  const [y, m, d] = q.date.split('-').map(Number);
  const t = new Date(y, (m || 1) - 1, d || 1);
  t.setDate(t.getDate() + (q.validDays || 0));
  return longDate(iso(t));
}

const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
export function longDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return `${Number(m[3])}. ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}
