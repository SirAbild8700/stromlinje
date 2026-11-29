import { describe, expect, it } from 'vitest';
import { calcDcSupply, parallelLengthMm } from '../src/calc/dc';
import { calcGroup } from '../src/calc/dimension';
import { defaultTables } from '../src/calc/tables';
import { newCable, newDcSupply, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';

const T = defaultTables();

function dev(id: string, symbolId: string, x: number, y: number, props: Device['props'] = {}, dcSupplyId?: string): Device {
  return { id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props, dcSupplyId };
}

function project(): Project {
  const p = newProject('Test');
  p.settings.wastePercent = 0;
  const psu = newDcSupply([]);
  psu.id = 'psu';
  psu.ratedA = 1;
  p.dcSupplies = [psu];
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle', 0, 0), dev('a', 'sensor-pir', 10000, 0, { currentMa: 100 }, 'psu'), dev('b', 'sensor-egen', 15000, 0, { currentMa: 200, minVoltageV: 23.8 }, 'psu'));
  const c1 = newCable([{ x: 0, y: 0 }, { x: 10000, y: 0 }], 'liyy-2x0.5');
  Object.assign(c1, { id: 'c1', fromDeviceId: 't', toDeviceId: 'a', dcSupplyId: 'psu', lengthOverrideM: 10 });
  const c2 = newCable([{ x: 10000, y: 0 }, { x: 15000, y: 0 }], 'liyy-2x0.5');
  Object.assign(c2, { id: 'c2', fromDeviceId: 'a', toDeviceId: 'b', dcSupplyId: 'psu', lengthOverrideM: 5 });
  s.cables.push(c1, c2);
  return p;
}

describe('lavvolt (24 V DC)', () => {
  it('regner belastning, strøm i kablerne og spænding ved hver enhed', () => {
    const p = project();
    const r = calcDcSupply(p, p.dcSupplies![0], T);
    expect(r.boardFound).toBe(true);
    expect(r.loadA).toBeCloseTo(0.3, 6);
    expect(r.loadPct).toBeCloseTo(30, 6);
    const c1 = r.cables.find((c) => c.cableId === 'c1')!;
    const c2 = r.cables.find((c) => c.cableId === 'c2')!;
    expect(c1.currentA).toBeCloseTo(0.3, 6);
    expect(c2.currentA).toBeCloseTo(0.2, 6);
    // R = 2 · 0,0185 · L / 0,5
    expect(c1.dropV).toBeCloseTo(0.3 * 0.74, 4);
    expect(c2.dropV).toBeCloseTo(0.2 * 0.37, 4);
    expect(r.devices.find((d) => d.deviceId === 'a')!.voltageV).toBeCloseTo(24 - 0.222, 3);
    expect(r.devices.find((d) => d.deviceId === 'b')!.voltageV).toBeCloseTo(24 - 0.222 - 0.074, 3);
    expect(r.lowest!.deviceId).toBe('b');
    expect(c1.capacityA).toBe(3);
  });

  it('melder enheder uden forbindelse til tavlen', () => {
    const p = project();
    p.sheets[0].cables = p.sheets[0].cables.filter((c) => c.id !== 'c1');
    const r = calcDcSupply(p, p.dcSupplies![0], T);
    expect(r.devices.every((d) => d.voltageV === null)).toBe(true);
    expect(r.loadA).toBeCloseTo(0.3, 6);
  });

  it('lægger forsyningens effekt til den 230 V-gruppe, der føder den', () => {
    const p = project();
    const g = newGroup([]);
    g.id = 'g1';
    p.groups.push(g);
    p.dcSupplies![0].groupId = 'g1';
    p.dcSupplies![0].ratedA = 2.5;
    const c = calcGroup(p, g, T);
    // 24 V · 2,5 A / 0,88 ≈ 68 W → 0,3 A
    expect(c.ib).toBeCloseTo(0.3, 1);
  });

  it('måler parallel føring mellem to kabler', () => {
    const a = [{ x: 0, y: 0 }, { x: 2000, y: 0 }];
    const b = [{ x: 500, y: 40 }, { x: 1500, y: 40 }];
    const l = parallelLengthMm(a, b, 60);
    expect(l).toBeGreaterThan(1000);
    expect(l).toBeLessThan(1150);
    expect(parallelLengthMm(a, b, 30)).toBe(0);
  });
});

describe('lavvolt i regeltjek og materialeliste', () => {
  it('finder overbelastning, lav spænding og nærføring til 230 V', async () => {
    const { runRules } = await import('../src/calc/rules');
    const { buildMaterials } = await import('../src/calc/materials');
    const p = project();
    p.dcSupplies![0].ratedA = 0.25; // 0,3 A last → overbelastet
    const s = p.sheets[0];
    // 230 V-kabel i samme rør tæt på 24 V-kablet
    const pw = newCable([{ x: 0, y: 30 }, { x: 8000, y: 30 }], 'pvik-3g1.5');
    pw.id = 'pw';
    pw.routing = 'i installationsrør';
    s.cables.find((c) => c.id === 'c1')!.routing = 'i installationsrør';
    s.cables.push(pw);
    const runs = runRules(p, T);
    const st = (id: string) => runs.find((r) => r.rule.id === id)!;
    expect(st('lv-load').status).toBe('fejl');
    expect(st('lv-voltage').status).toBe('fejl'); // b har mindst 23,8 V, men får ca. 23,70 V
    expect(st('lv-separation').status).toBe('advarsel');
    expect(st('lv-supply').status).toBe('advarsel'); // ingen 230 V-gruppe angivet
    const mats = buildMaterials(p);
    expect(mats.some((l) => l.category === 'Tavle' && l.name.startsWith('Strømforsyning 24 V DC'))).toBe(true);
    expect(mats.filter((l) => l.category === 'Lavvolt og styring').length).toBe(2);
  });
});
