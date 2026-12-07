import { expect, state, test } from './fixtures';

test('starter og kan gå til alle hovedfaner og underfaner', async ({ page, errors: _ }) => {
  await expect(page.locator('[data-area]')).toHaveText(['Tegning', 'Tavle', 'Kontrol', 'Indkøb'].map((t) => new RegExp(t)));
  const pages: [string, string][] = [
    ['tavle', 'tavle'],
    ['tavle', 'tavledesign'],
    ['tavle', 'stroemveje'],
    ['kontrol', 'regler'],
    ['indkoeb', 'materialer'],
    ['indkoeb', 'katalog'],
  ];
  for (const [area, section] of pages) {
    await page.click(`[data-area=${area}]`);
    const sub = page.locator(`[data-section=${section}]`);
    if (await sub.count()) await sub.click();
    await expect.poll(() => state(page, (s) => s.useEditor.getState().section)).toBe(section);
  }
  await page.click('[data-area=tegning]');
  await expect(page.locator('[data-testid=canvas]')).toBeVisible();
});

test('Fil → Tabelværdier og Mine data, og tilbage til tegningen', async ({ page, errors: _ }) => {
  for (const [menu, section] of [
    ['Tabelværdier', 'tabeller'],
    ['Mine data', 'data'],
  ]) {
    await page.getByRole('button', { name: 'Fil', exact: true }).click();
    await page.getByRole('menuitem', { name: new RegExp(menu) }).click();
    await expect.poll(() => state(page, (s) => s.useEditor.getState().section)).toBe(section);
  }
  await page.getByText('Tilbage til tegningen').click();
  await expect(page.locator('[data-testid=canvas]')).toBeVisible();
});

test('hjælp (F1), Hvad er nyt og højre panel (F4)', async ({ page, errors: _ }) => {
  await page.mouse.move(600, 500);
  await page.keyboard.press('F1');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Hjælp', exact: true }).click();
  await page.getByRole('menuitem', { name: /Hvad er nyt/ }).click();
  await expect(page.locator('[data-testid=whatsnew-dialog]')).toBeVisible();
  await expect(page.locator('[data-testid=whatsnew-dialog] details[open]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=whatsnew-dialog]')).toHaveCount(0);

  await page.keyboard.press('F4');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().rightHidden)).toBe(true);
  await page.keyboard.press('F4');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().rightHidden)).toBe(false);
});

test('besked om ny udgave efter en opdatering', async ({ page, errors: _ }) => {
  await page.evaluate(() => localStorage.setItem('stromlinje.whatsnew.v1', '0.1.0'));
  await page.reload();
  await expect(page.locator('[data-testid=whatsnew-notice]')).toContainText('se hvad der er nyt');
  await page.click('[data-testid=whatsnew-notice] .whatsnew-open');
  await expect(page.locator('[data-testid=whatsnew-dialog]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('[data-testid=canvas]')).toBeVisible();
  await expect(page.locator('[data-testid=whatsnew-notice]')).toHaveCount(0);
});
