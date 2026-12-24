/** v0.36: vinduer og menuer ejer tastaturet, tekst til/fra, Gem/Fortryd på alle sider, materialelisten og gruppeskemaet. */
import type { Page } from '@playwright/test';
import { expect, state, test, viewArea } from './fixtures';

/** Rum med navn, tavle, lampe "Spisebord" og stik på gruppe 1. */
async function load(page: Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const s = proj.sheets[0];
    proj.name = 'Testhus';
    proj.groups = [{ id: 'g1', number: '7', name: 'Lys', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1' }];
    const d = (id: string, symbolId: string, x: number, y: number, extra = {}) => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1', ...extra });
    s.rooms.push({ id: 'r1', name: 'Stuen', type: 'almindeligt', points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }] });
    s.texts.push({ id: 'tx', x: 500, y: 2600, text: 'Min note', sizeMm: 200, rotationDeg: 0 });
    s.devices.push(d('t', 'tavle', 300, 2000), d('l', 'lampe', 3000, 1000, { label: 'Spisebord' }), d('k', 'stik-2j', 1500, 100));
    strl.loadProjectIntoEditor(proj, null, 'testhus.strl');
  });
  await viewArea(page, 0, -500, 4000, 3500);
}

const select = (page: Page, id: string) => page.evaluate((id) => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'device', id }]), id);
const devices = (page: Page) => state<string[]>(page, (s) => s.useProject.getState().project.sheets[0].devices.map((d: any) => d.id));
const goTo = (page: Page, section: string) => page.evaluate((section) => (window as any).__strl.useEditor.getState().set({ section }), section);

test('Delete når ikke tegningen bag et vindue, og Esc lukker vinduet', async ({ page, errors: _ }) => {
  await load(page);
  await select(page, 'l');
  await page.evaluate(() => (window as any).__strl.useEditor.getState().set({ wiringDeviceId: 'l' }));
  await expect(page.getByTestId('wiring-dialog')).toBeVisible();
  await page.keyboard.press('Delete');
  expect(await devices(page)).toContain('l');
  // Rettelser i vinduet kan fortrydes, mens det er åbent
  const name = () => state<string>(page, (s) => s.useProject.getState().project.groups[0].name);
  await page.evaluate(() => (window as any).__strl.useProject.getState().mutate((d: any) => void (d.groups[0].name = 'Ny')));
  await page.keyboard.press('Control+z');
  expect(await name()).toBe('Lys');
  await expect(page.getByTestId('wiring-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('wiring-dialog')).toHaveCount(0);
  // Esc lukkede kun vinduet – lampen er stadig valgt, og nu virker Delete igen
  await page.keyboard.press('Delete');
  expect(await devices(page)).not.toContain('l');
  // Udskriv, hjælp og Hvad er nyt lukkes også med Esc
  for (const open of ['showPrint', 'showHelp', 'showWhatsNew']) {
    await page.evaluate((k) => (window as any).__strl.useEditor.getState().set({ [k]: true }), open);
    await expect(page.locator('.modal')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal')).toHaveCount(0);
  }
});

test('menuerne kan bruges med piletaster og Enter', async ({ page, errors: _ }) => {
  await load(page);
  await select(page, 'l');
  const vis = page.locator('[data-menu=Vis]');
  await page.locator('[data-menu=Fil]').focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.menu-items button').first()).toBeFocused();
  // Højre: Rediger, Vis. Piletasterne må ikke flytte lampen på tegningen
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(vis).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.menu-items button').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await state(page, (s) => s.useEditor.getState().viewMode)).toBe('split');
  await expect(page.locator('.menu-items')).toHaveCount(0);
  const l = await state(page, (s) => s.useProject.getState().project.sheets[0].devices.find((d: any) => d.id === 'l'));
  expect([l.x, l.y]).toEqual([3000, 1000]);
  // Esc lukker menuen og beholder markeringen
  await vis.click();
  await expect(page.locator('.menu-items')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu-items')).toHaveCount(0);
  expect(await state(page, (s) => s.useEditor.getState().selection.length)).toBe(1);
  // Åbnet med musen: tasterne hører til tegningen igen bagefter
  await page.keyboard.press('Delete');
  expect(await devices(page)).not.toContain('l');
});

test('tekst på tegningen: Shift+T skjuler alt og viser det samme igen', async ({ page, errors: _ }) => {
  await load(page);
  const canvas = page.getByTestId('canvas');
  const shown = canvas.locator('text');
  await expect(shown.filter({ hasText: 'Spisebord' })).toHaveCount(1);
  await expect(shown.filter({ hasText: 'Stuen' })).toHaveCount(1);
  // Kun rumnavnene fra: symbolernes navne bliver
  await page.getByTestId('text-menu-button').click();
  await page.getByTestId('text-rooms').uncheck();
  await expect(shown.filter({ hasText: 'Stuen' })).toHaveCount(0);
  await expect(shown.filter({ hasText: '7 · Spisebord' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('text-menu')).toHaveCount(0);

  await page.keyboard.press('Shift+T');
  await expect(shown.filter({ hasText: 'Spisebord' })).toHaveCount(0);
  await expect(shown.filter({ hasText: 'Min note' })).toHaveCount(0);
  await expect(page.getByTestId('text-toggle')).toHaveAttribute('aria-pressed', 'false');
  // Navnet kan stadig ses med musen over symbolet
  await expect(canvas.locator('[data-hidden-tag=l] title')).toHaveText('7 · Spisebord');
  // Valget huskes efter genstart
  await page.reload();
  await page.waitForSelector('[data-testid=canvas]');
  await load(page);
  await expect(shown.filter({ hasText: 'Spisebord' })).toHaveCount(0);
  await page.keyboard.press('Shift+T');
  await expect(shown.filter({ hasText: '7 · Spisebord' })).toHaveCount(1);
  await expect(shown.filter({ hasText: 'Min note' })).toHaveCount(1);
  await expect(shown.filter({ hasText: 'Stuen' })).toHaveCount(0);

  // Tekst-værktøjet viser egne tekster igen, så det nye kan ses
  await page.keyboard.press('Shift+T');
  await page.keyboard.press('t');
  await expect(shown.filter({ hasText: 'Min note' })).toHaveCount(1);
  await page.keyboard.press('Escape');

  // Udskriften viser altid navnene
  await page.keyboard.press('Shift+T');
  await page.keyboard.press('Control+p');
  await expect(page.locator('.modal')).toBeVisible();
  await expect(page.locator('.modal text').filter({ hasText: 'Spisebord' }).first()).toBeAttached();
});

test('Gem virker, mens man skriver i et felt, og navnet viser gemt/ikke gemt', async ({ page, errors: _ }) => {
  await load(page);
  await goTo(page, 'materialer');
  const field = page.locator('.materials-table input').nth(1);
  await field.fill('Lampe over bordet');
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  await (await download).cancel();
  await expect(page.getByTestId('doc-state')).toHaveText(/^gemt \d\d\.\d\d$/);
  await expect(page.getByTestId('page-message')).toContainText('Gemt: Testhus');
  // Teksten kom med: feltet var gemt, før projektet blev gemt
  const names: string[] = await page.locator('.materials-table input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(names).toContain('Lampe over bordet');
  // Man kan skrive videre i feltet bagefter
  await goTo(page, 'tavle');
  const ze = page.locator('.page .field', { hasText: 'Ze' }).locator('input');
  await ze.fill('0,35');
  const second = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  await (await second).cancel();
  expect(await state(page, (s) => s.useProject.getState().project.settings.supply.zeOhm)).toBe(0.35);
  await expect(ze).toBeFocused();
});

test('Fortryd og Gentag i menulinjen virker på alle sider og siger, hvad der blev ændret', async ({ page, errors: _ }) => {
  await load(page);
  await expect(page.getByTestId('btn-undo')).toBeDisabled();
  await select(page, 'k');
  await page.keyboard.press('Delete');
  await expect(page.getByTestId('doc-state')).toHaveText('ikke gemt');
  await goTo(page, 'tavle');
  await page.getByTestId('btn-undo').click();
  await expect(page.getByTestId('page-message')).toContainText('Fortrudt: symboler');
  expect(await devices(page)).toContain('k');
  await page.keyboard.press('Control+y');
  await expect(page.getByTestId('page-message')).toContainText('Gentaget: symboler');
  expect(await devices(page)).not.toContain('k');
  await page.keyboard.press('Control+z');
  expect(await devices(page)).toContain('k');
  // På siden med priser hører data til på computeren
  await goTo(page, 'priser');
  await expect(page.getByTestId('btn-redo')).toBeDisabled();
});

test('Ctrl+Z fortryder ét trin i tavledesignet og kabelvalget', async ({ page, errors: _ }) => {
  await load(page);
  for (const section of ['tavledesign', 'kabelvalg']) {
    await goTo(page, section);
    await page.evaluate(() => {
      const p = (window as any).__strl.useProject.getState();
      p.mutate((d: any) => void (d.groups[0].name = 'A'));
      p.mutate((d: any) => void (d.groups[0].name = 'B'));
    });
    await page.keyboard.press('Control+z');
    expect(await state(page, (s) => s.useProject.getState().project.groups[0].name)).toBe('A');
    await page.keyboard.press('Control+z');
  }
});

test('Ctrl+P udskriver den side, man står på', async ({ page, errors: _ }) => {
  await load(page);
  await page.evaluate(() => {
    (window as any).print = () => ((window as any).__printed = document.getElementById('print-root')!.innerText);
  });
  const printed = () => page.evaluate(() => (window as any).__printed as string);
  const pages: [string, string][] = [
    ['tavle', 'Gruppe'],
    ['materialer', 'Materialeliste'],
    ['regler', 'Regeltjek'],
    ['fortegnelse', 'Gruppefortegnelse'],
    ['maaleskema', 'Måleskema'],
    ['dokumentation', 'vejledning til huset'],
    ['tilbud', 'Budget'],
  ];
  for (const [section, title] of pages) {
    await page.evaluate(() => ((window as any).__printed = ''));
    await goTo(page, section);
    await expect(page.locator('.page').first()).toBeVisible();
    await page.keyboard.press('Control+p');
    await expect.poll(printed, { message: section }).toContain(title);
    // Tegningens udskrift åbnes ikke oveni
    await expect(page.locator('.modal')).toHaveCount(0);
  }
  // En side uden udskrift siger det
  await goTo(page, 'data');
  await page.keyboard.press('Control+p');
  await expect(page.getByTestId('page-message')).toContainText('ingen udskrift');
  // På tegningen åbnes tegningens udskrift
  await goTo(page, 'tegning');
  await page.keyboard.press('Control+p');
  await expect(page.locator('.modal')).toBeVisible();
});

test('gruppeskemaet har grupperne øverst, og materialelisten fylder bredden uden at skære noget af', async ({ page, errors: _ }) => {
  await load(page);
  await goTo(page, 'tavle');
  await expect(page.locator('.page .card').first()).toHaveAttribute('data-testid', 'groups-card');
  await expect(page.locator('.warn-banner')).toContainText('ikke tjekket af dig endnu');
  await goTo(page, 'materialer');
  for (const width of [1920, 1536, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    const r = await page.locator('.materials-table').first().evaluate((t) => ({
      over: t.parentElement!.scrollWidth - t.parentElement!.clientWidth,
      cut: [...t.querySelectorAll('td:not(.c-basis)')].filter((c) => c.scrollWidth > c.clientWidth + 1).length,
      name: t.querySelector('th.c-name')!.getBoundingClientRect().width,
    }));
    expect(r.over, `${width}`).toBeLessThanOrEqual(0);
    expect(r.cut, `${width}`).toBe(0);
    expect(r.name, `${width}`).toBeGreaterThan(220);
  }
  // Stjernen ligger i ⋯-menuen
  await page.locator('[data-testid^=mat-menu-]').first().selectOption('save');
  await expect(page.getByTestId('page-message')).toContainText('gemt i kataloget');
});
