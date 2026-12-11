import { expect, state, test, toScreen, viewArea } from './fixtures';

const mode = (page: import('@playwright/test').Page) =>
  state(page, (s) => {
    const e = s.useEditor.getState();
    return `${e.tool}/${e.houseMode}`;
  });

test('værktøjet Hus: fem måder, genvejstaster og den sidst brugte måde', async ({ page, errors: _ }) => {
  await expect(page.locator('.toolbar .tool-btn')).toHaveText(['Vælg', 'Panorér', 'Hus', 'Dør', 'Vindue', 'Symbol', 'Stik/afbryder', 'Inventar', 'Kabel', 'Tekst', 'Mål']);
  await page.click('[data-tool=house]');
  await expect(page.locator('[data-testid=house-bar]')).toBeVisible();
  for (const [m, tool] of [
    ['plan', 'plan'],
    ['fri', 'room'],
    ['vaegge', 'wall'],
    ['underlag', 'calibrate'],
    ['rum', 'room'],
  ]) {
    await page.click(`[data-testid=house-mode-${m}]`);
    await expect.poll(() => mode(page)).toBe(`${tool}/${m}`);
    await expect(page.locator('.house-help')).not.toBeEmpty();
  }
  // Over en plantegning uden plantegning: knap til at indlæse
  await page.click('[data-testid=house-mode-underlag]');
  await expect(page.locator('[data-testid=house-import-underlay]')).toBeVisible();

  await page.click('[data-tool=select]');
  await expect(page.locator('[data-testid=house-bar]')).toHaveCount(0);
  await page.click('[data-tool=house]');
  await expect.poll(() => mode(page)).toBe('calibrate/underlag');

  await page.mouse.move(600, 500);
  for (const [key, want] of [
    ['w', 'wall/vaegge'],
    ['p', 'plan/plan'],
    ['l', 'calibrate/underlag'],
    ['u', 'room/rum'],
  ]) {
    await page.keyboard.press(key);
    await expect.poll(() => mode(page)).toBe(want);
    await expect(page.locator('[data-tool=house]')).toHaveAttribute('aria-pressed', 'true');
  }
  // 2D/3D-knapperne kan altid ses
  await page.keyboard.press('w');
  await expect(page.locator('[data-view="3d"]')).toBeVisible();
});

test('rum i fri hånd lægger væggene udenom de indvendige mål', async ({ page, errors: _ }) => {
  await page.click('[data-tool=house]');
  await page.click('[data-testid=house-mode-fri]');
  await viewArea(page, -1000, -1000, 5000, 4000);
  for (const [x, y] of [
    [0, 0],
    [3600, 0],
    [3600, 2400],
    [0, 2400],
  ]) {
    const p = await toScreen(page, x, y);
    await page.mouse.click(p.x, p.y);
  }
  await page.keyboard.press('Enter');
  await page.locator('.modal input').fill('Værelse');
  await page.keyboard.press('Enter');
  const r = await state(page, (s) => {
    const sh = s.useProject.getState().project.sheets[0];
    return { walls: sh.walls.length, rooms: sh.rooms.map((x: any) => x.name) };
  });
  expect(r).toEqual({ walls: 4, rooms: ['Værelse'] });
});

test('dobbeltklik i et rum med Vælg giver navn; mellem vægge opretter det rummet', async ({ page, errors: _ }) => {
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
    strl.loadProjectIntoEditor(proj, null, 'rum.strl');
  });
  await viewArea(page, -500, -500, 4500, 3500);
  await page.click('[data-tool=select]');
  const c = await toScreen(page, 2000, 1500);
  await page.mouse.dblclick(c.x, c.y);
  await expect(page.locator('.modal h3')).toHaveText('Nyt rum');
  await page.locator('.modal input').fill('Bad');
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].rooms.map((r: any) => `${r.name}/${r.type}`))).toEqual(['Bad/baderum']);

  await page.mouse.dblclick(c.x, c.y);
  await expect(page.locator('.modal input')).toHaveValue('Bad');
  await page.locator('.modal input').fill('Køkken');
  await page.keyboard.press('Enter');
  await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].rooms.map((r: any) => `${r.name}/${r.type}`))).toEqual(['Køkken/køkken']);
  // Egenskaber viser rummet, så typen kan vælges
  await expect(page.locator('.right-panel')).toContainText('Rumtype');
});
