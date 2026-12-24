import type { Page } from '@playwright/test';
import { expect, state, test, toScreen, viewArea } from './fixtures';

/** Et rum på 4 × 4 m med en lampe midt i og en stikkontakt til højre – uden tavle og kabler, så regeltjekket finder noget. */
async function loadRoom(page: Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const pts = (a: number[][]) => a.map(([x, y]) => ({ x, y }));
    const dev = (id: string, symbolId: string, x: number, y: number) => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' });
    proj.groups = [
      { id: 'g1', number: '1', name: 'Stue', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1' },
    ];
    proj.sheets[0].rooms = [{ id: 'r1', name: 'Stue', type: 'almindeligt', points: pts([[0, 0], [4000, 0], [4000, 4000], [0, 4000]]) }];
    proj.sheets[0].devices = [dev('l1', 'lampe', 2000, 2000), dev('s1', 'stik-1j', 3700, 2000)];
    strl.loadProjectIntoEditor(proj, null, 'rum.strl');
  });
  await viewArea(page, -500, -500, 4500, 4500);
}

const label = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('[data-room-name=r1] rect')!.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
  });

test('fejl og advarsler vises på tegningen med liste og mærker, men ikke på udskriften', async ({ page, errors: _ }) => {
  await loadRoom(page);
  const list = page.getByTestId('problem-list');
  await expect(list).toContainText('Fejl Stue (16,0 m²): 1 stikkontakt, kræver 4.');
  await expect(page.locator('[data-mark="r1"]')).toBeVisible();

  // Klik i listen markerer rummet; klik på et mærke markerer symbolet og fremhæver problemet
  await list.getByRole('button', { name: /Stue \(16,0/ }).click();
  expect(await state(page, (s) => s.useEditor.getState().selection)).toEqual([{ kind: 'room', id: 'r1' }]);

  // Foldet sammen: kun antallet; huskes
  await page.click('[data-testid=problem-fold]');
  await expect(list).toHaveCount(0);
  await expect(page.getByTestId('problem-pill')).toContainText('fejl');
  await page.locator('[data-mark="r1"]').click();
  await expect(list).toBeVisible();
  await expect(list.locator('button.on')).not.toHaveCount(0);

  // Udskriften har rumnavnet, men ingen mærker
  await page.keyboard.press('Control+p');
  await expect(page.locator('.print-preview [data-room-name=r1]')).toHaveCount(1);
  await expect(page.locator('.print-preview [data-mark]')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Slået fra i statuslinjen: hverken mærker eller liste
  await page.click('[data-testid=problems-toggle]');
  await expect(page.locator('[data-mark]')).toHaveCount(0);
  await expect(list).toHaveCount(0);
  await page.reload();
  await page.waitForSelector('[data-testid=canvas]');
  expect(await state(page, (s) => s.useEditor.getState().problems.on)).toBe(false);
});

test('regeltjekket har fejlene øverst og resten foldet sammen pr. område', async ({ page, errors: _ }) => {
  await loadRoom(page);
  await page.click('[data-area=kontrol]');
  await page.click('[data-section=regler]');
  const top = page.getByTestId('rules-problems');
  await expect(top.locator('[data-rule]').first()).toHaveClass(/rule-fejl/);
  await expect(top.locator('.rule-ok')).toHaveCount(0);
  const rest = page.getByTestId('rules-ok');
  await expect(rest.locator('[data-rule]')).toHaveCount(0);
  await expect(rest).toContainText('i orden');
  await rest.locator('[data-area-rules]').first().click();
  await expect(rest.locator('[data-rule]').first()).toBeVisible();
  await expect(rest.locator('.rule-fejl, .rule-advarsel')).toHaveCount(0);
});

test('rumnavnet går uden om lampen og kan trækkes hen, hvor man vil', async ({ page, errors: _ }) => {
  await loadRoom(page);
  const lamp = await toScreen(page, 2000, 2000);
  const at = await label(page);
  expect(Math.abs(at.y - lamp.y) > at.h / 2 || Math.abs(at.x - lamp.x) > at.w / 2).toBe(true);

  // Træk navnet til nederste venstre hjørne: ét fortryd-trin
  const goal = await toScreen(page, 1000, 3400);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - 20, at.y + 20);
  await page.mouse.move(goal.x, goal.y, { steps: 4 });
  await page.mouse.up();
  const now = await label(page);
  expect(Math.abs(now.x - goal.x)).toBeLessThan(3);
  expect(Math.abs(now.y - goal.y)).toBeLessThan(3);
  expect(await state(page, (s) => !!s.useProject.getState().project.sheets[0].rooms[0].labelOffset)).toBe(true);
  // Rummet selv er ikke flyttet
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].rooms[0].points[0])).toEqual({ x: 0, y: 0 });

  // Egenskaber: tilbage til automatisk plads, og Fortryd
  await page.click('[data-testid=room-name-auto]');
  expect(Math.abs((await label(page)).x - at.x)).toBeLessThan(1);
  await page.click('[data-testid=btn-undo]');
  expect(Math.abs((await label(page)).x - goal.x)).toBeLessThan(3);
  await page.click('[data-testid=btn-undo]');
  expect(Math.abs((await label(page)).x - at.x)).toBeLessThan(1);
  // Et klik på navnet vælger rummet uden at flytte noget
  await page.keyboard.press('Escape');
  await page.mouse.click(at.x, at.y);
  expect(await state(page, (s) => s.useEditor.getState().selection)).toEqual([{ kind: 'room', id: 'r1' }]);
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].rooms[0].labelOffset ?? null)).toBeNull();
});

test('størrelsen vælges under Vis og huskes; knapper og tekst er store nok', async ({ page, errors: _ }) => {
  await loadRoom(page);
  await page.getByText('Vis', { exact: true }).first().click();
  await page.getByText('Størrelse: kompakt').click();
  await expect(page.locator('html')).toHaveAttribute('data-size', 'kompakt');
  await page.reload();
  await page.waitForSelector('[data-testid=canvas]');
  await expect(page.locator('html')).toHaveAttribute('data-size', 'kompakt');
  await page.getByText('Vis', { exact: true }).first().click();
  await page.getByText('Størrelse: normal').click();

  // Måleskemaet laves af grupperne (v0.38: uden grupper er siden tom)
  await page.click('[data-area=tavle]');
  await page.locator('[data-testid=groups-empty] button').click();
  await page.click('[data-area=kontrol]');
  await page.click('[data-section=maaleskema]');
  await page.click('[data-testid=verify-create]');
  for (const a of ['ja', 'nej', 'ia']) {
    const box = (await page.locator(`[data-testid$="-${a}"][data-testid^=ans-]`).first().boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(32);
    expect(box.width).toBeGreaterThanOrEqual(46);
  }
  // Ingen synlig tekst under 12 punkter og ingen knap under 24
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('.app *')) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.closest('svg')) continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (own && parseFloat(getComputedStyle(e).fontSize) < 12) out.push('tekst: ' + e.textContent!.slice(0, 30));
      if (e.tagName === 'BUTTON' && !e.matches('.link, .help-tip') && Math.min(r.width, r.height) < 23.9) out.push('knap: ' + e.className + ' ' + e.textContent!.slice(0, 30));
    }
    return out;
  });
  expect(small).toEqual([]);
});
