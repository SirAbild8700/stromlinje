import { expect, state, test } from './fixtures';

/** Køkken og bad med tavlen udenfor; to linjer med pris i hver etape. */
function loadHouse(page: import('@playwright/test').Page, withStages: boolean) {
  return page.evaluate((withStages) => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const rect = (x: number, y: number, w: number, h: number) => [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    proj.groups = [{ id: 'g1', number: '1', name: 'Køkken', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } }];
    const s = proj.sheets[0];
    s.rooms = [
      { id: 'r-k', name: 'Køkken', type: 'almindeligt', points: rect(0, 0, 4000, 3000) },
      { id: 'r-b', name: 'Bad', type: 'almindeligt', points: rect(4000, 0, 3000, 3000) },
    ];
    s.devices = [
      { id: 't', symbolId: 'tavle', x: -1000, y: 1500, rotationDeg: 0, mirrored: false, label: '', props: {} },
      { id: 'k1', symbolId: 'stik-1j', x: 1000, y: 100, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' },
      { id: 'b1', symbolId: 'lampe', x: 5500, y: 1500, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' },
    ];
    if (withStages)
      proj.stages = [
        { id: 'e1', name: '1: Køkken', roomIds: ['r-k'] },
        { id: 'e2', name: '2: Bad', roomIds: ['r-b'] },
      ];
    proj.materials = {
      overrides: {},
      extra: [
        { id: 'x1', elNumber: '', name: 'Dåse', quantity: 4, unit: 'stk', price: 25, stageId: 'e1' },
        { id: 'x2', elNumber: '', name: 'Spot', quantity: 2, unit: 'stk', price: 50, stageId: 'e2' },
      ],
    };
    strl.loadProjectIntoEditor(proj, null, 'etaper.strl');
  }, withStages);
}

test('etaper: ny etape med de markerede rum, symbolets etape i Egenskaber og "Vis"', async ({ page, errors: _ }) => {
  await loadHouse(page, false);
  await page.evaluate(() => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'room', id: 'r-k' }]));
  await page.getByRole('tab', { name: 'Projekt' }).click();
  await page.click('[data-testid=stage-add]');
  const stages = await state(page, (s) => s.useProject.getState().project.stages);
  expect(stages).toHaveLength(1);
  expect(stages[0].roomIds).toEqual(['r-k']);
  const id = stages[0].id;
  await expect(page.getByTestId(`stage-${id}`)).toContainText('1 symbol');
  // Rumlisten er åben for den nye etape; badet lægges til
  await page.check('[data-testid=stage-room-r-b]');
  expect(await state(page, (s) => s.useProject.getState().project.stages[0].roomIds)).toEqual(['r-k', 'r-b']);
  // Symbolet i køkkenet får etapen automatisk
  await page.evaluate(() => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'device', id: 'k1' }]));
  await page.getByRole('tab', { name: 'Egenskaber' }).click();
  await expect(page.locator('.field', { hasText: 'Etape' }).locator('select option:checked')).toHaveText('Automatisk – Etape 1');
  // Vis på tegningen sætter filteret
  await page.getByRole('tab', { name: 'Projekt' }).click();
  await page.click(`[data-testid=stage-show-${id}]`);
  expect(await state(page, (s) => s.useEditor.getState().filter.stageIds)).toEqual([id]);
});

test('budget pr. etape, mine oplysninger og tilbud med avance, faste linjer og udskrift', async ({ page, errors: _ }) => {
  await loadHouse(page, true);
  await page.evaluate(() => {
    (window as any).print = () => {
      (window as any).__printed = document.getElementById('print-root')!.innerText;
    };
  });
  // Mine oplysninger under Fil → Mine data
  await page.evaluate(() => (window as any).__strl.useEditor.getState().set({ section: 'data' }));
  const form = page.getByTestId('sender-form');
  await form.locator('.field', { hasText: 'Navn eller firma' }).locator('input').fill('Jensens El');
  await form.locator('.field', { hasText: 'CVR-nr.' }).locator('input').fill('12345678');
  await form.locator('.field', { hasText: 'CVR-nr.' }).locator('input').press('Enter');
  await expect.poll(() => state(page, (s) => s.useSender.getState().sender.cvr)).toBe('12345678');
  expect(await state(page, (s) => s.useSender.getState().sender.name)).toBe('Jensens El');
  await expect(page.getByTestId('data-files')).toContainText('Jensens El, CVR 12345678');
  const no = await state(page, (s) => s.useSender.getState().sender.nextQuoteNo);

  // Budget og tilbud under Indkøb
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=tilbud]');
  await expect(page.getByTestId('budget-e1')).toContainText('100,00');
  await expect(page.getByTestId('budget-e2')).toContainText('100,00');
  await expect(page.getByTestId('budget-total')).toContainText('200,00');
  await expect(page.getByTestId('budget-total')).toContainText('250,00');

  await page.click('[data-testid=quote-create]');
  expect(await state(page, (s) => s.useProject.getState().project.quote.number)).toBe(String(no));
  expect(await state(page, (s) => s.useSender.getState().sender.nextQuoteNo)).toBe(no + 1);
  const quote = page.getByTestId('quote');
  await expect(quote.locator('.warn-banner')).toHaveCount(0);
  const avance = quote.locator('.field', { hasText: 'Avance' }).locator('input');
  await avance.fill('10');
  await avance.press('Enter');
  await expect(page.getByTestId('quote-net')).toHaveText('220,00');
  const amount = page.getByTestId('quote-lines').locator('.quote-line .num-input input').first();
  await amount.fill('1000');
  await amount.press('Enter');
  await expect(page.getByTestId('quote-net')).toHaveText('1.220,00');
  await expect(page.getByTestId('quote-gross')).toHaveText('1.525,00');
  // Kun køkkenet
  await page.uncheck('[data-testid=quote-stage-e2]');
  await expect(page.getByTestId('quote-net')).toHaveText('1.110,00');
  expect(await state(page, (s) => s.useProject.getState().project.quote.stageIds)).toEqual(['e1', 'faelles']);

  await page.click('[data-testid=quote-print]');
  await expect.poll(() => page.evaluate(() => (window as any).__printed ?? '')).toContain('Jensens El');
  const printed: string = await page.evaluate(() => (window as any).__printed);
  expect(printed).toContain('CVR 12345678');
  expect(printed).toContain('1.387,50'); // 1.110 + 25 % moms
  expect(printed).not.toContain('2: Bad');
});
