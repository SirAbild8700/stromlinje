import { beforeEach, describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { emptyCatalog, linkDevice, syncCatalogDevices, type Catalog } from '../src/catalog/catalog';
import { useCatalog } from '../src/catalog/store';
import { kitsFromCatalog, kitsIntoCatalog, lineTarget, moveOverrides, writeLineData } from '../src/catalog/unify';
import { standardKit, useKits } from '../src/assembly/catalog';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { CatalogItem, Device, Project } from '../src/model/types';

const dev = (id: string, symbolId: string, x = 0, y = 0, extra: Partial<Device> = {}): Device => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, ...extra });
const NOW = '2026-12-07T10:00:00.000Z';
let n = 0;
const nid = () => `vare-${++n}`;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function project(): Project {
  const p = newProject('t');
  const g = newGroup([]);
  g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
  p.groups.push(g);
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle'), dev('x', 'stik-2j', 3000, 0), dev('l1', 'lampe-ude', 0, 2000), dev('l2', 'lampe-ude', 0, 4000));
  const c = newCable([
    { x: 0, y: 0 },
    { x: 3000, y: 0 },
  ]);
  Object.assign(c, { fromDeviceId: 't', toDeviceId: 'x', groupId: g.id });
  s.cables.push(c);
  return p;
}

const setCatalog = (c: Catalog) => useCatalog.setState({ catalog: c });

describe('ét varekatalog (v0.23)', () => {
  beforeEach(() => {
    n = 0;
    setCatalog(emptyCatalog());
  });

  it('standardsæt fra v0.22 bliver varer og standard for symbolet; egne sæt kommer fra kataloget', () => {
    const c = emptyCatalog();
    const own: CatalogItem = { id: 'egen', kind: 'materiel', name: 'Min afbryder', symbolId: 'afb-1', series: 'fuga', parts: [{ role: 'indsats', name: 'X' }] };
    c.items.push(own);
    c.standard['afb-1'] = 'egen';
    const ks = {
      kits: {
        'stik-2j': { series: 'opus' as const, parts: [{ role: 'indsats' as const, name: 'Opus stik', qty: 1, column: 0 }] },
        'afb-1': { series: 'elko' as const, parts: [{ role: 'indsats' as const, name: 'ELKO afb', qty: 1 }] },
      },
      changed: { 'stik-2j': '2026-11-20T10:00:00Z' },
    };
    const r = kitsIntoCatalog(c, ks, NOW);
    expect(r.added).toBe(2);
    const stik = c.items.find((x) => x.id === 'saet-stik-2j')!;
    expect(stik).toMatchObject({ kind: 'materiel', symbolId: 'stik-2j', series: 'opus', updatedAt: '2026-11-20T10:00:00Z' });
    expect(stik.name).toContain('LK Opus 66');
    expect(stik.parts![0].column).toBeUndefined();
    expect(c.standard['stik-2j']).toBe('saet-stik-2j');
    // Symbolet havde allerede en standardvare – den bliver standard
    expect(c.standard['afb-1']).toBe('egen');
    expect(r.report.some((l) => l.includes('fortsat standard'))).toBe(true);
    // Igen: ingen dubletter
    expect(kitsIntoCatalog(c, ks, NOW).added).toBe(0);
    // Egne sæt = standardvarer med dele (bruges ved placering)
    const kits = kitsFromCatalog(c);
    expect(Object.keys(kits).sort()).toEqual(['afb-1', 'stik-2j']);
    setCatalog(c);
    expect(useKits.getState().kits['stik-2j'].series).toBe('opus');
    expect(standardKit('stik-2j')!.parts[0].name).toBe('Opus stik');
    // Uden standardvare: programmets sæt
    setCatalog({ ...c, standard: {} });
    expect(standardKit('stik-2j')!.series).toBe('fuga');
  });

  it('rettelse af en linje uden vare: ny vare i kataloget, projektets rettelse fjernes', () => {
    const p = project();
    const cat = emptyCatalog();
    const line = buildMaterials(p, null, undefined, cat).find((l) => l.key === 'mcb:B13:1')!;
    expect(lineTarget(p, cat.items, line)).toBeNull();
    p.materials = { overrides: { 'mcb:B13:1': { name: 'Gammel', hidden: true, supplier: 'lm' } }, extra: [] };
    const r = writeLineData(p, cat, line, { elNumber: '1234567', price: 42 }, NOW, nid);
    const it = cat.items.find((x) => x.id === r.itemId)!;
    expect(it).toMatchObject({ kind: 'tavle', elNumber: '1234567', price: 42, matchKeys: ['mcb:B13:1'] });
    expect(it.protection).toMatchObject({ type: 'MCB', ratingA: 13 });
    r.fixProject(p);
    // Skjul og låst grossist bliver i projektet
    expect(p.materials!.overrides['mcb:B13:1']).toEqual({ hidden: true, supplier: 'lm' });
    const after = buildMaterials(p, null, undefined, cat).find((l) => l.key === 'mcb:B13:1')!;
    expect(after).toMatchObject({ elNumber: '1234567', manualPrice: 42, catalogId: r.itemId });
    // Næste rettelse retter varen
    const r2 = writeLineData(p, cat, after, { name: 'ABB S201 B13' }, NOW, nid);
    expect(r2.itemId).toBe(r.itemId);
    expect(cat.items).toHaveLength(1);
    expect(cat.items[0].name).toBe('ABB S201 B13');
  });

  it('linje fra symboler uden vare: vare på symbolet, symbolerne kobles og den bliver standard', () => {
    const p = project();
    const cat = emptyCatalog();
    const line = buildMaterials(p, null, undefined, cat).find((l) => l.refs?.some((x) => x.id === 'l1'))!;
    const r = writeLineData(p, cat, line, { elNumber: '6666666', name: 'Væglampe LED' }, NOW, nid);
    const it = cat.items[0];
    expect(it).toMatchObject({ kind: 'materiel', symbolId: 'lampe-ude', elNumber: '6666666', name: 'Væglampe LED' });
    expect(cat.standard['lampe-ude']).toBe(it.id);
    r.fixProject(p);
    const ds = p.sheets[0].devices.filter((d) => d.symbolId === 'lampe-ude');
    expect(ds.every((d) => d.catalogId === it.id && d.props.elNumber === '6666666')).toBe(true);
    // Rettelse af navnet på linjen retter varen; symbolerne følger med ved synkronisering
    const l2 = buildMaterials(p, null, undefined, cat).find((l) => l.elNumber === '6666666')!;
    expect(lineTarget(p, cat.items, l2)?.mode).toBe('device');
    const before = clone(p);
    writeLineData(p, cat, l2, { name: 'Væglampe LED sort' }, NOW, nid).fixProject(p);
    syncCatalogDevices(p, before, cat);
    expect(p.sheets[0].devices.find((d) => d.id === 'l1')!.props.productName).toBe('Væglampe LED sort');
  });

  it('dele i et sæt: EL-nr. rettes på delen i varen', () => {
    const p = project();
    const afb: CatalogItem = {
      id: 'v-afb',
      kind: 'materiel',
      name: 'FUGA afbryder',
      symbolId: 'afb-1',
      series: 'fuga',
      parts: [
        { role: 'indsats', name: 'Afbryder 1-polet', modules: 1, face: 'afbryder' },
        { role: 'ramme', name: 'Ramme 1 modul', elNumber: '3333333', positions: 1 },
      ],
    };
    const cat = emptyCatalog();
    cat.items.push(afb);
    const a = dev('a', 'afb-1', 1000, 0);
    linkDevice(a, afb);
    p.sheets[0].devices.push(a);
    const line = buildMaterials(p, null, undefined, cat).find((l) => l.name === 'Afbryder 1-polet')!;
    const t = lineTarget(p, cat.items, line);
    expect(t?.mode).toBe('set');
    writeLineData(p, cat, line, { elNumber: '1111111' }, NOW, nid);
    expect(cat.items[0].parts![0].elNumber).toBe('1111111');
    expect(cat.items).toHaveLength(1);
  });

  it('flytning af projektets rettelser: ens eller nye flyttes, forskellige bliver i projektet', () => {
    const p = project();
    const cat = emptyCatalog();
    cat.items.push({ id: 'v-kab', kind: 'kabel', name: 'PVIK 3G1,5 (100 m)', elNumber: '7654321', cable: clone(p.sheets[0].cables[0].spec) });
    const kabKey = buildMaterials(p, null, undefined, cat).find((l) => l.key.startsWith('kabel:'))!.key;
    p.materials = {
      overrides: {
        'mcb:B13:1': { elNumber: '1234567', hidden: true },
        [kabKey]: { elNumber: '1111111' },
        'findes-ikke': { name: 'X' },
        'rcd-egen:30:A': { local: true, name: 'Kun her' },
      },
      extra: [],
    };
    const lines = buildMaterials(p, null, undefined, cat);
    const { report, fixProject } = moveOverrides(p, cat, lines, NOW, nid);
    expect(report.moved).toHaveLength(1);
    expect(report.kept).toEqual([{ name: 'PVIK 3G1,5 (100 m)', fields: 'EL-nr.' }].map((k) => ({ ...k, name: lines.find((l) => l.key === kabKey)!.name })));
    fixProject(p);
    const o = p.materials.overrides;
    expect(o['mcb:B13:1']).toEqual({ hidden: true });
    expect(o[kabKey]).toEqual({ elNumber: '1111111', local: true });
    expect(o['findes-ikke']).toEqual({ name: 'X' });
    expect(o['rcd-egen:30:A']).toEqual({ local: true, name: 'Kun her' });
    expect(cat.items.find((x) => x.matchKeys?.includes('mcb:B13:1'))?.elNumber).toBe('1234567');
    const after = buildMaterials(p, null, undefined, cat);
    expect(after.find((l) => l.key === kabKey)).toMatchObject({ elNumber: '1111111', local: true });
    expect(after.find((l) => l.key === 'mcb:B13:1')).toMatchObject({ elNumber: '1234567', hidden: true });
    // Anden gang: intet at flytte
    expect(moveOverrides(p, cat, after, NOW, nid).report).toEqual({ moved: [], kept: [] });
  });
});
