import { expect, state, test } from './fixtures';

/** Bryggers med tavle og måler, køkken og bad; tre grupper (to på en fælles RCD), en Shelly og en 24 V-forsyning. */
function loadHouse(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const strl = (window as any).__strl;
    const proj = JSON.parse(JSON.stringify(strl.useProject.getState().project));
    proj.name = 'Huset på Bakken';
    const rect = (x: number, y: number, w: number, h: number) => [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    proj.rcdUnits = [{ id: 'rcd1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
    proj.groups = [
      { id: 'g1', number: '1', name: 'Køkken stik', color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { present: false, ratingMa: 30, type: 'A' }, phase: 'L1', rcdUnitId: 'rcd1' },
      { id: 'g2', number: '2', name: 'Bad', color: '#2f7d32', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { present: false, ratingMa: 30, type: 'A' }, phase: 'L2', rcdUnitId: 'rcd1' },
      { id: 'g3', number: '3', name: 'Lys', color: '#b25b00', protection: { type: 'RCBO', curve: 'C', ratingA: 10, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L3' },
    ];
    const s = proj.sheets[0];
    s.rooms = [
      { id: 'r-g', name: 'Bryggers', type: 'almindeligt', points: rect(-2000, 0, 2000, 3000) },
      { id: 'r-k', name: 'Køkken', type: 'køkken', points: rect(0, 0, 4000, 3000) },
      { id: 'r-b', name: 'Bad', type: 'baderum', points: rect(4000, 0, 3000, 3000) },
    ];
    const d = (id: string, symbolId: string, x: number, y: number, groupId?: string) => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId });
    s.devices = [
      d('t', 'tavle', -1000, 1500),
      d('m', 'maaler', -1500, 200),
      d('k1', 'stik-1j', 1000, 100, 'g1'),
      d('k2', 'stik-1j', 3000, 100, 'g1'),
      d('b1', 'stik-1j', 5000, 100, 'g2'),
      d('l1', 'lampe', 2000, 1500, 'g3'),
      d('l2', 'lampe', 5500, 1500, 'g3'),
      { ...d('a1', 'afb-1', 300, 2800, 'g3'), smart: [{ id: 'sm1', productId: 'shelly-1pm-mini', name: 'Køkken loft', channels: [{ loadDeviceIds: ['l1'] }], inputs: [{ switchDeviceId: 'a1' }] }] },
      { ...d('pir', 'sensor-pir', 3500, 2800), dcSupplyId: 'psu1' },
    ];
    proj.dcSupplies = [{ id: 'psu1', name: 'PSU1', outputV: 24, ratedA: 2.5, color: '#7b1fa2', groupId: 'g3', system: 'SELV' }];
    const c = (id: string, from: string, to: string, g: string, pts: { x: number; y: number }[]) => ({
      id,
      points: pts,
      fromDeviceId: from,
      toDeviceId: to,
      groupId: g,
      spec: { type: 'PVIK', cores: 3, crossSectionMm2: g === 'g1' ? 2.5 : 1.5, conductor: 'Cu', hasEarth: true, kind: 'stærkstrøm' },
      routing: 'skjult i væg',
      installMethod: 'A1',
      fastening: { method: 'kabelclips' },
    });
    s.cables = [
      c('c1', 't', 'k1', 'g1', [{ x: -1000, y: 1500 }, { x: -1000, y: 100 }, { x: 1000, y: 100 }]),
      c('c2', 'k1', 'k2', 'g1', [{ x: 1000, y: 100 }, { x: 3000, y: 100 }]),
      c('c3', 't', 'b1', 'g2', [{ x: -1000, y: 1500 }, { x: -1000, y: 50 }, { x: 5000, y: 50 }, { x: 5000, y: 100 }]),
      c('c4', 't', 'l1', 'g3', [{ x: -1000, y: 1500 }, { x: 2000, y: 1500 }]),
      c('c5', 'l1', 'l2', 'g3', [{ x: 2000, y: 1500 }, { x: 5500, y: 1500 }]),
    ];
    strl.loadProjectIntoEditor(proj, null, 'huset.strl');
    strl.useSender.getState().update({ name: 'Jensens El', contact: 'Per Jensen', phone: '12 34 56 78', authNo: '1234' });
  });
}

/** window.print gemmer teksten i udskriftsområdet. */
const catchPrint = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    (window as any).__printed = '';
    (window as any).print = () => {
      (window as any).__printed = document.getElementById('print-root')!.innerText;
    };
  });
const printed = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).__printed as string);

test('måleskema: målinger markeres OK/fejl, forslag til "ikke aktuelt" og udskrift', async ({ page, errors: _ }) => {
  await loadHouse(page);
  await catchPrint(page);
  await page.click('[data-area=kontrol]');
  await page.click('[data-section=maaleskema]');
  await page.click('[data-testid=verify-create]');
  await expect(page.getByTestId('verify-status')).toContainText('Ikke færdig');
  const v = await state(page, (s) => s.useProject.getState().project.verifications['']);
  expect(v.installer).toBe('Jensens El');
  // Isolation under grænsen er en fejl – og godkendes, når den rettes
  const ins = page.getByTestId('verify-group-1').locator('input').nth(1);
  await ins.fill('0,5');
  await ins.press('Enter');
  await expect(page.getByTestId('verify-status')).toContainText('Fejl');
  await expect(page.getByTestId('verify-marks')).toContainText('Gr. 1, isolation: 0,5 MΩ < 1 MΩ');
  await ins.fill('200');
  await ins.press('Enter');
  await expect(page.getByTestId('verify-status')).not.toContainText('Fejl');
  expect(await state(page, (s) => s.useProject.getState().project.verifications[''].groups.g1.insMOhm)).toBe(200);
  // Ingen ændring af en eksisterende installation → forslag "Ikke aktuelt"
  await page.click('[data-testid=verify-use-g-aendring]');
  expect(await state(page, (s) => s.useProject.getState().project.verifications[''].answers['g-aendring'])).toBe('ia');
  await page.click('[data-testid=g1-pol-ok]');
  expect(await state(page, (s) => s.useProject.getState().project.verifications[''].groups.g1.polarity)).toBe('ok');
  await page.click('[data-testid=verify-print]');
  await expect.poll(() => printed(page)).toContain('Måleskema – eftersyn og afprøvning');
  expect(await printed(page)).toContain('Jensens El');
});

test('gruppefortegnelse: egen tekst pr. gruppe og strimler til skinnerne', async ({ page, errors: _ }) => {
  await loadHouse(page);
  await catchPrint(page);
  await page.click('[data-area=tavle]');
  await page.click('[data-section=fortegnelse]');
  const row = page.getByTestId('dir-row-1');
  await expect(row.locator('input')).toHaveAttribute('placeholder', 'Køkken (2 stik)');
  await row.locator('input').fill('Stik ved bordpladen');
  await row.locator('input').press('Enter');
  expect(await state(page, (s) => s.useProject.getState().project.groups[0].directoryText)).toBe('Stik ved bordpladen');
  // Uden tavledesign placeres komponenterne automatisk; strimlen viser gruppens tekst
  await expect(page.getByTestId('directory-strips')).toContainText('placeret automatisk');
  await expect(page.getByTestId('strip-0-1')).toContainText('Stik ved bordpladen');
  await page.click('[data-testid=directory-print]');
  await expect.poll(() => printed(page)).toContain('Gruppefortegnelse');
  expect(await printed(page)).toContain('Stik ved bordpladen');
  await catchPrint(page);
  await page.click('[data-testid=strips-print]');
  await expect.poll(() => printed(page)).toContain('Skinne 1');
});

test('dokumentation: brugervejledning fra tegningen og samlet PDF-mappe', async ({ page, errors: _ }) => {
  await loadHouse(page);
  await catchPrint(page);
  await page.click('[data-area=kontrol]');
  await page.click('[data-section=dokumentation]');
  const preview = page.getByTestId('guide-preview');
  await expect(preview).toContainText('Tavlen: Bryggers');
  await expect(preview).toContainText('Køkken (2 stik)');
  await expect(preview).toContainText('Kombiafbryder gr. 3');
  await expect(preview).toContainText('Køkken loft');
  await expect(preview).toContainText('PSU1');
  await expect(preview).toContainText('Per Jensen, tlf. 12 34 56 78');
  // Egen indledning og et afsnit slået fra
  const intro = page.getByTestId('guide-card').locator('.field', { hasText: 'Indledning' }).locator('textarea');
  await intro.fill('Installationen blev lavet om i 2026.');
  await intro.blur();
  await expect(preview).toContainText('Installationen blev lavet om i 2026.');
  await page.getByTestId('guide-section-smart').locator('input').uncheck();
  await expect(preview).not.toContainText('Smarthome og lavvolt');
  expect(await state(page, (s) => s.useProject.getState().project.guide)).toEqual({ intro: 'Installationen blev lavet om i 2026.', omit: ['smart'] });
  // PDF-mappen: regeltjekket fravalgt; i browseren udskrives forside og dokumenter som ét
  await page.getByTestId('folder-part-regeltjek').locator('input').uncheck();
  expect(await state(page, (s) => s.useProject.getState().project.docFolder.omit)).toContain('regeltjek');
  await expect(page.getByTestId('folder-make')).toContainText('dele');
  await page.click('[data-testid=folder-make]');
  await expect.poll(() => printed(page)).toContain('Dokumentation af el-installationen');
  const text = await printed(page);
  expect(text).toContain('Indhold');
  expect(text).toContain('El-installationen – vejledning til huset');
  expect(text).toContain('Gruppeskema og dimensionering');
  expect(text).toContain('Måleskema – eftersyn og afprøvning');
  expect(text).not.toContain('Regeltjek og tjekliste –');
});
