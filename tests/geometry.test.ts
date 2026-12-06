import { describe, expect, it } from 'vitest';
import { dist, pointInPolygon, polygonArea, polygonCentroid, polylineLength, projectOnSegment, rotate, snapAngle } from '../src/model/geometry';

describe('geometri', () => {
  it('måler afstande og polylinjer', () => {
    expect(dist({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(polylineLength([{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 2000 }])).toBe(3000);
  });

  it('projicerer på linjestykke og klemmer til endepunkter', () => {
    const r = projectOnSegment({ x: 500, y: 300 }, { x: 0, y: 0 }, { x: 1000, y: 0 });
    expect(r.point).toEqual({ x: 500, y: 0 });
    expect(r.distance).toBe(300);
    expect(projectOnSegment({ x: -50, y: 0 }, { x: 0, y: 0 }, { x: 1000, y: 0 }).t).toBe(0);
  });

  it('beregner areal og tyngdepunkt for rum', () => {
    const sq = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    expect(polygonArea(sq) / 1e6).toBeCloseTo(12);
    expect(polygonCentroid(sq)).toEqual({ x: 2000, y: 1500 });
    expect(pointInPolygon({ x: 100, y: 100 }, sq)).toBe(true);
    expect(pointInPolygon({ x: 5000, y: 100 }, sq)).toBe(false);
  });

  it('drejer punkter og låser vinkler', () => {
    const p = rotate({ x: 1, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(1);
    const s = snapAngle({ x: 0, y: 0 }, { x: 1000, y: 80 }, 90);
    expect(s.y).toBeCloseTo(0);
    // Projiceret ind på den låste retning: en vandret væg slutter ud for musen
    expect(s.x).toBeCloseTo(1000);
  });
});
