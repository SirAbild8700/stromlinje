import { expect, state, test, toScreen, viewArea } from './fixtures';

test('tegn et rum, sæt en stikkontakt og en tavle, træk et kabel og se materialelisten', async ({ page, errors: _ }) => {
  await test.step('Hus → Vægge som rektangel', async () => {
    await page.click('[data-tool=house]');
    await page.click('[data-testid=house-mode-vaegge]');
    await page.getByRole('button', { name: 'Rektangel', exact: true }).click();
    await viewArea(page, -1000, -1000, 6000, 5000);
    const a = await toScreen(page, 0, 0);
    const b = await toScreen(page, 5000, 4000);
    await page.mouse.click(a.x, a.y);
    await page.mouse.click(b.x, b.y);
    await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].walls.length)).toBe(4);
  });

  await test.step('Hus → Rum ved klik giver rummet navn og type', async () => {
    await page.click('[data-testid=house-mode-rum]');
    const c = await toScreen(page, 2500, 2000);
    await page.mouse.click(c.x, c.y);
    await page.locator('.modal input').fill('Køkken');
    await page.keyboard.press('Enter');
    await expect
      .poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].rooms.map((r: any) => `${r.name}/${r.type}`)))
      .toEqual(['Køkken/køkken']);
  });

  await test.step('Stikkontakt fra paletten sætter sig på væggen', async () => {
    await page.fill('[aria-label="Søg symbol"]', 'stikkontakt med jord');
    await page.click('.palette-item[data-symbol="stik-1j"]');
    const p = await toScreen(page, 2500, 250);
    await page.mouse.click(p.x, p.y);
    await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].devices.map((d: any) => d.symbolId))).toEqual(['stik-1j']);
  });

  await test.step('Gruppetavle og kabel fra tavlen til stikket', async () => {
    await page.fill('[aria-label="Søg symbol"]', 'gruppetavle');
    await page.click('.palette-item[data-symbol="tavle"]');
    const t = await toScreen(page, 600, 2000);
    await page.mouse.click(t.x, t.y);
    await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].devices.length)).toBe(2);
    await page.keyboard.press('Escape');
    await page.click('[data-tool=cable]');
    const ends: { id: string; x: number; y: number; sym: string }[] = await state(page, (s) => s.useProject.getState().project.sheets[0].devices.map((d: any) => ({ id: d.id, x: d.x, y: d.y, sym: d.symbolId })));
    const board = ends.find((d) => d.sym === 'tavle')!;
    const socket = ends.find((d) => d.sym === 'stik-1j')!;
    const p1 = await toScreen(page, board.x, board.y);
    const p2 = await toScreen(page, socket.x, socket.y);
    await page.mouse.click(p1.x, p1.y);
    await page.mouse.click(p2.x, p2.y);
    await expect
      .poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].cables.map((c: any) => [c.fromDeviceId, c.toDeviceId])))
      .toEqual([[board.id, socket.id]]);
  });

  await test.step('Materialelisten har kablet og stikkontakten', async () => {
    await page.click('[data-area=indkoeb]');
    await page.click('[data-section=materialer]');
    // Betegnelserne står i felter, der kan rettes
    const names = () => page.locator('.page-wrap input').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value).join(' | '));
    await expect.poll(names).toMatch(/Stikkontakt/);
    await expect.poll(names).toMatch(/PVIK/);
    await expect(page.locator('.page-wrap')).toContainText('1 kabel');
  });

  await test.step('Regeltjekket kan åbnes', async () => {
    await page.click('[data-area=kontrol]');
    await expect(page.locator('.page-wrap')).toContainText('Regeltjek');
    await page.click('[data-area=tegning]');
    await expect(page.locator('[data-testid=canvas]')).toBeVisible();
  });
});
