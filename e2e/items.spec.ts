import { expect, state, test } from './fixtures';
import type { Page } from '@playwright/test';

/** Tre varer med priser hos LM/Solar/Dahl (to stikkontakter og en afbryder) og en spot uden EL-nr. */
async function seed(page: Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const cat = strl.useCatalog.getState();
    cat.add({ kind: 'materiel', name: 'Stikkontakt hvid', symbolId: 'stik-1j', elNumber: '1340003', brand: 'LK' });
    cat.add({ kind: 'materiel', name: 'Stikkontakt sort', symbolId: 'stik-1j', elNumber: '1340004', brand: 'LK' });
    cat.add({ kind: 'materiel', name: 'Afbryder 1-pol', symbolId: 'afb-1', elNumber: '1340110', brand: 'ELKO' });
    cat.add({ kind: 'materiel', name: 'LED-spot', symbolId: 'spot', brand: 'Nordlux', fields: { 'f-kelvin': 2700 } });
    const P = strl.usePrices.getState();
    P.setQuote('1340003', 'lm', 42.5, 'Stikkontakt hvid');
    P.setQuote('1340003', 'solar', 39.9);
    P.setQuote('1340003', 'dahl', 44);
    P.setQuote('1340004', 'lm', 48);
    P.setQuote('1340110', 'solar', 55);
    P.setQuote('1340110', 'dahl', 51.25);
  });
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=katalog]');
  await expect(page.getByTestId('catalog-page')).toBeVisible();
}

const idOf = (page: Page, name: string) => state(page, (s) => s.useCatalog.getState().catalog.items).then((l: any[]) => l.find((x) => x.name === name)?.id as string);

test('forhandlere: ny forhandler, skjul en grossist og pris i tabellen', async ({ page, errors: _ }) => {
  await seed(page);
  // Ny forhandler under "Forhandlere …"
  await page.click('[data-testid=items-setup]');
  await expect(page.getByTestId('suppliers-card')).toBeVisible();
  await page.fill('[data-testid=supplier-new-name]', 'Bauhaus');
  await page.click('[data-testid=supplier-add]');
  const sups = await state(page, (s) => s.usePrices.getState().book.suppliers.map((x: any) => x.id));
  expect(sups).toEqual(['lm', 'solar', 'dahl', 'f-bauhaus']);
  // Skjul Dahl med knappen over tabellen: kolonnen forsvinder, prisen bliver liggende
  await page.click('[data-testid=chip-dahl]');
  expect(await state(page, (s) => s.usePrices.getState().book.suppliers.find((x: any) => x.id === 'dahl').hidden)).toBe(true);
  const afb = await idOf(page, 'Afbryder 1-pol');
  await expect(page.getByTestId(`catalog-price-${afb}-dahl`)).toHaveCount(0);
  expect(await state(page, (s) => s.usePrices.getState().book.items['1340110'].quotes.dahl.price)).toBe(51.25);
  // Billigste blandt de viste: Solar
  await expect(page.getByTestId(`catalog-item-${afb}`)).toContainText('55,00');
  // Pris hos Bauhaus på en vare uden EL-nr. gemmes på varen
  const spot = await idOf(page, 'LED-spot');
  const cell = page.getByTestId(`catalog-price-${spot}-f-bauhaus`).locator('input');
  await cell.fill('79,5');
  await cell.press('Enter');
  await expect.poll(() => state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.name === 'LED-spot').quotes?.['f-bauhaus']?.price)).toBe(79.5);
  // Den sidste viste forhandler kan ikke skjules
  await page.click('[data-testid=chip-lm]');
  await page.click('[data-testid=chip-solar]');
  await page.click('[data-testid=chip-f-bauhaus]');
  expect(await state(page, (s) => s.usePrices.getState().book.suppliers.filter((x: any) => !x.hidden).map((x: any) => x.id))).toEqual(['f-bauhaus']);
});

test('kategorier: træ, sortering, ret flere og ny kategori med eget felt', async ({ page, errors: _ }) => {
  await seed(page);
  // Stikkontakter vælges i træet
  await page.click('[data-testid=cat-k-stik]');
  const rows = page.locator('[data-testid=catalog-table] tbody tr[data-testid^=catalog-item-]');
  await expect(rows).toHaveCount(2);
  // Sortér efter pris (billigste først, derefter faldende)
  await page.click('[data-testid=catalog-sort-pris]');
  await expect(rows.first()).toContainText('Stikkontakt hvid');
  await page.click('[data-testid=catalog-sort-pris]');
  await expect(rows.first()).toContainText('Stikkontakt sort');
  // Ret flere: sæt mærke på begge
  await page.click('[data-testid=catalog-check-all]');
  await expect(page.getByTestId('bulk-bar')).toContainText('2 valgt');
  await page.fill('[data-testid=bulk-brand]', 'LK FUGA');
  await page.click('[data-testid=bulk-brand-set]');
  expect(await state(page, (s) => s.useCatalog.getState().catalog.items.filter((x: any) => x.symbolId === 'stik-1j').map((x: any) => x.brand))).toEqual(['LK FUGA', 'LK FUGA']);
  await page.click('[data-testid=bulk-clear]');
  // Ny underkategori under Materiel med et valgfelt
  await page.click('[data-testid=cat-new-sub]');
  await expect(page.getByTestId('category-dialog')).toBeVisible();
  await page.fill('[data-testid=category-name]', 'Udendørs');
  await page.click('[data-testid=category-field-add]');
  const last = (await page.locator('[data-testid^=category-field-name-]').count()) - 1;
  await page.fill(`[data-testid=category-field-name-${last}]`, 'IP-klasse');
  await page.selectOption(`[data-testid=category-field-type-${last}]`, 'valg');
  await page.fill(`[data-testid=category-field-options-${last}]`, 'IP44, IP65');
  await page.click('[data-testid=category-save]');
  const cat = await state(page, (s) => s.useCatalog.getState().catalog.categories.find((c: any) => c.name === 'Udendørs'));
  expect(cat.parentId).toBe('k-materiel');
  expect(cat.fields.map((f: any) => [f.name, f.type, f.options])).toEqual([['IP-klasse', 'valg', ['IP44', 'IP65']]]);
  // Flyt den sorte stikkontakt til den nye kategori med "ret flere"
  await page.click('[data-testid=cat-k-stik]');
  const sort = await idOf(page, 'Stikkontakt sort');
  await page.check(`[data-testid=catalog-check-${sort}]`);
  await page.selectOption('[data-testid=bulk-category]', cat.id);
  await expect(rows).toHaveCount(1);
  await page.click(`[data-testid=cat-${cat.id}]`);
  await expect(rows).toHaveCount(1);
  // Feltet vises som kolonne og i redigeringen
  await rows.first().locator('.catalog-name-cell').click();
  await page.selectOption(`[data-testid=catalog-field-${cat.fields[0].id}]`, 'IP44');
  await expect(rows.first()).toContainText('IP44');
  expect(await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.name === 'Stikkontakt sort').categoryId)).toBe(cat.id);
});

test('ny vare: tom vare i den valgte kategori og vare fra prisbogen', async ({ page, errors: _ }) => {
  await seed(page);
  await page.click('[data-testid=cat-k-afb]');
  await page.click('[data-testid=catalog-new]');
  await expect(page.getByTestId('new-item-dialog')).toBeVisible();
  await page.fill('[data-testid=new-item-name]', 'Korrespondanceafbryder');
  await page.click('[data-testid=new-item-create]');
  const it = await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.name === 'Korrespondanceafbryder'));
  expect(it.kind).toBe('materiel');
  expect(it.categoryId).toBe('k-afb');
  await expect(page.getByTestId('catalog-editor')).toContainText('Korrespondanceafbryder');
  // Fra prisbogen: EL-nr. og navn følger med
  await page.evaluate(() => (window as any).__strl.usePrices.getState().setQuote('1234567', 'lm', 12, 'Samleklemme 5 x 2,5'));
  await page.click('[data-testid=catalog-new]');
  await page.click('[data-testid=new-item-pris]');
  await page.fill('[data-testid=new-item-search]', 'samleklemme');
  await page.click('[data-testid=new-from-price-1234567]');
  const fromPrice = await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.name === 'Samleklemme 5 x 2,5'));
  expect(fromPrice.elNumber.replace(/\s/g, '')).toBe('1234567');
  await expect(page.getByTestId('catalog-editor')).toContainText('Samleklemme 5 x 2,5');
});

test('sammenlign: projektets materialeliste hos hver forhandler og billigste fra hver', async ({ page, errors: _ }) => {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const P = strl.usePrices.getState();
    P.setQuote('1111111', 'lm', 10);
    P.setQuote('1111111', 'solar', 12);
    P.setQuote('2222222', 'lm', 30);
    P.setQuote('2222222', 'solar', 20);
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.materials = {
      overrides: {},
      extra: [
        { id: 'x1', elNumber: '1111111', name: 'Dåse', quantity: 10, unit: 'stk' },
        { id: 'x2', elNumber: '2222222', name: 'Afdækning', quantity: 2, unit: 'stk' },
      ],
    };
    strl.loadProjectIntoEditor(proj, null, 'sammenlign.strl');
  });
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=katalog]');
  await page.click('[data-testid=items-tab-sammenlign]');
  await expect(page.getByTestId('compare-page')).toBeVisible();
  // LM: 10·10 + 2·30 = 160; Solar: 10·12 + 2·20 = 160; billigste fra hver: 100 + 40 = 140
  await expect(page.getByTestId('compare-row-lm')).toContainText('160,00');
  await expect(page.getByTestId('compare-row-solar')).toContainText('160,00');
  await expect(page.getByTestId('compare-mix')).toContainText('140,00');
  await expect(page.getByTestId('compare-saving')).toContainText('20,00');
  // Dahl har ingen priser: alt mangler
  await expect(page.getByTestId('compare-row-dahl')).toContainText('0,00');
  // En skjult forhandler er ikke med
  await page.click('[data-testid=chip-dahl]');
  await expect(page.getByTestId('compare-row-dahl')).toHaveCount(0);
});
