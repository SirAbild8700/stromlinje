import { describe, expect, it } from 'vitest';
import { standardKit } from '../src/assembly/catalog';
import { assemblyIssues, combine, comboMembers, repairCombos, splitCombo } from '../src/assembly/check';
import { frontLayout } from '../src/assembly/front';
import { buildMaterials } from '../src/calc/materials';
import { newProject } from '../src/model/defaults';
import { parseProject, serializeProject } from '../src/io/projectFile';
import { deleteItems } from '../src/model/ops';
import type { Device } from '../src/model/types';

function dev(id: string, symbolId: string, x: number, h = 300): Device {
  return { id, symbolId, x, y: 100, rotationDeg: 0, mirrored: false, label: '', props: { mountingHeightMm: h }, assembly: standardKit(symbolId) };
}

describe('komponenter (indsats, ramme, underlag)', () => {
  it('har standardsæt med indsats, ramme og underlag', () => {
    const k = standardKit('stik-1j')!;
    expect(k.series).toBe('fuga');
    expect(k.parts.map((p) => p.role)).toEqual(['indsats', 'ramme', 'underlag']);
    expect(k.parts[0].elNumber).toBe('1017036338');
    expect(standardKit('afb-1')!.parts.map((p) => p.role)).toContain('tangent');
    expect(standardKit('lampe')).toBeUndefined();
  });

  it('finder manglende ramme, tangent og forkert rammestørrelse', () => {
    const p = newProject('t');
    const s = p.sheets[0];
    const a = dev('a', 'stik-1j', 0);
    a.assembly!.parts = a.assembly!.parts.filter((x) => x.role !== 'ramme');
    const b = dev('b', 'afb-1', 500);
    b.assembly!.parts = b.assembly!.parts.filter((x) => x.role !== 'tangent');
    const c = dev('c', 'stik-1j', 1000);
    c.assembly!.parts.find((x) => x.role === 'ramme')!.modules = 3;
    s.devices.push(a, b, c);
    expect(assemblyIssues(a, s).map((x) => x.level)).toContain('fejl');
    expect(assemblyIssues(b, s).some((x) => x.message.includes('tangent'))).toBe(true);
    expect(assemblyIssues(c, s).some((x) => x.message.includes('blindafdækning'))).toBe(true);
    const ok = dev('d', 'stik-2j', 1500);
    s.devices.push(ok);
    expect(assemblyIssues(ok, s)).toEqual([]);
  });

  it('samler stikkontakt og afbryder i én ramme og deler den op igen', () => {
    const p = newProject('t');
    const s = p.sheets[0];
    s.devices.push(dev('sw', 'afb-1', 100), dev('st', 'stik-1j', 0));
    expect(combine(s, ['sw', 'st'])).toBe(true);
    const id = s.devices[0].assembly!.combo!.id;
    const m = comboMembers(s, id);
    // Set forfra (man står ved væggen og kigger mod den) er venstre mod øst, når symbolet vender mod syd.
    expect(m.map((d) => d.id)).toEqual(['sw', 'st']);
    const lead = m[0];
    const frame = lead.assembly!.parts.find((x) => x.role === 'ramme')!;
    // Ved siden af hinanden: 2 × 1½ modul, og afbryderen (1 modul) får ½ modul blindafdækning
    expect(frame.modules).toBeCloseTo(3, 6);
    expect(frame.positions).toBe(2);
    expect(m[0].assembly!.parts.find((x) => x.role === 'blind')?.modules).toBeCloseTo(0.5, 6);
    expect(m[1].assembly!.parts.some((x) => x.role === 'ramme')).toBe(false);
    for (const d of m) expect(assemblyIssues(d, s)).toEqual([]);
    // Forsiden: to pladser side om side i én ramme
    const f = frontLayout(m, 'vandret');
    expect(f.slots).toHaveLength(3); // afbryder + blind i første plads, stikkontakt i anden
    const swSlot = f.slots.find((x) => x.deviceId === 'sw')!;
    const stSlot = f.slots.find((x) => x.deviceId === 'st')!;
    expect(stSlot.x).toBeGreaterThan(swSlot.x);
    expect(f.hasFrame).toBe(true);
    // Materialeliste: én ramme og ét underlag
    const mats = buildMaterials(p);
    expect(mats.filter((l) => l.name.startsWith('Ramme'))).toHaveLength(1);
    expect(mats.find((l) => l.name.startsWith('Ramme'))!.quantity).toBe(1);
    splitCombo(s, id);
    expect(s.devices.every((d) => !d.assembly!.combo && d.assembly!.parts.some((x) => x.role === 'ramme'))).toBe(true);
    for (const d of s.devices) expect(assemblyIssues(d, s)).toEqual([]);
  });

  it('dansk standard: modulerne ligger under hinanden; korrespondance + afbryder i én 2-modul ramme', () => {
    const p = newProject('t');
    const s = p.sheets[0];
    s.devices.push(dev('k', 'afb-korr', 0, 1100), dev('t', 'afb-tryk', 0, 1000));
    combine(s, ['k', 't']);
    const m = comboMembers(s, s.devices[0].assembly!.combo!.id);
    expect(m.map((d) => d.id)).toEqual(['k', 't']);
    const frame = m[0].assembly!.parts.find((x) => x.role === 'ramme')!;
    expect(frame.name).toBe('Ramme 2 modul');
    expect(frame.positions).toBe(1);
    const f = frontLayout(m, 'lodret');
    // To brede, lave pladser under hinanden (vandret vippe)
    expect(f.slots[0].w).toBeGreaterThan(f.slots[0].h);
    expect(f.slots[1].y).toBeGreaterThan(f.slots[0].y);
    expect(f.slots[1].x).toBeCloseTo(f.slots[0].x, 6);
    // Kan stilles ved siden af hinanden
    m[0].assembly!.insertDir = 'vandret';
    const g = frontLayout(m, 'lodret');
    expect(g.slots[0].h).toBeGreaterThan(g.slots[0].w);
    expect(g.slots[1].x).toBeGreaterThan(g.slots[0].x);
  });

  it('rydder op, når en komponent i en fælles ramme slettes', () => {
    const p = newProject('t');
    const s = p.sheets[0];
    s.devices.push(dev('a', 'stik-1j', 0), dev('b', 'stik-1j', 100), dev('c', 'stik-1j', 200));
    combine(s, ['a', 'b', 'c']);
    const leader = s.devices.find((d) => d.assembly?.combo?.leader)!.id;
    deleteItems(s, [{ kind: 'device', id: leader }]);
    const rest = s.devices;
    expect(rest.filter((d) => d.assembly?.combo?.leader)).toHaveLength(1);
    expect(rest.find((d) => d.assembly?.combo?.leader)!.assembly!.parts.find((x) => x.role === 'ramme')!.modules).toBeCloseTo(3, 6);
    deleteItems(s, [{ kind: 'device', id: rest[0].id }]);
    expect(s.devices[0].assembly!.combo).toBeUndefined();
    expect(assemblyIssues(s.devices[0], s)).toEqual([]);
    repairCombos(s);
  });

  it('delene gemmes i projektfilen; ødelagte dele fjernes ved indlæsning', () => {
    const p = newProject('t');
    const s = p.sheets[0];
    s.devices.push(dev('a', 'stik-1j', 0), dev('b', 'afb-1', 90));
    combine(s, ['a', 'b']);
    const back = parseProject(serializeProject(p)).sheets[0];
    expect(back.devices.map((d) => d.assembly?.combo?.leader)).toEqual(s.devices.map((d) => d.assembly?.combo?.leader));
    expect(back.devices[0].assembly?.parts.length).toBe(s.devices[0].assembly?.parts.length);
    const raw = JSON.parse(serializeProject(p));
    raw.sheets[0].devices[0].assembly = { series: 'fuga', parts: 'x' };
    raw.sheets[0].devices[1].assembly.parts.push(null, { role: 'ramme' });
    const bad = parseProject(JSON.stringify(raw)).sheets[0];
    expect(bad.devices[0].assembly).toBeUndefined();
    expect(bad.devices[1].assembly?.parts.length).toBe(s.devices[1].assembly!.parts.length);
  });
});
