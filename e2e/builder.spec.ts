import { expect, state, test, toScreen, viewArea } from './fixtures';

/** Et rum med én væg og en gruppe. */
async function wallProject(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const s = proj.sheets[0];
    proj.groups = [{ id: 'g3', number: '3', name: 'Stik', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } }];
    s.walls.push({ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 100, kind: 'indervæg' });
    strl.loadProjectIntoEditor(proj, null, 'bygger.strl');
    localStorage.removeItem('stromlinje.bygger.v1');
  });
  await viewArea(page, -500, -1500, 4500, 1500);
}

const built = (page: import('@playwright/test').Page) =>
  state(page, (s) =>
    s.useProject.getState().project.sheets[0].devices.map((d: any) => ({
      symbolId: d.symbolId,
      parts: d.assembly.parts.map((p: any) => `${p.role}:${p.name}${p.fn ? `/${p.fn}` : ''}${p.qty > 1 ? ` ×${p.qty}` : ''}`),
      y: d.y,
    })),
  );

test('byg 2½ modul afbryder + stikkontakt på væggen, og sæt det samme ind igen', async ({ page, errors: _ }) => {
  await wallProject(page);
  await page.click('[data-tool=builder]');
  const at = await toScreen(page, 1500, 120);
  await page.mouse.move(at.x, at.y);
  await page.mouse.click(at.x, at.y);
  const dlg = page.locator('[data-testid=builder-dialog]');
  await expect(dlg).toBeVisible();

  // Start: én stikkontakt. Fjern den, og byg afbryder 1 modul over stikkontakt 1½ modul
  await page.click('[data-testid=bld-del-0-0]');
  await expect(page.locator('[data-testid=bld-ok]')).toBeDisabled();
  await page.click('[data-testid=bld-add-afb-1]');
  await page.click('[data-testid=bld-add-stik-jord]');
  await expect(page.locator('[data-testid=bld-fag-0]')).toContainText('2½ modul');
  await page.click('[data-testid=bld-mount-forfra]');
  await page.click('[data-testid=bld-technic]');
  await expect(page.locator('[data-testid=bld-parts]')).toContainText('Forfradåse 2½ modul');
  await expect(page.locator('[data-testid=bld-parts]')).toContainText('Teknikramme 2½ modul');
  await expect(page.locator('[data-testid=bld-units]')).toContainText('stik (egne klemmer)');
  await expect(page.locator('[data-testid=asm-front]')).toBeVisible();

  // EL-nr. på rammen huskes i Mine varer
  const frameRow = page.locator('[data-testid=bld-part-3]');
  await expect(frameRow).toContainText('Ramme 2½ modul');
  await frameRow.locator('input').fill('1234567890');
  await frameRow.locator('input').press('Enter');
  await expect(frameRow).toContainText('1234567890');
  await expect(frameRow).toContainText('fra Mine varer');

  // Enter sætter ind (også når en knap har fokus)
  await page.locator('[data-testid=bld-add-stik-jord]').focus();
  await page.keyboard.press('Enter');
  await expect(dlg).toBeHidden();
  await expect.poll(() => built(page)).toEqual([
    {
      symbolId: 'afb-1',
      parts: [
        'indsats:Afbryder 1-polet 1 modul',
        'indsats:Stikkontakt 2-polet + DK jord 1½ modul hvid/socket',
        'tangent:Tangent 1 modul',
        'ramme:Ramme 2½ modul',
        'underlag:Forfradåse 2½ modul',
        'teknik:Teknikramme 2½ modul',
      ],
      y: expect.any(Number),
    },
  ]);
  // Sat på væggen (på væggens side, hvor der blev klikket)
  const y = (await built(page))[0].y;
  expect(y).toBeGreaterThan(50);
  expect(y).toBeLessThan(400);
  await expect(page.locator('[data-testid=builder-last]')).toContainText('Afbryder 1 + Stik m/jord 1½');

  // Næste klik: dialogen starter med den samme kombination – Enter sætter den ind
  const at2 = await toScreen(page, 3000, 120);
  await page.mouse.click(at2.x, at2.y);
  await expect(dlg).toBeVisible();
  await expect(page.locator('[data-testid=bld-item-0-1]')).toContainText('Stikkontakt m/jord');
  await expect(page.locator('[data-testid=bld-recent-0]')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await built(page)).length).toBe(2);

  // Shift+klik: uden dialog
  const at3 = await toScreen(page, 600, 120);
  await page.keyboard.down('Shift');
  await page.mouse.click(at3.x, at3.y);
  await page.keyboard.up('Shift');
  await expect(dlg).toBeHidden();
  await expect.poll(async () => (await built(page)).length).toBe(3);

  // Materialelisten: rammen har EL-nr. fra Mine varer; teknikrammen er med
  await page.evaluate(() => (window as any).__strl.useEditor.getState().set({ section: 'materialer' }));
  await expect.poll(() => page.locator('input[value="Teknikramme 2½ modul"]').count()).toBeGreaterThan(0);
  await expect.poll(() => page.locator('input[value="1234567890"]').count()).toBeGreaterThan(0);
});

test('to fag under hinanden og Esc lukker uden at sætte ind', async ({ page, errors: _ }) => {
  await wallProject(page);
  await page.keyboard.press('b');
  const at = await toScreen(page, 2000, 120);
  await page.mouse.click(at.x, at.y);
  const dlg = page.locator('[data-testid=builder-dialog]');
  await page.click('[data-testid=bld-add-fag]');
  await page.click('[data-testid=bld-add-afb-1]');
  await page.click('[data-testid=bld-arrange-lodret]');
  await expect(page.locator('[data-testid=bld-parts]')).toContainText('Blindafdækning 0,5 modul');
  await expect(page.locator('[data-testid=bld-parts]')).toContainText('Indmuringsdåse 2-fag');
  // Afbryderen flyttes op i fag 1 under stikkontakten
  await page.locator('[data-testid=bld-item-1-0] button[title=Op]').click();
  await expect(page.locator('[data-testid=bld-fag-0]')).toContainText('Afbryder 1-polet');
  await expect(page.locator('[data-testid=bld-fag-1]')).toContainText('tomt');
  await page.click('[data-testid=bld-fag-del-1]');
  await expect(page.locator('[data-testid=bld-parts]')).toContainText('Ramme 2½ modul');
  // Enter i et tekstfelt sætter ikke ind; efter et klik på montagevalget gør det
  await page.locator('[data-testid^=bld-el-]').first().press('Enter');
  await expect(dlg).toBeVisible();
  await page.click('[data-testid=bld-mount-hulmur]');
  await page.keyboard.press('Enter');
  await expect(dlg).toBeHidden();
  await expect.poll(async () => (await built(page)).map((d: any) => d.parts.find((p: string) => p.startsWith('underlag')))).toEqual(['underlag:Hulmursdåse 2½ modul']);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await built(page)).length).toBe(0);
  await page.mouse.click(at.x, at.y);
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  expect((await built(page)).length).toBe(0);
  // Tegnegenveje virker igen
  await page.keyboard.press('v');
  await expect.poll(() => state(page, (s) => s.useEditor.getState().tool)).toBe('select');
});
