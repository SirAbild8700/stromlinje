import { produce } from 'immer';
import { beforeEach, describe, expect, it } from 'vitest';
import { cacheStats, clearCache, groupCalcs, memo, sheetZones, wiringPlan } from '../src/calc/cache';
import { materialsFor, rulesFor } from '../src/calc/derived';
import { runRules } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';

const T = defaultTables();
const C = emptyCatalog();

const dev = (id: string, symbolId: string, x: number, y: number, groupId?: string): Device => ({
  id,
  symbolId,
  x,
  y,
  rotationDeg: 0,
  mirrored: false,
  label: '',
  groupId,
  props: {},
});

function house(): Project {
  const p = newProject('Cache');
  const g = newGroup([]);
  g.id = 'g1';
  p.groups.push(g);
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle', 0, 0), dev('s1', 'stik-1j', 3000, 0, 'g1'), dev('l1', 'lampe', 3000, 2000, 'g1'));
  s.cables.push({ ...newCable([{ x: 0, y: 0 }, { x: 3000, y: 0 }]), id: 'k1', fromDeviceId: 't', toDeviceId: 's1', groupId: 'g1' });
  return p;
}

beforeEach(() => clearCache());

describe('fælles cache (v0.27)', () => {
  it('memo genbruger ved samme ejer og afhængigheder og husker kun de seneste få', () => {
    const a = {};
    const b = {};
    let n = 0;
    const f = () => ++n;
    expect(memo(a, 'k', [1], f)).toBe(1);
    expect(memo(a, 'k', [1], f)).toBe(1);
    expect(memo(a, 'k', [2], f)).toBe(2);
    expect(memo(b, 'k', [2], f)).toBe(3);
    // a/[1] er stadig blandt de seneste tre
    expect(memo(a, 'k', [1], f)).toBe(1);
    for (let i = 0; i < 4; i++) memo({}, 'k', [], f);
    expect(memo(a, 'k', [1], f)).toBe(8);
  });

  it('regeltjekket og materialelisten regnes én gang pr. projektversion', () => {
    const p = house();
    const r1 = rulesFor(p, T, C);
    expect(rulesFor(p, T, C)).toBe(r1);
    // Gruppeberegningen fra regeltjekket genbruges af tavlesiden m.fl.
    const hits = cacheStats.hits;
    groupCalcs(p, T);
    expect(cacheStats.hits).toBe(hits + 1);
    const m1 = materialsFor(p, null, T, C);
    expect(materialsFor(p, null, T, C)).toBe(m1);

    // En ændring giver et nyt projekt → nye resultater, men samme indhold som uden cache
    const p2 = produce(p, (d) => {
      d.sheets[0].devices.push(dev('s2', 'stik-1j', 3000, 1000, 'g1'));
    });
    const r2 = rulesFor(p2, T, C);
    expect(r2).not.toBe(r1);
    expect(r2.map((r) => [r.rule.id, r.status, r.findings.length])).toEqual(runRules(p2, T).map((r) => [r.rule.id, r.status, r.findings.length]));
    expect(materialsFor(p2, null, T, C)).not.toBe(m1);
  });

  it('badezoner og forbindelsesplan gemmes pr. ark, så en ændring på et andet ark ikke regner dem igen', () => {
    const p = house();
    p.sheets.push({ ...p.sheets[0], id: 'ark2', name: 'Ark 2', devices: [], cables: [] });
    const z = sheetZones(p, p.sheets[0], T);
    const w = wiringPlan(p, p.sheets[0]);
    const p2 = produce(p, (d) => {
      d.sheets[1].devices.push(dev('x', 'stik-1j', 0, 0));
    });
    expect(p2.sheets[0]).toBe(p.sheets[0]);
    expect(sheetZones(p2, p2.sheets[0], T)).toBe(z);
    expect(wiringPlan(p2, p2.sheets[0])).toBe(w);
  });
});
