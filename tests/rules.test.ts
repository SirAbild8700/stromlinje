import { describe, expect, it } from 'vitest';
import { applicableChecklist } from '../src/calc/checklist';
import { ipWater, runRules } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { bathZones, clipConvex, offsetConvex, zoneAt } from '../src/calc/zones';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import { polygonArea } from '../src/model/geometry';
import type { Device, Project, Room } from '../src/model/types';

const T = defaultTables();

const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const room = (id: string, name: string, type: Room['type'], pts: { x: number; y: number }[]): Room => ({ id, name, type, points: pts });
const dev = (id: string, symbolId: string, x: number, y: number, groupId?: string, props: Device['props'] = {}, rot = 0): Device => ({
  id,
  symbolId,
  x,
  y,
  rotationDeg: rot,
  mirrored: false,
  label: '',
  groupId,
  props,
});

function base(): Project {
  const p = newProject('Regler');
  const g = newGroup([]);
  g.id = 'g1';
  p.groups.push(g);
  return p;
}

const status = (p: Project, id: string) => runRules(p, T).find((r) => r.rule.id === id)!;

describe('zoner i baderum (701.30)', () => {
  it('forskyder og klipper polygoner', () => {
    const z2 = offsetConvex(rect(0, 0, 1000, 700), 600);
    expect(polygonArea(z2) / 1e6).toBeGreaterThan(1.7 * 1.3);
    const clipped = clipConvex(z2, rect(-100, -100, 3000, 3000));
    expect(Math.min(...clipped.map((q) => q.x))).toBeGreaterThanOrEqual(-100.001);
  });

  it('finder område 1 og 2 ved et badekar og bruser uden bassin', () => {
    const p = base();
    const s = p.sheets[0];
    s.rooms.push(room('bad', 'Bad', 'baderum', rect(0, 0, 3000, 2500)), room('kar', 'Badekar', 'badekar', rect(0, 0, 1700, 750)));
    const zones = bathZones(p, s, T);
    expect(zones).toHaveLength(1);
    expect(zoneAt(zones, { x: 800, y: 300 }, 1000)?.zone).toBe(1);
    expect(zoneAt(zones, { x: 800, y: 1200 }, 1000)?.zone).toBe(2);
    expect(zoneAt(zones, { x: 800, y: 1500 }, 1000)).toBeNull();
    expect(zoneAt(zones, { x: 800, y: 1200 }, 2400)).toBeNull();
    // Bruser uden bassin: 1200 mm fra udtaget
    s.rooms.pop();
    s.devices.push(dev('sh', 'bruser', 2850, 1200, undefined, {}, 270));
    const z = bathZones(p, s, T);
    expect(z[0].basin).toBe('uden bassin');
    expect(zoneAt(z, { x: 2000, y: 1200 }, 1500)?.zone).toBe(1);
    expect(zoneAt(z, { x: 1500, y: 1200 }, 1500)).toBeNull();
  });
});

describe('zoner afgrænset af vægge (snorreglen)', () => {
  it('området bag en brusevæg er ikke med, men zonen går rundt om væggens ende', () => {
    const p = base();
    const s = p.sheets[0];
    // Toilet 2000 × 3000 indvendigt med vægge (100 mm) og en brusevæg fra højre væg 1400 mm ind
    const W = (id: string, ax: number, ay: number, bx: number, by: number, t = 100) =>
      s.walls.push({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: t, kind: 'letvæg' });
    W('n', -50, -50, 2050, -50);
    W('e', 2050, -50, 2050, 3050);
    W('s', 2050, 3050, -50, 3050);
    W('w', -50, 3050, -50, -50);
    W('brusevaeg', 2000, 1000, 600, 1000, 60);
    s.rooms.push(room('wc', 'Toilet', 'vådrum', rect(0, 0, 2000, 3000)));
    // Bruser på højre væg, 500 mm fra toppen (rotation 270: ind mod væggen = +x)
    s.devices.push(dev('sh', 'bruser', 2000 - 150, 500, undefined, {}, 270));
    const t0 = performance.now();
    const z = bathZones(p, s, T);
    const ms = performance.now() - t0;
    expect(z).toHaveLength(1);
    expect(ms).toBeLessThan(400);
    // Foran bruseren: område 1
    expect(zoneAt(z, { x: 1500, y: 500 }, 1500)?.zone).toBe(1);
    // Lige bag brusevæggen ved højre væg (direkte afstand ~0,6 m, men skjult): ikke område
    expect(zoneAt(z, { x: 1900, y: 1150 }, 1500)).toBeNull();
    // Rundt om væggens ende: ende i (600,1000), afstand fra udtag ≈ 1,49 m > 1,2 m → ikke med
    expect(zoneAt(z, { x: 600, y: 1100 }, 1500)).toBeNull();
    // Kortere brusevæg (til x = 1400): rundt om enden er der stadig lidt område 1
    s.walls[4].b = { x: 1400, y: 1000 };
    const z2 = bathZones(p, s, T);
    expect(zoneAt(z2, { x: 1380, y: 1150 }, 1500)?.zone).toBe(1);
    expect(zoneAt(z2, { x: 1900, y: 1300 }, 1500)).toBeNull();
  });
});

describe('regler', () => {
  it('fejl ved stikkontakt i område 2 og manglende IP', () => {
    const p = base();
    const s = p.sheets[0];
    s.rooms.push(room('bad', 'Bad', 'baderum', rect(0, 0, 3000, 2500)), room('kar', 'Badekar', 'badekar', rect(0, 0, 1700, 750)));
    s.devices.push(dev('s1', 'stik-1j', 800, 1000, 'g1', { mountingHeightMm: 1100 }));
    s.devices.push(dev('l1', 'spot', 800, 400, 'g1', { mountingHeightMm: 2200 }));
    const eq = status(p, 'bath-equipment');
    expect(eq.status).toBe('fejl');
    const ip = status(p, 'bath-ip');
    expect(ip.findings.some((f) => f.level === 'advarsel')).toBe(true);
    p.sheets[0].devices[1].props.ipRating = 'IP44';
    expect(status(p, 'bath-ip').findings.find((f) => f.items[0]?.ref.id === 'l1')?.level).toBe('ok');
  });

  it('kræver RCD på grupper med stikkontakter', () => {
    const p = base();
    p.groups[0].rcd.present = false;
    p.sheets[0].devices.push(dev('s1', 'stik-1j', 0, 0, 'g1'));
    expect(status(p, 'rcd-30').status).toBe('fejl');
    p.groups[0].rcd.present = true;
    expect(status(p, 'rcd-30').status).toBe('ok');
    p.groups[0].rcd.type = 'AC';
    expect(status(p, 'rcd-ac').status).toBe('fejl');
  });

  it('tæller stikkontakter pr. rum (§ 57) og køkkenkravet', () => {
    const p = base();
    const s = p.sheets[0];
    s.rooms.push(room('st', 'Stue', 'almindeligt', rect(0, 0, 4000, 4000)), room('k', 'Køkken', 'køkken', rect(5000, 0, 3000, 3000)));
    s.devices.push(dev('a', 'stik-2j', 500, 500, 'g1'), dev('b', 'stik-2j', 3500, 500, 'g1'));
    const r = status(p, 'sockets-per-room');
    // 16 m² → 4 stikkontakter; to dobbelte tæller som 4
    expect(r.findings.find((f) => f.message.startsWith('Stue'))?.level).toBe('ok');
    expect(r.findings.find((f) => f.message.startsWith('Køkken'))?.level).toBe('fejl');
    s.devices.push(dev('c', 'stik-2j', 5500, 500, 'g1'), dev('d', 'stik-1j', 6500, 500, 'g1'));
    const k = status(p, 'kitchen');
    expect(k.findings.some((f) => f.level === 'fejl' && f.message.includes('gruppe'))).toBe(true);
  });

  it('tjekker sikring foran stikkontakter (§ 45)', () => {
    const p = base();
    p.groups[0].protection.ratingA = 16;
    p.sheets[0].devices.push(dev('s1', 'stik-1j', 0, 0, 'g1'));
    expect(status(p, 'socket-fuse').status).toBe('fejl');
    p.sheets[0].devices[0].props.ratedCurrentA = 16;
    expect(status(p, 'socket-fuse').findings.some((f) => f.level === 'fejl')).toBe(false);
  });

  it('tjekker skrå føring i væg og jordkabler', () => {
    const p = base();
    const s = p.sheets[0];
    s.walls.push({ id: 'w', a: { x: 0, y: 0 }, b: { x: 5000, y: 0 }, thicknessMm: 100, kind: 'indervæg' });
    const c = newCable([
      { x: 0, y: 100 },
      { x: 2000, y: 600 },
    ]);
    s.cables.push(c);
    expect(status(p, 'wall-routing').status).toBe('fejl');
    c.points[1] = { x: 2000, y: 100 };
    expect(status(p, 'wall-routing').status).toBe('ok');
    c.routing = 'i jord';
    c.burialDepthMm = 500;
    expect(status(p, 'ground-cable').status).toBe('fejl');
    c.groundProtection = 'rør';
    expect(status(p, 'ground-cable').status).toBe('ok');
  });

  it('tjekker fastgørelse og antal grupper', () => {
    const p = base();
    const c = newCable([
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
    ]);
    c.routing = 'på overflade';
    c.fastening = { method: 'kabelbøjle', horizontalSpacingMm: 500 };
    p.sheets[0].cables.push(c);
    expect(status(p, 'fastening').status).toBe('fejl');
    p.settings.building = { installation: 'ny', kind: 'enfamiliehus', dwellingAreaM2: 140 };
    const g = status(p, 'groups-count');
    expect(g.findings[0].message).toContain('mindst 3');
  });

  it('læser kapslingsklasser', () => {
    expect(ipWater('IP44')).toBe(4);
    expect(ipWater('IPX7')).toBe(7);
    expect(ipWater('IP20')).toBe(0);
    expect(ipWater(undefined)).toBeNull();
  });

  it('viser kun relevante tjeklistepunkter', () => {
    const p = base();
    const ids = applicableChecklist(p).map((i) => i.id);
    expect(ids).toContain('tavle-plads');
    expect(ids).not.toContain('jord-roed');
    p.sheets[0].cables.push({ ...newCable([{ x: 0, y: 0 }, { x: 1, y: 0 }]), routing: 'i jord' });
    expect(applicableChecklist(p).map((i) => i.id)).toContain('jord-roed');
  });
});
