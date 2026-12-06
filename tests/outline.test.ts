import { describe, expect, it } from 'vitest';
import { wallsAroundOutline } from '../src/model/outline';
import { wallPolygons } from '../src/model/walls';
import { polygonArea } from '../src/model/geometry';
import type { Wall } from '../src/model/types';

const rect = (w: number, d: number, cw = true) => {
  const p = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: d },
    { x: 0, y: d },
  ];
  return cw ? p : p.reverse();
};

describe('vægge ud fra indvendige mål', () => {
  it('rektangel: væggenes inderside følger omridset (begge omløbsretninger)', () => {
    for (const cw of [true, false]) {
      const r = wallsAroundOutline({ walls: [] }, rect(4000, 3000, cw), { closed: true, kind: 'indervæg', thicknessMm: 100 });
      expect(r.walls).toHaveLength(4);
      // Midterlinjerne ligger 50 mm udenfor
      const xs = r.walls.flatMap((w) => [w.a.x, w.b.x]);
      const ys = r.walls.flatMap((w) => [w.a.y, w.b.y]);
      expect(Math.min(...xs)).toBe(-50);
      expect(Math.max(...xs)).toBe(4050);
      expect(Math.min(...ys)).toBe(-50);
      expect(Math.max(...ys)).toBe(3050);
    }
  });

  it('skæv figur: indvendigt areal = omridsets areal', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 5000, y: 0 },
      { x: 5000, y: 2000 },
      { x: 3000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const r = wallsAroundOutline({ walls: [] }, pts, { closed: true, kind: 'ydervæg', thicknessMm: 300 });
    expect(r.walls).toHaveLength(5);
    // Væggenes polygoner rører omridset: hvert hjørne i omridset er et hjørne i en vægpolygon
    const ws: Wall[] = r.walls.map((w, i) => ({ ...w, id: 'w' + i }));
    const polys = [...wallPolygons(ws).values()].flat();
    for (const p of pts) expect(polys.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1)).toBe(true);
    expect(polygonArea(pts)).toBe(5000 * 4000 - 2000 * 2000 / 2);
  });

  it('genbruger en eksisterende væg langs en side', () => {
    // Eksisterende væg (fx fra rumplanen) med flade langs x = 0 (midte x = -55, 110 mm)
    const existing: Wall = { id: 'plan', a: { x: -55, y: -500 }, b: { x: -55, y: 4000 }, thicknessMm: 110, kind: 'indervæg' };
    const r = wallsAroundOutline({ walls: [existing] }, rect(3000, 3000), { closed: true, kind: 'letvæg', thicknessMm: 95 });
    expect(r.reused).toEqual(['plan']);
    expect(r.walls).toHaveLength(3);
    // Nabovæggene ender i den genbrugte vægs midterlinje
    const ends = r.walls.flatMap((w) => [w.a, w.b]).filter((p) => Math.abs(p.x + 55) < 0.5);
    expect(ends).toHaveLength(2);
  });

  it('åben kæde: vægge kun langs de tegnede sider', () => {
    const r = wallsAroundOutline({ walls: [] }, [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2000 }], { closed: false, kind: 'indervæg', thicknessMm: 100 });
    expect(r.walls).toHaveLength(2);
    // Rummet ligger "indenfor" knækket (sydvest for hjørnet) → væggen nord for y = 0
    expect(r.walls[0].a.y).toBe(-50);
    expect(r.walls[1].a.x).toBe(3050);
  });
});
