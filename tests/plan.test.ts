import { describe, expect, it } from 'vitest';
import { solvePlan } from '../src/plan/solve';
import type { RoomPlan } from '../src/model/types';

function basePlan(): RoomPlan {
  return {
    rooms: [
      { id: 'kontor', name: 'Kontor', type: 'almindeligt', widthMm: 4100, depthMm: 2300 },
      { id: 'bad', name: 'Bad', type: 'baderum', widthMm: 2900, depthMm: 1700 },
      { id: 'emma', name: 'Emmas værelse', type: 'almindeligt', widthMm: 2900, depthMm: 3600 },
    ],
    links: [
      { id: 'l1', a: 'kontor', b: 'bad', side: 'e', align: 'start', wallKind: 'indervæg' },
      { id: 'l2', a: 'kontor', b: 'emma', side: 's', align: 'start', wallKind: 'indervæg' },
    ],
    interiorMm: 110,
    exteriorMm: 350,
    rectangular: false,
    origin: { x: 0, y: 0 },
    wallIds: [],
  };
}

describe('rumplan', () => {
  it('placerer rummene ud fra indvendige mål', () => {
    const s = solvePlan(basePlan());
    expect(s.cells.get('kontor')).toMatchObject({ x: 0, y: 0 });
    const bad = s.cells.get('bad')!;
    expect(bad.x).toBeCloseTo(4210, 0);
    expect(bad.y).toBeCloseTo(0, 0);
    const emma = s.cells.get('emma')!;
    expect(emma.x).toBeCloseTo(0, 0);
    expect(emma.y).toBeCloseTo(2410, 0);
    expect(s.links.find((l) => l.link.id === 'l1')!.thicknessMm).toBeCloseTo(110, 0);
    expect(s.warnings.filter((w) => w.level === 'fejl')).toHaveLength(0);
  });

  it('fordeler forskellen på indervæggene, når husets udvendige mål er kendt', () => {
    const p = basePlan();
    p.rectangular = true;
    // Fire rum i to rækker: kontor | bad / emma | stue
    p.rooms.push({ id: 'stue', name: 'Stue', type: 'almindeligt', widthMm: 4000, depthMm: 3600 });
    p.rooms[1].depthMm = 2300;
    p.links.push({ id: 'l3', a: 'emma', b: 'stue', side: 'e', align: 'start', wallKind: 'indervæg' });
    // Udvendigt: 0,35 + 4,1 + t1 + 2,9 + 0,35 = 7,9 → t1 = 0,2
    p.outerWidthMm = 7900;
    p.exteriorLocked = true;
    const s = solvePlan(p);
    const t1 = s.links.find((l) => l.link.id === 'l1')!.thicknessMm;
    expect(t1).toBeCloseTo(200, 0);
    // Emma + stue skal også gå op: 2,9 + t3 + 4,0 = 7,2 → t3 = 0,3
    expect(s.links.find((l) => l.link.id === 'l3')!.thicknessMm).toBeCloseTo(300, 0);
    // Bad og stue ligger op ad hinanden: fundet automatisk
    const auto = s.links.find((l) => l.link.auto && [l.link.a, l.link.b].includes('stue') && [l.link.a, l.link.b].includes('bad'));
    expect(auto).toBeTruthy();
    expect(s.exteriorMm).toBeCloseTo(350, 0);
    expect(s.outer!.x1 - s.outer!.x0).toBeCloseTo(7900, 0);
    expect(s.warnings.filter((w) => w.level === 'fejl')).toHaveLength(0);
  });

  it('beregner ydervæggen ud fra udvendige mål, når indervæggen er låst', () => {
    const p = basePlan();
    p.rectangular = true;
    p.rooms = p.rooms.slice(0, 2);
    p.rooms[1].depthMm = 2300;
    p.links = [{ ...p.links[0], lockedMm: 110 }];
    p.outerWidthMm = 4100 + 110 + 2900 + 2 * 400;
    const s = solvePlan(p);
    expect(s.exteriorMm).toBeCloseTo(400, 0);
  });

  it('beregner ydervæggen ud fra de udvendige mål og lægger resten på indervæggene', () => {
    const p = basePlan();
    p.rectangular = true;
    p.rooms.push({ id: 'stue', name: 'Stue', type: 'almindeligt', widthMm: 4000, depthMm: 3600 });
    p.rooms[1].depthMm = 2300;
    p.links.push({ id: 'l3', a: 'emma', b: 'stue', side: 'e', align: 'start', wallKind: 'indervæg' });
    p.outerWidthMm = 7900;
    const s = solvePlan(p);
    // Række 1 giver 395 mm, række 2 giver 445 mm med standard-indervægge → 420 mm
    expect(s.exteriorMm).toBeCloseTo(420, 0);
    expect(s.links.find((l) => l.link.id === 'l1')!.thicknessMm).toBeCloseTo(60, 0);
    expect(s.links.find((l) => l.link.id === 'l3')!.thicknessMm).toBeCloseTo(160, 0);
  });

  it('melder fejl, når låste mål ikke kan gå op', () => {
    const p = basePlan();
    p.rectangular = true;
    p.rooms = p.rooms.slice(0, 2);
    p.rooms[1].depthMm = 2300;
    p.links = [{ ...p.links[0], lockedMm: 110 }];
    p.exteriorLocked = true;
    p.outerWidthMm = 9000;
    const s = solvePlan(p);
    expect(s.warnings.some((w) => w.level === 'fejl')).toBe(true);
  });

  it('håndterer L-formede rum som ét rum uden væg imellem', () => {
    const p = basePlan();
    p.rooms[0].ext = { side: 's', lengthMm: 1500, depthMm: 1000, align: 'end' };
    const s = solvePlan(p);
    const ext = s.cells.get('kontor:ext')!;
    expect(ext.x).toBeCloseTo(2600, 0);
    expect(ext.y).toBeCloseTo(2300, 0);
    expect(ext.w).toBe(1500);
    expect(ext.d).toBe(1000);
  });
});

describe('rumplan → vægge', () => {
  it('dækker vægområdet præcist uden overlap', async () => {
    const { applyPlan } = await import('../src/plan/generate');
    const { newSheet } = await import('../src/model/defaults');
    const s = newSheet('t');
    const p = basePlan();
    p.rectangular = true;
    p.rooms.push({ id: 'stue', name: 'Stue', type: 'almindeligt', widthMm: 4000, depthMm: 3600 });
    p.rooms[1].depthMm = 2300;
    p.links.push({ id: 'l3', a: 'emma', b: 'stue', side: 'e', align: 'start', wallKind: 'indervæg' });
    p.outerWidthMm = 7900;
    p.exteriorLocked = true;
    s.plan = p;
    applyPlan(s);
    expect(s.rooms).toHaveLength(4);
    const rects = s.walls.map((w) => {
      const h = Math.abs(w.a.y - w.b.y) < 0.01;
      const t = w.thicknessMm / 2;
      return h
        ? { x0: Math.min(w.a.x, w.b.x), x1: Math.max(w.a.x, w.b.x), y0: w.a.y - t, y1: w.a.y + t }
        : { x0: w.a.x - t, x1: w.a.x + t, y0: Math.min(w.a.y, w.b.y), y1: Math.max(w.a.y, w.b.y) };
    });
    const area = rects.reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    const outer = 7900 * (350 + 2300 + 110 + 3600 + 350);
    const rooms = 4100 * 2300 + 2900 * 2300 + 2900 * 3600 + 4000 * 3600;
    expect(area).toBeCloseTo(outer - rooms, -2);
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const ov = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
        expect(ov).toBeLessThan(1);
      }
    expect(s.walls.every((w) => w.fromPlan)).toBe(true);
    expect(p.wallIds).toHaveLength(s.walls.length);
  });

  it('flytter symboler og døre med, når et mål ændres', async () => {
    const { applyPlan } = await import('../src/plan/generate');
    const { newSheet } = await import('../src/model/defaults');
    const s = newSheet('t');
    s.plan = basePlan();
    applyPlan(s);
    // Stikkontakt på badets østvæg og en dør i væggen mellem kontor og bad
    s.devices.push({ id: 'd', symbolId: 'stik-1j', x: 7110 - 100, y: 800, rotationDeg: 90, mirrored: false, label: '', props: {} });
    const wall = s.walls.find((w) => w.kind === 'indervæg' && Math.abs(w.a.x - w.b.x) < 1)!;
    s.openings.push({ id: 'o', wallId: wall.id, kind: 'dør', offsetMm: 800, widthMm: 900, hingeRight: false, swingRight: false });
    s.plan!.rooms[0].widthMm = 4300; // kontoret 200 mm bredere
    applyPlan(s);
    expect(s.devices[0].x).toBeCloseTo(7310 - 100, 0);
    const op = s.openings[0];
    const w2 = s.walls.find((w) => w.id === op.wallId)!;
    expect(w2.a.x).toBeCloseTo(4355, 0);
    expect(op.offsetMm).toBeCloseTo(800, 0);
    expect(s.rooms.find((r) => r.name === 'Kontor')!.points.map((q) => q.x)).toContain(4300);
  });

  it('laver omrids af L-formet rum', async () => {
    const { rectUnionOutline } = await import('../src/plan/generate');
    const pts = rectUnionOutline([
      { x: 0, y: 0, w: 4000, d: 2000 },
      { x: 2500, y: 2000, w: 1500, d: 1000 },
    ]);
    expect(pts).toHaveLength(6);
  });
});
