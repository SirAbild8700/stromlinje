/** Dæmp og skjul det markerede (v0.40): knapper, genveje, linjen over tegningen, 3D og udskrift. */
import type { Page } from '@playwright/test';
import { expect, state, test, toScreen, viewArea } from './fixtures';

/** Et rum med vægge, to lamper, en afbryder og to kabler. */
async function loadRoom(page: Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const wall = (id: string, a: number[], b: number[]) => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thicknessMm: 100, kind: 'indervæg' });
    const dev = (id: string, symbolId: string, x: number, y: number, label = '') => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label, props: {} });
    const cab = (id: string, from: string, to: string, pts: number[][]) => ({
      id,
      points: pts.map(([x, y]) => ({ x, y })),
      fromDeviceId: from,
      toDeviceId: to,
      spec: { type: 'PVIK', kind: 'installation', conductor: 'Cu', cores: 3, sizeMm2: 1.5, earth: true },
      routing: 'skjult i væg',
      installMethod: 'A2',
      fastening: { method: 'ingen' },
      label: '',
    });
    Object.assign(proj.sheets[0], {
      walls: [wall('w1', [0, 0], [4000, 0]), wall('w2', [4000, 0], [4000, 4000]), wall('w3', [4000, 4000], [0, 4000]), wall('w4', [0, 4000], [0, 0])],
      openings: [{ id: 'd1', wallId: 'w3', kind: 'dør', offsetMm: 2000, widthMm: 900, hingeRight: false, swingRight: true }],
      rooms: [{ id: 'r1', name: 'Stue', type: 'almindeligt', points: [[50, 50], [3950, 50], [3950, 3950], [50, 3950]].map(([x, y]) => ({ x, y })) }],
      devices: [dev('l1', 'lampe', 1000, 2000, 'Loft'), dev('l2', 'lampe', 3000, 2000), dev('a1', 'afb-1', 2000, 150)],
      cables: [cab('c1', 'a1', 'l1', [[2000, 150], [1000, 2000]]), cab('c2', 'l1', 'l2', [[1000, 2000], [3000, 2000]])],
    });
    strl.loadProjectIntoEditor(proj, null, 'rum.strl');
  });
  await viewArea(page, -500, -500, 4500, 4500);
}

const click = async (page: Page, x: number, y: number, shift = false) => {
  const p = await toScreen(page, x, y);
  await page.mouse.move(p.x, p.y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.click(p.x, p.y);
  if (shift) await page.keyboard.up('Shift');
};
const selected = (page: Page) => state(page, (s) => s.useEditor.getState().selection.map((r: any) => r.id).sort().join(' '));
/** Hvor tydeligt noget på tegningen vises (0 = slet ikke). */
const strength = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(`[data-testid=canvas] ${sel}`);
    if (!el) return 0;
    let o = 1;
    for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return Math.round(o * 100) / 100;
  }, selector);

test('det markerede dæmpes og skjules, og alt kan vises igen', async ({ page, errors: _ }) => {
  await loadRoom(page);
  const banner = page.getByTestId('fade-banner');
  const project = () => state(page, (s) => JSON.stringify(s.useProject.getState().project.sheets.map((x: any) => ({ ...x, view: 0 }))));
  const before = await project();

  await test.step('Dæmp med knappen i Egenskaber', async () => {
    await expect(banner).toHaveCount(0);
    await click(page, 1000, 2000);
    await page.click('[data-testid=fade-dim]');
    expect(await strength(page, '[data-tag=l1]')).toBe(0.3);
    await expect(banner).toContainText('Dæmpet: 1 symbol');
    // Markeringen er sluppet, så virkningen kan ses
    expect(await selected(page)).toBe('');
  });

  await test.step('Det dæmpede kan markeres og vises normalt igen', async () => {
    await click(page, 1000, 2000);
    expect(await selected(page)).toBe('l1');
    await expect(page.getByTestId('fade-dim')).toHaveText('Vis normalt');
    await page.keyboard.press('Shift+D');
    expect(await strength(page, '[data-tag=l1]')).toBe(1);
    await expect(banner).toHaveCount(0);
  });

  await test.step('Skjul med genvejen: kan hverken klikkes på, tages med "Vælg alt" eller slettes ved et uheld', async () => {
    await click(page, 1000, 2000);
    await click(page, 2000, 2000, true);
    expect(await selected(page)).toBe('c2 l1');
    await page.keyboard.press('Shift+S');
    expect(await strength(page, '[data-tag=l1]')).toBe(0);
    await expect(banner).toContainText('Skjult: 1 symbol, 1 kabel');
    // Klikket går igennem lampen til kablet nedenunder, der stadig ses
    await click(page, 1000, 2000);
    expect(await selected(page)).toBe('c1');
    await page.keyboard.press('Control+a');
    expect(await selected(page)).toBe('a1 c1 l2 r1 w1 w2 w3 w4');
    await page.keyboard.press('Escape');
  });

  await test.step('Vis det skjulte svagt, og derefter alt igen', async () => {
    await page.click('[data-testid=fade-hidden-to-dim]');
    expect(await strength(page, '[data-tag=l1]')).toBe(0.3);
    await expect(banner).toContainText('Dæmpet: 1 symbol, 1 kabel');
    await page.keyboard.press('Shift+V');
    expect(await strength(page, '[data-tag=l1]')).toBe(1);
    await expect(banner).toHaveCount(0);
  });

  // Kun visningen er ændret – ikke projektet
  expect(await project()).toBe(before);
});

test('en væg skjules med sin dør, og rummet dæmpes med sit navn', async ({ page, errors: _ }) => {
  await loadRoom(page);
  const doors = () => page.locator('[data-testid=canvas] path[d*=" A "]').count();
  expect(await doors()).toBe(1);
  await page.evaluate(() => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'wall', id: 'w3' }]));
  await page.keyboard.press('Shift+S');
  expect(await doors()).toBe(0);
  await page.evaluate(() => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'room', id: 'r1' }]));
  await page.keyboard.press('Shift+D');
  expect(await strength(page, '[data-room-name=r1]')).toBe(0.3);
  // Fortryd rører ikke visningen, og Vis-menuen kan vise alt igen
  await page.click('[data-menu=Vis]');
  await page.getByRole('menuitem', { name: /^Vis alt igen/ }).click();
  expect(await doors()).toBe(1);
  expect(await strength(page, '[data-room-name=r1]')).toBe(1);
});

test('det skjulte kommer frem, når man søger efter det, og når projektet åbnes igen', async ({ page, errors: _ }) => {
  await loadRoom(page);
  const hide = () =>
    page.evaluate(() => {
      const ed = (window as any).__strl.useEditor.getState();
      ed.setSelection([{ kind: 'device', id: 'l1' }, { kind: 'cable', id: 'c1' }]);
    });
  await hide();
  await page.keyboard.press('Shift+S');
  expect(await strength(page, '[data-tag=l1]')).toBe(0);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Loft');
  await page.locator('.srch-item', { hasText: 'Loft' }).filter({ hasText: 'Lampe' }).first().click();
  await expect.poll(() => selected(page)).toBe('l1');
  expect(await strength(page, '[data-tag=l1]')).toBe(1);
  // Kablet er stadig skjult
  await expect(page.getByTestId('fade-banner')).toContainText('Skjult: 1 kabel');
  await loadRoom(page);
  await expect(page.getByTestId('fade-banner')).toHaveCount(0);
});

test('udskriften har alt med, medmindre man vælger andet', async ({ page, errors: _ }) => {
  await loadRoom(page);
  await page.keyboard.press('Control+p');
  await expect(page.getByTestId('print-fade')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await click(page, 1000, 2000);
  await page.keyboard.press('Shift+S');
  await page.keyboard.press('Control+p');
  const tag = page.locator('.print-preview [data-tag=l1]');
  await expect(tag).toHaveCount(1);
  await page.getByTestId('print-fade').check();
  await expect(tag).toHaveCount(0);
  // Så står det på papiret, at noget mangler
  await expect(page.locator('.print-preview')).toContainText('Skjult: 1 symbol');
});

test('3D følger med: dæmpet, skjult og markeret', async ({ page, errors: _ }) => {
  await loadRoom(page);
  await page.click('[data-view=split]');
  await expect.poll(() => page.evaluate(() => !!(window as any).__strl3d)).toBe(true);
  /** Synlig, og den svageste gennemsigtighed i objektet. */
  const look = (key: string) =>
    page.evaluate((k) => {
      const obj = (window as any).__strl3d.cache.get(k)?.obj;
      let o = 9;
      let color = '';
      obj?.traverse((m: any) => {
        if (!m.material) return;
        for (const x of [m.material].flat()) o = Math.min(o, x.opacity);
        if (m.userData.baseColor) color = '#' + m.material.color.getHexString();
      });
      return { visible: obj?.visible ?? null, opacity: Math.round(o * 100) / 100, color };
    }, key);
  const pick = (refs: string[]) => page.evaluate((r) => (window as any).__strl.useEditor.getState().setSelection(r.map((x) => ({ kind: x.split(':')[0], id: x.split(':')[1] }))), refs);
  await expect.poll(async () => (await look('c:c1')).visible).toBe(true);
  const normal = await look('c:c1');

  await pick(['cable:c1', 'wall:w1']);
  await page.keyboard.press('Shift+D');
  await pick(['cable:c2', 'wall:w2']);
  await page.keyboard.press('Shift+S');
  await expect.poll(async () => (await look('c:c2')).visible).toBe(false);
  expect((await look('w:w2')).visible).toBe(false);
  expect((await look('c:c1')).opacity).toBe(0.3);
  expect((await look('w:w1')).opacity).toBe(0.3);
  // Et dæmpet kabel får stadig markeringens farve – og mister den igen
  await pick(['cable:c1']);
  await expect.poll(async () => (await look('c:c1')).color).toBe('#ff7a00');
  await pick([]);
  await expect.poll(async () => (await look('c:c1')).color).toBe(normal.color);
  await page.keyboard.press('Shift+V');
  await expect.poll(async () => (await look('c:c2')).visible).toBe(true);
  expect(await look('c:c1')).toEqual(normal);
  expect((await look('w:w1')).opacity).toBe(1);
});
