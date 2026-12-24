/** Lyst og mørkt tema (v0.39): valget, og at de to farvelister i base.css passer sammen og kan læses. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legible } from '../src/canvas/render/context';
import { parseTheme } from '../src/store/theme';

const css = readFileSync(new URL('../src/styles/base.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const list = (selector: string) => {
  const at = css.indexOf(selector + ' {');
  expect(at, selector).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  return new Map([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};
const light = list('.light');
const dark = list("html[data-theme='dark']");

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** Tekst på baggrund: skal kunne læses (4,5 : 1). */
const TEXT: [string, string[]][] = [
  ['--text', ['--bg', '--panel', '--panel-2', '--hover', '--accent-soft', '--accent-faint', '--warn-soft', '--danger-soft', '--ok-soft', '--d-lit']],
  ['--text-2', ['--bg', '--panel', '--panel-2', '--hover', '--accent-soft']],
  ['--muted', ['--bg', '--panel', '--panel-2', '--accent-soft']],
  ['--accent', ['--bg', '--panel', '--panel-2', '--accent-soft', '--accent-faint']],
  ['--on-accent', ['--accent', '--accent-strong', '--danger', '--warn', '--muted', '--dark']],
  ['--ok', ['--panel', '--ok-soft']],
  ['--warn', ['--bg', '--panel', '--warn-soft']],
  ['--danger', ['--bg', '--panel', '--danger-soft']],
  ['--gold', ['--panel', '--gold-soft']],
  ['--smart', ['--panel', '--smart-soft']],
  ['--smart-in', ['--panel', '--smart-in-soft']],
  ['--d-ink', ['--d-paper', '--d-room', '--d-room-bath', '--d-room-kitchen', '--d-room-utility', '--d-room-tech', '--d-room-outdoor', '--d-furn-top', '--d-furn-low']],
  ['--d-ink-2', ['--d-paper', '--d-room', '--d-room-bath', '--d-room-kitchen', '--d-case']],
  ['--d-zone-text', ['--d-paper', '--d-room-bath', '--d-room-basin']],
  ['--d-furn-text', ['--d-furn-tall', '--d-furn-top', '--d-furn-low', '--d-furn-appliance']],
];

describe('Tema', () => {
  it('lyst er standard, og ukendte værdier giver lyst', () => {
    expect(parseTheme(null)).toEqual({ theme: 'light', whitePaper: false });
    expect(parseTheme('{')).toEqual({ theme: 'light', whitePaper: false });
    expect(parseTheme('null')).toEqual({ theme: 'light', whitePaper: false });
    expect(parseTheme('{"theme":"lilla","whitePaper":1}')).toEqual({ theme: 'light', whitePaper: false });
    expect(parseTheme('{"theme":"dark","whitePaper":true}')).toEqual({ theme: 'dark', whitePaper: true });
    expect(parseTheme('{"theme":"system"}').theme).toBe('system');
  });

  it('de to farvelister har de samme navne', () => {
    expect(light.size).toBeGreaterThan(80);
    expect([...dark.keys()].sort()).toEqual([...light.keys()].sort());
  });

  it('papiret er hvidt og blækket sort i begge', () => {
    for (const l of [light, dark]) expect([l.get('--paper'), l.get('--ink')]).toEqual(['#ffffff', '#000000']);
  });

  it.each([
    ['lyst', light],
    ['mørkt', dark],
  ] as const)('teksten kan læses: %s', (_n, l) => {
    const bad = TEXT.flatMap(([fg, bgs]) => bgs.map((bg) => [fg, bg, contrast(l.get(fg)!, l.get(bg)!)] as const)).filter(([, , k]) => k < 4.5);
    expect(bad.map(([a, b, k]) => `${a} på ${b}: ${k.toFixed(2)}`)).toEqual([]);
  });

  it('egne farver ændres kun på en mørk tegning', () => {
    expect(legible('#1d5fd1', false)).toBe('#1d5fd1');
    expect(legible('#1d5fd1', undefined)).toBe('#1d5fd1');
    expect(legible('#1d5fd1', true)).toContain('from #1d5fd1');
  });
});
