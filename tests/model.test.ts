import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { parseLengthInput } from '../src/canvas/snap';
import { cableLength } from '../src/model/cable';
import { cableSpecLabel } from '../src/model/catalog';
import { defaultSettings, newCable, newGroup, newProject, newSheet } from '../src/model/defaults';
import { copyItems, deleteItems, moveItems, pasteItems, rotateItems } from '../src/model/ops';
import type { Sheet } from '../src/model/types';
import { attachToWall, clampOpeningOffset, nearestWall } from '../src/model/walls';
import { parseProject, parseProjectFile, serializeProject } from '../src/io/projectFile';
import { PROJECT_FORMAT_VERSION } from '../src/model/types';
import { MIGRATIONS } from '../src/io/migrate';
import { SYMBOLS, getSymbol } from '../src/symbols/library';

function demoSheet(): Sheet {
  const s = newSheet('Test');
  s.walls.push({ id: 'w1', a: { x: 0, y: 0 }, b: { x: 5000, y: 0 }, thicknessMm: 100, kind: 'indervæg' });
  s.openings.push({ id: 'o1', wallId: 'w1', kind: 'dør', offsetMm: 1000, widthMm: 900, hingeRight: false, swingRight: true });
  s.devices.push({ id: 'd1', symbolId: 'stik-1j', x: 1000, y: 200, rotationDeg: 0, mirrored: false, label: '', props: {} });
  s.devices.push({ id: 'd2', symbolId: 'stik-1j', x: 3000, y: 200, rotationDeg: 0, mirrored: false, label: '', props: {} });
  const c = newCable([
    { x: 1000, y: 200 },
    { x: 3000, y: 200 },
  ]);
  c.id = 'c1';
  c.fromDeviceId = 'd1';
  c.toDeviceId = 'd2';
  s.cables.push(c);
  return s;
}

describe('kabellængde', () => {
  it('lægger lodret tillæg og spild til', () => {
    const settings = { ...defaultSettings(), verticalAllowancePerEndMm: 1000, wastePercent: 10 };
    const c = newCable([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    const l = cableLength(c, settings);
    expect(l.planMm).toBe(4000);
    expect(l.verticalMm).toBe(2000);
    expect(l.totalMm).toBeCloseTo(6600);
  });

  it('respekterer fast længde', () => {
    const c = { ...newCable([{ x: 0, y: 0 }, { x: 1, y: 0 }]), lengthOverrideM: 12.5 };
    expect(cableLength(c, defaultSettings()).totalMm).toBe(12500);
  });

  it('navngiver kabler på dansk vis', () => {
    expect(cableSpecLabel({ type: 'PVIK', cores: 5, crossSectionMm2: 2.5, hasEarth: true, conductor: 'Cu', kind: 'stærkstrøm' })).toBe('PVIK 5G2,5');
  });
});

describe('redigering', () => {
  it('flytter kabelender med symbolet', () => {
    const s = produce(demoSheet(), (d) => moveItems(d, [{ kind: 'device', id: 'd2' }], 0, 500));
    expect(s.cables[0].points[1]).toEqual({ x: 3000, y: 700 });
    expect(s.cables[0].points[0]).toEqual({ x: 1000, y: 200 });
  });

  it('afbryder forbindelsen når et symbol slettes, og sletter åbninger med væggen', () => {
    const s = produce(demoSheet(), (d) =>
      deleteItems(d, [
        { kind: 'device', id: 'd1' },
        { kind: 'wall', id: 'w1' },
      ]),
    );
    expect(s.cables[0].fromDeviceId).toBeUndefined();
    expect(s.cables[0].toDeviceId).toBe('d2');
    expect(s.openings).toHaveLength(0);
  });

  it('kopierer med nye id’er og bevarer interne forbindelser', () => {
    const src = demoSheet();
    const clip = copyItems(src, [
      { kind: 'device', id: 'd1' },
      { kind: 'device', id: 'd2' },
      { kind: 'cable', id: 'c1' },
      { kind: 'wall', id: 'w1' },
    ]);
    const s = produce(src, (d) => void pasteItems(d, clip, 100, 100, new Set()));
    expect(s.devices).toHaveLength(4);
    expect(s.openings).toHaveLength(2);
    const pasted = s.cables[1];
    expect(pasted.id).not.toBe('c1');
    expect(s.devices.some((d) => d.id === pasted.fromDeviceId)).toBe(true);
    expect(pasted.fromDeviceId).not.toBe('d1');
  });

  it('drejer et enkelt symbol om sig selv', () => {
    const s = produce(demoSheet(), (d) => rotateItems(d, [{ kind: 'device', id: 'd1' }], 90, 300));
    expect(s.devices[0].rotationDeg).toBe(90);
    expect(s.devices[0].x).toBe(1000);
  });
});

describe('vægge', () => {
  it('holder åbninger inden for væggen', () => {
    const w = { id: 'w', a: { x: 0, y: 0 }, b: { x: 2000, y: 0 }, thicknessMm: 100, kind: 'indervæg' as const };
    expect(clampOpeningOffset(w, 900, 100)).toBe(450);
    expect(clampOpeningOffset(w, 900, 1900)).toBe(1550);
  });

  it('sætter vægsymboler på væggens overflade, vendt mod væggen', () => {
    const s = demoSheet();
    const hit = nearestWall(s, { x: 2000, y: 400 }, 1000)!;
    const a = attachToWall(hit, 300);
    expect(a.y).toBeCloseTo(50 + 150);
    expect(((a.rotationDeg % 360) + 360) % 360).toBeCloseTo(180);
  });
});

describe('projektfil', () => {
  it('gemmer og læser et projekt uændret', () => {
    const p = newProject('Mit hus');
    p.groups.push(newGroup([]));
    p.sheets[0] = demoSheet();
    const back = parseProject(serializeProject(p));
    expect(back).toEqual(p);
  });

  it('afviser filer der ikke er projekter', () => {
    expect(() => parseProject('{"foo":1}')).toThrow();
    expect(() => parseProject('ikke json')).toThrow();
  });

  it('udfylder manglende felter fra ældre filer', () => {
    const p = parseProject(JSON.stringify({ format: 'stromlinje-project', formatVersion: 1, id: 'x', name: 'a', sheets: [{ id: 's', name: 'A' }] }));
    expect(p.sheets[0].walls).toEqual([]);
    expect(p.settings.gridMm).toBe(100);
  });

  it('laver ældre formater om trin for trin og fortæller hvad der er ændret', () => {
    // Trinnene skal række helt op til den nuværende version, i rækkefølge
    expect(MIGRATIONS.map((m) => m.to)).toEqual(Array.from({ length: PROJECT_FORMAT_VERSION - 1 }, (_, i) => i + 2));
    const frame = { role: 'ramme', name: 'Ramme 3 modul', modules: 3 };
    const dev = (id: string, symbolId: string, index: number, parts: unknown[], extra = {}) => ({
      id,
      symbolId,
      x: 1000,
      y: 0,
      rotationDeg: 0,
      mirrored: false,
      label: '',
      props: {},
      assembly: { series: 'fuga', parts, combo: { id: 'c1', index, leader: index === 0, orientation: 'lodret', count: 2 } },
      ...extra,
    });
    const old = {
      format: 'stromlinje-project',
      formatVersion: 1,
      id: 'x',
      name: 'Gammelt hus',
      sheets: [
        {
          id: 's',
          name: 'Stue',
          devices: [
            dev('a', 'afb-1', 0, [{ role: 'indsats', name: 'Afbryder' }, frame, { role: 'underlag', name: 'Dåse', mount: 'indmuring' }], { groupId: 'g1' }),
            dev('k', 'stik-2j', 1, [{ role: 'indsats', name: 'Stikkontakt' }], { groupId: 'g3', label: 'S12' }),
          ],
        },
      ],
    };
    const r = parseProjectFile(JSON.stringify(old));
    expect(r.from).toBe(1);
    expect(r.savedWith).toBeNull();
    expect(r.project.formatVersion).toBe(PROJECT_FORMAT_VERSION);
    expect(r.project.sheets[0].devices.length).toBe(1);
    expect(r.project.sheets[0].devices[0].assembly?.combo).toBeUndefined();
    expect(r.notes.length).toBe(1);
    expect(r.notes[0].lines[0]).toContain('(S12)');
    // Nyeste format: intet at lave om
    const again = parseProjectFile(serializeProject({ ...r.project, savedWith: '0.27.0' }));
    expect(again.from).toBe(PROJECT_FORMAT_VERSION);
    expect(again.savedWith).toBe('0.27.0');
    expect(again.notes).toEqual([]);
  });

  it('afviser filer fra en nyere udgave med versionen i beskeden', () => {
    const text = JSON.stringify({ format: 'stromlinje-project', formatVersion: PROJECT_FORMAT_VERSION + 1, savedWith: '9.9.0', id: 'x', name: 'a', sheets: [{ id: 's', name: 'A' }] });
    expect(() => parseProject(text)).toThrow(/nyere version af Strømlinje \(9\.9\.0\)/);
  });
});

describe('indtastning af længder', () => {
  it('forstår mm, cm og meter med komma', () => {
    expect(parseLengthInput('3600')).toBe(3600);
    expect(parseLengthInput('3,6m')).toBe(3600);
    expect(parseLengthInput('360 cm')).toBe(3600);
    expect(parseLengthInput('abc')).toBeNull();
  });
});

describe('symbolbibliotek', () => {
  it('har unikke id’er og navne', () => {
    expect(new Set(SYMBOLS.map((s) => s.id)).size).toBe(SYMBOLS.length);
    expect(getSymbol('findes-ikke').name).toContain('Ukendt');
  });
});
