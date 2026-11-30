import { describe, expect, it } from 'vitest';
import { parseProject, serializeProject } from '../src/io/projectFile';
import { cableLength } from '../src/model/cable';
import { newProject } from '../src/model/defaults';
import { cableRouteHeight } from '../src/model/heights';
import type { Device, Sheet, Wall } from '../src/model/types';
import { crossU, recessSpaceAt, roofGeom, ROOF_DEFAULTS, snapToTruss, soffitHeightAt, toLocal, zoneAt, zU } from '../src/roof/geometry';
import { syncRoofDevices } from '../src/roof/sync';

/** Hus 10 × 8 m udvendigt, ydervægge 300 mm. */
function house(): { p: ReturnType<typeof newProject>; s: Sheet } {
  const p = newProject('t');
  const s = p.sheets[0];
  const W = (id: string, a: [number, number], b: [number, number]): Wall => ({ id, a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] }, thicknessMm: 300, kind: 'ydervæg' });
  s.walls.push(W('n', [150, 150], [9850, 150]), W('e', [9850, 150], [9850, 7850]), W('s', [9850, 7850], [150, 7850]), W('w', [150, 7850], [150, 150]));
  p.settings.ceilingHeightMm = 2400;
  s.roof = { ...ROOF_DEFAULTS };
  return { p, s };
}

const dev = (id: string, symbolId: string, x: number, y: number, extra: Partial<Device> = {}): Device => ({
  id,
  symbolId,
  x,
  y,
  rotationDeg: 0,
  mirrored: false,
  label: '',
  props: {},
  ...extra,
});

describe('saddeltag', () => {
  it('omrids, kip og spær ud fra ydervæggene', () => {
    const { p, s } = house();
    const g = roofGeom(s, p.settings)!;
    expect(g.rect).toEqual({ x0: 0, y0: 0, x1: 10000, y1: 8000 });
    expect(g.axis).toBe('x');
    expect(g.notRectangular).toBe(false);
    // 9700 mm mellem gavlvæggenes midte, max 900 c/c → 11 fag, 12 spær
    expect(g.trusses.length).toBe(12);
    expect(g.spacing).toBeCloseTo(9700 / 11, 3);
    expect(g.trusses[0]).toBe(150);
    // Vægtop 2400 + 45 → underflange; kip: 4000 mm ind med 25°
    expect(g.Hb).toBe(2445);
    expect(zU(g, 4000)).toBeCloseTo(2445 + 120 + 4000 * Math.tan((25 * Math.PI) / 180), 6);
  });

  it('zoner og udhæng', () => {
    const { p, s } = house();
    const g = roofGeom(s, p.settings)!;
    expect(zoneAt(g, { x: 5000, y: 4000 })).toBe('inde');
    expect(zoneAt(g, { x: 5000, y: -250 })).toBe('tagfod');
    expect(zoneAt(g, { x: -200, y: 4000 })).toBe('gavl');
    expect(zoneAt(g, { x: 5000, y: -600 })).toBe('ude');
    // Vandret beklædning: samme højde hele vejen; mere plads tæt på muren
    expect(soffitHeightAt(g, { x: 5000, y: -100 })).toBe(soffitHeightAt(g, { x: 5000, y: -450 }));
    expect(recessSpaceAt(g, { x: 5000, y: -100 })).toBeGreaterThan(recessSpaceAt(g, { x: 5000, y: -450 }));
    expect(recessSpaceAt(g, { x: 5000, y: -450 })).toBeLessThan(40);
    expect(crossU(g, toLocal(g, { x: 5000, y: 8300 }).c)).toBe(-300);
  });

  it('dåser snapper til spær og får højden fra taget; udhæng sættes automatisk', () => {
    const { p, s } = house();
    s.devices.push(
      dev('u', 'daase', 1200, 3000, { roofMount: 'underflange' }),
      dev('o', 'daase', 2500, 1000, { roofMount: 'overflange' }),
      dev('spot', 'spot', 5000, -200),
      dev('lamp', 'lampe', 5000, 4000),
    );
    syncRoofDevices(s, p.settings);
    const g = roofGeom(s, p.settings)!;
    const [u, o, spot, lamp] = s.devices;
    // Underflange: på siden af spæret ved 150 + 882 = 1032
    expect(Math.abs(u.x - 1032) - (22.5 + 22.5)).toBeLessThan(1);
    expect(u.props.mountingHeightMm).toBe(Math.round(2445 + 60));
    // Overflange: højden afhænger af afstanden fra tagfoden
    expect(o.props.mountingHeightMm).toBeGreaterThan(u.props.mountingHeightMm!);
    expect(spot.roofMount).toBe('udhæng');
    expect(spot.props.mountingHeightMm).toBe(Math.round(g.zSoffit));
    expect(lamp.roofMount).toBeUndefined();
    // Flyttes spotten ind i huset, slipper den udhænget
    spot.y = 4000;
    syncRoofDevices(s, p.settings);
    expect(spot.roofMount).toBeUndefined();
    expect(spot.props.mountingHeightMm).toBe(2500);
    // Tagets mål ændres → dåsen følger
    s.roof!.ceilingBuildUpMm = 100;
    syncRoofDevices(s, p.settings);
    expect(u.props.mountingHeightMm).toBe(2400 + 100 + 60);
    expect(snapToTruss(roofGeom(s, p.settings)!, u)).toEqual({ x: u.x, y: u.y });
  });

  it('kabler skjult i loft ligger oven på underflangen; projektfilen beholder taget', () => {
    const { p, s } = house();
    s.devices.push(dev('a', 'daase', 1200, 3000, { roofMount: 'underflange' }), dev('b', 'spot', 1200, -200));
    syncRoofDevices(s, p.settings);
    const c = {
      id: 'c',
      points: [
        { x: s.devices[0].x, y: 3000 },
        { x: s.devices[1].x, y: -200 },
      ],
      fromDeviceId: 'a',
      toDeviceId: 'b',
      spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, hasEarth: true, conductor: 'Cu' as const, kind: 'stærkstrøm' as const },
      routing: 'skjult i loft' as const,
    };
    s.cables.push(c as any);
    expect(cableRouteHeight(c as any, p.settings, s)).toBe(2445 + 120);
    const len = cableLength(c as any, p.settings, s);
    expect(len.verticalMm).toBe(Math.abs(2565 - s.devices[0].props.mountingHeightMm!) + Math.abs(2565 - s.devices[1].props.mountingHeightMm!));
    const back = parseProject(serializeProject(p)).sheets[0];
    expect(back.roof).toEqual(s.roof);
    const raw = JSON.parse(serializeProject(p));
    raw.sheets[0].roof = { kind: 'saddeltag', pitchDeg: 'x' };
    expect(parseProject(JSON.stringify(raw)).sheets[0].roof?.pitchDeg).toBe(25);
  });
});

describe('regler for tag og udhæng', () => {
  it('spot med for lidt plads, lampe op i udhænget og dåse uden fri højde', async () => {
    const { runRules } = await import('../src/calc/rules');
    const { defaultTables } = await import('../src/calc/tables');
    const { p, s } = house();
    s.devices.push(
      dev('near', 'spot', 5000, -100, { props: { ipRating: 'IP44' } }),
      dev('far', 'spot', 5000, -470, { props: { ipRating: 'IP44' } }),
      dev('lamp', 'lampe-ude', 5000, -150, { rotationDeg: 180, props: { mountingHeightMm: 2300, ipRating: 'IP44' } }),
      dev('low', 'daase', 3000, 400, { roofMount: 'overflange' }),
      dev('ok', 'daase', 3000, 3000, { roofMount: 'underflange' }),
    );
    syncRoofDevices(s, p.settings);
    const runs = runRules(p, defaultTables());
    const out = runs.find((r) => r.rule.id === 'roof-outdoor')!;
    const msg = (id: string) => out.findings.filter((f) => f.items.some((i) => i.ref.id === id)).map((f) => f.level);
    expect(msg('near')).toEqual(['ok']);
    expect(msg('far')).toEqual(['fejl']);
    expect(msg('lamp')).toEqual(['advarsel']);
    const attic = runs.find((r) => r.rule.id === 'roof-attic')!;
    expect(attic.findings.map((f) => [f.level, f.items[0]?.ref.id])).toEqual([['advarsel', 'low']]);
    const { applicableChecklist } = await import('../src/calc/checklist');
    expect(applicableChecklist(p).some((i) => i.id === 'loft-adgang')).toBe(true);
  });
});
