import { describe, expect, it } from 'vitest';
import { addMissing, canPlace, newBoard, orphanItems, suggestWiring } from '../src/board/autoplace';
import { boardHeat, boardSpace } from '../src/board/heat';
import { boardGeom, dragCorner, routeAll, terminalPos } from '../src/board/layout';
import { defaultTables } from '../src/calc/tables';
import { newDcSupply, newGroup, newProject } from '../src/model/defaults';
import type { Project } from '../src/model/types';

const T = defaultTables();

function project(): Project {
  const p = newProject('Test');
  p.settings.supply.phases = 3;
  p.settings.supply.mainFuseA = 25;
  p.rcdUnits = [{ id: 'r1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
  for (let i = 0; i < 6; i++) {
    const g = newGroup(p.groups);
    g.id = 'g' + i;
    g.rcdUnitId = 'r1';
    g.phase = (['L1', 'L2', 'L3'] as const)[i % 3];
    g.designCurrentA = 8;
    p.groups.push(g);
  }
  const k = newGroup(p.groups);
  k.id = 'gk';
  k.protection = { type: 'RCBO', curve: 'B', ratingA: 16, poles: 1 };
  k.rcdUnitId = undefined;
  p.groups.push(k);
  const psu = newDcSupply([]);
  psu.id = 'psu';
  psu.groupId = 'g0';
  p.dcSupplies = [psu];
  return p;
}

describe('tavledesign', () => {
  it('placerer komponenterne fra projektet uden overlap og med reserve', () => {
    const p = project();
    const b = newBoard(p);
    const kinds = b.items.map((i) => i.kind);
    expect(kinds.filter((k) => k === 'mcb')).toHaveLength(6);
    expect(kinds).toContain('rcbo');
    expect(kinds).toContain('rcd');
    expect(kinds).toContain('hovedafbryder');
    expect(kinds).toContain('psu');
    expect(kinds).toContain('pe-skinne');
    for (const a of b.items)
      for (const c of b.items)
        if (a !== c && a.row === c.row) expect(a.pos + a.width <= c.pos || c.pos + c.width <= a.pos).toBe(true);
    expect(b.items.every((i) => i.pos + i.width <= b.modulesPerRow && i.row < b.rows)).toBe(true);
    expect(boardSpace(b).reservePct).toBeGreaterThan(15);
    // RCD'en står foran sine automatsikringer
    const rcd = b.items.find((i) => i.kind === 'rcd')!;
    const first = b.items.find((i) => i.groupId === 'g0')!;
    expect(first.row === rcd.row && first.pos === rcd.pos + rcd.width).toBe(true);
    expect(canPlace(b, first.id, first.row, first.pos, 1)).toBe(true);
    expect(canPlace(b, first.id, rcd.row, rcd.pos, 1)).toBe(false);
  });

  it('finder manglende og forældede komponenter', () => {
    const p = project();
    const b = newBoard(p);
    const g = newGroup(p.groups);
    p.groups.push(g);
    const r = addMissing(b, p);
    expect(r.added).toBe(2); // ny gruppe med egen RCD: RCD + automatsikring
    p.groups = p.groups.filter((x) => x.id !== 'g5');
    expect(orphanItems(b, p).map((i) => i.groupId)).toEqual(['g5']);
  });

  it('foreslår ledere til gyldige klemmer og kamskinne til RCD-blokken', () => {
    const p = project();
    const b = newBoard(p);
    const s = suggestWiring(b, p);
    b.wires = s.wires;
    b.busbars = s.busbars;
    const g = boardGeom(b);
    expect(s.wires.length).toBeGreaterThan(20);
    expect(s.wires.every((w) => terminalPos(b, g, w.from) && terminalPos(b, g, w.to))).toBe(true);
    expect(s.busbars).toHaveLength(1);
    expect(s.busbars[0].phases).toBe(3);
    // Afgange for gruppe 1 i bunden: L, N og PE
    const out = s.wires.filter((w) => 'edge' in w.to && w.to.edge === 'bottom' && w.to.label === 'Gr. 1');
    expect(out.map((w) => w.kind).sort()).toEqual(['L1', 'N', 'PE']);
    expect(s.wires.some((w) => w.kind === 'DC+')).toBe(true);
  });

  it('fører lederne i alle fire stile', () => {
    const p = project();
    const b = newBoard(p);
    b.wires = suggestWiring(b, p).wires;
    for (const style of ['lige', 'bue', 'bundt', 'kanal'] as const) {
      b.style = style;
      b.ducts = style === 'kanal';
      const r = routeAll(b);
      expect(r.size).toBe(b.wires.length);
      for (const w of b.wires) expect(r.get(w.id)!.length).toBeGreaterThan(0);
      if (style === 'bundt' || style === 'kanal') {
        // Kun vandrette og lodrette stykker
        for (const x of r.values())
          for (let i = 1; i < x.points.length; i++) {
            const a = x.points[i - 1];
            const c = x.points[i];
            expect(Math.abs(a.x - c.x) < 0.01 || Math.abs(a.y - c.y) < 0.01).toBe(true);
          }
      }
    }
  });

  it('holder vinkelrette ledere vinkelrette, når et knækpunkt flyttes', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: -20 },
      { x: 100, y: -20 },
      { x: 100, y: 50 },
    ];
    const wps = dragCorner(pts, 2, { x: 130, y: -40 }, true);
    // Sidste stykke ned til klemmen er lodret, så x ligger fast; y følger med.
    expect(wps).toEqual([
      { x: 0, y: -40 },
      { x: 100, y: -40 },
    ]);
  });

  it('regner effekttab og temperatur', () => {
    const p = project();
    const b = newBoard(p);
    b.maxLossW = 30;
    const h = boardHeat(b, p, T);
    const mcb = h.items.find((i) => i.label.startsWith('1 '))!;
    // 2,5 W · 1 pol · (8/13)² ≈ 0,95 W
    expect(mcb.lossW).toBeCloseTo(2.5 * Math.pow(8 / 13, 2), 1);
    expect(h.totalW).toBeGreaterThan(5);
    expect(h.deltaT).toBeGreaterThan(0);
    expect(h.insideC).toBeCloseTo(25 + h.deltaT, 6);
    b.maxLossW = 1;
    expect(boardHeat(b, p, T).level).toBe('fejl');
    b.mounting = 'indbygget';
    expect(boardHeat(b, p, T).deltaT).toBeGreaterThan(h.deltaT);
  });
});

describe('tavle i 3D', () => {
  it('fører ledere bag skinnen og giver dem dybde', async () => {
    const { boardDepths, wire3d } = await import('../src/board/layout');
    const p = project();
    const b = newBoard(p);
    b.wires = suggestWiring(b, p).wires;
    b.style = 'bag';
    b.railStandoffMm = 30;
    const g = boardGeom(b);
    const routes = routeAll(b, g);
    const D = boardDepths(b);
    const behind = [...routes.values()].filter((r) => r.seg.includes('back'));
    expect(behind.length).toBeGreaterThan(5);
    expect(behind.every((r) => r.backD)).toBe(true);
    const r = behind[0];
    const pts = wire3d(b, g, r);
    expect(pts.some((q) => Math.abs(q.z - D.back) < 0.01)).toBe(true);
    // Bag skinnen ligger mellem bagpladen og skinnens bagside
    expect(D.back).toBeGreaterThan(D.plate);
    expect(D.back).toBeLessThan(D.railBack);
    // Lederen starter og slutter ved klemmernes dybde
    expect(pts[0].z === D.terminal || pts[0].y < 0).toBe(true);
    // Vinkelrette ledere i 3D: hvert stykke ændrer kun én akse
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const c = pts[i];
      const changed = [Math.abs(a.x - c.x) > 0.01, Math.abs(a.y - c.y) > 0.01, Math.abs(a.z - c.z) > 0.01].filter(Boolean).length;
      expect(changed).toBeLessThanOrEqual(1);
    }
  });

  it('lægger buede ledere hen over komponenterne i 3D', async () => {
    const { boardDepths, wire3d } = await import('../src/board/layout');
    const p = project();
    const b = newBoard(p);
    b.wires = suggestWiring(b, p).wires;
    b.style = 'bue';
    const g = boardGeom(b);
    const r = [...routeAll(b, g).values()][5];
    const pts = wire3d(b, g, r);
    const D = boardDepths(b);
    expect(Math.max(...pts.map((q) => q.z))).toBeCloseTo(D.over, 0);
  });
});
