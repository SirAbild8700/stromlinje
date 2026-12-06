import { describe, expect, it } from 'vitest';
import { newProject } from '../src/model/defaults';
import { angleDir, compassAngle, parseTypedInput, snapPoint } from '../src/canvas/snap';

const sheet = newProject('t').sheets[0];
const base = { sheet, grid: 0, snapGrid: false, snapObjects: false, radius: 10 };
const ang = (p: { x: number; y: number }) => Math.round(compassAngle({ x: 0, y: 0 }, p) * 1000) / 1000;

describe('vinkellås og indtastning', () => {
  it('låst til vandret/lodret: 90°-trin fra startpunktet', () => {
    const r = snapPoint({ x: 1000, y: -180 }, { ...base, origin: { x: 0, y: 0 }, angleStep: 90 });
    expect(ang(r.point)).toBe(0);
    expect(r.point.y).toBeCloseTo(0);
    const up = snapPoint({ x: 120, y: -900 }, { ...base, origin: { x: 0, y: 0 }, angleStep: 90 });
    expect(ang(up.point)).toBe(90);
  });

  it('Shift: 15°-trin', () => {
    // 32° → 30°
    const p = { x: Math.cos((32 * Math.PI) / 180) * 2000, y: -Math.sin((32 * Math.PI) / 180) * 2000 };
    expect(ang(snapPoint(p, { ...base, origin: { x: 0, y: 0 }, angleStep: 15 }).point)).toBe(30);
    // Uden lås: fri vinkel
    expect(ang(snapPoint(p, { ...base, origin: { x: 0, y: 0 }, angleStep: null }).point)).toBe(32);
  });

  it('gitteret runder længden af uden at ændre vinklen', () => {
    const p = { x: Math.cos((30 * Math.PI) / 180) * 2040, y: -Math.sin((30 * Math.PI) / 180) * 2040 };
    const r = snapPoint(p, { ...base, grid: 100, snapGrid: true, origin: { x: 0, y: 0 }, angleStep: 15 });
    expect(Math.round(Math.hypot(r.point.x, r.point.y))).toBe(2000);
    expect(ang(r.point)).toBe(30);
  });

  it('tastet længde og vinkel', () => {
    expect(parseTypedInput('3600')).toEqual({ len: 3600 });
    expect(parseTypedInput('3,6m')).toEqual({ len: 3600 });
    expect(parseTypedInput('3,6m<30')).toEqual({ len: 3600, angle: 30 });
    expect(parseTypedInput('360cmv45')).toEqual({ len: 3600, angle: 45 });
    expect(parseTypedInput('<120')).toEqual({ angle: 120 });
    expect(parseTypedInput('2m<-90')).toEqual({ len: 2000, angle: 270 });
    expect(parseTypedInput('2m<')).toEqual({ len: 2000 });
    expect(parseTypedInput('<')).toBeNull();
    expect(parseTypedInput('abc')).toBeNull();
    // 0° = øst, 90° = nord (op på tegningen, y nedad)
    expect(angleDir(0).x).toBeCloseTo(1);
    expect(angleDir(90).y).toBeCloseTo(-1);
  });
});
