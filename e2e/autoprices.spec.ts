import { expect, state, test } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * Automatiske priser fra byggemarkeder (v0.34). Hjemmesiderne kan ikke nås fra testen, så en falsk "butik"
 * (setTestFetcher) giver øjebliksbilleder af sider: EAN-søgning, der sender direkte til varen, en søgeside med
 * varelinks, en vare uden EAN (forslag på navnet) og en vare, der ikke findes (link sættes ind i oversigten).
 */
async function seed(page: Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const cat = strl.useCatalog.getState();
    cat.add({ kind: 'materiel', name: 'Stikkontakt 1-fag m/jord', unit: 'stk', ean: '5703302460016' });
    cat.add({ kind: 'materiel', name: 'Dobbelt stikkontakt', unit: 'stk', elNumber: '1340003', ean: '5703302460023' });
    cat.add({ kind: 'materiel', name: 'LK FUGA afbryder 1-pol', unit: 'stk' });
    cat.add({ kind: 'materiel', name: 'Samledåse IP65', unit: 'stk', ean: '5703302460030' });
    cat.add({ kind: 'kabel', name: 'PVIK 3G1,5', unit: 'm' });
  });
}

async function fakeStore(page: Page) {
  await page.evaluate(() => {
    const H = 'https://www.bauhaus.dk';
    const snap = (url: string, p: any = {}) => ({ url, finalUrl: url, status: 200, title: 'Bauhaus', jsonld: [], metas: {}, links: [], text: '', ...p });
    const product = (name: string, price: number, ean?: string) =>
      JSON.stringify({ '@type': 'Product', name, ...(ean ? { gtin13: ean } : {}), offers: { '@type': 'Offer', price: String(price), priceCurrency: 'DKK' } });
    const pages: Record<string, (u: string) => any> = {
      // EAN-søgning sender direkte til varen
      [`${H}/catalogsearch/result/?q=5703302460016`]: () => snap(`${H}/catalogsearch/result/?q=5703302460016`, { finalUrl: `${H}/stikkontakt-1-fag-100001`, jsonld: [product('Stikkontakt 1 fag med jord', 99.95, '5703302460016')] }),
      [`${H}/stikkontakt-1-fag-100001`]: (u) => snap(u, { jsonld: [product('Stikkontakt 1 fag med jord', 99.95, '5703302460016')] }),
      // EAN-søgning med en liste; varesiden har EAN i teksten og prisen i meta
      [`${H}/catalogsearch/result/?q=5703302460023`]: (u) =>
        snap(u, { links: [{ href: '/kurv', text: 'Kurv' }, { href: `${H}/el/dobbelt-stikkontakt-200002`, text: 'Dobbelt stikkontakt hvid' }] }),
      [`${H}/el/dobbelt-stikkontakt-200002`]: (u) => snap(u, { metas: { 'product:price:amount': '250,00', 'og:title': 'Dobbelt stikkontakt' }, text: 'Specifikationer EAN: 5703302460023' }),
      // Navnesøgning: vare uden EAN → forslag
      [`${H}/catalogsearch/result/?q=LK%20FUGA%20afbryder%201-pol`]: (u) => snap(u, { links: [{ href: `${H}/el/lk-fuga-afbryder-300003`, text: 'LK FUGA afbryder' }] }),
      [`${H}/el/lk-fuga-afbryder-300003`]: (u) => snap(u, { jsonld: [product('LK FUGA afbryder 1-pol hvid', 75)] }),
      // Varelinket, ejeren sætter ind
      [`${H}/el/samledaase-ip65-400004`]: (u) => snap(u, { jsonld: [product('Samledåse IP65 grå', 31.25, '5703302460030')] }),
    };
    (window as any).__fakeHits = [] as string[];
    (window as any).__strl.autoPrices.setTestFetcher({
      minPause: 0,
      page: async (url: string) => {
        (window as any).__fakeHits.push(url);
        const f = pages[url];
        return f ? f(url) : snap(url, { text: 'Ingen resultater' });
      },
      text: async (url: string) => (url.endsWith('/robots.txt') ? { status: 200, text: 'User-agent: *\nDisallow: /checkout\n' } : { status: 404, text: '' }),
      done: async () => {},
    });
    (window as any).__strl.usePrices.getState().update((b: any) => {
      b.auto.pauseSec = 0;
    });
  });
}

const item = (page: Page, name: string) => state(page, (s) => s.useCatalog.getState().catalog.items).then((l: any[]) => l.find((x) => x.name === name));

test('byggemarkeder: tilføj butikker, hent på EAN, forslag på navn og varelink sat ind', async ({ page, errors: _ }) => {
  await seed(page);
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=katalog]');
  await page.click('[data-testid=items-setup]');
  await expect(page.getByTestId('auto-card')).toBeVisible();
  // I browseren kan der ikke hentes
  await expect(page.getByTestId('auto-unavailable')).toBeVisible();
  await page.click('[data-testid=auto-presets]');
  const ids = await state(page, (s) => s.usePrices.getState().book.suppliers.filter((x: any) => x.autoPrices).map((x: any) => x.id));
  expect(ids).toEqual(['bauhaus', 'silvan', 'stark', 'harald-nyborg', 'lavprisel']);
  await expect(page.getByTestId('auto-stats')).toContainText('4 varer');
  await expect(page.getByTestId('auto-stats')).toContainText('1 metervarer');
  // Kun Bauhaus i testen
  for (const id of ['silvan', 'stark', 'harald-nyborg', 'lavprisel']) await page.click(`[data-testid=auto-sup-${id}]`);
  await fakeStore(page);
  await expect(page.getByTestId('auto-unavailable')).toHaveCount(0);

  // Test-knappen viser, hvad programmet finder
  await page.fill('[data-testid=auto-query-bauhaus]', '5703302460016');
  await page.click('[data-testid=auto-test-bauhaus]');
  await expect(page.getByTestId('auto-test-result-bauhaus')).toContainText('Varen fundet direkte: Stikkontakt 1 fag med jord');

  await page.click('[data-testid=auto-run]');
  await expect(page.getByTestId('auto-status')).toContainText('Priser hentet', { timeout: 15000 });
  await expect(page.getByTestId('auto-status')).toContainText('2 nye priser, 1 forslag, 1 ikke fundet');

  // EAN direkte: pris ekskl. moms og varelinket gemt på varen
  const a = await item(page, 'Stikkontakt 1-fag m/jord');
  expect(a.quotes.bauhaus).toMatchObject({ price: 79.96, source: 'auto' });
  expect(a.links.bauhaus).toBe('https://www.bauhaus.dk/stikkontakt-1-fag-100001');
  // Med EL-nr.: i prisbogen
  const b = await state(page, (s) => s.usePrices.getState().book.items['1340003']);
  expect(b.quotes.bauhaus.price).toBe(200);
  expect(b.links.bauhaus).toBe('https://www.bauhaus.dk/el/dobbelt-stikkontakt-200002');
  // robots.txt hentes ikke som side, og /kurv blev ikke besøgt
  const hits: string[] = await page.evaluate(() => (window as any).__fakeHits);
  expect(hits.some((h) => h.includes('/kurv'))).toBe(false);

  // Oversigten: godkend forslaget
  await page.getByTestId('auto-status').locator('.whatsnew-open').click();
  await expect(page.getByTestId('auto-dialog')).toBeVisible();
  await expect(page.getByTestId('auto-suggestion-0')).toContainText('LK FUGA afbryder 1-pol hvid');
  await page.click('[data-testid=auto-approve-0]');
  await expect(page.getByTestId('auto-suggestions')).toHaveCount(0);
  expect((await item(page, 'LK FUGA afbryder 1-pol')).quotes.bauhaus.price).toBe(60);
  expect((await item(page, 'LK FUGA afbryder 1-pol')).links.bauhaus).toBe('https://www.bauhaus.dk/el/lk-fuga-afbryder-300003');

  // Ikke fundet: sæt varelinket ind → hentes med det samme
  const d = await item(page, 'Samledåse IP65');
  const key = `${d.id}|bauhaus`;
  await expect(page.getByTestId(`auto-entry-${key}`)).toContainText('Sæt varelinket ind');
  await page.fill(`[data-testid="auto-link-${key}"]`, 'https://www.bauhaus.dk/el/samledaase-ip65-400004');
  await page.click(`[data-testid="auto-link-save-${key}"]`);
  await expect.poll(async () => (await item(page, 'Samledåse IP65')).quotes?.bauhaus?.price).toBe(25);
  await expect(page.getByTestId('auto-group-ny')).toContainText('Samledåse IP65');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('auto-dialog')).toHaveCount(0);

  // Næste kørsel: de gemte links hentes direkte, og priserne er uændrede
  await page.evaluate(() => ((window as any).__fakeHits = []));
  await page.click('[data-testid=auto-run]');
  await expect(page.getByTestId('auto-status')).toContainText('4 uændrede priser', { timeout: 15000 });
  const again: string[] = await page.evaluate(() => (window as any).__fakeHits);
  expect(again.filter((h) => h.includes('catalogsearch'))).toEqual([]);
  // Alle par er kontrolleret i dag – intet er forfaldent
  const due = await page.evaluate(() => {
    const s = (window as any).__strl;
    return Object.keys(s.usePrices.getState().book.auto.checked).length;
  });
  expect(due).toBe(4);
});
