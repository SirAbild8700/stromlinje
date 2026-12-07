import { expect, state, test } from './fixtures';

const searchFor = async (page: import('@playwright/test').Page, q: string) => {
  await page.mouse.move(600, 500);
  await page.keyboard.press('Control+k');
  await page.fill('[data-testid=search-input]', q);
};

test('Ctrl+K finder sider, værktøjer og grupper', async ({ page, errors: _ }) => {
  await searchFor(page, 'mine data');
  await expect(page.locator('.srch-item').first()).toContainText('Mine data');
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().section)).toBe('data');
  await page.getByText('Tilbage til tegningen').click();

  await searchFor(page, 'hus vægge');
  await expect(page.locator('.srch-item').first()).toContainText('Hus → Vægge');
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().tool)).toBe('wall');

  // "koekken" finder "Køkken" (gruppe med symbol)
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.groups = [{ id: 'g3', number: '3', name: 'Køkken stik', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } }];
    proj.sheets[0].devices.push({ id: 's1', symbolId: 'stik-2j', x: 2000, y: 1000, rotationDeg: 0, mirrored: false, label: 'S12', props: {}, groupId: 'g3' });
    strl.loadProjectIntoEditor(proj, null, 'soeg.strl');
  });
  await searchFor(page, 'koekken');
  await expect(page.locator('.srch-item').first()).toContainText('Køkken stik');
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().selection.map((x: any) => x.id))).toContain('s1');

  // Esc lukker
  await searchFor(page, 'xyz');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid=search-palette]')).toHaveCount(0);
});

test('forklaring ved et felt (?)', async ({ page, errors: _ }) => {
  await page.evaluate(() => (window as any).__strl.useEditor.getState().set({ rightTab: 'projekt' }));
  const tip = page.locator('.right-panel [aria-label="Forklaring: Jordingssystem"]');
  await tip.hover();
  await expect(page.locator('[data-testid=help-pop]')).not.toBeEmpty();
});
