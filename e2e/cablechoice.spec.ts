import { expect, state, test } from './fixtures';

/** Tavle → dåse (30 m) → varmepanel 2300 W (10 m), og dåse → varmepanel 115 W (5 m). PVIK 3G1,5 på B13: for stort spændingsfald. */
function loadLongGroup(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.name = 'Lang gruppe';
    proj.settings.wastePercent = 0;
    proj.groups = [
      { id: 'g1', number: '1', name: 'Værksted', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1', cosPhi: 1 },
    ];
    const s = proj.sheets[0];
    const d = (id: string, symbolId: string, x: number, groupId?: string, props = {}) => ({ id, symbolId, x, y: 0, rotationDeg: 0, mirrored: false, label: '', props: { mountingHeightMm: 300, ...props }, groupId });
    s.devices = [d('t', 'tavle', 0), d('a', 'daase', 30000, 'g1'), d('b', 'varmepanel', 40000, 'g1', { powerW: 2300, typicalPowerW: 2300 }), d('c', 'varmepanel', 35000, 'g1', { powerW: 115, typicalPowerW: 115 })];
    const c = (id: string, from: string, to: string, x0: number, x1: number) => ({
      id,
      points: [
        { x: x0, y: 0 },
        { x: x1, y: 0 },
      ],
      fromDeviceId: from,
      toDeviceId: to,
      groupId: 'g1',
      spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, conductor: 'Cu', hasEarth: true, kind: 'stærkstrøm' },
      routing: 'skjult i væg',
      installMethod: 'A1',
      verticalAllowanceMm: 0,
      fastening: { method: 'kabelclips' },
    });
    s.cables = [c('c1', 't', 'a', 0, 30000), c('c2', 'a', 'b', 30000, 40000), c('c3', 'a', 'c', 30000, 35000)];
    strl.loadProjectIntoEditor(proj, null, 'lang.strl');
  });
}

const sizeOf = (page: import('@playwright/test').Page, id: string) =>
  state(page, (s) => s.useProject.getState().project.sheets[0].cables.map((c: any) => [c.id, c.spec.crossSectionMm2])).then((l) => Object.fromEntries(l)[id]);

test('kabelvalg: priser, forslag til spændingsfaldet, brug på tegningen og fortryd', async ({ page, errors: _ }) => {
  await loadLongGroup(page);
  await page.click('[data-area=tavle]');
  await page.click('[data-section=kabelvalg]');
  await expect(page.getByTestId('cablechoice-page')).toBeVisible();
  // Tre stykker; vejen til det fjerneste symbol (c1, c2) tæller i spændingsfaldet
  await expect(page.locator('[data-testid^=cc-piece-]')).toHaveCount(3);
  await expect(page.getByTestId('cc-piece-c1')).toContainText('10,5 A');
  await expect(page.getByTestId('cc-vdrop-after').locator('.badge-fejl')).toBeVisible();

  // Priser pr. meter tastes på siden og gemmes under Mine varer
  const prices: [string, string][] = [
    ['PVIK-3G1-5', '5'],
    ['PVIK-3G2-5', '8'],
    ['PVIK-3G4', '13'],
    ['PVIK-3G6', '20'],
  ];
  for (const [id, v] of prices) {
    const input = page.locator(`[data-testid=cc-price-${id}] input`);
    await input.fill(v);
    await input.press('Enter');
  }
  const saved = await state(page, (s) =>
    s.useCatalog
      .getState()
      .catalog.items.filter((i: any) => i.kind === 'kabel')
      .map((i: any) => [i.cable?.crossSectionMm2, i.price])
      .sort((a: any, b: any) => a[0] - b[0]),
  );
  expect(saved).toEqual([
    [1.5, 5],
    [2.5, 8],
    [4, 13],
    [6, 20],
  ]);

  // Forslaget klarer kravet og rører ikke sidegrenen
  await page.click('[data-testid=cc-limit]');
  await expect(page.getByTestId('cc-message')).toContainText('billigst');
  await expect(page.getByTestId('cc-vdrop-after').locator('.badge-ok')).toBeVisible();
  await expect(page.getByTestId('cc-status-after')).not.toContainText('Fejl');
  await expect(page.getByTestId('cc-cost')).toContainText('kr.');
  expect(await page.getByTestId('cc-size-c3').inputValue()).toBe('1.5');
  // Billigst: de 10 m til det store varmepanel (c2) frem for de 30 m fra tavlen (c1)
  const c2 = Number(await page.getByTestId('cc-size-c2').inputValue());
  expect(c2).toBe(2.5);
  expect(await page.getByTestId('cc-size-c1').inputValue()).toBe('1.5');

  // Brug på tegningen – og fortryd med knappen
  await page.click('[data-testid=cc-apply]');
  expect(await sizeOf(page, 'c2')).toBe(2.5);
  expect(await sizeOf(page, 'c3')).toBe(1.5);
  await expect(page.getByTestId('cc-apply')).toBeDisabled();
  await page.click('[data-testid=cc-undo]');
  expect(await sizeOf(page, 'c2')).toBe(1.5);

  // Prøv i hånden: hele gruppen ét trin op, brug, og fortryd med Ctrl+Z
  await page.click('[data-testid=cc-all-up]');
  await expect(page.getByTestId('cc-apply')).toContainText('(3)');
  await page.click('[data-testid=cc-apply]');
  expect(await sizeOf(page, 'c2')).toBe(2.5);
  await page.locator('h2').click();
  await page.keyboard.press('Control+z');
  await expect.poll(() => sizeOf(page, 'c2')).toBe(1.5);
});

test('kabelvalg: driftstid pr. gruppe, det der betaler sig og link fra gruppeskemaet', async ({ page, errors: _ }) => {
  await loadLongGroup(page);
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    strl.useCatalog.getState().update((c: any) => {
      for (const [s, p] of [
        [1.5, 5],
        [2.5, 8],
        [4, 13],
        [6, 20],
      ])
        c.items.push({ id: 'k' + s, kind: 'kabel', name: `PVIK ${s}`, unit: 'm', price: p, cable: { type: 'PVIK', cores: 3, crossSectionMm2: s, conductor: 'Cu', hasEarth: true, kind: 'stærkstrøm' } });
    });
  });
  // Fra gruppeskemaet
  await page.click('[data-area=tavle]');
  await page.click('[data-section=tavle]');
  await page.locator('.groups-table tr.clickable').first().click();
  await page.click('[data-testid=open-cablechoice]');
  await expect(page.getByTestId('cablechoice-page')).toBeVisible();
  expect(await state(page, (s) => s.useEditor.getState().cableChoice.groupId)).toBe('g1');

  // Driftstid som kWh pr. år gemmes på gruppen
  await page.getByTestId('cc-usage-kind').selectOption('kwh');
  const usageInput = page.getByTestId('cc-setup').locator('.cc-usage input');
  await usageInput.fill('7245');
  await usageInput.press('Enter');
  expect(await state(page, (s) => s.useProject.getState().project.groups[0].usage)).toEqual({ kind: 'kwh', value: 7245 });
  await expect(page.getByTestId('cc-summary')).toContainText('3.000 timer');

  // Det, der betaler sig: den hårdt belastede stikledning bliver større, sidegrenen med lille strøm ikke
  await page.click('[data-testid=cc-payback]');
  await expect(page.getByTestId('cc-message')).toContainText('betaler sig');
  expect(Number(await page.getByTestId('cc-size-c1').inputValue())).toBeGreaterThan(1.5);
  expect(await page.getByTestId('cc-size-c3').inputValue()).toBe('1.5');
  await expect(page.getByTestId('cc-net')).toContainText('+');

  // Udskiftning: hele prisen for det nye kabel + andre udgifter
  const nyt = await page.getByTestId('cc-cost').innerText();
  await page.getByTestId('cc-setup').locator('select').nth(2).selectOption('udskiftning');
  await expect(page.getByTestId('cc-cost')).not.toHaveText(nyt);
});
