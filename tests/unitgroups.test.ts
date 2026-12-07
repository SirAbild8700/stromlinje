import { describe, expect, it } from 'vitest';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';
import { planWiring } from '../src/wiring/auto';
import { simulate } from '../src/wiring/simulate';
import { combine } from '../src/assembly/check';
import { combineToOne, mergeCombo, splitUnit } from '../src/assembly/merge';
import { countOldCombos, mergeAllCombos } from '../src/assembly/convert';
import { standardKit } from '../src/assembly/catalog';
import { deviceGroupIds, inGroup, sheetUnits, unitGroupId } from '../src/assembly/units';
import { calcGroup } from '../src/calc/dimension';
import { runRules } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { filterMatch } from '../src/filter/filter';
import { EMPTY_FILTER } from '../src/filter/types';

function project(): Project {
  const p = newProject('t');
  for (const [id, num, rating] of [
    ['g1', '1', 10],
    ['g3', '3', 13],
  ] as const) {
    const g = newGroup([]);
    g.id = id;
    g.number = num;
    g.name = id === 'g1' ? 'Lys' : 'Stik';
    g.phase = 'L1';
    g.protection = { type: 'MCB', curve: 'B', ratingA: rating, poles: 1 };
    g.rcd = { present: true, ratingMa: 30, type: 'A' };
    p.groups.push(g);
  }
  return p;
}
const dev = (id: string, symbolId: string, x: number, y: number, extra: Partial<Device> = {}): Device => ({
  id,
  symbolId,
  x,
  y,
  rotationDeg: 0,
  mirrored: false,
  label: id,
  props: {},
  ...extra,
});
function cable(p: Project, id: string, from: string, to: string, groupId: string) {
  const s = p.sheets[0];
  const a = s.devices.find((d) => d.id === from)!;
  const b = s.devices.find((d) => d.id === to)!;
  const c = newCable([{ x: a.x, y: a.y }, { x: b.x, y: b.y }]);
  c.id = id;
  c.fromDeviceId = from;
  c.toDeviceId = to;
  c.groupId = groupId;
  s.cables.push(c);
}

/** Afbryder (lysgruppen) og stikkontakt (stikgruppen) i samme ramme – først som to symboler, så samlet. */
function setup() {
  const p = project();
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle', 0, 0), dev('a', 'afb-1', 2000, 0, { groupId: 'g1' }), dev('k', 'stik-1j', 2000, 0, { groupId: 'g3' }), dev('l', 'lampe', 2000, 2000, { groupId: 'g1' }));
  for (const d of s.devices) if (d.symbolId !== 'tavle' && d.symbolId !== 'lampe') d.assembly = standardKit(d.symbolId);
  combine(s, ['a', 'k']);
  cable(p, 'c1', 't', 'a', 'g1');
  cable(p, 'c2', 't', 'k', 'g3');
  cable(p, 'c3', 'a', 'l', 'g1');
  const keep = mergeCombo(s, s.devices.find((d) => d.id === 'a')!.assembly!.combo!.id)!;
  return { p, s, keep, d: s.devices.find((x) => x.id === keep)! };
}

describe('indsatser med egen gruppe (v0.26)', () => {
  it('"Saml" beholder stikkets gruppe på indsatsen', () => {
    const { d } = setup();
    const unit = d.assembly!.parts.find((x) => x.fn)!;
    expect(d.groupId).toBe(d.id === 'a' ? 'g1' : 'g3');
    expect(unit.groupId).toBe(d.id === 'a' ? 'g3' : 'g1');
    expect(unitGroupId(d, unit.uid)).toBe(unit.groupId);
    expect(deviceGroupIds(d).sort()).toEqual(['g1', 'g3']);
    expect(inGroup(d, 'g3') && inGroup(d, 'g1')).toBe(true);
  });

  it('ledere og simulering: stikket har fase fra sin egen gruppe', () => {
    const { p, s, d } = setup();
    const plan = planWiring(p, s);
    expect(plan.problems.filter((x) => x.level === 'fejl')).toEqual([]);
    const unit = d.assembly!.parts.find((x) => x.fn)!;
    const socketId = unit.fn === 'socket' ? `${d.id}/${unit.uid}` : d.id;
    const switchId = unit.fn === 'socket' ? d.id : `${d.id}/${unit.uid}`;
    const sim = (switches: Record<string, number>, mcbOff: string[]) => simulate(p, s, plan, { switches, mcbOff });
    const on = sim({ [switchId]: 1 }, []);
    expect(on.sockets.get(socketId)?.live).toBe(true);
    expect(on.lamps.get('l')).toBe(true);
    // Stikgruppen slået fra: stikket er dødt, lyset virker stadig
    const off3 = sim({ [switchId]: 1 }, ['g3']);
    expect(off3.sockets.get(socketId)?.live).toBe(false);
    expect(off3.lamps.get('l')).toBe(true);
    // Lysgruppen slået fra: stikket har stadig spænding
    const off1 = sim({ [switchId]: 1 }, ['g1']);
    expect(off1.sockets.get(socketId)?.live).toBe(true);
    expect(off1.lamps.get('l')).toBe(false);
  });

  it('beregning og regeltjek tæller stikket i stikgruppen', () => {
    const { p, s, d } = setup();
    expect(sheetUnits(s).filter((x) => x.symbolId.startsWith('stik')).map((x) => x.groupId)).toEqual(['g3']);
    const T = defaultTables();
    const g3 = calcGroup(p, p.groups.find((g) => g.id === 'g3')!, T);
    const g1 = calcGroup(p, p.groups.find((g) => g.id === 'g1')!, T);
    expect(g3.kind).toBe('stikkontakter');
    expect(g1.kind).not.toBe('stikkontakter');
    // Sikring foran stikkontakter: 13 A på stikgruppen er OK; flyttes stikket til lysgruppen med 10 A, også OK – men 20 A giver fejl
    p.groups.find((g) => g.id === 'g3')!.protection.ratingA = 20;
    const fuse = runRules(p, T).find((r) => r.rule.id === 'socket-fuse')!;
    expect(fuse.status).toBe('fejl');
    expect(fuse.findings.find((f) => f.level === 'fejl')!.items[0].ref.id).toBe(d.id);
  });

  it('filter efter gruppe finder symbolet, når en indsats har gruppen', () => {
    const { p, s, d } = setup();
    const other = d.groupId === 'g1' ? 'g3' : 'g1';
    const m = filterMatch(p, s, { ...EMPTY_FILTER, groupIds: [other] })!;
    expect(m.devices.has(d.id)).toBe(true);
  });

  it('"Saml til ét symbol" og "Gør til eget symbol" går frem og tilbage', () => {
    const p = project();
    const s = p.sheets[0];
    s.devices.push(dev('k', 'stik-2j', 2000, 0, { groupId: 'g3' }), dev('a', 'afb-1', 2000, 0, { groupId: 'g1', controls: ['l'] }), dev('l', 'lampe', 2000, 2000, { groupId: 'g1' }));
    for (const d of s.devices) if (d.symbolId !== 'lampe') d.assembly = standardKit(d.symbolId);
    const keep = combineToOne(s, ['k', 'a'])!;
    expect(s.devices.filter((d) => d.symbolId !== 'lampe').length).toBe(1);
    const d = s.devices.find((x) => x.id === keep)!;
    expect(d.assembly!.combo).toBeUndefined();
    const unit = d.assembly!.parts.find((x) => x.fn)!;
    // Ud igen: samme symboltype og gruppe, og afbryderen styrer stadig lampen
    const id = splitUnit(s, keep, unit.uid!, { sizeMm: 300 })!;
    const nd = s.devices.find((x) => x.id === id)!;
    const back = keep === 'a' ? 'stik-2j' : 'afb-1';
    expect(nd.symbolId).toBe(back);
    expect(nd.groupId).toBe(keep === 'a' ? 'g3' : 'g1');
    if (back === 'afb-1') expect(nd.controls).toEqual(['l']);
    expect(d.assembly!.parts.some((x) => x.fn)).toBe(false);
  });

  it('gamle fælles rammer laves om til ét symbol ved åbning', () => {
    const p = project();
    const s = p.sheets[0];
    s.devices.push(
      dev('a', 'afb-1', 2000, 0, { groupId: 'g1', label: '', controls: ['l'] }),
      dev('k', 'stik-2j', 2000, 0, { groupId: 'g3', label: 'S12' }),
      dev('b', 'afb-korr', 4000, 0, { groupId: 'g1', label: '' }),
      dev('t1', 'afb-tryk', 4000, 0, { groupId: 'g1', label: '' }),
      dev('l', 'lampe', 2000, 2000, { groupId: 'g1' }),
    );
    for (const d of s.devices) if (d.symbolId !== 'lampe') d.assembly = standardKit(d.symbolId);
    combine(s, ['a', 'k']);
    combine(s, ['b', 't1']);
    cable(p, 'c2', 'k', 'l', 'g1');
    expect(countOldCombos(p)).toBe(2);
    const lines = mergeAllCombos(p);
    expect(lines.length).toBe(2);
    expect(lines.some((x) => x.includes('(S12)'))).toBe(true);
    expect(countOldCombos(p)).toBe(0);
    expect(s.devices.length).toBe(3);
    // Kablet går nu til det samlede symbol, og stikket har stadig sin gruppe
    const one = s.devices.find((d) => d.id === 'a' || d.id === 'k')!;
    expect(s.cables[0].fromDeviceId).toBe(one.id);
    expect(deviceGroupIds(one).sort()).toEqual(['g1', 'g3']);
    expect(one.label).toBe('S12');
  });
});
