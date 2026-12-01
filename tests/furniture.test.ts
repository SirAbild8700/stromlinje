import { describe, expect, it } from 'vitest';
import { runRules } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { newRun, splitModules } from '../src/furniture/catalog';
import { furnitureHeight, placeOptions, runFrame, snapRunToWall, syncFurnitureDevices } from '../src/furniture/geometry';
import { suggestForRun } from '../src/furniture/suggest';
import { parseProject, serializeProject } from '../src/io/projectFile';
import { newGroup, newProject } from '../src/model/defaults';
import { deleteItems, moveItems } from '../src/model/ops';
import type { Device, Wall } from '../src/model/types';

const T = defaultTables();

/** Køkken 4 × 3 m indvendigt, vægge 100 mm. Nordvæggens inderside er y = 0. */
function kitchen() {
  const p = newProject('t');
  const s = p.sheets[0];
  const W = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, thicknessMm: 100, kind: 'indervæg' });
  s.walls.push(W('n', -50, -50, 4050, -50), W('e', 4050, -50, 4050, 3050), W('s', 4050, 3050, -50, 3050), W('w', -50, 3050, -50, -50));
  s.rooms.push({ id: 'k', name: 'Køkken', type: 'køkken', points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }] });
  return { p, s };
}

describe('inventar', () => {
  it('deler en række i moduler og sætter den mod væggen', () => {
    expect(splitModules(2450, 600, 'skuffer').map((m) => m.widthMm)).toEqual([600, 600, 600, 600, 50]);
    expect(splitModules(2700, 600, 'skuffer').map((m) => m.widthMm)).toEqual([600, 600, 600, 600, 300]);
    const { s } = kitchen();
    const w = snapRunToWall(s, { x: 1000, y: 200 })!;
    expect(w.point).toEqual({ x: 1000, y: 0 });
    const run = newRun('underskab', w.point, w.rotationDeg, w.side, splitModules(3000, 600, 'skuffer'), 'r');
    const f = runFrame(run);
    // Dybden går ind i rummet (y > 0)
    expect(f.corners[3].y).toBeCloseTo(600, 6);
  });

  it('stik over bordpladen følger bordhøjden; flyttes væk, mister det tilknytningen', () => {
    const { p, s } = kitchen();
    s.furniture = [newRun('underskab', { x: 0, y: 0 }, 0, 1, splitModules(3000, 600, 'skuffer'), 'r'), newRun('overskab', { x: 0, y: 0 }, 0, 1, splitModules(1800, 600, 'låger'), 'o')];
    // Stik på nordvæggen (vender ind mod væggen: rotation 180)
    const d: Device = { id: 'st', symbolId: 'stik-2j', x: 900, y: 150, rotationDeg: 180, mirrored: false, label: '', props: {} };
    s.devices.push(d);
    const o = placeOptions(s, d, p.settings);
    expect(o.def).toBe('over-bord');
    expect(o.options).toContain('i-overskab');
    d.furniturePlace = 'over-bord';
    syncFurnitureDevices(s, p.settings, 200);
    expect(d.props.mountingHeightMm).toBe(1100);
    s.furniture[0].topMm = 880;
    syncFurnitureDevices(s, p.settings, 200);
    expect(d.props.mountingHeightMm).toBe(1120);
    expect(furnitureHeight(s, d, 'under-overskab', p.settings)).toBe(1450);
    // Flyt stikket hen på østvæggen → ikke længere ved inventaret
    d.x = 3850;
    d.y = 1500;
    d.rotationDeg = 270;
    syncFurnitureDevices(s, p.settings, 200);
    expect(d.furniturePlace).toBeUndefined();
    expect(d.props.mountingHeightMm).toBe(300);
  });

  it('forslag til el og regeltjek ved bordpladen', () => {
    const { p, s } = kitchen();
    for (const n of ['Køkken 1', 'Køkken 2']) {
      const g = newGroup(p.groups);
      g.name = n;
      p.groups.push(g);
    }
    const run = newRun('underskab', { x: 0, y: 0 }, 0, 1, splitModules(3600, 600, 'skuffer'), 'r');
    run.modules[1].content = 'opvasker';
    run.modules[2].content = 'vask';
    run.modules[4].content = 'kogeplade';
    s.furniture = [run];
    const sug = suggestForRun(s, run, p.settings, { socketEveryMm: 1200, keepAwayMm: 100, overWorktopMm: 200, groups: p.groups });
    const ids = sug.map((x) => x.symbolId);
    expect(ids).toContain('opvask');
    expect(ids).toContain('komfur');
    const opvStik = sug.find((x) => x.label === 'Stik til opvaskemaskine')!;
    expect(opvStik.place).toBe('i-underskab');
    expect(opvStik.x).toBeLessThan(600); // i nabo-skabet (modul 1), ikke bag opvaskeren
    const bord = sug.filter((x) => x.place === 'over-bord');
    expect(bord.length).toBeGreaterThanOrEqual(2);
    // Ingen over kogeplade (2400–3000) eller vask (1200–1800)
    for (const b of bord) expect((b.x > 1100 && b.x < 1900) || (b.x > 2300 && b.x < 3100)).toBe(false);
    expect(new Set(bord.map((b) => b.groupId)).size).toBe(2);
    // Tilføj forslagene og kør reglerne
    for (const x of sug)
      s.devices.push({ id: x.key, symbolId: x.symbolId, x: x.x, y: x.y, rotationDeg: x.rotationDeg, mirrored: false, label: '', groupId: x.groupId, props: { mountingHeightMm: x.heightMm }, furniturePlace: x.place ?? undefined });
    let runs = runRules(p, T);
    const kitchenRule = runs.find((r) => r.rule.id === 'kitchen')!;
    expect(kitchenRule.findings.some((f) => f.level === 'ok' && f.message.includes('ved bordpladen'))).toBe(true);
    expect(runs.find((r) => r.rule.id === 'kitchen-furniture')!.findings.every((f) => f.level === 'ok' || f.level === 'info')).toBe(true);
    // Et stik over kogepladen og et bag opvaskeren giver advarsler
    s.devices.push(
      { id: 'over', symbolId: 'stik-1j', x: 2700, y: 150, rotationDeg: 180, mirrored: false, label: '', props: { mountingHeightMm: 1100 }, furniturePlace: 'over-bord' },
      { id: 'bag', symbolId: 'stik-1j', x: 900, y: 150, rotationDeg: 180, mirrored: false, label: '', props: { mountingHeightMm: 404 }, furniturePlace: 'i-underskab' },
    );
    runs = runRules(p, T);
    const msgs = runs.find((r) => r.rule.id === 'kitchen-furniture')!.findings.filter((f) => f.level === 'advarsel').map((f) => f.message);
    expect(msgs.some((m) => m.includes('over kogepladen'))).toBe(true);
    expect(msgs.some((m) => m.includes('bag hvidevaren'))).toBe(true);
  });

  it('flyt, slet og gem/åbn', () => {
    const { p, s } = kitchen();
    s.furniture = [newRun('hoejskab', { x: 0, y: 0 }, 0, 1, splitModules(600, 600, 'køleskab'), 'h')];
    moveItems(s, [{ kind: 'furniture', id: 'h' }], 100, 0);
    expect(s.furniture[0].x).toBe(100);
    const back = parseProject(serializeProject(p)).sheets[0];
    expect(back.furniture?.[0].modules[0].content).toBe('køleskab');
    deleteItems(s, [{ kind: 'furniture', id: 'h' }]);
    expect(s.furniture).toHaveLength(0);
  });
});
