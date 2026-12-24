/** Fejl og advarsler på tegningen, rumnavnenes plads og størrelsen (v0.37). */
import { describe, expect, it } from 'vitest';
import { problemsOf, sheetProblems, shortMessage } from '../src/calc/problems';
import { mergeFindings, RULES, runRules, type Finding } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { roomLabels } from '../src/calc/cache';
import { newCable, newProject } from '../src/model/defaults';
import { hitRoomLabel, labelObstacles, placeRoomLabels, roomLines, textWidth } from '../src/model/roomLabels';
import { rotateItems } from '../src/model/ops';
import { pointInPolygon } from '../src/model/geometry';
import type { Device, Point, Project, Room, Sheet } from '../src/model/types';
import { parseUiSize, UI_ZOOM } from '../src/store/uiSize';
import { readProblemView } from '../src/store/problemView';
import { mergeIssues } from '../src/wiring/simulate';

const SET = { textSizeMm: 200, symbolSizeMm: 300 };
const rect = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const room = (id: string, name: string, points: Point[], type: Room['type'] = 'almindeligt'): Room => ({ id, name, type, points });
const dev = (id: string, x: number, y: number, extra: Partial<Device> = {}): Device => ({ id, symbolId: 'lampeudtag-loft', x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, ...extra });
const hit = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function sheetWith(patch: Partial<Sheet>): Sheet {
  return { ...newProject('Navne').sheets[0], ...patch };
}

describe('problemer på arket', () => {
  const run = (level: 'fejl' | 'advarsel' | 'ok', message: string, items: string[], groupId?: string) => {
    const f: Finding = { level, message, items: items.map((id) => ({ sheetId: 's', ref: { kind: 'device', id } })), groupId };
    return { rule: RULES[0], status: level, findings: [f] } as never;
  };
  const s = sheetWith({ id: 's', devices: [dev('a', 0, 0, { groupId: 'g' }), dev('b', 0, 0, { groupId: 'g' }), dev('c', 0, 0, { groupId: 'h' }), dev('t', 0, 0, { symbolId: 'tavle', groupId: 'g' })] });

  it('sorterer fejl før advarsler og springer resten over', () => {
    expect(problemsOf([run('advarsel', 'A', ['a']), run('ok', 'O', []), run('fejl', 'F', ['b'])]).map((p) => p.message)).toEqual(['F', 'A']);
  });

  it('en fejl for hele gruppen giver prikker, en fejl på symbolet et mærke', () => {
    const { here, marks } = sheetProblems(problemsOf([run('fejl', 'Spændingsfald', ['a', 'b'], 'g'), run('advarsel', 'Løs leder', ['a'])]), s);
    expect(here).toHaveLength(2);
    const m = Object.fromEntries(marks.map((x) => [x.ref.id, x]));
    expect(Object.keys(m).sort()).toEqual(['a', 'b']); // ikke tavlen og ikke gruppe h
    expect(m.b).toMatchObject({ small: true, level: 'fejl' });
    // Mærket viser symbolets egen advarsel – gruppens fejl er med i listen
    expect(m.a).toMatchObject({ small: false, level: 'advarsel' });
    expect(m.a.problems).toHaveLength(2);
  });

  it('slettede ting giver intet mærke, og andre ark tælles for sig', () => {
    const r = sheetProblems(problemsOf([run('fejl', 'X', ['væk']), run('fejl', 'Projektet', [])]), s);
    expect(r.marks).toEqual([]);
    expect(r.here).toEqual([]);
    expect(r.elsewhere.map((p) => p.message)).toEqual(['Projektet']);
  });

  it('viser beskedens første sætning uden at dele ved forkortelser', () => {
    expect(shortMessage('Spændingsfald 6,5 % > 5,0 %. 38 m fra tavlen.')).toBe('Spændingsfald 6,5 % > 5,0 %.');
    expect(shortMessage('Brug fx et kabel nr. 4 med stk. 2 ledere. Resten.')).toBe('Brug fx et kabel nr. 4 med stk. 2 ledere.');
    expect(shortMessage('Kun én')).toBe('Kun én');
  });

  it('samler ens beskeder', () => {
    const f = (id: string): Finding => ({ level: 'advarsel', message: 'Løs klemme.', items: [{ sheetId: 's', ref: { kind: 'device', id } }] });
    const one = mergeFindings([f('a'), f('b'), { ...f('c'), level: 'fejl' }]);
    expect(one).toHaveLength(2);
    expect(one[0].items).toHaveLength(2);
    expect(one[0].message).toContain('2 steder');
    const issues = mergeIssues([
      { level: 'advarsel', message: 'Løs klemme.', deviceIds: ['a'] },
      { level: 'advarsel', message: 'Løs klemme.', deviceIds: ['b'] },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0].deviceIds).toEqual(['a', 'b']);
  });

  it('alle regler hører til et område, så intet falder ud af siden', () => {
    const p = newProject('Tom');
    expect(runRules(p, defaultTables()).every((r) => !!r.rule.area)).toBe(true);
  });
});

describe('rumnavnenes plads', () => {
  const R = rect(0, 0, 4000, 4000);

  it('står midt i rummet, når der er plads', () => {
    const l = placeRoomLabels(sheetWith({ rooms: [room('r', 'Stue', R)] }), SET).get('r')!;
    expect([l.x, l.y]).toEqual([2000, 2000]);
    expect(l.lines.map((t) => t.text)).toEqual(['Stue', '16,0 m²']);
  });

  it('flytter sig uden om en lampe og et kabel midt i rummet og bliver inde i rummet', () => {
    const cable = { ...newCable([{ x: 0, y: 2000 }, { x: 4000, y: 2000 }]), id: 'k' };
    const s = sheetWith({ rooms: [room('r', 'Stue', R)], devices: [dev('d', 2000, 2000, { groupId: 'g', label: 'Loft' })], cables: [cable] });
    const l = placeRoomLabels(s, SET).get('r')!;
    expect([l.x, l.y]).not.toEqual([2000, 2000]);
    for (const o of labelObstacles(s, SET)) expect(hit(l.box, o.box)).toBe(false);
    for (const q of [
      { x: l.box.x, y: l.box.y },
      { x: l.box.x + l.box.w, y: l.box.y + l.box.h },
    ])
      expect(pointInPolygon(q, R)).toBe(true);
  });

  it('bliver inde i et L-formet rum, hvor midten ligger udenfor', () => {
    const L: Point[] = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 1500 },
      { x: 1500, y: 1500 },
      { x: 1500, y: 6000 },
      { x: 0, y: 6000 },
    ];
    const l = placeRoomLabels(sheetWith({ rooms: [room('r', 'Gang', L)] }), SET).get('r')!;
    for (const x of [l.box.x, l.box.x + l.box.w]) for (const y of [l.box.y, l.box.y + l.box.h]) expect(pointInPolygon({ x, y }, L)).toBe(true);
  });

  it('udelader rumtypen, når der er trangt, og går uden om bruseren', () => {
    const s = sheetWith({ rooms: [room('b', 'Bad', rect(0, 0, 1100, 2600), 'baderum'), room('z', 'Brus', rect(0, 0, 900, 900), 'brusebassin')] });
    const m = placeRoomLabels(s, SET);
    expect(m.get('b')!.short).toBe(true);
    expect(hit(m.get('b')!.box, { x: 0, y: 0, w: 900, h: 900 })).toBe(false);
    expect(m.get('z')!.lines).toHaveLength(1);
  });

  it('et navn, der er trukket hen et sted, bliver der – også når rummet drejes', () => {
    const r = { ...room('r', 'Stue', R), labelOffset: { x: 500, y: -900 } };
    const s = sheetWith({ rooms: [r], devices: [dev('d', 2500, 1100)] });
    const l = placeRoomLabels(s, SET).get('r')!;
    expect([l.x, l.y, l.manual]).toEqual([2500, 1100, true]);
    const p: Project = { ...newProject('x'), sheets: [structuredClone(s)] };
    rotateItems(p.sheets[0], [{ kind: 'room', id: 'r' }], 90, 300);
    const o = p.sheets[0].rooms[0].labelOffset!;
    expect([Math.round(o.x), Math.round(o.y)]).toEqual([900, 500]);
  });

  it('bliver stående i rummet, mens der trækkes i noget', () => {
    const before = sheetWith({ rooms: [room('r', 'Stue', R)] });
    const during = { ...before, devices: [dev('d', 2000, 2000)] };
    const moved = { ...before, rooms: [room('r', 'Stue', rect(1000, 0, 4000, 4000))] };
    expect(roomLabels(during, SET, before).get('r')).toMatchObject({ x: 2000, y: 2000 });
    expect(roomLabels(moved, SET, before).get('r')).toMatchObject({ x: 3000, y: 2000 });
    expect(roomLabels(during, SET).get('r')!.x === 2000 && roomLabels(during, SET).get('r')!.y === 2000).toBe(false);
  });

  it('kan rammes med musen', () => {
    const s = sheetWith({ rooms: [room('r', 'Stue', R)] });
    const m = placeRoomLabels(s, SET);
    expect(hitRoomLabel(s, m, { x: 2000, y: 1950 }, 0)).toBe('r');
    expect(hitRoomLabel(s, m, { x: 200, y: 200 }, 0)).toBeNull();
  });

  it('et stort ark regnes hurtigt nok', () => {
    const rooms = Array.from({ length: 24 }, (_, i) => room(`r${i}`, `Rum ${i}`, rect((i % 6) * 4000, Math.floor(i / 6) * 4000, 3900, 3900), 'køkken'));
    const devices = Array.from({ length: 400 }, (_, i) => dev(`d${i}`, (i % 40) * 600 + 100, Math.floor(i / 40) * 1600 + 200, { groupId: 'g', label: 'Lampe' }));
    const t = performance.now();
    placeRoomLabels(sheetWith({ rooms, devices }), SET);
    expect(performance.now() - t).toBeLessThan(600);
  });

  it('skønner tekstens bredde', () => {
    expect(textWidth('Stue', 200)).toBeGreaterThan(300);
    expect(textWidth('Stue', 200)).toBeLessThan(500);
    expect(roomLines(room('r', 'Bad', R, 'baderum'), 200)[1].text).toBe('16,0 m² · baderum');
  });
});

describe('størrelse og mærker huskes', () => {
  it('ukendte værdier giver standarden', () => {
    expect(parseUiSize('stor')).toBe('stor');
    expect(parseUiSize('kæmpe')).toBe('normal');
    expect(parseUiSize(null)).toBe('normal');
    expect(UI_ZOOM.stor).toBeGreaterThan(1.1);
    expect(readProblemView('{"on":false}')).toEqual({ on: false, list: true });
    expect(readProblemView('ikke json')).toEqual({ on: true, list: true });
  });
});
