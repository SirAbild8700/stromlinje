import { describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { emptyCatalog, parseCatalog, type Catalog } from '../src/catalog/catalog';
import {
  autoCategory,
  categoryOf,
  categoryPath,
  DEFAULT_CATEGORIES,
  fieldsFor,
  fieldText,
  inCategory,
  mergeCategories,
  newCategoryId,
  newFieldId,
  parseCategories,
  removeCategory,
  templateFor,
  type CatalogCategory,
} from '../src/catalog/categories';
import { cheapestAt, fieldValues, matchesQuery, priceAt, sortItems, usedPrice } from '../src/catalog/table';
import { newGroup, newProject } from '../src/model/defaults';
import type { CatalogItem, Device } from '../src/model/types';
import { applyImport, emptyPriceBook, today } from '../src/prices/pricebook';
import { priceLines } from '../src/prices/pricing';

const cats = () => JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)) as CatalogCategory[];
const item = (id: string, x: Partial<CatalogItem>): CatalogItem => ({ id, kind: 'materiel', name: id, ...x }) as CatalogItem;
const dev = (id: string, symbolId: string, extra: Partial<Device> = {}): Device => ({ id, symbolId, x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {}, ...extra });

describe('kategorier', () => {
  it('foreslår kategori ud fra symbol, værn og type', () => {
    const c = cats();
    expect(autoCategory({ kind: 'materiel', symbolId: 'stik-1j' }, c)?.id).toBe('k-stik');
    expect(autoCategory({ kind: 'materiel', symbolId: 'afb-1' }, c)?.id).toBe('k-afb');
    expect(autoCategory({ kind: 'tavle', protection: { type: 'RCD', ratingA: 40, ratingMa: 30, rcdType: 'A', poles: 4 } }, c)?.id).toBe('k-rcd');
    expect(autoCategory({ kind: 'kabel' }, c)?.id).toBe('k-kabel');
    expect(autoCategory({ kind: 'materiel' }, c)?.id).toBe('k-materiel');
    // En regel for ét bestemt symbol vejer mere end symbolgruppen
    c.push({ id: 'k-ude', name: 'Udendørs stik', parentId: 'k-materiel', auto: ['sym:stik-1j-ip44'] });
    expect(autoCategory({ kind: 'materiel', symbolId: 'stik-1j-ip44' }, c)?.id).toBe('k-ude');
  });

  it('en valgt kategori vinder over den automatiske, og hovedkategorien rummer underkategorierne', () => {
    const c = cats();
    const it = item('a', { symbolId: 'stik-1j', categoryId: 'k-afb' });
    expect(categoryOf(it, c)?.id).toBe('k-afb');
    expect(inCategory(it, c, 'k-materiel')).toBe(true);
    expect(inCategory(it, c, 'k-stik')).toBe(false);
    // En slettet kategori → automatisk igen
    expect(categoryOf(item('b', { symbolId: 'stik-1j', categoryId: 'findes-ikke' }), c)?.id).toBe('k-stik');
    expect(categoryPath(c, 'k-stik')).toBe('Materiel › Stikkontakter');
  });

  it('felter: hovedkategoriens først, så kategoriens egne', () => {
    const c = cats();
    expect(fieldsFor(c, 'k-lys').map((f) => f.id)).toEqual(['f-farve', 'f-kelvin', 'f-lumen']);
    expect(fieldsFor(c, 'k-stik').map((f) => f.id)).toEqual(['f-farve']);
    expect(fieldsFor(c, 'k-kabel')).toEqual([]);
    const kelvin = fieldsFor(c, 'k-lys')[1];
    expect(fieldText(kelvin, 2700)).toBe('2.700 K');
    expect(fieldText(kelvin, undefined)).toBe('');
  });

  it('nye id\'er er entydige og uden æøå', () => {
    const c = cats();
    expect(newCategoryId(c, 'Udendørs')).toBe('k-udendoers');
    expect(newCategoryId(c, 'Stik')).toBe('k-stik-2');
    expect(newFieldId(c, 'Farve')).toBe('f-farve-2');
    expect(newFieldId(c, 'IP-klasse')).toBe('f-ip-klasse');
  });

  it('sletning flytter varerne op til hovedkategorien eller tilbage til automatisk', () => {
    const c = cats();
    c.push({ id: 'k-ude', name: 'Ude', parentId: 'k-materiel' });
    const items = [item('a', { categoryId: 'k-ude' }), item('b', { categoryId: 'k-materiel' }), item('c', {})];
    const r1 = removeCategory(c, items, 'k-ude');
    expect(r1.moved).toBe(1);
    expect(items[0].categoryId).toBe('k-materiel');
    const r2 = removeCategory(r1.cats, items, 'k-materiel');
    expect(r2.moved).toBe(2);
    expect(r2.cats.some((x) => x.id === 'k-materiel' || x.parentId === 'k-materiel')).toBe(false);
    expect(items[0].categoryId).toBeUndefined();
  });

  it('skabelon til en ny vare: varetype, symbol og værn fra kategorien', () => {
    const c = cats();
    expect(templateFor(c, 'k-stik')).toMatchObject({ kind: 'materiel', categoryId: 'k-stik', unit: 'stk' });
    expect(templateFor(c, 'k-stik').symbolId).toBeTruthy();
    expect(templateFor(c, 'k-rcd')).toMatchObject({ kind: 'tavle', protection: { type: 'RCD', ratingMa: 30 } });
    expect(templateFor(c, 'k-kabel')).toMatchObject({ kind: 'kabel', unit: 'm' });
    expect(templateFor(c, null)).toMatchObject({ kind: 'andet', name: 'Ny vare' });
  });

  it('læses fra fil (programmets kategorier, hvis filen ingen har) og flettes efter tidsstempel', () => {
    expect(parseCategories(undefined).map((x) => x.id)).toEqual(DEFAULT_CATEGORIES.map((x) => x.id));
    const cur = cats();
    const inc = cats();
    inc.find((x) => x.id === 'k-stik')!.name = 'Stik (ny)';
    inc.find((x) => x.id === 'k-stik')!.changed = '2026-12-05T10:00:00Z';
    cur.find((x) => x.id === 'k-afb')!.name = 'Kontakter';
    cur.find((x) => x.id === 'k-afb')!.changed = '2026-12-06T10:00:00Z';
    inc.find((x) => x.id === 'k-afb')!.changed = '2026-12-01T10:00:00Z';
    inc.push({ id: 'k-ny', name: 'Ny', parentId: 'k-materiel', changed: '2026-12-02T10:00:00Z' });
    const m = mergeCategories(cur, inc);
    expect(m.find((x) => x.id === 'k-stik')?.name).toBe('Stik (ny)');
    expect(m.find((x) => x.id === 'k-afb')?.name).toBe('Kontakter');
    expect(m.some((x) => x.id === 'k-ny')).toBe(true);
  });

  it('gammelt katalog: pris med grossist på en vare uden EL-nr. bliver en pris hos forhandleren', () => {
    const c = parseCatalog(
      JSON.stringify({ items: [{ id: 'a', kind: 'andet', name: 'Clips', price: 0.35, supplier: 'lm', updatedAt: '2026-11-20T10:00:00Z' }, { id: 'b', kind: 'andet', name: 'Skruer', price: 1 }] }),
    );
    expect(c.items[0].price).toBeUndefined();
    expect(c.items[0].quotes).toEqual({ lm: { price: 0.35, date: '2026-11-20', source: 'manuel' } });
    expect(c.items[1]).toMatchObject({ price: 1 });
    expect(c.categories.length).toBe(DEFAULT_CATEGORIES.length);
  });
});

describe('Mine varer som tabel', () => {
  const book = () => {
    const b = emptyPriceBook();
    applyImport(b, 'lm', [{ el: '1111111', name: 'Indsats', price: 30 }, { el: '2222222', name: 'Tangent', price: 10 }], today());
    applyImport(b, 'solar', [{ el: '1111111', name: 'Indsats', price: 25 }], today());
    return b;
  };

  it('pris pr. forhandler for en vare med EL-nr., uden EL-nr. og et sæt', () => {
    const b = book();
    const el = item('el', { elNumber: '11 111 11' });
    const own = item('own', { quotes: { dahl: { price: 7, date: today(), source: 'manuel' } }, price: 9 });
    const set = item('set', { parts: [{ role: 'indsats', name: 'Indsats', elNumber: '1111111' }, { role: 'tangent', name: 'Tangent', elNumber: '2222222', qty: 2 }] });
    expect(priceAt(el, b, 'solar')).toMatchObject({ price: 25, missing: 0 });
    expect(priceAt(el, b, 'dahl')).toMatchObject({ price: null, missing: 1 });
    expect(priceAt(own, b, 'dahl').price).toBe(7);
    expect(priceAt(set, b, 'lm')).toMatchObject({ price: 50, missing: 0 });
    expect(priceAt(set, b, 'solar')).toMatchObject({ price: 25, missing: 1 });
    expect(cheapestAt(el, b)).toBe('solar');
    // Sættet er kun helt hos LM
    expect(cheapestAt(set, b)).toBe('lm');
    expect(usedPrice(el, b)).toMatchObject({ price: 25, supplier: 'solar', locked: false });
    expect(usedPrice({ ...el, supplier: 'lm' }, b)).toMatchObject({ price: 30, supplier: 'lm', locked: true });
    expect(usedPrice(own, b)).toMatchObject({ price: 7, supplier: 'dahl' });
    // Skjult forhandler: prisen uden forhandler bruges
    b.suppliers.find((s) => s.id === 'dahl')!.hidden = true;
    expect(usedPrice(own, b)).toMatchObject({ price: 9, supplier: null });
  });

  it('sorterer efter pris, mærke og felt med tomme værdier sidst', () => {
    const b = book();
    const c = cats();
    const items = [
      item('dyr', { elNumber: '1111111', brand: 'LK', fields: { 'f-farve': 'Sort' } }),
      item('uden', { brand: '' }),
      item('billig', { elNumber: '2222222', brand: 'ELKO', fields: { 'f-farve': 'Hvid' } }),
    ];
    const ctx = { book: b, cats: c, fields: fieldsFor(c, 'k-materiel') };
    expect(sortItems(items, 'pris', 1, ctx).map((x) => x.id)).toEqual(['billig', 'dyr', 'uden']);
    expect(sortItems(items, 'pris', -1, ctx).map((x) => x.id)).toEqual(['dyr', 'billig', 'uden']);
    expect(sortItems(items, 'maerke', 1, ctx).map((x) => x.id)).toEqual(['billig', 'dyr', 'uden']);
    expect(sortItems(items, 'felt:f-farve', 1, ctx).map((x) => x.id)).toEqual(['billig', 'dyr', 'uden']);
    expect(sortItems(items, 'sup:solar', 1, ctx).map((x) => x.id)).toEqual(['dyr', 'billig', 'uden']);
    expect(fieldValues(items, ctx.fields[0])).toEqual(['Aluminium', 'Grå', 'Hvid', 'Rustfri', 'Sort']);
  });

  it('søgning i navn, EL-nr. med og uden mellemrum, mærke og felter', () => {
    const it = item('Stikkontakt', { elNumber: '13 400 03', brand: 'LK', fields: { 'f-farve': 'Hvid' } });
    expect(matchesQuery(it, 'stik')).toBe(true);
    expect(matchesQuery(it, '1340003')).toBe(true);
    expect(matchesQuery(it, 'lk')).toBe(true);
    expect(matchesQuery(it, 'hvid')).toBe(true);
    expect(matchesQuery(it, 'sort')).toBe(false);
  });
});

describe('priser fra varen i materialelisten', () => {
  it('en vare uden EL-nr. giver sine priser pr. forhandler videre til linjen', () => {
    const p = newProject('t');
    const g = newGroup([]);
    g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
    p.groups.push(g);
    p.sheets[0].devices.push(dev('t', 'tavle'), dev('x', 'stik-2j', { groupId: g.id }));
    const mcb = item('v-mcb', {
      kind: 'tavle',
      name: 'Automatsikring B13',
      protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 },
      quotes: { lm: { price: 60, date: today(), source: 'manuel' }, solar: { price: 55, date: today(), source: 'manuel' } },
    });
    const cat: Catalog = { ...emptyCatalog(), items: [mcb] };
    const line = buildMaterials(p, null, undefined, cat).find((l) => l.key === 'mcb:B13:1')!;
    expect(line).toMatchObject({ name: 'Automatsikring B13', quoteItemId: 'v-mcb' });
    expect(Object.keys(line.quotes ?? {}).sort()).toEqual(['lm', 'solar']);
    const b = emptyPriceBook();
    const [pl] = priceLines([line], b);
    expect(pl.unitPrice).toBe(55);
    expect(pl.price.supplier).toBe('solar');
    // Låst forhandler på linjen
    const [locked] = priceLines([{ ...line, supplier: 'lm' }], b);
    expect(locked.unitPrice).toBe(60);
    // Projektets egen pris uden forhandler vinder over varens priser
    p.materials = { overrides: { 'mcb:B13:1': { price: 50 } }, extra: [] };
    const own = buildMaterials(p, null, undefined, cat).find((l) => l.key === 'mcb:B13:1')!;
    expect(own.quotes).toBeUndefined();
    expect(priceLines([own], b)[0].unitPrice).toBe(50);
  });
});
