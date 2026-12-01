import { describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { EMPTY_FILTER, filterMatch, filterOptions, filterSummary, isFilterActive } from '../src/filter/filter';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';

const dev = (id: string, symbolId: string, x: number, y: number, groupId?: string): Device => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', groupId, props: {} });

function house(): Project {
  const p = newProject('t');
  for (const [id, n] of [
    ['g1', '1'],
    ['g2', '2'],
  ] as const) {
    const g = newGroup([]);
    g.id = id;
    g.number = n;
    p.groups.push(g);
  }
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle', 0, 0), dev('s1', 'stik-2j', 2000, 0, 'g1'), dev('s2', 'stik-2j', 4000, 0, 'g1'), dev('l', 'lampe', 2000, 2000, 'g2'), dev('a', 'afb-1', 3000, 2000, 'g2'));
  const cab = (id: string, from: string, to: string, g: string, preset = 'pvik-3g1.5') => {
    const a = s.devices.find((d) => d.id === from)!;
    const b = s.devices.find((d) => d.id === to)!;
    const c = newCable([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], preset);
    Object.assign(c, { id, fromDeviceId: from, toDeviceId: to, groupId: g });
    s.cables.push(c);
  };
  cab('c1', 't', 's1', 'g1', 'pvik-3g2.5');
  cab('c2', 's1', 's2', 'g1', 'pvik-3g2.5');
  cab('c3', 't', 'l', 'g2');
  cab('c4', 'l', 'a', 'g2');
  return p;
}

describe('filter og "vis på tegningen"', () => {
  it('materialelinjer kender deres kabler og symboler', () => {
    const p = house();
    const lines = buildMaterials(p);
    const k25 = lines.find((l) => l.name === 'PVIK 3G2,5')!;
    expect(k25.refs!.map((r) => r.id).sort()).toEqual(['c1', 'c2']);
    expect(k25.refs!.every((r) => r.kind === 'cable' && r.sheetId === p.sheets[0].id)).toBe(true);
    const stik = lines.filter((l) => l.refs!.some((r) => r.id === 's1'));
    expect(stik.length).toBeGreaterThan(0);
    // Clips til kablet peger også på kablet
    const clips = lines.find((l) => l.category === 'Fastgørelse' && l.name.includes('PVIK 3G1,5'));
    if (clips) expect(clips.refs!.map((r) => r.id).sort()).toEqual(['c3', 'c4']);
    // Tavlens linjer kommer ikke fra tegningen
    expect(lines.filter((l) => l.category === 'Tavle').every((l) => l.refs!.length === 0)).toBe(true);
  });

  it('kabeltype, symboltype og gruppe', () => {
    const p = house();
    const s = p.sheets[0];
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(filterMatch(p, s, EMPTY_FILTER)).toBeNull();
    const m1 = filterMatch(p, s, { ...EMPTY_FILTER, cableTypes: ['PVIK 3G2,5|Cu'] })!;
    expect([...m1.cables].sort()).toEqual(['c1', 'c2']);
    expect(m1.devices.size).toBe(0);
    const m2 = filterMatch(p, s, { ...EMPTY_FILTER, symbolIds: ['stik-2j'], cableTypes: ['PVIK 3G1,5|Cu'] })!;
    expect([...m2.devices].sort()).toEqual(['s1', 's2']);
    expect([...m2.cables].sort()).toEqual(['c3', 'c4']);
    // Gruppe: både kabler og symboler, tavlen tæller med
    const m3 = filterMatch(p, s, { ...EMPTY_FILTER, groupIds: ['g2'] })!;
    expect([...m3.devices].sort()).toEqual(['a', 'l', 't']);
    expect([...m3.cables].sort()).toEqual(['c3', 'c4']);
    // Gruppe OG type
    const m4 = filterMatch(p, s, { ...EMPTY_FILTER, groupIds: ['g1'], cableTypes: ['PVIK 3G1,5|Cu'] })!;
    expect(m4.cables.size).toBe(0);
    expect(filterSummary(p, { ...EMPTY_FILTER, groupIds: ['g1'], cableTypes: ['PVIK 3G1,5|Cu'] })).toBe('PVIK 3G1,5 i Gr. 1');
  });

  it('materialelinje som filter', () => {
    const p = house();
    const k25 = buildMaterials(p).find((l) => l.name === 'PVIK 3G2,5')!;
    const m = filterMatch(p, p.sheets[0], { ...EMPTY_FILTER, materialKeys: [k25.key] })!;
    expect([...m.cables].sort()).toEqual(['c1', 'c2']);
    const o = filterOptions(p);
    expect(o.cableTypes.map((x) => `${x.label}:${x.count}`)).toEqual(['PVIK 3G1,5:2', 'PVIK 3G2,5:2']);
    expect(o.groups.find((g) => g.value === 'g1')?.count).toBe(4);
    expect(o.materials.some((x) => x.value === k25.key && x.count === 2)).toBe(true);
  });
});
