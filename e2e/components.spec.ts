import { closeDialogs, expect, oldProjectFile, state, test } from './fixtures';

/** Afbryder (gr. 1) og stikkontakt (gr. 3) som to symboler på samme sted + en lampe. */
async function twoSymbols(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const s = proj.sheets[0];
    proj.groups = [
      { id: 'g1', number: '1', name: 'Lys', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } },
      { id: 'g3', number: '3', name: 'Stik', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } },
    ];
    s.walls.push({ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 100, kind: 'indervæg' });
    s.devices.push(
      { id: 'k', symbolId: 'stik-2j', x: 2000, y: 100, rotationDeg: 0, mirrored: false, label: 'S12', props: {}, groupId: 'g3' },
      { id: 'a', symbolId: 'afb-1', x: 2000, y: 100, rotationDeg: 0, mirrored: false, label: '', props: { mountingHeightMm: 1050 }, groupId: 'g1', controls: ['l'] },
      { id: 'l', symbolId: 'lampe', x: 2000, y: 1500, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' },
    );
    strl.loadProjectIntoEditor(proj, null, 'komponenter.strl');
  });
}

const symbols = (page: import('@playwright/test').Page) =>
  state(page, (s) =>
    s.useProject
      .getState()
      .project.sheets[0].devices.filter((d: any) => d.symbolId !== 'lampe')
      .map((d: any) => `${d.symbolId}:${(d.assembly?.parts ?? []).filter((p: any) => p.fn).map((p: any) => `${p.fn}/${p.groupId ?? '-'}`).join(',')}`),
  );

test('"Saml til ét symbol", gruppe pr. indsats og "Gør til eget symbol"', async ({ page, errors: _ }) => {
  await twoSymbols(page);
  await page.evaluate(() =>
    (window as any).__strl.useEditor.getState().set({
      selection: [
        { kind: 'device', id: 'k' },
        { kind: 'device', id: 'a' },
      ],
      propsTab: 'komponenter',
      rightTab: 'egenskaber',
    }),
  );
  await page.click('[data-testid=asm-combine]');
  await expect.poll(() => symbols(page)).toEqual(['afb-1:socket/g3']);

  // Indsatsens gruppe kan vælges; den står på stikgruppen
  const group = page.locator('[data-testid^=asm-group-]');
  await expect(group).toHaveValue('g3');
  await group.selectOption('g1');
  await expect.poll(() => symbols(page)).toEqual(['afb-1:socket/g1']);
  await group.selectOption('g3');

  // Mærket på tegningen viser begge grupper
  await expect(page.locator('[data-testid=canvas]')).toContainText('1+3');

  // Ud igen: samme symboltype og gruppe som før
  await page.click('[data-testid^=asm-split-]');
  await expect
    .poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].devices.map((d: any) => `${d.symbolId}:${d.groupId}`).sort()))
    .toEqual(['afb-1:g1', 'lampe:g1', 'stik-2j:g3']);

  // Fortryd giver det samlede symbol igen
  await page.mouse.move(600, 600);
  await page.keyboard.press('Control+z');
  await expect.poll(() => symbols(page)).toEqual(['afb-1:socket/g3']);
});

test('+ Indsats med funktion lægger en afbryder i en stikkontakt', async ({ page, errors: _ }) => {
  await twoSymbols(page);
  await page.evaluate(() =>
    (window as any).__strl.useEditor.getState().set({ selection: [{ kind: 'device', id: 'k' }], propsTab: 'komponenter', rightTab: 'egenskaber' }),
  );
  // Uden dele endnu: brug standardsættet først
  await page.click('[data-testid=asm-use-kit]');
  await page.locator('[data-testid=asm-add-fn]').selectOption('switch1');
  await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].devices.find((d: any) => d.id === 'k').assembly.parts.filter((p: any) => p.fn).map((p: any) => p.fn))).toEqual(['switch1']);
});

test('et gammelt projekt med fælles ramme åbnes som ét symbol med oversigt', async ({ page, errors: _ }) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Fil', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Åbn/ }).click();
  await (await chooser).setFiles({ name: 'Gammelt hus.strl', mimeType: 'application/json', buffer: Buffer.from(oldProjectFile()) });
  await expect(page.locator('.modal')).toContainText('fælles ramme er nu ét symbol');
  await expect(page.locator('.modal')).toContainText('(S12)');
  await closeDialogs(page);
  await expect.poll(() => symbols(page)).toEqual(['afb-1:socket/g3']);
  expect(await state(page, (s) => [s.useProject.getState().dirty, s.useProject.getState().project.formatVersion])).toEqual([true, 2]);
  // Afbryderen styrer stadig lampen
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].devices.find((d: any) => d.id === 'a').controls)).toEqual(['l']);
});
