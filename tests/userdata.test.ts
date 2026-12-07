import { describe, expect, it } from 'vitest';
import { emptyPriceBook, type PriceBook } from '../src/prices/pricebook';
import { emptyCatalog } from '../src/catalog/catalog';
import { parseTableState, serializeTableState } from '../src/calc/tables';
import { parseKits, serializeKits } from '../src/assembly/catalog';
import { parseSmart, serializeSmart } from '../src/smart/catalog';
import type { CatalogItem } from '../src/model/types';
import { emptySender, mergeSender, parseSender, serializeSender } from '../src/quote/sender';
import {
  describeData,
  makeBundle,
  mergeCatalogs,
  mergeDataSets,
  mergePriceBooks,
  mergeSmart,
  mergeTables,
  parseDataFile,
  type DataSet,
} from '../src/userdata/merge';

function book(items: PriceBook['items']): PriceBook {
  return { ...emptyPriceBook(), items };
}

const item = (id: string, name: string, updatedAt: string, extra: Partial<CatalogItem> = {}): CatalogItem =>
  ({ id, kind: 'materiel', name, unit: 'stk', updatedAt, ...extra }) as CatalogItem;

function emptySet(): DataSet {
  return {
    prisbog: emptyPriceBook(),
    katalog: emptyCatalog(),
    tabelvaerdier: { values: {}, verified: {}, changed: {} },
    smarthome: { overrides: {}, verified: {}, changed: {} },
    oplysninger: emptySender(),
  };
}

describe('Mine data: fletning', () => {
  it('prisbog: nyeste pris pr. grossist vinder, nye varer kommer med', () => {
    const cur = book({
      '1': { el: '1', name: 'Kabel', quotes: { lm: { price: 10, date: '2026-10-01', source: 'manuel' }, solar: { price: 9, date: '2026-12-01', source: 'manuel' } } },
    });
    const inc = book({
      '1': { el: '1', name: 'Kabel', quotes: { lm: { price: 11, date: '2026-11-15', source: 'import' }, solar: { price: 8, date: '2026-09-01', source: 'manuel' } }, ean: '5701234' },
      '2': { el: '2', name: 'Stikkontakt', quotes: { dahl: { price: 30, date: '2026-11-01', source: 'manuel' } } },
    });
    const { result, stats } = mergePriceBooks(cur, inc);
    expect(result.items['1'].quotes.lm!.price).toBe(11);
    expect(result.items['1'].quotes.solar!.price).toBe(9);
    expect(result.items['1'].ean).toBe('5701234');
    expect(result.items['2'].quotes.dahl!.price).toBe(30);
    expect(stats).toEqual({ added: 1, updated: 1, kept: 0 });
    // Originalen er urørt
    expect(cur.items['1'].quotes.lm!.price).toBe(10);
  });

  it('katalog: nyeste rettelse vinder, samme vare med andet id kommer ikke to gange', () => {
    const cur = { ...emptyCatalog(), items: [item('a', 'Afbryder', '2026-11-01'), item('b', 'Stik', '2026-12-01')], standard: { afbryder: 'a' } };
    const inc = {
      ...emptyCatalog(),
      items: [item('a', 'Afbryder FUGA', '2026-11-20'), item('b', 'Stik gammel', '2026-10-01'), item('x', 'afbryder fuga', '2026-11-20'), item('c', 'Udtag', '2026-11-02')],
      standard: { afbryder: 'x', udtag: 'c' },
    };
    const { result, stats } = mergeCatalogs(cur, inc);
    expect(result.items.find((x) => x.id === 'a')!.name).toBe('Afbryder FUGA');
    expect(result.items.find((x) => x.id === 'b')!.name).toBe('Stik');
    expect(result.items.some((x) => x.id === 'x')).toBe(false);
    expect(result.items.some((x) => x.id === 'c')).toBe(true);
    expect(result.standard).toEqual({ afbryder: 'a', udtag: 'c' });
    expect(stats).toEqual({ added: 1, updated: 1, kept: 2 });
  });

  it('tabeller: senest rettede tabel vinder – også en nulstilling', () => {
    const cur = { values: { a: [[1]], b: [[2]] }, verified: { a: '2026-11-01T10:00:00Z' }, changed: { a: '2026-11-01T10:00:00Z', b: '2026-12-01T10:00:00Z' } };
    const inc = { values: { a: [[5]], c: [[7]] }, verified: {}, changed: { a: '2026-11-05T10:00:00Z', b: '2026-12-02T10:00:00Z', c: '2026-10-01T00:00:00Z' } };
    const { result, stats } = mergeTables(cur, inc);
    expect(result.values.a).toEqual([[5]]);
    expect(result.verified.a).toBeUndefined(); // filens udgave (ikke verificeret) er nyest
    expect(result.values.b).toBeUndefined(); // nulstillet senere i filen
    expect(result.values.c).toEqual([[7]]);
    expect(stats).toEqual({ added: 1, updated: 2, kept: 0 });
  });

  it('tabeller uden tidsstempel (gammelt format): computerens beholdes, manglende kommer med', () => {
    const cur = parseTableState(JSON.stringify({ values: { a: [[1]] }, verified: {} }));
    const inc = parseTableState(JSON.stringify({ values: { a: [[2]], b: [[3]] }, verified: {} }));
    const { result } = mergeTables(cur, inc);
    expect(result.values).toEqual({ a: [[1]], b: [[3]] });
  });

  it('smarthome: nyeste vinder', () => {
    const s = mergeSmart(
      { overrides: { p1: { maxW: 100 } }, verified: {}, changed: { p1: '2026-12-01' } },
      { overrides: { p1: { maxW: 50 } }, verified: { p2: '2026-11-01' }, changed: { p1: '2026-11-01' } },
    );
    expect(s.result.overrides.p1).toEqual({ maxW: 100 });
    expect(s.result.verified.p2).toBe('2026-11-01');
  });

  it('eksportfil: læses igen, og enkelte datafiler genkendes', () => {
    const set = emptySet();
    set.prisbog.items['9'] = { el: '9', name: 'Dåse', quotes: { lm: { price: 3, date: '2026-12-01', source: 'manuel' } } };
    set.katalog.items.push(item('k1', 'Spot', '2026-12-01'));
    set.tabelvaerdier = { values: { t: [[1]] }, verified: {}, changed: { t: '2026-12-01' } };
    const back = parseDataFile(JSON.stringify(makeBundle(set, '0.22.0')))!;
    expect(Object.keys(back).sort()).toEqual(['katalog', 'oplysninger', 'prisbog', 'smarthome', 'tabelvaerdier']);
    expect(back.prisbog!.items['9'].quotes.lm!.price).toBe(3);
    expect(back.katalog!.items[0].name).toBe('Spot');
    // Enkelte filer
    expect(Object.keys(parseDataFile(JSON.stringify(set.prisbog))!)).toEqual(['prisbog']);
    expect(Object.keys(parseDataFile(JSON.stringify(set.katalog))!)).toEqual(['katalog']);
    expect(Object.keys(parseDataFile(serializeTableState(set.tabelvaerdier))!)).toEqual(['tabelvaerdier']);
    // Standardsæt fra v0.22 bliver til varer i kataloget
    const kits = { kits: { 'stik-2j': { series: 'opus' as const, parts: [{ role: 'indsats' as const, name: 'Opus stik', qty: 1 }] } }, changed: { 'stik-2j': '2026-11-20T10:00:00Z' } };
    const fromKits = parseDataFile(serializeKits(kits))!;
    expect(Object.keys(fromKits)).toEqual(['katalog']);
    expect(fromKits.katalog!.items[0]).toMatchObject({ id: 'saet-stik-2j', symbolId: 'stik-2j', series: 'opus', updatedAt: '2026-11-20T10:00:00Z' });
    expect(fromKits.katalog!.standard['stik-2j']).toBe('saet-stik-2j');
    expect(parseDataFile(serializeKits({ kits: {}, changed: {} }))).toBeNull();
    // Gammel eksport med standardsæt: sættene lægges i katalogdelen ved siden af filens varer
    const oldBundle = JSON.stringify({ format: 'stromlinje-data', version: 1, exportedAt: '', data: { katalog: set.katalog, standardsaet: kits } });
    expect(parseDataFile(oldBundle)!.katalog!.items.map((x) => x.id)).toEqual(['k1', 'saet-stik-2j']);
    expect(Object.keys(parseDataFile(serializeSmart(set.smarthome))!)).toEqual(['smarthome']);
    expect(parseDataFile('{"format":"stromlinje-project"}')).toBeNull();
    expect(parseDataFile('ikke json')).toBeNull();
    // Fletning af alt + oversigt
    const { result, stats } = mergeDataSets(emptySet(), back);
    expect(stats.prisbog).toEqual({ added: 1, updated: 0, kept: 0 });
    expect(describeData('prisbog', result)).toBe('1 vare, 1 pris');
    expect(describeData('katalog', result)).toBe('1 vare, 0 standardvarer');
  });

  it('standardsæt i det gamle format (sættene direkte i roden) læses', () => {
    const old = JSON.stringify({ stik: { series: 'fuga', parts: [{ role: 'indsats', name: 'Stik' }] } });
    const k = parseKits(old);
    expect(k.kits.stik.parts[0].name).toBe('Stik');
    expect(k.changed).toEqual({});
    expect(parseSmart(JSON.stringify({ overrides: { a: {} }, verified: {} })).changed).toEqual({});
  });
});

describe('Mine oplysninger (v0.28)', () => {
  it('læses, gemmes og genkendes som datafil', () => {
    const s = { ...emptySender(), name: 'Jensens El', cvr: '12345678', markupPct: 15, changed: '2026-12-01T10:00:00Z' };
    const back = parseSender(serializeSender(s));
    expect(back).toEqual(s);
    expect(Object.keys(parseDataFile(serializeSender(s))!)).toEqual(['oplysninger']);
    expect(parseSender('ødelagt').name).toBe('');
    expect(parseSender(JSON.stringify({ sender: { validDays: -3, nextQuoteNo: 0 } }))).toMatchObject({ validDays: 30, nextQuoteNo: 1 });
    expect(describeData('oplysninger', { oplysninger: s })).toBe('Jensens El, CVR 12345678');
    expect(describeData('oplysninger', { oplysninger: emptySender() })).toBe('ikke udfyldt');
  });

  it('fletning: den senest rettede vinder, og tilbudsnummeret går aldrig baglæns', () => {
    const cur = { ...emptySender(), name: 'Gammelt navn', nextQuoteNo: 7, changed: '2026-11-01T00:00:00Z' };
    const inc = { ...emptySender(), name: 'Nyt navn', nextQuoteNo: 3, changed: '2026-12-01T00:00:00Z' };
    const a = mergeSender(cur, inc);
    expect(a.result).toMatchObject({ name: 'Nyt navn', nextQuoteNo: 7 });
    expect(a.stats).toEqual({ added: 0, updated: 1, kept: 0 });
    const b = mergeSender(inc, cur);
    expect(b.result).toMatchObject({ name: 'Nyt navn', nextQuoteNo: 7 });
    expect(b.stats).toEqual({ added: 0, updated: 0, kept: 1 });
    // En tom fil ændrer intet
    expect(mergeSender(cur, emptySender()).result).toBe(cur);
    const all = mergeDataSets({ ...emptySet(), oplysninger: cur }, { oplysninger: inc });
    expect(all.result.oplysninger.name).toBe('Nyt navn');
    expect(all.stats.oplysninger).toEqual({ added: 0, updated: 1, kept: 0 });
  });
});
