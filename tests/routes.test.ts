import { describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { cableOuterDiameter, clipCount, conduitFor, ductPlan, trayPlan } from '../src/calc/routes';
import { defaultTables } from '../src/calc/tables';
import { runRules } from '../src/calc/rules';
import { newCable, newGroup, newProject } from '../src/model/defaults';
import type { Cable, CableRouting, Device, Point } from '../src/model/types';

const T = defaultTables();

function setup() {
  const p = newProject('t');
  p.settings.wastePercent = 0;
  for (const id of ['g1', 'g2', 'g3']) {
    const g = newGroup(p.groups);
    g.id = id;
    p.groups.push(g);
  }
  return p;
}
const dev = (id: string, symbolId: string, x: number, y: number, h: number): Device => ({
  id,
  symbolId,
  x,
  y,
  rotationDeg: 0,
  mirrored: false,
  label: '',
  props: { mountingHeightMm: h },
});
function cable(id: string, pts: Point[], routing: CableRouting, from?: string, to?: string, groupId?: string): Cable {
  const c = newCable(pts, 'pvik-3g1.5');
  c.id = id;
  c.routing = routing;
  c.fromDeviceId = from;
  c.toDeviceId = to;
  c.groupId = groupId;
  c.routeHeightMm = 2300;
  c.fastening = { method: routing === 'på overflade' ? 'kabelclips' : 'ingen (i rør/kanal)' };
  return c;
}

describe('fastgørelse og føringsveje', () => {
  it('skønner kabeldiameter og tæller clips med standardafstand', () => {
    expect(cableOuterDiameter({ type: 'PVIK', cores: 3, crossSectionMm2: 1.5, hasEarth: true, conductor: 'Cu', kind: 'stærkstrøm' })).toBeCloseTo(9.4, 1);
    const p = setup();
    const s = p.sheets[0];
    s.devices.push(dev('a', 'daase', 0, 0, 2300), dev('b', 'stik-1j', 3000, 0, 300));
    const c = cable('c', [{ x: 0, y: 0 }, { x: 3000, y: 0 }], 'på overflade', 'a', 'b');
    s.cables.push(c);
    const n = clipCount(c, p.settings, s, T)!;
    // 3000/300 + 1 = 11 vandret, 2000/400 = 5 lodret
    expect(n.count).toBe(16);
    expect(n.defaultH && n.defaultV).toBe(true);
  });

  it('kabelkanal: fælles løb, hjørner, T-stykker, ender og fyldning', () => {
    const p = setup();
    const s = p.sheets[0];
    // To kabler i samme kanal langs væggen (y=0) fra x=0 til 4000; det ene drejer ned ad en anden væg (hjørne)
    s.devices.push(dev('s1', 'stik-1j', 2000, 0, 300), dev('s2', 'stik-1j', 4000, 2000, 300));
    s.cables.push(
      cable('k1', [{ x: 0, y: 0 }, { x: 2000, y: 0 }], 'i kabelkanal', undefined, 's1', 'g1'),
      cable('k2', [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2000 }], 'i kabelkanal', undefined, 's2', 'g2'),
    );
    const plan = ductPlan(s, p.settings, T);
    expect(plan.networks).toHaveLength(2);
    const total = plan.networks.reduce((x, n) => x + n.lengthMm, 0);
    // 4000 + 2000 vandret (fælles stykke tælles én gang) + 2 nedføringer à 2000
    expect(total).toBe(4000 + 2000 + 2000 + 2000);
    const sum = (k: 'corners' | 'tees' | 'ends') => plan.networks.reduce((x, n) => x + n[k], 0);
    // Hjørne ved (4000,0) og ved nedføringen til s2; T ved s1 (gennemgående + ned); ende ved x=0
    expect(sum('corners')).toBe(2);
    expect(sum('tees')).toBe(1);
    expect(sum('ends')).toBe(1);
    const k1 = plan.perCable.get('k1')!;
    expect(k1.circuits).toBe(2);
    expect(k1.auto).toBe(true);
    expect(k1.fillPct).toBeLessThanOrEqual(40);
    const lines = buildMaterials(p, null, T);
    expect(lines.some((l) => l.name.startsWith('Kabelkanal') && l.quantity % 2 === 0)).toBe(true);
    expect(lines.find((l) => l.name === 'Skruer til kabelkanal')!.quantity).toBeGreaterThan(10);
    // Valgt for lille kanal → advarsel om fyldning; samlet førte kredse ikke angivet → advarsel
    s.cables[0].containment = { ductSize: '15×15' };
    s.cables[1].containment = { ductSize: '15×15' };
    const rule = runRules(p, T).find((r) => r.rule.id === 'duct-fill')!;
    expect(rule.findings.some((f) => f.level === 'advarsel' && f.message.includes('fyld'))).toBe(true);
    expect(rule.findings.some((f) => f.message.includes('samlet førte'))).toBe(true);
  });

  it('installationsrør og kabelbakke', () => {
    const p = setup();
    const s = p.sheets[0];
    const r = cable('r', [{ x: 0, y: 0 }, { x: 6000, y: 0 }], 'i installationsrør');
    r.containment = { conduitMm: 16, conduitSurface: true };
    r.verticalAllowanceMm = 0;
    s.cables.push(r);
    const c = conduitFor(r, p.settings, s, T)!;
    expect(c.lengthMm).toBe(6000);
    expect(c.clips).toBe(11);
    expect(c.ratioPct).toBeGreaterThan(75);
    s.cables.push(
      cable('t1', [{ x: 0, y: 5000 }, { x: 5000, y: 5000 }], 'på kabelbakke'),
      cable('t2', [{ x: 1000, y: 5020 }, { x: 7000, y: 5020 }], 'på kabelbakke'),
    );
    const tray = trayPlan(s, T);
    expect(tray.lengthMm).toBe(7000);
    expect(tray.hangers).toBe(Math.ceil(7000 / 1500) + 1);
    const lines = buildMaterials(p, null, T);
    expect(lines.find((l) => l.name === 'Installationsrør Ø16 mm')!.quantity).toBe(6);
    expect(lines.find((l) => l.name === 'Kabelbakke')!.quantity).toBe(9);
  });
});
