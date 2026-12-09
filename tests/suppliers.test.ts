import { describe, expect, it } from 'vitest';
import type { MaterialLine } from '../src/calc/materials';
import {
  applyImport,
  DEFAULT_SUPPLIERS,
  emptyPriceBook,
  newSupplier,
  parsePastedRefs,
  parsePriceBook,
  parseSuppliers,
  pickQuote,
  priceFor,
  removeSupplier,
  supplierFromUrl,
  today,
  type PriceBook,
} from '../src/prices/pricebook';
import { compareSuppliers, priceLines, priceTotals } from '../src/prices/pricing';
import { mergePriceBooks } from '../src/userdata/merge';

const line = (key: string, elNumber: string, quantity: number, extra: Partial<MaterialLine> = {}): MaterialLine =>
  ({ key, category: 'Materiel', name: key, elNumber, quantity, unit: 'stk', basis: '', ...extra }) as MaterialLine;

function bookWith(): PriceBook {
  const b = emptyPriceBook();
  const d = today();
  applyImport(b, 'lm', [{ el: '1111111', name: 'Dåse', price: 10 }, { el: '2222222', name: 'Afdækning', price: 30 }], d);
  applyImport(b, 'solar', [{ el: '1111111', name: 'Dåse', price: 12 }, { el: '2222222', name: 'Afdækning', price: 20 }], d);
  return b;
}

describe('forhandlere', () => {
  it('ny forhandler får et id, en ledig farve og regnes som egen', () => {
    const s = newSupplier(DEFAULT_SUPPLIERS, 'Bauhaus Ølstykke', '2026-12-01T10:00:00Z');
    expect(s).toMatchObject({ id: 'f-bauhaus-oelstykke', name: 'Bauhaus Ølstykke', short: 'Bauhaus', custom: true, kind: 'byggemarked', urlTemplate: '' });
    expect(DEFAULT_SUPPLIERS.map((x) => x.color)).not.toContain(s.color);
    // Samme navn igen giver et nyt id
    expect(newSupplier([...DEFAULT_SUPPLIERS, s], 'Bauhaus Ølstykke').id).toBe('f-bauhaus-oelstykke-2');
  });

  it('forhandlerlisten læses med rækkefølge og egne forhandlere; grossisterne er der altid', () => {
    const list = parseSuppliers([
      { id: 'solar', hidden: true },
      { id: 'f-silvan', name: 'Silvan' },
      { id: 'f-silvan', name: 'dublet' },
      { id: '', name: 'uden id' },
    ]);
    expect(list.map((s) => s.id)).toEqual(['solar', 'f-silvan', 'lm', 'dahl']);
    expect(list[0]).toMatchObject({ name: 'Solar', hidden: true });
    expect(list[0].custom).toBeUndefined();
    expect(list[1]).toMatchObject({ name: 'Silvan', short: 'Silvan', urlTemplate: '', custom: true });
    // En gammel prisbog uden forhandlerliste
    expect(parsePriceBook(JSON.stringify({ items: {} })).suppliers.map((s) => s.id)).toEqual(['lm', 'solar', 'dahl']);
  });

  it('en skjult forhandler bruges ikke til "billigste", men en låst forhandler gælder stadig', () => {
    const b = bookWith();
    expect(priceFor(b, '1111111').supplier).toBe('lm');
    b.suppliers.find((s) => s.id === 'lm')!.hidden = true;
    expect(priceFor(b, '1111111')).toMatchObject({ supplier: 'solar', cheapest: 'solar' });
    expect(priceFor(b, '1111111', 'lm')).toMatchObject({ supplier: 'lm', locked: true, lockedMissing: false });
    expect(priceFor(b, '1111111', 'lm').quote!.price).toBe(10);
    // Prisen ligger der stadig
    expect(b.items['1111111'].quotes.lm!.price).toBe(10);
  });

  it('egen forhandler er ligestillet: import, billigste og fjernelse', () => {
    const b = bookWith();
    const s = newSupplier(b.suppliers, 'Bauhaus');
    b.suppliers.push(s);
    applyImport(b, s.id, [{ el: '1111111', name: 'Dåse', price: 8 }], today());
    expect(priceFor(b, '1111111').supplier).toBe(s.id);
    // Priser direkte på en vare uden EL-nr.
    const q = pickQuote(b, { [s.id]: { price: 5, date: today(), source: 'manuel' }, lm: { price: 6, date: today(), source: 'manuel' } });
    expect(q).toMatchObject({ supplier: s.id, cheapest: s.id });
    // Fjern: priserne forsvinder med; grossisterne kan ikke fjernes
    expect(removeSupplier(b, 'lm')).toBe(false);
    expect(removeSupplier(b, s.id)).toBe(true);
    expect(b.suppliers.map((x) => x.id)).toEqual(['lm', 'solar', 'dahl']);
    expect(b.items['1111111'].quotes[s.id]).toBeUndefined();
    expect(priceFor(b, '1111111').supplier).toBe('lm');
  });

  it('vareadresser genkendes ud fra forhandlernes søgeadresser', () => {
    const silvan = { ...newSupplier(DEFAULT_SUPPLIERS, 'Silvan'), urlTemplate: 'https://www.silvan.dk/search?q={elnr}' };
    const all = [...DEFAULT_SUPPLIERS, silvan];
    expect(supplierFromUrl('https://www.silvan.dk/stikkontakt-123', all)).toBe(silvan.id);
    expect(supplierFromUrl('https://www.silvan.dk/stikkontakt-123')).toBeNull();
    expect(supplierFromUrl('https://www.lemu.dk/da/produkt/x-id-1340003', all)).toBe('lm');
    const refs = parsePastedRefs('Se https://silvan.dk/vare/987 EAN 5702421234567', all);
    expect(refs.links[silvan.id]).toBe('https://silvan.dk/vare/987');
    expect(refs.ean).toBe('5702421234567');
  });

  it('totaler pr. forhandler tæller egne forhandlere og priser på varer uden EL-nr.', () => {
    const b = bookWith();
    const s = newSupplier(b.suppliers, 'Bauhaus');
    b.suppliers.push(s);
    const lines = [
      line('daase', '1111111', 10),
      line('spot', '', 2, { quotes: { [s.id]: { price: 50, date: today(), source: 'manuel' }, lm: { price: 60, date: today(), source: 'manuel' } } }),
      line('klemme', '', 4, { manualPrice: 2.5 }),
    ];
    const priced = priceLines(lines, b);
    expect(priced.map((p) => p.amount)).toEqual([100, 100, 10]);
    expect(priced[1].price.supplier).toBe(s.id);
    const t = priceTotals(priced, b);
    expect(t.bySupplier.lm).toEqual({ net: 100, lines: 1 });
    expect(t.bySupplier[s.id]).toEqual({ net: 100, lines: 1 });
    expect(t.net).toBe(210);
  });
});

describe('sammenlign forhandlere', () => {
  it('alt købt ét sted, billigste fra hver og besparelse pr. linje', () => {
    const b = bookWith();
    const lines = [line('daase', '1111111', 10), line('afd', '2222222', 2), line('ukendt', '9999999', 1), line('haand', '', 3, { manualPrice: 4 })];
    const c = compareSuppliers(lines, b);
    expect(c.columns.map((x) => x.supplier)).toEqual(['lm', 'solar', 'dahl']);
    const col = (id: string) => c.columns.find((x) => x.supplier === id)!;
    expect(col('lm')).toMatchObject({ net: 160, lines: 2, missing: 2, cheapestLines: 1 });
    expect(col('solar')).toMatchObject({ net: 160, lines: 2, missing: 2, cheapestLines: 1 });
    expect(col('dahl')).toMatchObject({ net: 0, lines: 0, missing: 4 });
    expect(c.mix).toMatchObject({ net: 140, lines: 2, missing: 1 });
    expect(c.mix.bySupplier).toEqual({ lm: { net: 100, lines: 1 }, solar: { net: 40, lines: 1 } });
    expect(c.manual).toEqual({ net: 12, lines: 1 });
    expect(c.noPrice).toBe(1);
    expect(c.lines.find((l) => l.line.key === 'daase')).toMatchObject({ cheapest: 'lm', saving: 20 });
    expect(c.lines.find((l) => l.line.key === 'afd')).toMatchObject({ cheapest: 'solar', saving: 20 });
  });

  it('skjulte forhandlere og skjulte linjer er ikke med', () => {
    const b = bookWith();
    b.suppliers.find((s) => s.id === 'lm')!.hidden = true;
    const c = compareSuppliers([line('daase', '1111111', 10), line('afd', '2222222', 2, { hidden: true })], b);
    expect(c.columns.map((x) => x.supplier)).toEqual(['solar', 'dahl']);
    expect(c.lines).toHaveLength(1);
    expect(c.mix.net).toBe(120);
  });
});

describe('flet forhandlere fra Mine data', () => {
  it('egne forhandlere kommer med, og den senest rettede vinder', () => {
    const cur = emptyPriceBook();
    const inc = emptyPriceBook();
    const silvan = newSupplier(inc.suppliers, 'Silvan', '2026-12-02T10:00:00Z');
    inc.suppliers.push(silvan);
    inc.suppliers[0] = { ...inc.suppliers[0], hidden: true, changed: '2026-12-03T10:00:00Z' };
    cur.suppliers[1] = { ...cur.suppliers[1], urlTemplate: 'https://min.solar/{elnr}', changed: '2026-12-05T10:00:00Z' };
    inc.suppliers[1] = { ...inc.suppliers[1], urlTemplate: 'https://gammel/{elnr}', changed: '2026-12-01T10:00:00Z' };
    const { result } = mergePriceBooks(cur, inc);
    expect(result.suppliers.map((s) => s.id)).toEqual(['lm', 'solar', 'dahl', silvan.id]);
    expect(result.suppliers[0].hidden).toBe(true);
    expect(result.suppliers[1].urlTemplate).toBe('https://min.solar/{elnr}');
    expect(result.suppliers[3]).toMatchObject({ name: 'Silvan', custom: true });
  });
});
