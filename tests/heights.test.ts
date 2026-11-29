import { describe, expect, it } from 'vitest';
import { cableLength } from '../src/model/cable';
import { defaultSettings, newCable, newProject, newSheet } from '../src/model/defaults';
import { cableRouteHeight, deviceCenterFromMountPoint, deviceHeight, deviceMountPoint, openingHeight, openingSill, sheetElevation } from '../src/model/heights';
import type { Device } from '../src/model/types';

const settings = { ...defaultSettings(), ceilingHeightMm: 2500, wastePercent: 0, symbolSizeMm: 300 };

function dev(id: string, x: number, y: number, rot: number, h?: number, symbolId = 'stik-1j'): Device {
  return { id, symbolId, x, y, rotationDeg: rot, mirrored: false, label: '', props: h === undefined ? {} : { mountingHeightMm: h } };
}

describe('højder', () => {
  it('bruger symbolets standardhøjde, hvis intet er angivet', () => {
    expect(deviceHeight(dev('a', 0, 0, 0), settings)).toBe(300);
    expect(deviceHeight(dev('a', 0, 0, 0, undefined, 'afb-1'), settings)).toBe(1050);
    expect(deviceHeight(dev('a', 0, 0, 0, 1200), settings)).toBe(1200);
  });

  it('placerer vægsymboler på vægfladen og kan regne tilbage', () => {
    const d = dev('a', 1500, 325, 180);
    const m = deviceMountPoint(d, settings);
    expect(m.x).toBeCloseTo(1500);
    expect(m.y).toBeCloseTo(175);
    const c = deviceCenterFromMountPoint(d, m, settings);
    expect(c.x).toBeCloseTo(1500);
    expect(c.y).toBeCloseTo(325);
  });

  it('giver døre og vinduer standardhøjder', () => {
    const o = { id: 'o', wallId: 'w', kind: 'vindue' as const, offsetMm: 0, widthMm: 1000, hingeRight: false, swingRight: false };
    expect(openingSill(o)).toBe(900);
    expect(openingHeight(o)).toBe(1200);
    expect(openingSill({ ...o, kind: 'dør' })).toBe(0);
  });

  it('stabler etager', () => {
    const p = newProject();
    p.sheets.push(newSheet('1. sal'));
    expect(sheetElevation(p, p.sheets[0])).toBe(0);
    expect(sheetElevation(p, p.sheets[1])).toBe(p.settings.ceilingHeightMm + 300);
    p.sheets[1].elevationMm = 3000;
    expect(sheetElevation(p, p.sheets[1])).toBe(3000);
  });
});

describe('kabellængde ud fra højder', () => {
  it('går lodret fra føringshøjden til hvert symbol', () => {
    const s = newSheet('A');
    s.devices.push(dev('d1', 0, 325, 180, 300), dev('d2', 4000, 325, 180, 1100));
    const c = newCable([
      { x: 0, y: 325 },
      { x: 4000, y: 325 },
    ]);
    c.fromDeviceId = 'd1';
    c.toDeviceId = 'd2';
    expect(cableRouteHeight(c, settings)).toBe(2300);
    const l = cableLength(c, settings, s);
    expect(l.verticalFromHeights).toBe(true);
    expect(l.verticalMm).toBe(2000 + 1200);
    expect(l.totalMm).toBe(4000 + 3200);
    c.routeHeightMm = 300;
    expect(cableLength(c, settings, s).verticalMm).toBe(0 + 800);
  });

  it('kabler i loftet går til loftshøjden', () => {
    const c = { ...newCable([{ x: 0, y: 0 }, { x: 1, y: 0 }]), routing: 'skjult i loft' as const };
    expect(cableRouteHeight(c, settings)).toBe(2500);
  });
});
