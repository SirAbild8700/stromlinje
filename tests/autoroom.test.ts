import { describe, expect, it } from 'vitest';
import { roomFromWalls } from '../src/model/autoroom';
import { newSheet } from '../src/model/defaults';
import { polygonArea } from '../src/model/geometry';
import type { Sheet } from '../src/model/types';

function sheetWith(walls: [number, number, number, number, number][]): Sheet {
  const s = newSheet('t');
  walls.forEach(([ax, ay, bx, by, t], i) => s.walls.push({ id: 'w' + i, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, kind: 'indervæg' }));
  return s;
}

const box = (x: number, y: number, w: number, h: number, t: number): [number, number, number, number, number][] => [
  [x, y, x + w, y, t],
  [x + w, y, x + w, y + h, t],
  [x + w, y + h, x, y + h, t],
  [x, y + h, x, y, t],
];

describe('rum ud fra vægge', () => {
  it('finder et rektangulært rum langs vægfladerne', () => {
    const poly = roomFromWalls(sheetWith(box(0, 0, 4000, 3000, 100)), { x: 2000, y: 1500 })!;
    expect(poly).toHaveLength(4);
    const xs = poly.map((p) => p.x).sort((a, b) => a - b);
    const ys = poly.map((p) => p.y).sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(50, 0);
    expect(xs[3]).toBeCloseTo(3950, 0);
    expect(ys[0]).toBeCloseTo(50, 0);
    expect(ys[3]).toBeCloseTo(2950, 0);
  });

  it('adskiller rum med en indervæg og ser bort fra døre', () => {
    const s = sheetWith([...box(0, 0, 6000, 4000, 350), [3000, 0, 3000, 4000, 110]]);
    const left = roomFromWalls(s, { x: 1000, y: 2000 })!;
    expect(polygonArea(left) / 1e6).toBeCloseTo(((3000 - 175 - 55) * (4000 - 350)) / 1e6, 1);
    const right = roomFromWalls(s, { x: 4000, y: 2000 })!;
    expect(polygonArea(right) / 1e6).toBeCloseTo(((3000 - 175 - 55) * (4000 - 350)) / 1e6, 1);
  });

  it('håndterer L-formede rum og skrå vægge', () => {
    const L = sheetWith([
      [0, 0, 5000, 0, 100],
      [5000, 0, 5000, 2000, 100],
      [5000, 2000, 2000, 2000, 100],
      [2000, 2000, 2000, 4000, 100],
      [2000, 4000, 0, 4000, 100],
      [0, 4000, 0, 0, 100],
    ]);
    const poly = roomFromWalls(L, { x: 1000, y: 1000 })!;
    expect(poly).toHaveLength(6);
    const diag = sheetWith([
      [0, 0, 4000, 0, 100],
      [4000, 0, 4000, 2000, 100],
      [4000, 2000, 2000, 4000, 100],
      [2000, 4000, 0, 4000, 100],
      [0, 4000, 0, 0, 100],
    ]);
    const d = roomFromWalls(diag, { x: 1000, y: 1000 })!;
    expect(d).toHaveLength(5);
  });

  it('returnerer intet, når området ikke er lukket', () => {
    const open = sheetWith([
      [0, 0, 4000, 0, 100],
      [4000, 0, 4000, 3000, 100],
      [4000, 3000, 0, 3000, 100],
    ]);
    expect(roomFromWalls(open, { x: 2000, y: 1500 })).toBeNull();
  });
});

import { wallPolygons } from '../src/model/walls';

describe('vægsamlinger', () => {
  it('laver geringssamling i et hjørne og lige frie ender', () => {
    const walls = [
      { id: 'a', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 }, thicknessMm: 200, kind: 'ydervæg' as const },
      { id: 'b', a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thicknessMm: 200, kind: 'ydervæg' as const },
    ];
    const p = wallPolygons(walls);
    const a = p.get('a')!;
    // Fri ende ved x=0: lige; hjørnet ved x=4000: ydre hjørne (4100,-100), indre (3900,100)
    expect(a.map((q) => [Math.round(q.x), Math.round(q.y)])).toEqual([
      [0, 100],
      [3900, 100],
      [4100, -100],
      [0, -100],
    ]);
  });
});
