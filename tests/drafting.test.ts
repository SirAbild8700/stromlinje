/**
 * Mellemlagre midt i en ændring (v0.35.2): et resultat regnet ud fra en immer-kladde må ikke gemmes,
 * for kladden bliver ugyldig, når ændringen er færdig ("proxy that has been revoked").
 */
import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import { cacheStats, clearCache, memo } from '../src/calc/cache';
import { cacheable, drafting, isDrafting } from '../src/model/drafting';
import { newProject } from '../src/model/defaults';
import type { Sheet, Wall } from '../src/model/types';
import { roofGeom, ROOF_DEFAULTS } from '../src/roof/geometry';
import { useProject } from '../src/store/projectStore';

function roofed() {
  const p = newProject('t');
  const s = p.sheets[0];
  const W = (id: string, a: [number, number], b: [number, number]): Wall => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thicknessMm: 300, kind: 'ydervæg' });
  s.walls.push(W('n', [150, 150], [9850, 150]), W('e', [9850, 150], [9850, 7850]), W('s', [9850, 7850], [150, 7850]), W('w', [150, 7850], [150, 150]));
  s.roof = { ...ROOF_DEFAULTS };
  s.devices.push({ id: 'lu', symbolId: 'lampe-ude', x: 5000, y: -50, rotationDeg: 180, mirrored: false, label: '', props: {} });
  return p;
}

describe('mellemlagre og kladder', () => {
  it('taget regnet i en kladde gemmes ikke, selv når vægarrayet bliver det færdige', () => {
    const p = roofed();
    const next = produce(p, (d) => {
      // Som sletningen: et nyt array lægges ind og bliver det færdige array
      d.sheets[0].walls = d.sheets[0].walls.filter(() => true);
      expect(roofGeom(d.sheets[0] as Sheet, d.settings)?.trusses.length).toBe(12);
    });
    const g = roofGeom(next.sheets[0], next.settings)!;
    expect(g.roof.chordWidthMm).toBe(45);
    expect(() => JSON.stringify(g)).not.toThrow();
  });

  it('sletning gennem projektets store: taget kan læses bagefter (fejlen fra Fejllog.txt)', () => {
    useProject.getState().load(roofed(), null, null);
    useProject.getState().mutate((d) => void (d.sheets[0].devices = d.sheets[0].devices.filter((x) => x.id !== 'lu')));
    const { project } = useProject.getState();
    const g = roofGeom(project.sheets[0], project.settings)!;
    expect(g.trusses.map(() => g.roof.chordWidthMm)).toHaveLength(12);
  });

  it('memo gemmer ikke midt i en ændring, men gør bagefter', () => {
    clearCache();
    const owner = {};
    let n = 0;
    const f = () => memo(owner, 'test', [], () => ++n);
    drafting(() => {
      expect(isDrafting()).toBe(true);
      expect(cacheable(owner)).toBe(false);
      f();
      f();
    });
    expect(n).toBe(2);
    expect(isDrafting()).toBe(false);
    f();
    f();
    expect(n).toBe(3);
    expect(cacheStats.hits).toBe(1);
    // En kladde som ejer gemmes heller ikke
    produce({ a: { b: 1 } }, (d) => {
      memo(d.a, 'kladde', [], () => ++n);
      memo(d.a, 'kladde', [], () => ++n);
    });
    expect(n).toBe(5);
  });
});
