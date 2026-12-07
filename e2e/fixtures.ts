/**
 * Fælles hjælp til kliktestene: åbner programmet i browseren (vite preview), samler fejl fra konsollen og giver
 * adgang til programmets stores via `window.__strl`.
 */
import { expect, test as base, type Page } from '@playwright/test';

export { expect };

export const test = base.extend<{ errors: string[] }>({
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto('/');
    await page.waitForSelector('[data-testid=canvas]');
    await use(errors);
    // Ingen fejl i konsollen under testen
    expect(errors).toEqual([]);
  },
});

/** Læs noget fra programmets tilstand. */
export function state<T>(page: Page, fn: (strl: any) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__strl)`) as Promise<T>;
}

/** Skærmpunkt for et punkt på tegningen (mm). */
export async function toScreen(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([x, y]) => {
      const vp = (window as any).__strl.useEditor.getState().viewport;
      const r = document.querySelector('[data-testid=canvas]')!.getBoundingClientRect();
      return { x: r.left + (x - vp.x) * vp.zoom, y: r.top + (y - vp.y) * vp.zoom };
    },
    [x, y],
  );
}

/** Zoom, så et område på tegningen (mm) fylder lærredet. */
export async function viewArea(page: Page, x0: number, y0: number, x1: number, y1: number) {
  await page.evaluate(
    ([x0, y0, x1, y1]) => {
      const ed = (window as any).__strl.useEditor.getState();
      const r = document.querySelector('[data-testid=canvas]')!.getBoundingClientRect();
      const zoom = Math.min(r.width / (x1 - x0), r.height / (y1 - y0)) * 0.8;
      ed.setViewport({ x: (x0 + x1) / 2 - r.width / 2 / zoom, y: (y0 + y1) / 2 - r.height / 2 / zoom, zoom });
    },
    [x0, y0, x1, y1],
  );
}

/** Luk alle åbne dialoger med deres hovedknap (OK, Gem …). */
export async function closeDialogs(page: Page) {
  for (let i = 0; i < 5 && (await page.locator('.modal button.primary').count()); i++) {
    await page.locator('.modal button.primary').first().click();
  }
}

/** Et lille gammelt projekt (formatversion 1) med en fælles ramme: afbryder (gr. 1) + stikkontakt (gr. 3). */
export function oldProjectFile(): string {
  const frame = { role: 'ramme', name: 'Ramme 3 modul', modules: 3 };
  const dev = (id: string, symbolId: string, index: number, parts: unknown[], extra: object = {}) => ({
    id,
    symbolId,
    x: 2000,
    y: 100,
    rotationDeg: 0,
    mirrored: false,
    label: '',
    props: {},
    assembly: { series: 'fuga', parts, combo: { id: 'c1', index, leader: index === 0, orientation: 'lodret', count: 2 } },
    ...extra,
  });
  return JSON.stringify({
    format: 'stromlinje-project',
    formatVersion: 1,
    id: 'gammel',
    name: 'Gammelt hus',
    createdAt: '2026-11-01T10:00:00Z',
    modifiedAt: '2026-11-01T10:00:00Z',
    groups: [
      { id: 'g1', number: '1', name: 'Lys', protection: { type: 'MCB', curve: 'B', ratingA: 10, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } },
      { id: 'g3', number: '3', name: 'Stik', protection: { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 }, rcd: { ratingMa: 30, type: 'A' } },
    ],
    sheets: [
      {
        id: 's',
        name: 'Stue',
        walls: [{ id: 'w1', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 100, kind: 'indervæg' }],
        devices: [
          dev('a', 'afb-1', 0, [{ role: 'indsats', name: 'Afbryder' }, frame, { role: 'underlag', name: 'Dåse', mount: 'indmuring' }], { groupId: 'g1', controls: ['l'] }),
          dev('k', 'stik-2j', 1, [{ role: 'indsats', name: 'Stikkontakt' }], { groupId: 'g3', label: 'S12' }),
          { id: 'l', symbolId: 'lampe', x: 2000, y: 1500, rotationDeg: 0, mirrored: false, label: '', props: {}, groupId: 'g1' },
        ],
      },
    ],
  });
}
