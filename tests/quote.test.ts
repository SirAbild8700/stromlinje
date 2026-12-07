import { describe, expect, it } from 'vitest';
import { materialsFor } from '../src/calc/derived';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import type { Project } from '../src/model/types';
import { emptyPriceBook } from '../src/prices/pricebook';
import { budgetFor, calcQuote, longDate, newQuote, validUntil } from '../src/quote/budget';
import { emptySender, senderLines } from '../src/quote/sender';
import { FAELLES } from '../src/stages/stages';
import { house } from './stageHouse';

const T = defaultTables();
const C = emptyCatalog();
const book = emptyPriceBook();

/** Alle linjer i hele projektet får en pris i hånden (10 kr. pr. enhed), undtagen dem med `skip` i navnet. */
function priced(p: Project, skip?: RegExp): Project {
  const lines = materialsFor(p, null, T, C);
  const overrides: NonNullable<Project['materials']>['overrides'] = {};
  for (const l of lines) if (!skip?.test(l.name)) overrides[l.key] = { price: 10 };
  return { ...p, materials: { overrides, extra: p.materials?.extra ?? [] } };
}

describe('budget og tilbud (v0.28)', () => {
  it('budget pr. etape: summen af etaperne er hele projektet (metre/clips rundes op pr. etape), moms 25 %', () => {
    const p = priced(house());
    const b = budgetFor(p, book, T, C);
    expect(b.parts.map((x) => x.id)).toEqual(['e1', 'e2', FAELLES]);
    const whole = materialsFor(p, null, T, C).reduce((a, l) => a + l.quantity * 10, 0);
    // Kabelmetre og clips rundes op i hver etape for sig, så summen kan blive lidt større end alt købt på én gang
    expect(b.net).toBeGreaterThanOrEqual(whole);
    expect(b.net - whole).toBeLessThan(50);
    expect(b.wholeNet).toBeCloseTo(whole, 2);
    expect(b.vat).toBeCloseTo(b.net * 0.25, 2);
    expect(b.gross).toBeCloseTo(b.net * 1.25, 2);
    expect(b.missing).toBe(0);
    expect(b.parts.every((x) => x.net > 0)).toBe(true);
  });

  it('uden etaper er der én del for hele projektet; linjer uden pris tælles', () => {
    const p = priced({ ...house(), stages: [] }, /Stikkontakt/);
    const b = budgetFor(p, book, T, C);
    expect(b.parts.map((x) => [x.id, x.name])).toEqual([['', 'Hele projektet']]);
    expect(b.missing).toBeGreaterThan(0);
    expect(b.wholeNet).toBeNull();
  });

  it('tilbud: avance på materialerne, faste linjer uden avance, og valg af etaper', () => {
    const p = priced(house());
    const b = budgetFor(p, book, T, C);
    const q = { ...newQuote(p, { ...emptySender(), markupPct: 20 }, 5, new Date(2026, 11, 7)), lines: [{ id: 'a', text: 'Arbejdsløn', amount: 1000 }] };
    expect(q).toMatchObject({ number: '5', date: '2026-12-07', markupPct: 20, stageIds: null });
    const all = calcQuote(b, q);
    expect(all.cost).toBeCloseTo(b.net, 2);
    expect(all.materials).toBeCloseTo(b.net * 1.2, 2);
    expect(all.markup).toBeCloseTo(all.materials - all.cost, 2);
    expect(all.fixed).toBe(1000);
    expect(all.net).toBeCloseTo(all.materials + 1000, 2);
    expect(all.gross).toBeCloseTo(all.net * 1.25, 2);
    // Beløbene på papiret passer med summen: linjer og kategorier lægges sammen til etapen
    for (const s of all.sections) {
      expect(s.lines.reduce((a, l) => a + l.amount, 0)).toBeCloseTo(s.amount, 2);
      expect(s.categories.reduce((a, c) => a + c.amount, 0)).toBeCloseTo(s.amount, 2);
      for (const l of s.lines) expect(l.unitPrice).toBe(12);
    }
    // Kun badet
    const bad = calcQuote(b, { ...q, stageIds: ['e2'] });
    expect(bad.sections.map((s) => s.id)).toEqual(['e2']);
    expect(bad.cost).toBeCloseTo(b.parts.find((x) => x.id === 'e2')!.net, 2);
  });

  it('datoer og afsender på dansk', () => {
    expect(longDate('2026-12-07')).toBe('7. december 2026');
    expect(validUntil({ ...newQuote(house(), emptySender(), 1, new Date(2026, 11, 7)), validDays: 30 })).toBe('6. januar 2027');
    const s = { ...emptySender(), name: 'Jensens El', address: 'Vejen 1\n8000 Aarhus C', phone: '12 34 56 78', cvr: '12345678', authNo: '9999' };
    expect(senderLines(s)).toEqual(['Jensens El', 'Vejen 1', '8000 Aarhus C', 'Tlf. 12 34 56 78', 'CVR 12345678 · Aut.-nr. 9999']);
  });
});
