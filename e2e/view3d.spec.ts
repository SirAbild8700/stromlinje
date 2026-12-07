import { expect, test } from './fixtures';

test('3D-visningen viser væggene og et symbol', async ({ page, errors: _ }) => {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const w = (id: string, a: object, b: object) => ({ id, a, b, thicknessMm: 100, kind: 'indervæg' });
    proj.sheets[0].walls = [
      w('w1', { x: 0, y: 0 }, { x: 4000, y: 0 }),
      w('w2', { x: 4000, y: 0 }, { x: 4000, y: 3000 }),
      w('w3', { x: 4000, y: 3000 }, { x: 0, y: 3000 }),
      w('w4', { x: 0, y: 3000 }, { x: 0, y: 0 }),
    ];
    proj.sheets[0].devices.push({ id: 's1', symbolId: 'stik-1j', x: 2000, y: 100, rotationDeg: 0, mirrored: false, label: '', props: {} });
    strl.loadProjectIntoEditor(proj, null, '3d.strl');
  });
  await page.click('[data-view=split]');
  await expect(page.locator('.view3d canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!(window as any).__strl3d)).toBe(true);
  await page.click('[data-view="3d"]');
  await expect(page.locator('[data-testid=canvas]')).toHaveCount(0);
  await page.click('[data-view="2d"]');
  await expect(page.locator('[data-testid=canvas]')).toBeVisible();
});
