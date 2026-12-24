/** Lyst og mørkt tema (v0.39): valget huskes, tegningen følger med eller holdes hvid, og papir er altid hvidt. */
import type { Page } from '@playwright/test';
import { expect, state, test } from './fixtures';

const pick = async (page: Page, label: string) => {
  await page.click('[data-menu=Vis]');
  await page.getByRole('menuitemcheckbox', { name: label, exact: true }).or(page.getByRole('menuitem', { name: label, exact: true })).click();
};
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
/** Hvor lys en farve er (0–255). */
const brightness = (page: Page, selector: string, prop: 'fill' | 'backgroundColor') =>
  page.evaluate(
    ([sel, p]) => {
      const c = getComputedStyle(document.querySelector(sel)!)[p as 'fill'];
      const [r, g, b] = c.match(/[\d.]+/g)!.map(Number);
      return Math.round((r + g + b) / 3);
    },
    [selector, prop] as const,
  );
const PAPER = '[data-testid=canvas] > rect';

test('mørkt tema vælges under Vis, huskes, og tegningen kan holdes hvid', async ({ page, errors: _ }) => {
  expect(await theme(page)).toBe('light');
  expect(await brightness(page, PAPER, 'fill')).toBe(255);

  await test.step('Tema: mørkt', async () => {
    await pick(page, 'Tema: mørkt');
    expect(await theme(page)).toBe('dark');
    expect(await brightness(page, '.menubar', 'backgroundColor')).toBeLessThan(60);
    expect(await brightness(page, PAPER, 'fill')).toBeLessThan(60);
  });

  await test.step('Huskes, når programmet åbnes igen', async () => {
    await page.reload();
    await page.waitForSelector('[data-testid=canvas]');
    expect(await theme(page)).toBe('dark');
    expect(await state(page, (s) => s.useEditor.getState().dark)).toBe(true);
  });

  await test.step('Hold tegningen hvid', async () => {
    await pick(page, 'Hold tegningen hvid i mørkt tema');
    expect(await brightness(page, PAPER, 'fill')).toBe(255);
    expect(await brightness(page, '.menubar', 'backgroundColor')).toBeLessThan(60);
  });

  await test.step('Tilbage til lyst', async () => {
    await pick(page, 'Tema: lyst');
    expect(await theme(page)).toBe('light');
    expect(await brightness(page, '.menubar', 'backgroundColor')).toBeGreaterThan(240);
  });
});

test('"som Windows" følger Windows, også mens programmet er åbent', async ({ page, errors: _ }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await pick(page, 'Tema: som Windows');
  expect(await theme(page)).toBe('light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => theme(page)).toBe('dark');
  // Valgt lyst: Windows' skift betyder ikke noget
  await pick(page, 'Tema: lyst');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(100);
  expect(await theme(page)).toBe('light');
});

test('udskrift er hvid med sort tekst i det mørke tema', async ({ page, errors: _ }) => {
  await pick(page, 'Tema: mørkt');
  await page.evaluate(() => {
    (window as any).__strl.useProject.getState().mutate((p: any) => {
      p.groups.push({ id: 'g1', number: '1', name: 'Lys', color: '#1d2a5f', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { present: false, ratingMa: 30, type: 'A' }, phase: 'L1' });
      p.sheets[0].devices.push({ id: 'd1', symbolId: 'stik-1j', x: 1000, y: 1000, rotationDeg: 0, mirrored: false, groupId: 'g1', label: 'S1', props: {} });
    });
  });

  await test.step('En mørk gruppefarve gøres lys på den mørke tegning', async () => {
    const drawn = await page.locator('[data-tag=d1]').evaluate((e) => getComputedStyle(e).fill);
    expect(drawn).toMatch(/oklch\(0\.7/);
  });

  await test.step('Visningen i udskriftsvinduet er papir med gruppens egen farve', async () => {
    await page.keyboard.press('Control+p');
    const svg = page.locator('.print-preview svg.print-svg');
    await expect(svg).toBeVisible();
    expect(await brightness(page, '.print-preview', 'backgroundColor')).toBe(255);
    expect(await svg.locator('[data-tag=d1]').evaluate((e) => getComputedStyle(e).fill)).toBe('rgb(29, 42, 95)');
    expect(await svg.evaluate((e) => getComputedStyle(e).getPropertyValue('--d-ink').trim())).toBe('#1b1d21');
    await page.keyboard.press('Escape');
  });

  await test.step('Papiret under selve udskriften', async () => {
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    expect(await brightness(page, 'body', 'backgroundColor')).toBe(255);
    const root = await page.evaluate(() => {
      const c = getComputedStyle(document.getElementById('print-root')!);
      return [c.getPropertyValue('--panel').trim(), c.getPropertyValue('--text').trim(), getComputedStyle(document.documentElement).colorScheme];
    });
    expect(root).toEqual(['#ffffff', '#1b1d21', 'light']);
  });
});

test('3D: mørk baggrund på skærmen, men "Gem billede" er lyst – og temaet findes med Ctrl+K', async ({ page, errors: _ }) => {
  await page.keyboard.press('Control+k');
  await page.keyboard.type('mørkt tema');
  await page.keyboard.press('Enter');
  await expect.poll(() => theme(page)).toBe('dark');
  await page.evaluate(() => {
    (window as any).__strl.useProject.getState().mutate((p: any) => p.sheets[0].walls.push({ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 100, kind: 'indervæg' }));
    (window as any).__strl.useEditor.getState().set({ viewMode: '3d' });
  });
  await page.waitForFunction(() => (window as any).__strl3d);
  await page.waitForTimeout(300);
  /** Lysstyrken i øverste venstre hjørne: på skærmen og i billedet, der gemmes. */
  const corners = await page.evaluate(async () => {
    const scene = (window as any).__strl3d;
    const corner = async (url: string) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, 1, 1).data[1];
    };
    const saved = await corner(scene.snapshot());
    return { saved, screen: await corner(scene.renderer.domElement.toDataURL()) };
  });
  expect(corners.saved).toBeGreaterThan(200);
  expect(corners.screen).toBeLessThan(80);
});
