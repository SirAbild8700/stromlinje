import { expect, state, test, toScreen, viewArea } from './fixtures';

test('tom tegning: kortet spørger, valgene er dem under Hus, og det forsvinder, når man går i gang', async ({ page, errors: _ }) => {
  const card = page.locator('[data-testid=start-card]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Hvordan vil du begynde?');
  // Nyt projekt uden seneste filer: der kan stadig åbnes et projekt
  await expect(page.locator('[data-testid=start-open]')).toBeVisible();

  await test.step('Tast rummenes mål åbner rummets vindue', async () => {
    await page.click('[data-testid=start-plan]');
    await expect(page.locator('[data-testid=plan-name]')).toBeVisible();
    await expect(card).toHaveCount(0);
    await page.fill('[data-testid=plan-name]', 'Stue');
    await page.fill('[data-testid=plan-w]', '5');
    await page.fill('[data-testid=plan-d]', '4');
    await page.click('[data-testid=plan-ok]');
    await expect.poll(() => state(page, (s) => s.useProject.getState().project.sheets[0].rooms.map((r: any) => r.name))).toEqual(['Stue']);
  });

  await test.step('Der er tegnet noget: kortet kommer ikke igen med Vælg', async () => {
    await page.keyboard.press('Escape');
    await page.click('[data-tool=select]');
    await expect(card).toHaveCount(0);
  });
});

test('kortet kan lukkes, og "Tegn frit" vælger Hus → Vægge', async ({ page, errors: _ }) => {
  await page.click('[data-testid=start-fri]');
  await expect(page.locator('[data-testid=house-mode-vaegge]')).toHaveClass(/on/);
  await expect(page.locator('[data-testid=start-card]')).toHaveCount(0);
  // Intet tegnet endnu: kortet er der igen
  await page.click('[data-tool=select]');
  await page.click('[data-testid=start-close]');
  await expect(page.locator('[data-testid=start-card]')).toHaveCount(0);
});

test('seneste projekter står på kortet i et nyt projekt', async ({ page, errors: _ }) => {
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem('stromlinje.seneste.v1', JSON.stringify([{ path: 'C:\\El\\Sommerhus.strl', name: 'Sommerhus.strl', openedAt: at }]));
  });
  await page.reload();
  await page.waitForSelector('[data-testid=canvas]');
  const recent = page.locator('[data-testid=start-recent]');
  await expect(recent).toContainText('Sommerhus');
  await expect(recent).toContainText('i dag');
});

test('tomme sider har én sætning og én knap, der fører videre', async ({ page, errors: _ }) => {
  const pages: [area: string, section: string, testId: string][] = [
    ['tavle', 'tavle', 'groups-empty'],
    ['tavle', 'kabelvalg', 'cablechoice-empty'],
    ['tavle', 'stroemveje', 'circuits-empty'],
    ['tavle', 'fortegnelse', 'directory-empty'],
    ['kontrol', 'regler', 'rules-empty'],
    ['kontrol', 'maaleskema', 'verify-empty'],
    ['indkoeb', 'materialer', 'materials-empty'],
    ['indkoeb', 'katalog', 'catalog-empty'],
  ];
  for (const [area, section, id] of pages) {
    await page.click(`[data-area=${area}]`);
    await page.click(`[data-section=${section}]`);
    const box = page.locator(`[data-testid=${id}]`);
    await expect(box, section).toBeVisible();
    await expect(box.locator('button'), section).toHaveCount(1);
  }
  // Knappen virker: gruppeskemaets tomme side opretter den første gruppe
  await page.click('[data-area=tavle]');
  await page.click('[data-section=tavle]');
  await page.locator('[data-testid=groups-empty] button').click();
  await expect.poll(() => state(page, (s) => s.useProject.getState().project.groups.length)).toBe(1);
  await expect(page.locator('[data-testid=groups-empty]')).toHaveCount(0);
});

test('"Senest brugt" kommer øverst i paletten, når et symbol er sat, og huskes', async ({ page, errors: _ }) => {
  await viewArea(page, -500, -500, 5000, 4000);
  const recent = page.locator('[data-testid=palette-recent]');
  await expect(recent).toHaveCount(0);
  await page.click('.palette-item[data-symbol=lampe]');
  // Valgt, men ikke sat endnu
  await expect(recent).toHaveCount(0);
  const a = await toScreen(page, 1000, 1000);
  await page.mouse.click(a.x, a.y);
  await expect(recent.locator('[data-recent=lampe]')).toBeVisible();
  await page.reload();
  await page.waitForSelector('[data-testid=canvas]');
  await page.locator('[data-recent=lampe]').click();
  expect(await state(page, (s) => [s.useEditor.getState().tool, s.useEditor.getState().activeSymbolId])).toEqual(['device', 'lampe']);
});

test('Egenskaber: det almindelige først, resten under "Flere felter", som viser, hvad der er udfyldt', async ({ page, errors: _ }) => {
  await page.evaluate(() => {
    const s = (window as any).__strl;
    s.useProject.getState().mutate((p: any) => {
      p.sheets[0].devices.push(
        { id: 'l1', symbolId: 'spot', x: 1000, y: 1000, rotationDeg: 0, mirrored: false, label: '', props: { ipRating: 'IP44' } },
        { id: 'l2', symbolId: 'spot', x: 3000, y: 1000, rotationDeg: 0, mirrored: false, label: '', props: {} },
      );
      p.sheets[0].cables.push({
        id: 'k1',
        points: [{ x: 1000, y: 1000 }, { x: 3000, y: 1000 }],
        fromDeviceId: 'l1',
        toDeviceId: 'l2',
        spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, conductor: 'Cu', kind: 'stærkstrøm', hasEarth: true },
        routing: 'skjult i loft',
        installMethod: 'A2',
        fastening: { method: 'kabelclips' },
        lengthOverrideM: 7,
        label: '',
      });
    });
  });
  // Feltet med den overskrift (selve overskriften har også et ?)
  const field = (name: string) => page.locator(`.field:has(> .field-label:text("${name}"))`);
  const select = (kind: string, id: string) => page.evaluate(([kind, id]) => (window as any).__strl.useEditor.getState().set({ selection: [{ kind, id }], rightTab: 'egenskaber' }), [kind, id]);

  await select('device', 'l1');
  const more = page.locator('[data-testid=more-symbol]');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toContainText('IP44');
  await expect(field('Montagehøjde')).toBeVisible();
  await expect(field('Kapslingsklasse')).toHaveCount(0);
  await more.click();
  await expect(field('Kapslingsklasse').locator('select')).toHaveValue('IP44');

  await select('cable', 'k1');
  // Kabler huskes for sig
  const moreCable = page.locator('[data-testid=more-kabel]');
  await expect(moreCable).toHaveAttribute('aria-expanded', 'false');
  await expect(moreCable).toContainText('Fast længde');
  await expect(page.locator('[data-testid=cable-facts]')).toContainText('Længde med spild');
  await expect(page.locator('[data-testid=cable-spec-preset]')).toBeVisible();
  await moreCable.click();
  await expect(field('Tværsnit')).toBeVisible();

  // Valget huskes til næste symbol
  await select('device', 'l2');
  await expect(more).toHaveAttribute('aria-expanded', 'true');
});

test('værktøjslinjens korte tekst bliver ikke skåret over', async ({ page, errors: _ }) => {
  for (const width of [1280, 1536]) {
    await page.setViewportSize({ width, height: 800 });
    await page.click('[data-tool=house]');
    for (const mode of ['plan', 'fri', 'vaegge', 'underlag', 'rum']) {
      await page.click(`[data-testid=house-mode-${mode}]`);
      const clipped = await page.locator('.house-help > span:first-child, .opt-hint > span:first-child').evaluateAll((xs) => xs.filter((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
      expect(clipped, `${mode} ved ${width}`).toEqual([]);
    }
  }
});
