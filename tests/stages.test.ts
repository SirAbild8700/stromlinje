import { describe, expect, it } from 'vitest';
import { buildMaterials } from '../src/calc/materials';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import { filterMatch } from '../src/filter/filter';
import { EMPTY_FILTER } from '../src/filter/types';
import { house } from './stageHouse';
import { cableFollows, cableStageOf, deviceStageOf, FAELLES, projectForStage, roomAt, stageIndex } from '../src/stages/stages';

const T = defaultTables();
const C = emptyCatalog();

describe('etaper (v0.28)', () => {
  it('symboler følger rummet; tavlen og badekarret i badet regnes rigtigt', () => {
    const p = house();
    const s = p.sheets[0];
    expect(roomAt(s, { x: 6500, y: 2500 })?.id).toBe('r-b'); // badekarret ligger i badet
    const idx = stageIndex(p);
    const st = (id: string) => deviceStageOf(idx, s, id);
    expect(['t', 'k1', 'k2', 'k3', 'b1', 'b2', 'b3'].map(st)).toEqual([FAELLES, 'e1', 'e1', 'e1', 'e2', 'e2', 'e2']);
  });

  it('kabler følger enden længst fra tavlen; grupper i én etape følger med, ellers fælles', () => {
    const p = house();
    const s = p.sheets[0];
    const idx = stageIndex(p);
    expect(cableFollows(s, s.cables[1])?.id).toBe('k2'); // k2 er længst fra tavlen
    expect(['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => cableStageOf(idx, s, id))).toEqual(['e1', 'e1', 'e2', 'e2', 'e1']);
    expect(Object.fromEntries(idx.groups)).toEqual({ g1: 'e1', g2: 'e2', g3: FAELLES });
  });

  it('valg i hånden vinder, og en slettet etape giver automatisk igen', () => {
    const p = house();
    const s = p.sheets[0];
    s.devices.find((d) => d.id === 'k3')!.stageId = 'e2';
    s.devices.find((d) => d.id === 'k2')!.stageId = 'slettet';
    s.cables.find((c) => c.id === 'c1')!.stageId = FAELLES;
    const idx = stageIndex(p);
    expect(deviceStageOf(idx, s, 'k3')).toBe('e2');
    expect(deviceStageOf(idx, s, 'k2')).toBe('e1');
    expect(cableStageOf(idx, s, 'c1')).toBe(FAELLES);
    expect(cableStageOf(idx, s, 'c5')).toBe('e2'); // følger k3
  });

  it('projektet skåret pr. etape: alt kommer med præcis én gang, og materialerne lægges sammen til hele projektet', () => {
    const p = house();
    p.materials = { overrides: {}, extra: [{ id: 'x1', elNumber: '', name: 'Dåse', quantity: 3, unit: 'stk', stageId: 'e2' }, { id: 'x2', elNumber: '', name: 'Strips', quantity: 1, unit: 'stk' }] };
    const parts = ['e1', 'e2', FAELLES].map((id) => projectForStage(p, id));
    const ids = parts.flatMap((x) => x.sheets[0].devices.map((d) => d.id)).sort();
    expect(ids).toEqual(p.sheets[0].devices.map((d) => d.id).sort());
    expect(parts.map((x) => x.groups.map((g) => g.id))).toEqual([['g1'], ['g2'], ['g3']]);
    expect(parts.map((x) => (x.materials?.extra ?? []).map((e) => e.id))).toEqual([[], ['x1'], ['x2']]);
    const qty = (lines: ReturnType<typeof buildMaterials>, name: RegExp) => lines.filter((l) => name.test(l.name)).reduce((a, l) => a + l.quantity, 0);
    const all = buildMaterials(p, null, T, C);
    const per = parts.map((x) => buildMaterials(x, null, T, C));
    for (const n of [/Stikkontakt/, /Automatsikring/, /Dåse/, /Strips/]) expect(per.reduce((a, l) => a + qty(l, n), 0)).toBe(qty(all, n));
  });

  it('filteret kan vise én etape', () => {
    const p = house();
    const m = filterMatch(p, p.sheets[0], { ...EMPTY_FILTER, stageIds: ['e2'] })!;
    expect([...m.devices].sort()).toEqual(['b1', 'b2', 'b3']);
    expect([...m.cables].sort()).toEqual(['c3', 'c4']);
  });
});
