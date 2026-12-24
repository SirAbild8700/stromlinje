/**
 * Udseendets regler (v0.38): farver, skriftstørrelser, hjørner og skygger står kun i src/styles/base.css. Testen
 * holder resten af CSS'en til navnene, så siderne bliver ved med at se ens ud. Papir (.print-doc og strimler) er undtaget.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = new URL('../src/styles/', import.meta.url);
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = readdirSync(dir).filter((f) => f.endsWith('.css'));
const base = read('base.css');
const tokens = new Set([...base.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));

/** Alle regler uden for papiret: [fil, selektor, egenskab, værdi]. */
const decls = files.flatMap((file) =>
  [...read(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
    const selector = sel.trim().replace(/\s+/g, ' ');
    if (/\.print-doc|\.printing|\.print-page|^html, body$|^\.strips?(-(?!preview)|\.|:| |$)/.test(selector) || selector === ':root') return [];
    return body
      .split(';')
      .filter((d) => d.includes(':'))
      .map((d) => [file, selector, d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()] as const);
  }),
);
const wrong = (bad: (prop: string, value: string) => boolean) => decls.filter(([, , p, v]) => bad(p, v)).map((d) => d.join(' | '));

describe('Udseendets regler', () => {
  it('læser reglerne', () => expect(decls.length).toBeGreaterThan(1500));

  it('farver og skygger bruger navnene i base.css', () => {
    expect(wrong((p, v) => !p.startsWith('--') && /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(v))).toEqual([]);
    expect(wrong((p, v) => p === 'box-shadow' && /\d+px/.test(v) && !/^(inset )?0 (0|-?2px) 0( [1-3]px)? /.test(v))).toEqual([]);
  });

  it('skriften har fem størrelser', () => {
    expect([...tokens].filter((t) => t.startsWith('--fs-'))).toEqual(['--fs-xs', '--fs-s', '--fs-m', '--fs-l', '--fs-xl']);
    expect(wrong((p, v) => p === 'font-size' && !/^var\(--fs-|^inherit$|pt$/.test(v))).toEqual([]);
  });

  it('der er to slags hjørner og runde mærker', () => {
    expect(wrong((p, v) => p === 'border-radius' && !/^(0|(var\(--(radius|radius-l|round)\)|0)( (var\(--radius\)|0)){0,3})$/.test(v))).toEqual([]);
  });

  it('alle brugte navne findes', () => {
    // Sættes af programmet på det enkelte element
    const fromCode = new Set(['--sup', '--sup-count']);
    const used = files.flatMap((f) => [...read(f).matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]));
    expect([...new Set(used)].filter((t) => !tokens.has(t) && !fromCode.has(t))).toEqual([]);
  });

  it('faner har kun ét udseende: .tabs i common.css', () => {
    const own = decls.filter(([f, s, p]) => f !== 'common.css' && /\.(tabs|sub-nav|section-switch|props-tabs|sheet-tabs)\b.* > button/.test(s) && ['background', 'color', 'box-shadow'].includes(p));
    expect(own.map((d) => d.join(' | '))).toEqual([]);
  });
});
