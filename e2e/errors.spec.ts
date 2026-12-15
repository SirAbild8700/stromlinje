/** Fejlskærm og sletning (v0.35.1). */
import { expect, state, test, toScreen, viewArea } from './fixtures';

/** Tavle, afbryder (styrer lampen og har en Shelly) og lampe på ét ark. */
async function smallHouse(page: import('@playwright/test').Page) {
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const s = proj.sheets[0];
    proj.groups = [{ id: 'g1', number: '1', name: 'Lys', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1' }];
    const d = (id: string, symbolId: string, x: number, y: number, extra = {}) => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1', ...extra });
    s.devices.push(
      d('t', 'tavle', 300, 2000),
      d('a', 'afb-1', 3000, 100, { controls: ['l'], smart: [{ id: 'm1', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['l'] }], inputs: [{ switchDeviceId: 'a', mode: 'afbryder' }] }] }),
      d('l', 'lampe', 3000, 2000),
      d('k', 'stik-2j', 1500, 100),
    );
    const c = (id: string, from: string, to: string, pts: { x: number; y: number }[]) => ({
      id,
      fromDeviceId: from,
      toDeviceId: to,
      points: pts,
      groupId: 'g1',
      label: '',
      spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, hasEarth: true, conductor: 'Cu', kind: 'stærkstrøm' },
      routing: 'skjult i væg',
      installMethod: 'C',
      fastening: { method: 'kabelclips' },
    });
    s.cables.push(c('c1', 't', 'a', [{ x: 300, y: 2000 }, { x: 3000, y: 100 }]), c('c2', 'a', 'l', [{ x: 3000, y: 100 }, { x: 3000, y: 2000 }]));
    strl.loadProjectIntoEditor(proj, null, 'slet.strl');
  });
  await viewArea(page, 0, -500, 4000, 2500);
}

test('fejlskærm: en fejl på tegningen giver en besked, og "Fortryd sidste ændring" retter den', async ({ page, errors }) => {
  // Et kabel uden data (som ingen del af programmet laver) får tegningen til at fejle.
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const sid = strl.useEditor.getState().activeSheetId;
    strl.useProject.getState().mutate((d: any) => void d.sheets.find((x: any) => x.id === sid).cables.push({ id: 'ødelagt', points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }] }));
  });
  const panel = page.getByTestId('error-panel').first();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Der skete en fejl');
  await expect(panel).toContainText('Fejllog.txt');
  // Menulinjen virker stadig
  await expect(page.locator('[data-area=tegning]')).toBeVisible();
  await page.getByTestId('error-undo').first().click();
  await expect(page.getByTestId('error-panel')).toHaveCount(0);
  await expect(page.locator('[data-testid=canvas]')).toBeVisible();
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].cables.length)).toBe(0);
  // Fejlen er skrevet i loggen (i browseren: localStorage) med siden og værktøjet
  const log: string[] = await page.evaluate(() => JSON.parse(localStorage.getItem('stromlinje.fejllog') ?? '[]'));
  expect(log.length).toBeGreaterThan(0);
  expect(log.join('\n')).toContain('Side: tegning');
  // Fejlene i konsollen var forventede
  errors.length = 0;
});

test('sletning rydder op: "styrer", Shelly og et halvt tegnet kabel', async ({ page, errors: _ }) => {
  await smallHouse(page);
  // Slet lampen: afbryderen styrer den ikke længere, og Shellyens last forsvinder
  await page.evaluate(() => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'device', id: 'l' }]));
  await page.mouse.move(10, 10);
  await page.keyboard.press('Delete');
  const a = await state(page, (s) => s.useProject.getState().project.sheets[0].devices.find((d: any) => d.id === 'a'));
  expect(a.controls).toEqual([]);
  expect(a.smart[0].channels[0].loadDeviceIds).toEqual([]);
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].cables.find((c: any) => c.id === 'c2').toDeviceId ?? null)).toBeNull();

  // Begynd et kabel fra stikket, og slet stikket midt i: kablet gøres ikke færdigt med en ende i det slettede
  await page.evaluate(() => {
    const ed = (window as any).__strl.useEditor.getState();
    ed.setTool('cable');
    ed.setSelection([{ kind: 'device', id: 'k' }]);
  });
  const k = await toScreen(page, 1500, 100);
  await page.mouse.click(k.x, k.y);
  const mid = await toScreen(page, 1500, 1500);
  await page.mouse.move(mid.x, mid.y);
  await page.keyboard.press('Delete');
  await page.mouse.click(mid.x, mid.y);
  await page.mouse.dblclick(mid.x + 40, mid.y);
  const ends = await state(page, (s) => s.useProject.getState().project.sheets[0].cables.flatMap((c: any) => [c.fromDeviceId, c.toDeviceId]));
  expect(ends).not.toContain('k');
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].devices.map((d: any) => d.id))).toEqual(['t', 'a']);
  await expect(page.getByTestId('error-panel')).toHaveCount(0);
});

test('sletning på et ark med tag (v0.35.2): tegningen fejler ikke', async ({ page, errors: _ }) => {
  // Hus 8 × 5 m med saddeltag, lampe på facaden og spot i udhænget
  await page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    const s = proj.sheets[0];
    const W = (id: string, a: [number, number], b: [number, number]) => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thicknessMm: 300, kind: 'ydervæg' });
    s.walls.push(W('n', [150, 150], [7850, 150]), W('e', [7850, 150], [7850, 4850]), W('s', [7850, 4850], [150, 4850]), W('w', [150, 4850], [150, 150]));
    s.roof = { kind: 'saddeltag', truss: 'gitterspær', ridge: 'auto', pitchDeg: 25, eaveOverhangMm: 500, gableOverhangMm: 300, trussSpacingMm: 900, topChordMm: 120, bottomChordMm: 120, chordWidthMm: 45, ceilingBuildUpMm: 45, soffit: 'vandret', covering: 'tegl' };
    proj.groups = [{ id: 'g1', number: '1', name: 'Ude', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1' }];
    const d = (id: string, symbolId: string, x: number, y: number, extra = {}) => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1', ...extra });
    s.devices.push(d('t', 'tavle', 500, 2500), d('lu', 'lampe-ude', 3000, -50, { rotationDeg: 180 }), d('su', 'spot', 5000, -300), d('k', 'stik-2j', 2000, 400));
    strl.loadProjectIntoEditor(proj, null, 'tag.strl');
  });
  await viewArea(page, -1000, -1500, 9000, 6000);
  const roofLines = page.locator('[data-layer=roof] line');
  await expect(roofLines.first()).toBeAttached();
  for (const id of ['lu', 'su', 'k']) {
    await page.evaluate((x) => (window as any).__strl.useEditor.getState().setSelection([{ kind: 'device', id: x }]), id);
    await page.mouse.move(10, 10);
    await page.keyboard.press('Delete');
    await expect(page.getByTestId('error-panel')).toHaveCount(0);
    await expect(roofLines.first()).toBeAttached();
  }
  expect(await state(page, (s) => s.useProject.getState().project.sheets[0].devices.map((x: any) => x.id))).toEqual(['t']);
  // Fortryd og gentag går også
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  await expect(page.getByTestId('error-panel')).toHaveCount(0);
});
