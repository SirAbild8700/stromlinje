import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { applyImport, emptyPriceBook, isOld, normEl, parsePrice, priceFor, searchItems } from '../src/prices/pricebook';
import { guessHeaderRow, guessMapping, readTable, rowsFromTable } from '../src/prices/importFile';

describe('prisbog', () => {
  it('læser priser i dansk og engelsk format', () => {
    expect(parsePrice('1.234,56')).toBe(1234.56);
    expect(parsePrice('12,5')).toBe(12.5);
    expect(parsePrice('kr. 89,95')).toBe(89.95);
    expect(parsePrice('1,234.50')).toBe(1234.5);
    expect(parsePrice('12.50')).toBe(12.5);
    expect(parsePrice('1.234')).toBe(1234);
    expect(parsePrice(17.3)).toBe(17.3);
    expect(parsePrice('')).toBeNull();
    expect(parsePrice('-5')).toBeNull();
  });

  it('normaliserer EL-numre', () => {
    expect(normEl('13 400 03')).toBe('1340003');
    expect(normEl('13-400-03')).toBe('1340003');
    expect(normEl(1340003)).toBe('1340003');
    expect(normEl('abc')).toBe('');
  });

  it('vælger billigste grossist, men respekterer en låst grossist', () => {
    const b = emptyPriceBook();
    applyImport(b, 'lm', [{ el: '1340003', name: 'Stikkontakt', price: 40 }], '2026-11-01');
    applyImport(b, 'solar', [{ el: '1340003', name: 'Stikkontakt', price: 35 }], '2026-11-01');
    expect(priceFor(b, '13 400 03').supplier).toBe('solar');
    expect(priceFor(b, '1340003').quote!.price).toBe(35);
    const locked = priceFor(b, '1340003', 'lm');
    expect(locked.supplier).toBe('lm');
    expect(locked.quote!.price).toBe(40);
    const missing = priceFor(b, '1340003', 'dahl');
    expect(missing.lockedMissing).toBe(true);
    expect(priceFor(b, '9999999').quote).toBeNull();
  });

  it('advarer om priser over 3 måneder', () => {
    const now = new Date('2026-11-30T12:00:00');
    expect(isOld({ price: 1, date: '2026-08-15', source: 'manuel' }, 3, now)).toBe(true);
    expect(isOld({ price: 1, date: '2026-09-15', source: 'manuel' }, 3, now)).toBe(false);
  });

  it('melder nye, ændrede og uændrede priser ved import', () => {
    const b = emptyPriceBook();
    applyImport(b, 'lm', [
      { el: '1111111', name: 'A', price: 10 },
      { el: '2222222', name: 'B', price: 20 },
    ]);
    const r = applyImport(b, 'lm', [
      { el: '1111111', name: 'A', price: 12 },
      { el: '2222222', name: 'B', price: 20 },
      { el: '3333333', name: 'C', price: 5 },
    ]);
    expect(r.added).toBe(1);
    expect(r.updated).toBe(1);
    const r2 = applyImport(b, 'solar', [{ el: '1111111', name: 'A', price: 11 }]);
    expect(r2).toMatchObject({ added: 0, newPrices: 1, updated: 0 });
    expect(r.unchanged).toBe(1);
    expect(r.up[0]).toMatchObject({ el: '1111111', from: 10, to: 12 });
    expect(searchItems(b, '22').map((i) => i.el)).toEqual(['2222222']);
    expect(searchItems(b, 'c').map((i) => i.el)).toEqual(['3333333']);
  });
});

describe('import af prisfiler', () => {
  it('læser en dansk CSV med semikolon i Windows-1252', () => {
    const text = 'Prisliste fra grossist;;;\nVarenr.;Betegnelse;Enhed;Nettopris\n13 400 03;Stikkontakt 1-v. m/jord, hvid;STK;45,90\n10 211 12;PVIK 3G1,5 – ring 100 m;M;"8,25"\n;Overskrift uden nummer;;\n';
    // Windows-1252: "–" er 0x96
    const bytes = new Uint8Array([...text].map((ch) => (ch === '–' ? 0x96 : ch.charCodeAt(0))));
    const t = readTable('liste.csv', bytes);
    const h = guessHeaderRow(t);
    expect(h).toBe(1);
    const m = guessMapping(t, h);
    expect(m).toMatchObject({ el: 0, name: 1, unit: 2, price: 3 });
    const { rows, skipped } = rowsFromTable(t, { headerRow: h, ...m });
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ el: '1021112', price: 8.25, unit: 'M', name: 'PVIK 3G1,5 – ring 100 m' });
    expect(skipped).toBe(1);
  });

  it('læser en Excel-fil (.xlsx)', () => {
    const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
      <row r="2"><c r="A2"><v>1340003</v></c><c r="B2" t="s"><v>3</v></c><c r="C2"><v>45.9</v></c></row>
      <row r="3"><c r="A3" t="inlineStr"><is><t>10 211 12</t></is></c><c r="B3" t="inlineStr"><is><t>Kabel &amp; ledning</t></is></c><c r="C3"><v>8.25</v></c></row>
    </sheetData></worksheet>`;
    const shared = `<sst><si><t>EL-nr</t></si><si><t>Varetekst</t></si><si><t>Din pris</t></si><si><t>Stikkontakt</t></si></sst>`;
    const wb = `<workbook><sheets><sheet name="Priser" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const rels = `<Relationships><Relationship Id="rId1" Type="x" Target="worksheets/sheet1.xml"/></Relationships>`;
    const zip = zipSync({
      'xl/workbook.xml': strToU8(wb),
      'xl/_rels/workbook.xml.rels': strToU8(rels),
      'xl/worksheets/sheet1.xml': strToU8(sheet),
      'xl/sharedStrings.xml': strToU8(shared),
    });
    const t = readTable('priser.xlsx', zip);
    const h = guessHeaderRow(t);
    const m = guessMapping(t, h);
    expect(m).toMatchObject({ el: 0, name: 1, price: 2 });
    const { rows } = rowsFromTable(t, { headerRow: h, ...m });
    expect(rows).toEqual([
      { el: '1340003', name: 'Stikkontakt', price: 45.9, unit: undefined },
      { el: '1021112', name: 'Kabel & ledning', price: 8.25, unit: undefined },
    ]);
  });
});

describe('priser på materialelisten', () => {
  it('regner beløb, total ekskl./inkl. moms og opdeling pr. grossist', async () => {
    const { priceLines, priceTotals } = await import('../src/prices/pricing');
    const b = emptyPriceBook();
    applyImport(b, 'lm', [{ el: '1111111', name: 'A', price: 10, unit: 'STK' }]);
    applyImport(b, 'solar', [
      { el: '1111111', name: 'A', price: 9 },
      { el: '2222222', name: 'Kabel', price: 8, unit: 'RL' },
    ]);
    const line = (key: string, el: string, q: number, unit = 'stk', supplier?: 'lm') => ({ key, category: 'Materiel' as const, elNumber: el, name: key, quantity: q, unit, basis: '', hidden: false, edited: false, supplier });
    const priced = priceLines([line('a', '1111111', 3), line('b', '2222222', 50, 'm'), line('c', '', 2), line('d', '1111111', 1, 'stk', 'lm')], b);
    expect(priced[0].price.supplier).toBe('solar');
    expect(priced[0].amount).toBe(27);
    expect(priced[1].unitMismatch).toBe('RL');
    expect(priced[3].amount).toBe(10);
    const t = priceTotals(priced, b);
    expect(t.net).toBe(27 + 400 + 10);
    expect(t.vat).toBeCloseTo(109.25, 2);
    expect(t.gross).toBeCloseTo(546.25, 2);
    expect(t.bySupplier.solar).toEqual({ net: 427, lines: 2 });
    expect(t.bySupplier.lm).toEqual({ net: 10, lines: 1 });
    expect(t.missing).toBe(1);
    expect(t.mismatch).toBe(1);
  });
});

describe('knapper til grossisterne', () => {
  it('finder grossist og EAN i tekst kopieret fra en vareside', async () => {
    const { parsePastedRefs, supplierFromUrl } = await import('../src/prices/pricebook');
    const text = `https://www.lemu.dk/da/produkt/lk-fuga-stikkontakt-2-polet-dk-jord-1-5-modul-hvid-id-1017036338


LK FUGA stikkontakt 2-polet + DK jord 1,5 modul hvid

* EAN nr. : 5703302094610
* LM nr. : 1017036338
* Leverandør : Lauritz Knudsen`;
    const r = parsePastedRefs(text);
    expect(r.links.lm).toBe('https://www.lemu.dk/da/produkt/lk-fuga-stikkontakt-2-polet-dk-jord-1-5-modul-hvid-id-1017036338');
    expect(r.ean).toBe('5703302094610');
    expect(r.el).toBe('1017036338'); // LM-nr. = EL-nr.
    const solar = parsePastedRefs(`https://www.solar.dk/dk-webshop/electrical-communication--security/socket-switches-and-outlets-/sockets-and-outlets/socket-outlet/1000394435/

FUGA STIKKONTAKT 1,5M 2P M/J HV
Mærkestrøm: 16A
EL-nr.: 1017036338
EAN: 5703302094610
Typenr.: AAK501D6611`);
    expect(solar.links.solar).toContain('/1000394435/');
    expect(solar.el).toBe('1017036338');
    expect(solar.ean).toBe('5703302094610');
    expect(supplierFromUrl('https://www.solar.dk/x/y')).toBe('solar');
    expect(supplierFromUrl('https://www.dahl.dk/produkt/1')).toBe('dahl');
    expect(supplierFromUrl('https://example.com')).toBeNull();
  });

  it('bruger gemt link, så EL-nr., så EAN, så betegnelse', async () => {
    const { openTarget, DEFAULT_SUPPLIERS } = await import('../src/prices/pricebook');
    const lm = DEFAULT_SUPPLIERS[0];
    expect(openTarget(lm, { el: '1340003', name: 'X', links: { lm: 'https://www.lemu.dk/da/produkt/a-id-1' } })!.how).toBe('vare');
    expect(openTarget(lm, { el: '1340003', name: 'X', ean: '5703302094610' })).toMatchObject({ how: 'EL-nr.', url: expect.stringContaining('1340003') });
    expect(openTarget(lm, { el: '', name: 'X', ean: '5703302094610' })).toMatchObject({ how: 'EAN', url: expect.stringContaining('5703302094610') });
    expect(openTarget(lm, { el: '', name: 'Stikkontakt 2-fag m/jord' })).toMatchObject({ how: 'betegnelse', url: expect.stringContaining('Stikkontakt%202-fag%20m%2Fjord') });
  });

  it('tager priser skrevet i hånden på linjer uden EL-nr. med i totalen', async () => {
    const { priceLines, priceTotals } = await import('../src/prices/pricing');
    const b = emptyPriceBook();
    const base = { category: 'Materiel' as const, unit: 'stk', basis: '', hidden: false, edited: false };
    const priced = priceLines(
      [
        { ...base, key: 'a', elNumber: '', name: 'A', quantity: 2, manualPrice: 50, supplier: 'solar' as const },
        { ...base, key: 'b', elNumber: '', name: 'B', quantity: 1, manualPrice: 20 },
        { ...base, key: 'c', elNumber: '', name: 'C', quantity: 1 },
      ],
      b,
    );
    const t = priceTotals(priced, b);
    expect(t.net).toBe(120);
    expect(t.bySupplier.solar).toEqual({ net: 100, lines: 1 });
    expect(t.unassigned).toEqual({ net: 20, lines: 1 });
    expect(t.missing).toBe(1);
  });
});
