import { describe, expect, it } from 'vitest';
import { calcGroup, typicalPowerW } from '../src/calc/dimension';
import { runRules } from '../src/calc/rules';
import { suggestMoves, supplyLoad } from '../src/calc/supply';
import { defaultTables } from '../src/calc/tables';
import { newGroup, newProject } from '../src/model/defaults';
import type { Device, Group, Project } from '../src/model/types';

const T = defaultTables();

function dev(id: string, symbolId: string, groupId: string, props: Device['props'] = {}): Device {
  return { id, symbolId, x: 0, y: 0, rotationDeg: 0, mirrored: false, label: '', groupId, props };
}

function group(p: Project, id: string, phase: Group['phase'], ratingA = 16): Group {
  const g = newGroup(p.groups);
  g.id = id;
  g.phase = phase;
  g.protection = { type: 'MCB', curve: 'B', ratingA, poles: 1 };
  p.groups.push(g);
  return g;
}

/** Bryggers: vaskemaskine, tørretumbler og opvaskemaskine på én 16 A-gruppe. */
function laundry(): Project {
  const p = newProject('t');
  group(p, 'g1', 'L1');
  p.sheets[0].devices.push(
    dev('v', 'vaskemaskine', 'g1', { powerW: 2200 }),
    dev('t', 'toerretumbler', 'g1', { powerW: 2500 }),
    dev('o', 'opvask', 'g1', { powerW: 2200 }),
  );
  return p;
}

describe('typisk og maks. effekt', () => {
  it('typisk effekt fra tabellen eller angivet på symbolet', () => {
    expect(typicalPowerW(dev('v', 'vaskemaskine', 'g', { powerW: 2200 }), T)).toBeCloseTo(990, 6);
    expect(typicalPowerW(dev('l', 'lampe', 'g', { powerW: 60 }), T)).toBe(60);
    expect(typicalPowerW(dev('v', 'vaskemaskine', 'g', { powerW: 2200, typicalPowerW: 700 }), T)).toBe(700);
    expect(typicalPowerW(dev('s', 'stik-2j', 'g'), T)).toBe(0);
  });

  it('gruppen holder med typisk effekt, og begge tal vises', () => {
    const p = laundry();
    const c = calcGroup(p, p.groups[0], T);
    // 990 + 1500 + 990 = 3480 W → 15,1 A; maks. 6900 W → 30 A
    expect(c.ib).toBe(15.1);
    expect(c.ibMax).toBe(30);
    const ch = c.checks.find((x) => x.id === 'ib')!;
    expect(ch.level).toBe('ok');
    expect(ch.detail).toContain('30,0 A hvis alt kører maks.');
    // På 13 A er det stadig for meget
    p.groups[0].protection.ratingA = 13;
    expect(calcGroup(p, p.groups[0], T).checks.find((x) => x.id === 'ib')!.level).toBe('fejl');
  });

  it('tofasede grupper regnes pr. fase', () => {
    const p = newProject('t');
    group(p, 'k', '2-faset');
    p.sheets[0].devices.push(dev('k1', 'kogeplade', 'k', { powerW: 7200, typicalPowerW: 7200 }));
    const c = calcGroup(p, p.groups[0], T);
    expect(c.ib).toBe(Math.round((7200 / 460) * 10) / 10);
  });
});

describe('samlet belastning og fasefordeling', () => {
  it('lægger grupperne sammen pr. fase og foreslår flytninger', () => {
    const p = laundry();
    p.settings.supply.phases = 3;
    p.settings.supply.mainFuseA = 25;
    group(p, 'g2', 'L1');
    group(p, 'g3', 'L1');
    group(p, 'el', '3-faset');
    p.sheets[0].devices.push(
      dev('ovn', 'ovn', 'g2', { powerW: 3500, typicalPowerW: 2300 }),
      dev('vp', 'varmepumpe', 'g3', { powerW: 2300 }),
      dev('bil', 'elbil', 'el', { powerW: 6900 }),
    );
    const calcs = new Map(p.groups.map((g) => [g.id, calcGroup(p, g, T)]));
    const L = supplyLoad(p, calcs);
    expect(L.typical.L1).toBeCloseTo(15.1 + 10 + 10 + 10, 1);
    expect(L.typical.L2).toBe(10);
    expect(L.suggestion).not.toBeNull();
    expect(L.suggestion!.moves.length).toBe(2);
    expect(Math.max(...Object.values(L.suggestion!.after))).toBeLessThan(26);
    const rule = runRules(p, T).find((r) => r.rule.id === 'supply-load')!;
    expect(rule.findings.find((f) => f.message.startsWith('L1'))!.level).toBe('advarsel');
    expect(rule.findings.some((f) => f.message.startsWith('Bedre fasefordeling'))).toBe(true);
  });

  it('foreslår intet, når fordelingen allerede er god', () => {
    const g = (id: string, phase: 'L1' | 'L2' | 'L3', i: number) => ({ g: { id, number: id } as Group, i, phase });
    expect(suggestMoves({ L1: 10, L2: 9, L3: 10 }, [g('a', 'L1', 10), g('b', 'L2', 9), g('c', 'L3', 10)])).toBeNull();
  });
});
