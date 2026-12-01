import { describe, expect, it } from 'vitest';
import { calcGroup, cableIz, deriveCircuitKind, worstPath } from '../src/calc/dimension';
import { buildMaterials, materialsCsv } from '../src/calc/materials';
import { defaultTables } from '../src/calc/tables';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Device, Project } from '../src/model/types';

const T = defaultTables();

function dev(id: string, symbolId: string, x: number, y: number, groupId?: string, props: Device['props'] = {}): Device {
  return { id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', groupId, props };
}

function project(): Project {
  const p = newProject('Test');
  p.settings.wastePercent = 0;
  p.settings.supply.zeOhm = 0.3;
  const g = newGroup([]);
  g.id = 'g1';
  g.protection = { type: 'MCB', curve: 'B', ratingA: 13, poles: 1 };
  p.groups.push(g);
  const s = p.sheets[0];
  s.devices.push(dev('t', 'tavle', 0, 0), dev('a', 'stik-2j', 10000, 0, 'g1', { mountingHeightMm: 300 }), dev('b', 'stik-2j', 20000, 0, 'g1', { mountingHeightMm: 300 }));
  const c1 = newCable([{ x: 0, y: 0 }, { x: 10000, y: 0 }], 'pvik-3g1.5');
  c1.id = 'c1';
  c1.fromDeviceId = 't';
  c1.toDeviceId = 'a';
  c1.groupId = 'g1';
  c1.verticalAllowanceMm = 0;
  const c2 = newCable([{ x: 10000, y: 0 }, { x: 20000, y: 0 }], 'pvik-3g1.5');
  c2.id = 'c2';
  c2.fromDeviceId = 'a';
  c2.toDeviceId = 'b';
  c2.groupId = 'g1';
  c2.verticalAllowanceMm = 0;
  s.cables.push(c1, c2);
  return p;
}

describe('strømværdi', () => {
  it('slår op i tabellen og korrigerer for temperatur og samlet føring', () => {
    const p = project();
    const c = p.sheets[0].cables[0];
    const r = cableIz(c, 's', p.groups[0], T);
    expect(r.iz0).toBe(19.5); // PVC, 2 belastede, metode C, 1,5 mm²
    expect(r.iz).toBe(19.5);
    const r2 = cableIz({ ...c, ambientTempC: 40, groupedCircuits: 3 }, 's', p.groups[0], T);
    expect(r2.kTemp).toBeCloseTo(0.87);
    expect(r2.kGroup).toBeCloseTo(0.7);
    expect(r2.iz).toBeCloseTo(19.5 * 0.87 * 0.7, 1);
  });

  it('bruger PEX-tabel for N1XV og 3 belastede ledere for 3-faset (DS/HD 60364-5-52, tabel B.52.5)', () => {
    const p = project();
    const g = { ...p.groups[0], phase: '3-faset' as const };
    const c = { ...p.sheets[0].cables[0], spec: { ...p.sheets[0].cables[0].spec, type: 'N1XV', crossSectionMm2: 6 }, installMethod: 'D1' as const };
    const r = cableIz(c, 's', g, T);
    expect(r.insulation).toBe('XLPE');
    expect(r.loaded).toBe(3);
    expect(r.iz0).toBe(44);
    expect(cableIz({ ...c, installMethod: 'D2' }, 's', g, T).iz0).toBe(49);
  });

  it('bruger aluminiumtabellen og metode A1 for kabler i varmeisolering', () => {
    const p = project();
    const c = p.sheets[0].cables[0];
    const al = cableIz({ ...c, spec: { ...c.spec, conductor: 'Al', crossSectionMm2: 16 } }, 's', p.groups[0], T);
    expect(al.iz0).toBe(66); // tabel B.52.2, Al, metode C
    const ins = cableIz({ ...c, inThermalInsulation: true }, 's', p.groups[0], T);
    expect(ins.method).toBe('A1');
    expect(ins.iz0).toBe(14.5);
  });
});

describe('gruppeberegning', () => {
  it('finder vejen fra tavlen til fjerneste symbol', () => {
    const p = project();
    const path = worstPath(p, 'g1')!;
    expect(path.connected).toBe(true);
    expect(path.farthestDeviceId).toBe('b');
    expect(path.lengthM).toBeCloseTo(20);
    expect(path.lOverS).toBeCloseTo(20 / 1.5);
  });

  it('beregner spændingsfald og udkobling', () => {
    const p = project();
    p.groups[0].designCurrentA = 10;
    const r = calcGroup(p, p.groups[0], T);
    // u = 2 × 0,0225 × 20/1,5 × 10 = 6 V → 2,6 %
    expect(r.vdropPct).toBeCloseTo(2.6, 1);
    // Zs = 0,3 + 0,0225 × (20/1,5 + 20/1,5) = 0,9 Ω → Zs × Ia = 0,9 × 65 = 58,5 V ≤ 230 V
    expect(r.zsOhm).toBeCloseTo(0.9, 3);
    expect(r.ikMinA).toBe(256);
    expect(r.iaA).toBe(65);
    expect(r.checks.find((c) => c.id === 'ia')?.level).toBe('ok');
    expect(r.checks.find((c) => c.id === 'iz')?.level).toBe('ok');
    expect(r.kind).toBe('stikkontakter');
  });

  it('kræver RCD og bruger 0,4 s for stikkontaktgrupper op til 63 A', () => {
    const p = project();
    p.groups[0].rcd.present = false;
    const r = calcGroup(p, p.groups[0], T);
    expect(r.checks.find((c) => c.id === 'rcd')?.level).toBe('fejl');
    p.groups[0].protection.ratingA = 50;
    p.sheets[0].cables.forEach((c) => (c.spec.crossSectionMm2 = 16));
    p.groups[0].rcd.present = true;
    const r2 = calcGroup(p, p.groups[0], T);
    expect(r2.iaA).toBe(250); // B50: 5 × In, tabel 41.1 (0,4 s) gælder stadig
  });

  it('melder fejl, når sikringen er for stor til kablet', () => {
    const p = project();
    p.groups[0].protection.ratingA = 20;
    const r = calcGroup(p, p.groups[0], T);
    expect(r.checks.find((c) => c.id === 'iz')?.level).toBe('fejl');
    expect(r.status).toBe('fejl');
  });

  it('udleder belastning af effekter', () => {
    const p = project();
    p.sheets[0].devices[1].props.powerW = 2300;
    const r = calcGroup(p, p.groups[0], T);
    expect(r.ib).toBe(10);
    expect(r.ibSource).toBe('effekt');
  });

  it('genkender belysningskredse', () => {
    expect(deriveCircuitKind([dev('1', 'lampe', 0, 0), dev('2', 'afb-1', 0, 0)])).toBe('belysning');
  });
});

describe('materialeliste', () => {
  it('tæller symboler, kabler og tavlemateriel', () => {
    const p = project();
    const lines = buildMaterials(p);
    const stik = lines.find((l) => l.name === 'Stikkontakt 2-fag m/jord')!;
    expect(stik.quantity).toBe(2);
    const kabel = lines.find((l) => l.category === 'Kabler')!;
    expect(kabel.name).toBe('PVIK 3G1,5');
    expect(kabel.quantity).toBe(20);
    expect(lines.find((l) => l.name.startsWith('Automatsikring B13'))?.quantity).toBe(1);
  });

  it('beregner antal clips ud fra afstanden', () => {
    const p = project();
    p.sheets[0].cables[0].fastening = { method: 'kabelclips', horizontalSpacingMm: 500 };
    const clips = buildMaterials(p).find((l) => l.category === 'Fastgørelse')!;
    // c1: 10 m / 500 mm + 1 = 21; c2 uden afstand: tabellens største afstand 300 mm → 35
    expect(clips.quantity).toBe(21 + 35);
  });

  it('bruger rettelser og laver CSV', () => {
    const p = project();
    const key = buildMaterials(p).find((l) => l.category === 'Kabler')!.key;
    p.materials = { overrides: { [key]: { elNumber: '1234567' } }, extra: [{ id: 'x', elNumber: '7654321', name: 'Dåse; rund', quantity: 4, unit: 'stk' }] };
    const lines = buildMaterials(p);
    expect(lines.find((l) => l.key === key)!.elNumber).toBe('1234567');
    const csv = materialsCsv(lines);
    expect(csv).toContain('1234567;PVIK 3G1,5;20;m;Kabler');
    expect(csv).toContain('"Dåse; rund"');
  });
});
