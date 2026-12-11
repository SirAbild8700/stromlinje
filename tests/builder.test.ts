import { describe, expect, it } from 'vitest';
import { buildComponent, configSummary, DEFAULT_BUILDER, mountName, parseConfig, partKey, resizedName, type BuilderConfig } from '../src/assembly/builder';
import { assemblyIssues } from '../src/assembly/check';
import { frontLayout } from '../src/assembly/front';
import { extraUnits } from '../src/assembly/units';
import { buildMaterials } from '../src/calc/materials';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import { newGroup, newProject } from '../src/model/defaults';
import type { CatalogItem, Device } from '../src/model/types';
import { deviceTerminals } from '../src/wiring/terminals';

const ctx = { items: [] as CatalogItem[], kits: {} };
const cfg = (fag: BuilderConfig['fag'], extra: Partial<BuilderConfig> = {}): BuilderConfig => ({ ...DEFAULT_BUILDER, fag, ...extra });
let n = 0;
const uid = () => `u${++n}`;
const asDevice = (symbolId: string, assembly: Device['assembly']): Device => ({ id: 'd1', symbolId, x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', props: {}, assembly });

describe('byg stikkontakt/afbryder (v0.33)', () => {
  it('2½ modul: afbryder 1 modul over stikkontakt 1½ modul i ét fag', () => {
    const r = buildComponent(cfg([[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-jord', modules: 1.5 }]]), ctx, uid);
    expect(r.error).toBeUndefined();
    expect(r.symbolId).toBe('afb-1');
    const names = r.assembly.parts.map((p) => `${p.role}:${p.name}`);
    expect(names).toEqual([
      'indsats:Afbryder 1-polet 1 modul',
      'indsats:Stikkontakt 2-polet + DK jord 1½ modul hvid',
      'tangent:Tangent 1 modul',
      'ramme:Ramme 2½ modul',
      'underlag:Indmuringsdåse 2½ modul',
    ]);
    // Stikket er en indsats med egne klemmer; afbryderen er symbolets egen
    const [sw, sock] = r.assembly.parts;
    expect(sw.fn).toBeUndefined();
    expect(sock.fn).toBe('socket');
    expect(sock.uid).toBeTruthy();
    expect(sock.elNumber).toBe('1017036338');
    expect(r.parts[1].source).toBe('kit');
    expect(r.parts[0].source).toBeNull();
    expect(r.units).toEqual(['Afbryder 1-polet', 'stik (egne klemmer)']);
    const d = asDevice(r.symbolId, r.assembly);
    expect(assemblyIssues(d, { devices: [d] } as never)).toEqual([]);
    const f = frontLayout([d]);
    expect(f.slots.map((s) => s.face)).toEqual(['afbryder', 'stik-jord']);
    expect(f.slots[0].covered).toBe(true);
    // Klemmer til både afbryder og stik
    const p = newProject('t');
    const t = deviceTerminals(d, p).map((x) => x.id);
    expect(t.some((x) => x.startsWith(`${sock.uid}/`))).toBe(true);
    expect(extraUnits(d).map((u) => u.fn)).toEqual(['socket']);
  });

  it('to stikkontakter ved siden af hinanden giver dobbelt stikkontakt med programmets navne', () => {
    const r = buildComponent(cfg([[{ comp: 'stik-jord', modules: 1.5 }], [{ comp: 'stik-jord', modules: 1.5 }]]), ctx, uid);
    expect(r.symbolId).toBe('stik-2j');
    expect(r.assembly.parts.filter((p) => p.fn)).toEqual([]);
    expect(r.assembly.parts.filter((p) => p.role === 'indsats').map((p) => p.column)).toEqual([0, 1]);
    expect(r.assembly.parts.find((p) => p.role === 'ramme')).toMatchObject({ name: 'Ramme 2 × 1½ modul', modules: 3, positions: 2 });
    expect(r.assembly.parts.find((p) => p.role === 'underlag')!.name).toBe('Indmuringsdåse 2-fag');
    expect(r.assembly.arrange).toBe('vandret');
    const d = asDevice(r.symbolId, r.assembly);
    expect(assemblyIssues(d, { devices: [d] } as never)).toEqual([]);
  });

  it('fag af forskellig størrelse lukkes med blindafdækning; under hinanden', () => {
    const r = buildComponent(cfg([[{ comp: 'afb-1', modules: 1 }], [{ comp: 'stik-jord', modules: 1.5 }]], { arrange: 'lodret' }), ctx, uid);
    const blind = r.assembly.parts.find((p) => p.role === 'blind')!;
    expect(blind).toMatchObject({ name: 'Blindafdækning 0,5 modul', modules: 0.5, column: 0 });
    expect(r.sizes).toEqual([1.5, 1.5]);
    expect(r.assembly.arrange).toBe('lodret');
    const d = asDevice(r.symbolId, r.assembly);
    expect(assemblyIssues(d, { devices: [d] } as never)).toEqual([]);
    const f = frontLayout([d]);
    // Under hinanden: samme x, forskellig y
    const xs = new Set(f.slots.map((s) => Math.round(s.x)));
    expect(xs.size).toBe(1);
    expect(f.h).toBeGreaterThan(f.w);
  });

  it('montage: forfradåse, hulmur, panel og teknikramme; anden serie får seriens navn', () => {
    const r = buildComponent(
      cfg([[{ comp: 'stik-jord', modules: 1.5 }], [{ comp: 'stik-jord', modules: 1.5 }]], { mount: 'hulmur', technic: true, series: 'opus' }),
      ctx,
      uid,
    );
    const by = (role: string) => r.assembly.parts.find((p) => p.role === role)!;
    expect(by('underlag')).toMatchObject({ name: 'Hulmursdåse 2-fag', mount: 'hulmur', positions: 2 });
    expect(by('teknik')).toMatchObject({ name: 'Teknikramme 1½ modul (Opus)', qty: 2 });
    expect(by('ramme').name).toBe('Ramme 2 × 1½ modul (Opus)');
    // FUGA-nummeret bruges ikke til Opus
    expect(by('indsats').elNumber).toBeUndefined();
    expect(by('indsats').name).toContain('(Opus)');
    expect(mountName('forfra', 2.5, 1)).toBe('Forfradåse 2½ modul');
    expect(mountName('panel', 1.5, 3)).toBe('Panelunderlag 3-fag');
    expect(mountName('indmuring', 2.5, 2)).toBe('Indmuringsdåse 2½ modul, 2-fag');
  });

  it('finder delene i Mine varer: sæt i samme serie og varer koblet til delens linje', () => {
    const items: CatalogItem[] = [
      {
        id: 'v1',
        kind: 'materiel',
        name: 'Afbryder – FUGA',
        unit: 'stk',
        series: 'fuga',
        symbolId: 'afb-1',
        parts: [
          { role: 'indsats', name: 'Afbryder 1-polet 1 modul', elNumber: '1111111111' },
          { role: 'ramme', name: 'Ramme 2½ modul', elNumber: '2222222222' },
        ],
      },
      { id: 'v2', kind: 'andet', name: 'Forfradåse 2½ modul', unit: 'stk', elNumber: '3333333333', matchKeys: [partKey('underlag', 'Forfradåse 2½ modul')] },
      // Et Opus-sæt må ikke bruges til FUGA
      { id: 'v3', kind: 'materiel', name: 'Opus', unit: 'stk', series: 'opus', parts: [{ role: 'tangent', name: 'Tangent 1 modul', elNumber: '9999999999' }] },
    ];
    const r = buildComponent(cfg([[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-jord', modules: 1.5 }]], { mount: 'forfra' }), { items, kits: {} }, uid);
    const info = (role: string) => r.parts.find((p) => p.role === role)!;
    expect(info('indsats')).toMatchObject({ elNumber: '1111111111', source: 'set' });
    expect(info('ramme')).toMatchObject({ elNumber: '2222222222', source: 'set' });
    expect(info('underlag')).toMatchObject({ source: 'key', itemId: 'v2', elNumber: '3333333333' });
    // Varen koblet via nøglen: delen beholder navnet, så materialelisten finder varen
    expect(r.assembly.parts.find((p) => p.role === 'underlag')!.elNumber).toBeUndefined();
    expect(info('tangent').source).toBeNull();
    // Materialelisten: dåsen får varens EL-nr. via nøglen
    const p = newProject('t');
    p.groups.push(newGroup([]));
    p.sheets[0].devices.push(asDevice(r.symbolId, r.assembly));
    const C = { ...emptyCatalog(), items };
    const lines = buildMaterials(p, null, defaultTables(), C);
    expect(lines.find((l) => l.key === partKey('underlag', 'Forfradåse 2½ modul'))?.elNumber).toBe('3333333333');
    expect(lines.some((l) => l.name === 'Tangent 1 modul')).toBe(true);
  });

  it('ejerens standardsæt i samme serie giver navn og EL-nr.', () => {
    const kits = { 'afb-korr': { series: 'fuga' as const, parts: [{ role: 'indsats' as const, name: 'LK korrespondance 1 modul', modules: 1, elNumber: '5555555555', face: 'afbryder' as const }, { role: 'tangent' as const, name: 'LK tangent 1 modul', modules: 1, elNumber: '6666666666' }] } };
    const r = buildComponent(cfg([[{ comp: 'korr', modules: 1 }, { comp: 'korr', modules: 1 }]]), { items: [], kits }, uid);
    expect(r.assembly.parts.filter((p) => p.role === 'indsats').map((p) => p.elNumber)).toEqual(['5555555555', '5555555555']);
    expect(r.assembly.parts.find((p) => p.role === 'tangent')).toMatchObject({ name: 'LK tangent 1 modul', qty: 2, elNumber: '6666666666' });
    expect(r.assembly.parts[1].fn).toBe('korr');
    // 1½ modul: andet navn og intet EL-nr.
    const r2 = buildComponent(cfg([[{ comp: 'korr', modules: 1.5 }]]), { items: [], kits }, uid);
    expect(r2.assembly.parts[0]).toMatchObject({ name: 'LK korrespondance 1½ modul' });
    expect(r2.assembly.parts[0].elNumber).toBeUndefined();
  });

  it('datastik først: symbolet er datastikket, afbryderen får egne klemmer; kun blind giver fejl', () => {
    const r = buildComponent(cfg([[{ comp: 'data', modules: 1 }, { comp: 'afb-1', modules: 1 }]]), ctx, uid);
    expect(r.symbolId).toBe('data');
    expect(r.assembly.parts[1].fn).toBe('switch1');
    const usb = buildComponent(cfg([[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-usb', modules: 1.5 }]]), ctx, uid);
    expect(usb.assembly.parts[1]).toMatchObject({ fn: 'socket', fromSymbolId: 'stik-usb', face: 'stik-usb' });
    expect(buildComponent(cfg([[{ comp: 'blind', modules: 1.5 }]]), ctx, uid).error).toBeTruthy();
    const big = buildComponent(cfg([[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-jord', modules: 1.5 }, { comp: 'afb-1', modules: 1 }]]), ctx, uid);
    expect(big.warnings.join(' ')).toMatch(/3,5 modul/);
  });

  it('navne, opsummering og gemte kombinationer', () => {
    expect(resizedName('Afbryder 1-polet 1 modul', 1, 1.5)).toBe('Afbryder 1-polet 1½ modul');
    expect(resizedName('Drejeknap', 1.5, 1)).toBe('Drejeknap 1 modul');
    const c = cfg([[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-jord', modules: 1.5 }], [{ comp: 'data', modules: 1 }]]);
    expect(configSummary(c)).toBe('Afbryder 1 + Stik m/jord 1½ | Data 1');
    expect(parseConfig(JSON.parse(JSON.stringify(c)))).toEqual(c);
    expect(parseConfig({ fag: [[{ comp: 'xx', modules: 1 }]] })).toBeNull();
    expect(parseConfig({ fag: [[{ comp: 'stik-jord', modules: 7 }]], mount: 'påvæg' })).toMatchObject({ mount: 'indmuring', fag: [[{ comp: 'stik-jord', modules: 1.5 }]] });
  });
});
