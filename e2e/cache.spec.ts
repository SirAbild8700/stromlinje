import { expect, state, test } from './fixtures';

test('regeltjek og materialeliste genbruger det, tallene ved fanerne allerede har regnet', async ({ page, errors: _ }) => {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.groups = [{ id: 'g1', number: '1', name: 'Stik', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } }];
    const s = proj.sheets[0];
    s.devices.push(
      { id: 't', symbolId: 'tavle', x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {} },
      { id: 's', symbolId: 'stik-1j', x: 3000, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' },
    );
    strl.loadProjectIntoEditor(proj, null, 'cache.strl');
  });
  // Tallene ved fanerne regnes lidt efter ændringen
  await expect.poll(() => state(page, (s) => s.cacheStats.misses), { timeout: 5000 }).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  const before = await state(page, (s) => s.cacheStats.misses);
  await page.click('[data-area=kontrol]');
  await expect(page.locator('.page-wrap')).toContainText('Regeltjek');
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=materialer]');
  await expect(page.locator('.page-wrap')).toContainText('Materialeliste');
  expect(await state(page, (s) => s.cacheStats.misses)).toBe(before);
});
