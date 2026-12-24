import { expect, state, test } from './fixtures';

/** Tavle med fælles RCD for tre grupper og en kombiafbryder til varmepumpen (3-faset stikledning). */
function loadBoardProject(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.settings.supply.phases = 3;
    proj.settings.supply.mainFuseA = 25;
    proj.rcdUnits = [{ id: 'rcd1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
    const g = (id: string, number: string, name: string, phase: string, prot: any, rcdUnitId?: string) => ({
      id,
      number,
      name,
      color: '#1d5fd1',
      protection: prot,
      rcd: { present: !rcdUnitId, ratingMa: 30, type: 'A' },
      phase,
      rcdUnitId,
    });
    proj.groups = [
      g('g1', '1', 'Køkken stik', 'L1', { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, 'rcd1'),
      g('g2', '2', 'Bad', 'L2', { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, 'rcd1'),
      g('g3', '3', 'Lys', 'L3', { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, 'rcd1'),
      g('g4', '4', 'Varmepumpe', 'L1', { type: 'RCBO', curve: 'C', ratingA: 16, poles: 1 }),
    ];
    proj.sheets[0].devices = [{ id: 't', symbolId: 'tavle', x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {} }];
    strl.loadProjectIntoEditor(proj, null, 'tavle.strl');
  });
}

test('SPD, elmåler og omskifter: i tavlen med forslag til ledere og regeltjek', async ({ page, errors: _ }) => {
  await loadBoardProject(page);
  await page.click('[data-area=tavle]');
  await page.click('[data-section=tavle]');
  const card = page.getByTestId('parts-card');
  await card.scrollIntoViewIfNeeded();
  await page.click('[data-testid=part-add-spd]');
  await page.click('[data-testid=part-add-maaler]');
  await page.click('[data-testid=part-add-omskifter]');
  const parts = await state(page, (s) => s.useProject.getState().project.boardParts.map((p: any) => ({ id: p.id, kind: p.kind, name: p.name })));
  expect(parts.map((p: any) => p.name)).toEqual(['SPD1', 'M1', 'Q1']);
  // Måleren måler gruppe 4
  await page.click(`[data-testid=part-row-${parts[1].id}]`);
  await page.check('[data-testid=part-group-4]');
  await expect(page.getByTestId('part-terminals')).toContainText('S0+');
  expect(await state(page, (s) => s.useProject.getState().project.boardParts[1].groupIds)).toEqual(['g4']);

  // Tavledesign: komponenterne placeres, og forslaget forbinder dem
  await page.click('[data-section=tavledesign]');
  if (await page.getByTestId('board-create').count()) await page.click('[data-testid=board-create]');
  await expect(page.getByTestId('board-designer')).toBeVisible();
  await page.click('[data-testid=board-suggest]');
  const wired = await state(page, (s) => {
    const b = s.useProject.getState().project.boards[0];
    const ids = new Set(b.items.filter((i: any) => i.partId).map((i: any) => i.id));
    return b.wires.filter((w: any) => [w.from, w.to].some((t: any) => ids.has(t.itemId))).length;
  });
  expect(wired).toBeGreaterThan(15);

  // Regeltjek: alt i orden
  await page.click('[data-area=kontrol]');
  await page.click('[data-section=regler]');
  await page.click('[data-area-rules="Tavle og klemmer"]');
  for (const id of ['board-terminals', 'board-spd', 'board-meter', 'board-changeover']) await expect(page.locator(`[data-rule=${id}]`)).toHaveClass(/rule-ok/);

  // Vend måleren forkert → fejl med "Vis i tavlen"
  await page.evaluate((pid) => {
    (window as any).__strl.useProject.getState().mutate((d: any) => {
      const b = d.boards[0];
      const it = b.items.find((i: any) => i.partId === pid);
      for (const w of b.wires) for (const t of [w.from, w.to]) if (t.itemId === it.id) t.side = t.side === 'top' ? 'bottom' : 'top';
    });
  }, parts[1].id);
  const meter = page.locator('[data-rule=board-meter]');
  await expect(meter).toHaveClass(/rule-fejl/);
  // Reglen er flyttet op til fejlene og foldet ud
  await expect(page.getByTestId('rules-problems').locator('[data-rule=board-meter]')).toBeVisible();
  await expect(meter).toContainText('vender forkert');
  await meter.getByTestId('show-in-board').first().click();
  await expect(page.getByTestId('board-designer')).toBeVisible();
  await expect(page.locator('.bd-right')).toContainText('Elmåler (bimåler)');
  await expect(page.getByTestId('item-terminals')).toBeVisible();
});

test('klemmeplan fra databladet på en vare bruges af omskifteren i tavlen', async ({ page, errors: _ }) => {
  await loadBoardProject(page);
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=katalog]');
  await page.click('[data-testid=cat-k-omskifter]');
  await page.click('[data-testid=catalog-new]');
  await page.fill('[data-testid=new-item-name]', 'Omskifter 1-0-2 2P 40A');
  await page.click('[data-testid=new-item-create]');
  await expect(page.getByTestId('catalog-board')).toBeVisible();
  await page.click('[data-testid=terminals-from-typical]');
  await expect(page.locator('[data-testid^=term-def-]')).toHaveCount(6);
  // Ret numrene som på komponenten
  const labels = ['1', '3', '5', '7', '2', '4'];
  for (let i = 0; i < labels.length; i++) await page.locator(`[data-testid=term-def-${i}] input`).first().fill(labels[i]);
  const item = await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.name === 'Omskifter 1-0-2 2P 40A'));
  expect(item.categoryId).toBe('k-omskifter');
  expect(item.board.terminals.map((d: any) => d.label)).toEqual(labels);

  // Omskifteren i projektet bruger varen
  await page.click('[data-area=tavle]');
  await page.click('[data-section=tavle]');
  await page.click('[data-testid=part-add-omskifter]');
  // En ny komponent er foldet ud med det samme
  await page.selectOption('[data-testid=part-catalog]', item.id);
  await expect(page.getByTestId('part-terminals')).toContainText('7');
  await page.click('[data-section=tavledesign]');
  if (await page.getByTestId('board-create').count()) await page.click('[data-testid=board-create]');
  const terms = await state(page, (s) => {
    const p = s.useProject.getState().project;
    return p.boards[0].items.find((i: any) => i.partId === p.boardParts[0].id)?.terminals?.map((d: any) => d.label);
  });
  expect(terms).toEqual(labels);
  // Materialelisten bruger varens navn
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=materialer]');
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('input')].some((i) => i.value === 'Omskifter 1-0-2 2P 40A'))).toBe(true);
});

test('færdige varer: SPD fra "Ny vare" og omskifter direkte fra tavlekomponenten', async ({ page, errors: _ }) => {
  await loadBoardProject(page);
  await page.click('[data-area=indkoeb]');
  await page.click('[data-section=katalog]');
  await page.click('[data-testid=catalog-new]');
  await page.click('[data-testid=new-item-faerdig]');
  await expect(page.getByTestId('ready-schneider-iprd40r-3pn')).toContainText('iPRD 40r');
  await page.click('[data-testid=ready-add-schneider-iprd40r-3pn]');
  await expect(page.getByTestId('catalog-editor')).toContainText('iPRD 40r');
  await expect(page.locator('[data-testid^=term-def-]')).toHaveCount(8);
  const spd = await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.readyId === 'schneider-iprd40r-3pn'));
  expect(spd.elNumber).toBe('3368162001');
  // Anden gang findes den allerede
  await page.click('[data-testid=catalog-new]');
  await page.click('[data-testid=new-item-faerdig]');
  await expect(page.getByTestId('ready-open-schneider-iprd40r-3pn')).toBeVisible();
  await page.keyboard.press('Escape');

  // Tavlekomponenterne
  await page.click('[data-area=tavle]');
  await page.click('[data-section=tavle]');
  await page.click('[data-testid=part-add-spd]');
  await page.selectOption('[data-testid=part-catalog]', spd.id);
  await page.click('[data-testid=part-add-omskifter]');
  const sel = page.locator('[data-testid=part-catalog]').last();
  await sel.selectOption('ready:abb-ot63f4c');
  const ot = await state(page, (s) => s.useCatalog.getState().catalog.items.find((x: any) => x.readyId === 'abb-ot63f4c'));
  expect(ot.board.width).toBe(8);
  const part = await state(page, (s) => s.useProject.getState().project.boardParts.find((p: any) => p.kind === 'omskifter'));
  expect(part.catalogId).toBe(ot.id);
  expect(part.poles).toBe(4);
  expect(part.ratingA).toBe(63);
  // Tavledesign: komponenterne har varernes bredde og klemmeplan
  await page.click('[data-section=tavledesign]');
  if (await page.getByTestId('board-create').count()) await page.click('[data-testid=board-create]');
  const items = await state(page, (s) => {
    const p = s.useProject.getState().project;
    return p.boards[0].items.filter((i: any) => i.partId).map((i: any) => ({ w: i.width, n: i.terminals?.length }));
  });
  expect(items).toEqual(expect.arrayContaining([{ w: 4, n: 8 }, { w: 8, n: 16 }]));
});
