import { describe, expect, it } from 'vitest';
import { applyPlan } from '../src/plan/generate';
import { addFreeRoom } from '../src/plan/free';
import { newProject } from '../src/model/defaults';
import { polygonArea } from '../src/model/geometry';
import type { Device, Sheet } from '../src/model/types';

function sheetWithPlan(): Sheet {
  const s = newProject('t').sheets[0];
  s.plan = {
    rooms: [{ id: 'A', name: 'Værelse', type: 'almindeligt', widthMm: 4000, depthMm: 3000 }],
    links: [],
    interiorMm: 110,
    exteriorMm: 350,
    rectangular: false,
    origin: { x: 0, y: 0 },
    wallIds: [],
  };
  applyPlan(s);
  return s;
}

describe('rum i fri hånd og vægtype pr. side', () => {
  it('en side kan gøres til indervæg', () => {
    const s = sheetWithPlan();
    const east = () => s.walls.find((w) => s.plan!.wallRefs?.[w.id]?.includes('side:A:e'))!;
    expect(east().kind).toBe('ydervæg');
    expect(east().thicknessMm).toBe(350);
    s.plan!.rooms[0].sideWalls = { e: { kind: 'indervæg' } };
    applyPlan(s);
    expect(east().kind).toBe('indervæg');
    expect(east().thicknessMm).toBe(110);
    // Rummet er stadig 4000 × 3000 indvendigt
    expect(polygonArea(s.rooms[0].points)).toBe(4000 * 3000);
    // Låst tykkelse
    s.plan!.rooms[0].sideWalls = { e: { kind: 'indervæg', lockedMm: 150 } };
    applyPlan(s);
    expect(east().thicknessMm).toBe(150);
  });

  it('rum i fri hånd: indvendigt areal som tegnet, genbruger planens væg og følger med, når planen ændres', () => {
    const s = sheetWithPlan();
    s.plan!.rooms[0].sideWalls = { e: { kind: 'indervæg' } };
    applyPlan(s);
    // Den østlige væg: inderside x = 4000, yderside x = 4110. Skævt rum øst for den.
    const pts = [
      { x: 4110, y: 0 },
      { x: 7000, y: 0 },
      { x: 7600, y: 2000 },
      { x: 4110, y: 3000 },
    ];
    const room = addFreeRoom(s, pts, { name: 'Bryggers', type: 'bryggers', kind: 'ydervæg', thicknessMm: 300 });
    expect(polygonArea(room.points)).toBe(polygonArea(pts));
    expect(room.wallIds).toHaveLength(3); // den fjerde side er planens væg
    expect(room.anchor).toMatchObject({ cell: 'A', side: 'e', face: 4110, along: 0 });
    // Et symbol i det fri rum
    const d: Device = { id: 'd', symbolId: 'stik-2j', x: 6000, y: 1000, rotationDeg: 0, mirrored: false, label: '', props: {} };
    s.devices.push(d);
    const wallsBefore = s.walls.filter((w) => room.wallIds!.includes(w.id)).map((w) => ({ ...w.a }));
    // Planens rum bliver 500 mm bredere → det fri rum flyttes 500 mm mod øst
    s.plan!.rooms[0].widthMm = 4500;
    applyPlan(s);
    const r2 = s.rooms.find((r) => r.id === room.id)!;
    expect(r2.points[0]).toEqual({ x: 4610, y: 0 });
    expect(polygonArea(r2.points)).toBe(polygonArea(pts));
    const wallsAfter = s.walls.filter((w) => room.wallIds!.includes(w.id)).map((w) => ({ ...w.a }));
    wallsAfter.forEach((p, i) => expect(p.x - wallsBefore[i].x).toBeCloseTo(500));
    expect(s.devices.find((x) => x.id === 'd')!.x).toBe(6500);
    expect(r2.anchor!.face).toBe(4610);
  });
});
