import { describe, expect, it } from 'vitest';
import { emptyPriceBook, parsePriceBook } from '../src/prices/pricebook';
import {
  exVat,
  looksBlocked,
  nameScore,
  parseProducts,
  productWithEan,
  robotsAllows,
  searchCandidates,
  searchUrlFor,
  textEans,
  type PageSnapshot,
} from '../src/prices/scrape';
import { addStorePresets, autoItems, canAutoFetch, daysBetween, dueChecks, nextDue, pairKey, priceStatus, runSummaryText, STORE_PRESETS } from '../src/prices/autoPlan';
import type { CatalogItem } from '../src/model/types';

const snap = (p: Partial<PageSnapshot>): PageSnapshot => ({
  url: 'https://www.butik.dk/x',
  finalUrl: 'https://www.butik.dk/x',
  status: 200,
  title: '',
  jsonld: [],
  metas: {},
  links: [],
  text: '',
  ...p,
});

describe('robots.txt', () => {
  const txt = `
# kommentar
User-agent: *
Disallow: /checkout
Disallow: /search
Allow: /search/produkter
Disallow: /*?filter=
Disallow: /*.pdf$

User-agent: Stromlinje-prischeck
User-agent: andenbot
Disallow: /intet-for-os
Crawl-delay: 10
`;
  it('bruger gruppen med vores navn, ellers *', () => {
    expect(robotsAllows(txt, 'https://x.dk/search?q=1').allowed).toBe(true); // vores gruppe forbyder ikke /search
    expect(robotsAllows(txt, 'https://x.dk/intet-for-os/a').allowed).toBe(false);
    expect(robotsAllows(txt, 'https://x.dk/intet-for-os/a').delay).toBe(10);
    expect(robotsAllows(txt, 'https://x.dk/search?q=1', 'anden').allowed).toBe(false);
  });
  it('længste regel vinder, * og $', () => {
    expect(robotsAllows(txt, 'https://x.dk/search/produkter?q=1', 'anden').allowed).toBe(true);
    expect(robotsAllows(txt, 'https://x.dk/kat?filter=rod', 'anden').allowed).toBe(false);
    expect(robotsAllows(txt, 'https://x.dk/manual.pdf', 'anden').allowed).toBe(false);
    expect(robotsAllows(txt, 'https://x.dk/manual.pdf?x', 'anden').allowed).toBe(true);
    expect(robotsAllows(txt, 'https://x.dk/p/stikkontakt-123', 'anden').allowed).toBe(true);
  });
  it('uden robots.txt er alt tilladt; tom Disallow forbyder intet', () => {
    expect(robotsAllows(null, 'https://x.dk/a').allowed).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow:\n', 'https://x.dk/a').allowed).toBe(true);
    expect(robotsAllows('User-agent: *\nDisallow: /\n', 'https://x.dk/a').allowed).toBe(false);
  });
});

describe('varesider', () => {
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'BreadcrumbList', itemListElement: [] },
      {
        '@type': 'Product',
        name: 'LK FUGA stikkontakt 1-fag m/jord hvid',
        gtin13: '5703302460016',
        sku: '12345',
        offers: { '@type': 'Offer', price: '89.95', priceCurrency: 'DKK', url: '/p/lk-fuga-stik-12345' },
      },
    ],
  });
  it('JSON-LD med @graph, pris og EAN', () => {
    const p = parseProducts(snap({ jsonld: [ld] }));
    expect(p).toHaveLength(1);
    expect(p[0].price).toBe(89.95);
    expect(p[0].eans).toEqual(['5703302460016']);
    expect(p[0].url).toBe('https://www.butik.dk/p/lk-fuga-stik-12345');
    expect(productWithEan(snap({ jsonld: [ld] }), '5703302460016')?.name).toContain('FUGA');
    expect(productWithEan(snap({ jsonld: [ld] }), '0005703302460016')).not.toBeNull();
    expect(productWithEan(snap({ jsonld: [ld] }), '5703302460023')).toBeNull();
  });
  it('AggregateOffer, priceSpecification og dansk komma', () => {
    const a = JSON.stringify({ '@type': ['Product'], name: 'A', offers: { '@type': 'AggregateOffer', lowPrice: '1.234,50', priceCurrency: 'DKK' } });
    const b = JSON.stringify({ '@type': 'Product', name: 'B', offers: [{ priceSpecification: [{ price: 40, valueAddedTaxIncluded: false }, { price: 50, valueAddedTaxIncluded: true }] }] });
    expect(parseProducts(snap({ jsonld: [a] }))[0].price).toBe(1234.5);
    expect(parseProducts(snap({ jsonld: [b] }))[0].price).toBe(50);
  });
  it('EAN i sidens tekst og meta-felter uden JSON-LD', () => {
    expect(textEans('Varenr. 123 · EAN-nr.: 5703302 460016 · GTIN 4011689123456')).toEqual(['5703302460016', '4011689123456']);
    const s = snap({ metas: { 'product:price:amount': '129,00', 'og:title': 'Afbryder 1-pol' }, text: 'Specifikationer EAN: 5703302460023' });
    const p = parseProducts(s);
    expect(p[0]).toMatchObject({ name: 'Afbryder 1-pol', price: 129, eans: ['5703302460023'] });
    expect(productWithEan(s, '5703302460023')?.price).toBe(129);
  });
  it('JSON-LD uden EAN, men EAN i teksten (én vare)', () => {
    const one = JSON.stringify({ '@type': 'Product', name: 'X', offers: { price: 10 } });
    expect(productWithEan(snap({ jsonld: [one], text: 'Stregkode 5703302460016' }), '5703302460016')?.price).toBe(10);
  });
  it('anden valuta og ødelagt JSON', () => {
    const eur = JSON.stringify({ '@type': 'Product', name: 'X', offers: { price: 10, priceCurrency: 'EUR' } });
    expect(parseProducts(snap({ jsonld: [eur, '{ ødelagt'] }))).toHaveLength(0);
    expect(parseProducts(snap({ jsonld: ['{"@type":"Product","name":"Y","offers":{"price":"5",},}'] }))[0].price).toBe(5);
  });
  it('blokering', () => {
    expect(looksBlocked(snap({ status: 429 }))).toBe(true);
    expect(looksBlocked(snap({ title: 'Just a moment...' }))).toBe(true);
    expect(looksBlocked(snap({ title: 'Stikkontakt', text: 'Læg i kurv' }))).toBe(false);
  });
});

describe('søgeresultater', () => {
  const s = snap({
    url: 'https://www.butik.dk/search?q=5703302460016',
    finalUrl: 'https://www.butik.dk/search?q=5703302460016',
    links: [
      { href: '/', text: 'Forside' },
      { href: '/kurv', text: 'Kurv' },
      { href: '/kategori/el', text: 'El' },
      { href: '/el/stikkontakter', text: 'Stikkontakter' },
      { href: 'https://www.facebook.com/butik', text: 'Facebook' },
      { href: '/p/lk-fuga-stikkontakt-123456', text: 'LK FUGA stikkontakt med jord hvid' },
      { href: '/p/lk-fuga-stikkontakt-123456#anmeldelser', text: 'Anmeldelser' },
      { href: '/lk-fuga-afbryder-1-pol-654321.html', text: 'LK FUGA afbryder 1-pol' },
      { href: '/search?q=andet', text: 'andet' },
    ],
  });
  it('gætter varelinks og springer navigation over', () => {
    expect(searchCandidates(s)).toEqual(['https://www.butik.dk/p/lk-fuga-stikkontakt-123456', 'https://www.butik.dk/lk-fuga-afbryder-1-pol-654321.html']);
  });
  it('mønster fra opsætningen og EAN først', () => {
    expect(searchCandidates(s, { pattern: '.html' })).toEqual(['https://www.butik.dk/lk-fuga-afbryder-1-pol-654321.html']);
    const t = snap({ ...s, links: [...s.links, { href: '/p/x-999999', text: 'EAN 5703302460016' }] });
    expect(searchCandidates(t, { ean: '5703302460016', max: 1 })).toEqual(['https://www.butik.dk/p/x-999999']);
  });
  it('varelinks fra JSON-LD (ItemList)', () => {
    const ld = JSON.stringify({ '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, url: 'https://www.butik.dk/el/vare-a' }] });
    expect(searchCandidates(snap({ jsonld: [ld] }))).toEqual(['https://www.butik.dk/el/vare-a']);
  });
  it('søgeadresse', () => {
    expect(searchUrlFor({ urlTemplate: 'https://b.dk/s?q={elnr}' }, 'LK FUGA 1/2')).toBe('https://b.dk/s?q=LK%20FUGA%201%2F2');
    expect(searchUrlFor({ urlTemplate: 'https://b.dk/' }, 'x')).toBe('');
  });
});

describe('navne og moms', () => {
  it('navnematch', () => {
    expect(nameScore('LK FUGA stikkontakt 1-fag m/jord', 'LK Fuga Stikkontakt 1 fag med jord, hvid')).toBeGreaterThan(0.6);
    expect(nameScore('Afbryder 16A 3-pol', 'Stikkontakt 10A')).toBeLessThan(0.3);
    expect(nameScore('Kabel 2,5 mm²', 'Kabel 1,5 mm²')).toBeLessThan(0.6);
  });
  it('ekskl. moms', () => {
    expect(exVat(99.95, 25)).toBe(79.96);
    expect(exVat(125, 25)).toBe(100);
  });
});

describe('planlægning', () => {
  const items: CatalogItem[] = [
    { id: 'a', kind: 'materiel', name: 'Stik', unit: 'stk', ean: '5703302460016' },
    { id: 'b', kind: 'kabel', name: 'PVIK 3G1,5', unit: 'm' },
    { id: 'c', kind: 'materiel', name: 'Sæt', parts: [{ role: 'indsats', name: 'x', qty: 1 }] as CatalogItem['parts'] },
    { id: 'd', kind: 'andet', name: 'Dåse' },
  ];
  it('butikkerne lægges ind én gang; grossisterne hentes aldrig', () => {
    const book = emptyPriceBook();
    book.suppliers.push({ id: 'f-bauhaus', name: 'BAUHAUS', short: 'B', urlTemplate: '', custom: true, kind: 'byggemarked' });
    expect(addStorePresets(book)).toBe(STORE_PRESETS.length - 1);
    expect(addStorePresets(book)).toBe(0);
    const b = book.suppliers.find((s) => s.id === 'f-bauhaus')!;
    expect(b.autoPrices).toBe(true);
    expect(b.urlTemplate).toContain('bauhaus.dk');
    expect(book.suppliers.filter((s) => s.autoPrices).map((s) => s.id)).not.toContain('lm');
    const lm = { ...book.suppliers[0], autoPrices: true };
    expect(canAutoFetch(lm)).toBe(false);
    // Gemmes og læses igen.
    const again = parsePriceBook(JSON.stringify(book));
    expect(again.suppliers.find((s) => s.id === 'silvan')?.autoPrices).toBe(true);
    expect(again.auto.intervalDays).toBe(14);
  });
  it('sæt og metervarer springes over', () => {
    const r = autoItems(items);
    expect(r.items.map((i) => i.id)).toEqual(['a', 'd']);
    expect(r.sets).toBe(1);
    expect(r.meters).toBe(1);
  });
  it('forfaldne par, blokering og interval', () => {
    const book = emptyPriceBook();
    addStorePresets(book);
    const sup = book.suppliers.filter((s) => s.id === 'bauhaus' || s.id === 'silvan');
    for (const s of book.suppliers) if (s.id !== 'bauhaus' && s.id !== 'silvan') s.autoPrices = false;
    const st = book.auto;
    expect(dueChecks(st, items, book.suppliers, '2026-12-11')).toHaveLength(4);
    st.checked[pairKey('a', 'bauhaus')] = '2026-12-01';
    st.checked[pairKey('d', 'bauhaus')] = '2026-11-20';
    expect(dueChecks(st, items, book.suppliers, '2026-12-11').map((c) => `${c.item.id}|${c.supplier.id}`)).toEqual(['d|bauhaus', 'a|silvan', 'd|silvan']);
    expect(dueChecks(st, items, book.suppliers, '2026-12-11', { force: true })).toHaveLength(4);
    st.blocked.silvan = '2026-12-10';
    expect(dueChecks(st, items, book.suppliers, '2026-12-11').map((c) => c.supplier.id)).toEqual(['bauhaus']);
    expect(dueChecks(st, items, book.suppliers, '2026-12-14').some((c) => c.supplier.id === 'silvan')).toBe(true);
    expect(sup).toHaveLength(2);
    st.checked[pairKey('d', 'bauhaus')] = '2026-12-05';
    st.checked[pairKey('a', 'silvan')] = '2026-12-05';
    st.checked[pairKey('d', 'silvan')] = '2026-12-03';
    expect(nextDue(st, items, book.suppliers, '2026-12-11')).toBe('2026-12-15');
    expect(daysBetween('2026-12-01', '2026-12-15')).toBe(14);
  });
  it('status og oversigt', () => {
    expect(priceStatus(undefined, 10).status).toBe('ny');
    expect(priceStatus(10, 10.001).status).toBe('uændret');
    expect(priceStatus(10, 12)).toEqual({ status: 'ændret' });
    expect(priceStatus(10, 25).note).toContain('Stor ændring');
    expect(runSummaryText([{ itemId: 'a', name: 'A', supplier: 's', status: 'ændret' }, { itemId: 'b', name: 'B', supplier: 's', status: 'forslag' }])).toBe(
      '1 ændret pris, 1 forslag',
    );
  });
});
