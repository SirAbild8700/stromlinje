import { describe, expect, it } from 'vitest';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';
import { endKey, planWiring } from '../src/wiring/auto';
import { simulate } from '../src/wiring/simulate';
import { defaultCoreColors } from '../src/wiring/terminals';
import { combine } from '../src/assembly/check';
import { mergeCombo } from '../src/assembly/merge';
import { standardKit } from '../src/assembly/catalog';

function base(): Project {
  const p = newProject('t');
  const g = newGroup([]);
  g.id = 'g1';
  g.number = '1';
  g.phase = 'L1';
  g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
  g.rcd = { present: true, ratingMa: 30, type: 'A' };
  p.groups.push(g);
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
  groupId: 'g1',
  props: {},
  ...extra,
});
function cable(p: Project, id: string, from: string, to: string, preset = 'pvik-3g1.5') {
  const s = p.sheets[0];
  const a = s.devices.find((d) => d.id === from)!;
  const b = s.devices.find((d) => d.id === to)!;
  const c = newCable([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], preset);
  c.id = id;
  c.fromDeviceId = from;
  c.toDeviceId = to;
  c.groupId = 'g1';
  s.cables.push(c);
  return c;
}
const run = (p: Project, switches: Record<string, number> = {}) => {
  const plan = planWiring(p, p.sheets[0]);
  return { plan, sim: simulate(p, p.sheets[0], plan, { switches, mcbOff: [] }) };
};

describe('ledere og simulering', () => {
  it('standardfarver', () => {
    expect(defaultCoreColors(3, true)).toEqual(['brun', 'blå', 'gulgrøn']);
    expect(defaultCoreColors(4, true)).toEqual(['brun', 'sort', 'grå', 'gulgrøn']);
    expect(defaultCoreColors(5, true)).toEqual(['brun', 'sort', 'grå', 'blå', 'gulgrøn']);
  });

  it('tavle → stik → afbryder → lampe: lyset tænder og slukker, stikket har spænding', () => {
    const p = base();
    p.sheets[0].devices.push(dev('t', 'tavle', 0, 0), dev('s', 'stik-2j', 2000, 0), dev('a', 'afb-1', 3000, 0), dev('l', 'lampe', 3000, 2000));
    cable(p, 'c1', 't', 's');
    cable(p, 'c2', 's', 'a');
    cable(p, 'c3', 'a', 'l');
    const off = run(p);
    expect(off.plan.controls.get('a')?.out1).toEqual(['l']);
    expect(off.sim.lamps.get('l')).toBe(false);
    expect(off.sim.sockets.get('s')).toEqual({ live: true, swapped: false, pe: true });
    const on = run(p, { a: 1 });
    expect(on.sim.lamps.get('l')).toBe(true);
    expect(on.sim.tripped.size).toBe(0);
    expect(on.sim.issues.filter((x) => x.level !== 'info')).toEqual([]);
    // Ledere i c3: tilbageleder på brun, nul på blå, jord på gul/grøn
    expect(on.plan.cores.get('c3')!.map((k) => k.signal?.split('@')[0].split(':')[0])).toEqual(['S', 'N', 'PE']);
  });

  it('afbryderben (lampe ↔ afbryder): blå ommærkes som tilbageleder', () => {
    const p = base();
    p.sheets[0].devices.push(dev('t', 'tavle', 0, 0), dev('l', 'lampe', 3000, 0), dev('a', 'afb-1', 3000, 2000));
    cable(p, 'c1', 't', 'l');
    cable(p, 'c2', 'l', 'a');
    const { plan, sim } = run(p, { a: 1 });
    const c2 = plan.cores.get('c2')!;
    expect(c2[1].mark).toBe('brun');
    expect(c2[2].spare).toBe(true);
    expect(sim.lamps.get('l')).toBe(true);
    expect(sim.issues.filter((x) => x.level === 'fejl' || x.level === 'advarsel')).toEqual([]);
  });

  it('korrespondance med 4-leder: begge afbrydere skifter lyset', () => {
    const p = base();
    p.sheets[0].devices.push(dev('t', 'tavle', 0, 0), dev('l', 'lampe', 3000, 0), dev('k1', 'afb-korr', 2000, 1000), dev('k2', 'afb-korr', 4000, 1000));
    cable(p, 'c1', 't', 'l');
    cable(p, 'c2', 'l', 'k1', 'pvik-4g1.5');
    cable(p, 'c3', 'l', 'k2', 'pvik-4g1.5');
    const r = (a: number, b: number) => run(p, { k1: a, k2: b }).sim.lamps.get('l');
    expect(run(p).plan.stairs).toHaveLength(1);
    const s00 = r(0, 0);
    expect(r(1, 0)).toBe(!s00);
    expect(r(0, 1)).toBe(!s00);
    expect(r(1, 1)).toBe(s00);
  });

  it('for få ledere i et korrespondancekabel giver en advarsel', () => {
    const p = base();
    p.sheets[0].devices.push(dev('t', 'tavle', 0, 0), dev('l', 'lampe', 3000, 0), dev('k1', 'afb-korr', 2000, 1000), dev('k2', 'afb-korr', 4000, 1000));
    cable(p, 'c1', 't', 'l');
    cable(p, 'c2', 'l', 'k1');
    cable(p, 'c3', 'l', 'k2');
    expect(run(p).plan.problems.some((x) => x.message.includes('for få ledere'))).toBe(true);
  });

  it('kortslutning: tilbagelederen sat i lampens nul → sikringen slår fra', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle', 0, 0), dev('a', 'afb-1', 1000, 0), dev('l', 'lampe', 3000, 0));
    cable(p, 'c1', 't', 'a');
    cable(p, 'c2', 'a', 'l');
    const plan = planWiring(p, s);
    // Ret lampen i hånden: tilbagelederen (brun i c2) på N
    const ends = [...plan.ends.get('l')!].map(([k, to]) => {
      const [cableId, core] = k.split(':');
      return { cableId, core: +core, to: k === endKey('c2', 0) ? 'T:N' : to };
    });
    s.devices.find((d) => d.id === 'l')!.wiring = { ends, junctions: plan.junctions.get('l') ?? [] };
    const on = run(p, { a: 1 });
    expect(on.sim.tripped.get('g1')).toContain('Kortslutning');
    expect(on.sim.lamps.get('l')).toBe(false);
  });

  it('løs leder og manglende jord i stikkontakt', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle', 0, 0), dev('s', 'stik-1j', 1000, 0));
    cable(p, 'c1', 't', 's');
    s.devices[1].wiring = { ends: [{ cableId: 'c1', core: 0, to: 'T:L' }, { cableId: 'c1', core: 1, to: 'T:N' }], junctions: [] };
    const { sim } = run(p);
    expect(sim.issues.some((x) => x.message.includes('Løs leder') && x.message.includes('gul/grøn'))).toBe(true);
    expect(sim.issues.some((x) => x.message.includes('PE (jord) er ikke forbundet'))).toBe(true);
    expect(sim.sockets.get('s')?.pe).toBe(false);
  });

  it('afbryder i nullen opdages', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle', 0, 0), dev('a', 'afb-1', 1000, 0), dev('l', 'lampe', 3000, 0));
    cable(p, 'c1', 't', 'a');
    cable(p, 'c2', 'a', 'l');
    // Afbryderen sat i nullen: i afbryderen går blå (N) til L/1, brun (L) videre i en samleklemme
    s.devices[1].wiring = {
      ends: [
        { cableId: 'c1', core: 0, to: 'J:fase' },
        { cableId: 'c2', core: 0, to: 'J:fase' },
        { cableId: 'c1', core: 1, to: 'T:L' },
        { cableId: 'c2', core: 1, to: 'T:1' },
        { cableId: 'c1', core: 2, to: 'J:pe' },
        { cableId: 'c2', core: 2, to: 'J:pe' },
      ],
      junctions: [
        { id: 'fase', label: 'L' },
        { id: 'pe', label: 'PE' },
      ],
    };
    s.devices[2].wiring = {
      ends: [
        { cableId: 'c2', core: 0, to: 'T:L' },
        { cableId: 'c2', core: 1, to: 'T:N' },
        { cableId: 'c2', core: 2, to: 'T:PE' },
      ],
      junctions: [],
    };
    const { sim } = run(p, { a: 1 });
    expect(sim.lamps.get('l')).toBe(true);
    expect(sim.issues.some((x) => x.message.includes('bryder nullen'))).toBe(true);
  });

  it('Shelly bag afbryderen: relæet tænder lampen, når afbryderen er slået til', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle', 0, 0), dev('l', 'lampe', 3000, 0), dev('a', 'afb-1', 3000, 2000));
    const lamp = s.devices[1];
    lamp.smart = [{ id: 'm1', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['l'] }], inputs: [{ switchDeviceId: 'a' }] }];
    cable(p, 'c1', 't', 'l');
    cable(p, 'c2', 'l', 'a');
    const off = run(p);
    expect(off.sim.lamps.get('l')).toBe(false);
    const on = run(p, { a: 1 });
    expect(on.sim.lamps.get('l')).toBe(true);
    expect(on.sim.shellyOn.has('m1:1')).toBe(true);
    expect(on.plan.bridges.get('l')?.length).toBeGreaterThan(0);
  });

  it('korrespondance + trykknap i samme ramme med Shelly bag: trykknappen styrer udelampen', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(
      dev('t', 'tavle', 0, 0),
      dev('k2', 'afb-korr', 1000, 0, { props: { mountingHeightMm: 1100 } }),
      dev('tr', 'afb-tryk', 1000, 0, { props: { mountingHeightMm: 1000 } }),
      dev('l', 'lampe', 3000, 1000),
      dev('k1', 'afb-korr', 5000, 0),
      dev('u', 'lampe-ude', 1000, -1500),
    );
    for (const d of s.devices) d.assembly = standardKit(d.symbolId);
    expect(combine(s, ['k2', 'tr'])).toBe(true);
    const k2 = s.devices.find((d) => d.id === 'k2')!;
    k2.smart = [{ id: 'm1', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['u'] }], inputs: [{ switchDeviceId: 'tr', mode: 'tryk' }] }];
    cable(p, 'c1', 't', 'k2'); // L, N, PE til dåsen
    cable(p, 'c2', 'k2', 'l', 'pvik-5g1.5'); // trappeledere, nul, jord
    cable(p, 'c3', 'l', 'k1', 'pvik-4g1.5');
    cable(p, 'c4', 'k2', 'u'); // Shellyens udgang til udelampen
    const r0 = run(p);
    expect(r0.plan.links).toHaveLength(1);
    expect(r0.plan.problems.filter((x) => x.level !== 'info')).toEqual([]);
    expect(r0.sim.issues.filter((x) => x.level !== 'info').map((x) => x.message)).toEqual([]);
    expect(r0.sim.lamps.get('u')).toBe(false);
    // Trykknappen får fase fra korrespondancens dåse og sender den til Shellyens SW
    const link = r0.plan.links[0];
    const sigs = (r0.plan.cores.get(link.id) ?? []).filter((k) => !k.spare).map((k) => k.signal);
    expect(sigs).toEqual(expect.arrayContaining(['L@g1', 'S:tr:1']));
    const on = run(p, { tr: 1 });
    expect(on.sim.shellyOn.has('m1:1')).toBe(true);
    expect(on.sim.lamps.get('u')).toBe(true);
    // Trappelyset virker stadig fra begge korrespondancer og påvirkes ikke af trykknappen
    const l00 = run(p).sim.lamps.get('l');
    expect(run(p, { k2: 1 }).sim.lamps.get('l')).toBe(!l00);
    expect(run(p, { k1: 1, tr: 1 }).sim.lamps.get('l')).toBe(!l00);
  });

  it('samlet komponent: stikkontakt + afbryder i ét symbol – automatisk lus fra stikkets fase til afbryderen', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(dev('t', 'tavle', 0, 0), dev('k', 'stik-1j', 2000, 0), dev('l', 'lampe', 2000, 2000));
    const k = s.devices[1];
    k.assembly = {
      series: 'fuga',
      parts: [
        { role: 'indsats', name: 'Stikkontakt', modules: 1.5, face: 'stik-jord' },
        { role: 'indsats', name: 'Afbryder 1-polet', modules: 1, face: 'afbryder', fn: 'switch1', uid: 'a1' },
        { role: 'tangent', name: 'Tangent', modules: 1 },
        { role: 'ramme', name: 'Ramme 2½ modul', modules: 2.5, positions: 1 },
        { role: 'underlag', name: 'Indmuringsdåse', mount: 'indmuring' },
      ],
    };
    cable(p, 'c1', 't', 'k');
    cable(p, 'c2', 'k', 'l');
    const r0 = run(p);
    // Klemmer for begge enheder
    const bridges = r0.plan.bridges.get('k') ?? [];
    expect(bridges).toContainEqual(['T:L', 'T:a1/L']);
    expect(r0.plan.controls.get('k/a1')?.out1).toEqual(['l']);
    expect(r0.plan.problems.filter((x) => x.level !== 'info')).toEqual([]);
    expect(r0.sim.issues.filter((x) => x.level !== 'info').map((x) => x.message)).toEqual([]);
    expect(r0.sim.lamps.get('l')).toBe(false);
    expect(r0.sim.sockets.get('k')?.live).toBe(true);
    const on = run(p, { 'k/a1': 1 });
    expect(on.sim.lamps.get('l')).toBe(true);
    expect(on.sim.sockets.get('k')?.live).toBe(true);
    // Fjernes lusen i hånden, får afbryderen ingen fase
    k.wiring = { ends: [...(r0.plan.ends.get('k') ?? new Map())].map(([key, to]) => ({ cableId: key.split(':')[0], core: Number(key.split(':')[1]), to })), junctions: [], bridges: [] };
    const cut = run(p, { 'k/a1': 1 });
    expect(cut.sim.lamps.get('l')).toBe(false);
    expect(cut.sim.issues.some((x) => x.message.includes('Afbryder: L'))).toBe(true);
  });

  it('"Saml til ét symbol": korrespondance + trykknap bliver én komponent – Shelly og kabler følger med', () => {
    const p = base();
    const s = p.sheets[0];
    s.devices.push(
      dev('t', 'tavle', 0, 0),
      dev('k2', 'afb-korr', 1000, 0, { props: { mountingHeightMm: 1100 } }),
      dev('tr', 'afb-tryk', 1000, 0, { props: { mountingHeightMm: 1000 } }),
      dev('l', 'lampe', 3000, 1000),
      dev('k1', 'afb-korr', 5000, 0),
      dev('u', 'lampe-ude', 1000, -1500),
    );
    for (const d of s.devices) d.assembly = standardKit(d.symbolId);
    combine(s, ['k2', 'tr']);
    const k2 = s.devices.find((d) => d.id === 'k2')!;
    k2.smart = [{ id: 'm1', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['u'] }], inputs: [{ switchDeviceId: 'tr', mode: 'tryk' }] }];
    cable(p, 'c1', 't', 'k2');
    cable(p, 'c2', 'k2', 'l', 'pvik-5g1.5');
    cable(p, 'c3', 'l', 'k1', 'pvik-4g1.5');
    cable(p, 'c4', 'k2', 'u');
    const keep = mergeCombo(s, k2.assembly!.combo!.id);
    expect(keep).toBe('k2');
    expect(s.devices.map((d) => d.id)).not.toContain('tr');
    const merged = s.devices.find((d) => d.id === 'k2')!;
    expect(merged.assembly?.combo).toBeUndefined();
    const unit = merged.assembly!.parts.find((x) => x.fn === 'push')!;
    expect(unit.uid).toBeTruthy();
    expect(merged.smart![0].inputs[0].switchDeviceId).toBe(`k2/${unit.uid}`);
    const r0 = run(p);
    expect(r0.sim.issues.filter((x) => x.level !== 'info').map((x) => x.message)).toEqual([]);
    expect(r0.plan.links).toHaveLength(0);
    expect(r0.sim.lamps.get('u')).toBe(false);
    const on = run(p, { [`k2/${unit.uid}`]: 1 });
    expect(on.sim.lamps.get('u')).toBe(true);
    // Trappelyset virker stadig
    const l00 = r0.sim.lamps.get('l');
    expect(run(p, { k2: 1 }).sim.lamps.get('l')).toBe(!l00);
  });
});

