import { closeDialogs, expect, state, test, toScreen, viewArea } from './fixtures';

/** Et rum 4 × 3 m med fire indervægge. */
async function room(page: import('@playwright/test').Page) {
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
    strl.loadProjectIntoEditor(proj, null, 'vaerktoejer.strl');
  });
  await viewArea(page, -500, -500, 4500, 3500);
}

const sheet = (page: import('@playwright/test').Page) =>
  state(page, (s) => {
    const sh = s.useProject.getState().project.sheets[0];
    return {
      openings: sh.openings.map((o: any) => o.kind),
      furniture: (sh.furniture ?? []).map((f: any) => f.kind),
      texts: sh.texts.map((t: any) => t.text),
      dimensions: sh.dimensions.length,
    };
  });

async function clickAt(page: import('@playwright/test').Page, x: number, y: number) {
  const p = await toScreen(page, x, y);
  await page.mouse.click(p.x, p.y);
}

test('dør, vindue, inventar, tekst og mål', async ({ page, errors: _ }) => {
  await room(page);

  await page.click('[data-tool=door]');
  await clickAt(page, 2000, 0);
  await page.click('[data-tool=window]');
  await clickAt(page, 2000, 3000);
  await expect.poll(async () => (await sheet(page)).openings).toEqual(['dør', 'vindue']);

  await page.click('[data-tool=furniture]');
  await clickAt(page, 60, 600);
  await clickAt(page, 60, 2400);
  await expect.poll(async () => (await sheet(page)).furniture).toEqual(['underskab']);

  await page.click('[data-tool=text]');
  await clickAt(page, 2000, 1500);
  await page.locator('.modal textarea, .modal input').first().fill('Stue');
  await closeDialogs(page);
  await expect.poll(async () => (await sheet(page)).texts).toEqual(['Stue']);

  await page.click('[data-tool=dimension]');
  await clickAt(page, 1000, 1000);
  await clickAt(page, 3000, 1000);
  await clickAt(page, 2000, 1300);
  await expect.poll(async () => (await sheet(page)).dimensions).toBe(1);

  // Fortryd fjerner målet igen
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await sheet(page)).dimensions).toBe(0);
});

test('Hus → Indvendige mål: første rum og ret det ved klik', async ({ page, errors: _ }) => {
  await page.click('[data-tool=house]');
  await page.click('[data-testid=house-mode-plan]');
  await viewArea(page, -1000, -1000, 6000, 5000);
  await clickAt(page, 0, 0);
  await page.fill('[data-testid=plan-name]', 'Stue');
  await page.fill('[data-testid=plan-w]', '4,1');
  await page.fill('[data-testid=plan-d]', '3');
  await page.click('[data-testid=plan-ok]');
  const r = await state(page, (s) => {
    const sh = s.useProject.getState().project.sheets[0];
    return { rooms: sh.plan.rooms.map((x: any) => `${x.name} ${x.widthMm}×${x.depthMm}`), walls: sh.walls.length > 0, named: sh.rooms.map((x: any) => x.name) };
  });
  expect(r).toEqual({ rooms: ['Stue 4100×3000'], walls: true, named: ['Stue'] });

  // Klik i rummet åbner det til rettelse
  await clickAt(page, 2000, 1500);
  await expect(page.locator('[data-testid=plan-name]')).toHaveValue('Stue');
  await page.fill('[data-testid=plan-d]', '3,2');
  await page.click('[data-testid=plan-ok]');
  await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].plan.rooms[0].depthMm)).toBe(3200);
});
