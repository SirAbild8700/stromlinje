/**
 * Sletning (v0.35.1): et helt hus, hvor hvert symbol, kabel og hver del af en komponent slettes
 * én ad gangen. Bagefter skal alle beregninger kunne køre uden fejl, og der må ikke være
 * henvisninger tilbage til det slettede. Fra v0.35.2 med tag, og sletningen går gennem projektets
 * store som i programmet (tag, inventar, katalog og tavle synkroniseres i samme ændring).
 */
import { produce, type Draft } from 'immer';
import { describe, expect, it } from 'vitest';
import { buildComponent, DEFAULT_BUILDER } from '../src/assembly/builder';
import { sheetAssemblyIssues } from '../src/assembly/check';
import { newBoard, orphanItems, suggestWiring } from '../src/board/autoplace';
import { boardStrips, directoryBoard, directoryRows } from '../src/board/directory';
import { boardHeat } from '../src/board/heat';
import { routeAll } from '../src/board/layout';
import { buildNet } from '../src/board/net';
import { newPart } from '../src/board/parts';
import { choiceModel } from '../src/calc/cableChoice';
import { baseSimulation, groupCalcs, sheetZones, stageIdx, wiringPlan } from '../src/calc/cache';
import { calcDcSupply } from '../src/calc/dc';
import { materialsFor, rulesFor } from '../src/calc/derived';
import { calcGroup } from '../src/calc/dimension';
import { buildMaterials } from '../src/calc/materials';
import { ductPlan } from '../src/calc/routes';
import { runRules } from '../src/calc/rules';
import { supplyLoad } from '../src/calc/supply';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import { buildGuide } from '../src/docs/guide';
import { EMPTY_FILTER } from '../src/filter/types';
import { filterMatch, filterOptions } from '../src/filter/filter';
import { deleteItems, pruneProjectRefs, removeAssemblyPart } from '../src/model/ops';
import { newProject } from '../src/model/defaults';
import type { Cable, Device, Group, Project } from '../src/model/types';
import { parsePriceBook } from '../src/prices/pricebook';
import { budgetFor, calcQuote, newQuote } from '../src/quote/budget';
import { roofGeom, ROOF_DEFAULTS } from '../src/roof/geometry';
import { projectForStage, stageIndex } from '../src/stages/stages';
import { useProject } from '../src/store/projectStore';
import { evaluateVerification, newVerification, verifyContext, verifyScopes } from '../src/verify/verify';
import { planWiring } from '../src/wiring/auto';
import { simulate } from '../src/wiring/simulate';

const T = defaultTables();
const C = emptyCatalog();

const grp = (id: string, number: string, name: string, ratingA: number): Group =>
  ({ id, number, name, color: '#1d5fd1', protection: { type: 'MCB', curve: 'B', ratingA, poles: 1 }, rcd: { present: true, ratingMa: 30, type: 'A' }, phase: 'L1' }) as Group;
const d = (id: string, symbolId: string, x: number, y: number, extra: Partial<Device> = {}): Device => ({ id, symbolId, x, y, rotationDeg: 0, mirrored: false, label: '', props: {}, ...extra });
const c = (id: string, from: string | undefined, to: string | undefined, pts: { x: number; y: number }[], extra: Partial<Cable> = {}): Cable =>
  ({
    id,
    fromDeviceId: from,
    toDeviceId: to,
    points: pts,
    groupId: 'g1',
    label: '',
    spec: { type: 'PVIK', cores: 3, crossSectionMm2: 1.5, hasEarth: true, conductor: 'Cu', kind: 'stærkstrøm' },
    routing: 'skjult i væg',
    installMethod: 'C',
    fastening: { method: 'kabelclips' },
    ...extra,
  }) as Cable;

let n = 0;
const uid = () => `u${++n}`;

/** Køkken med tavle, stik, afbryder med Shelly, trappekreds, spot, dåse, byggede komponenter, 24 V og tavledesign. */
export function richHouse(): Project {
  const p = newProject('Slet');
  p.groups = [grp('g1', '1', 'Lys', 10), grp('g2', '2', 'Stik', 13), grp('g3', '3', 'Bad', 13)];
  const s = p.sheets[0];
  s.walls.push(
    { id: 'w1', a: { x: 0, y: 0 }, b: { x: 6000, y: 0 }, thicknessMm: 100, kind: 'ydervæg' } as any,
    { id: 'w2', a: { x: 6000, y: 0 }, b: { x: 6000, y: 4000 }, thicknessMm: 100, kind: 'ydervæg' } as any,
    { id: 'w3', a: { x: 6000, y: 4000 }, b: { x: 0, y: 4000 }, thicknessMm: 100, kind: 'ydervæg' } as any,
    { id: 'w4', a: { x: 0, y: 4000 }, b: { x: 0, y: 0 }, thicknessMm: 100, kind: 'ydervæg' } as any,
  );
  s.rooms.push({ id: 'r1', name: 'Køkken', type: 'køkken', points: [{ x: 50, y: 50 }, { x: 5950, y: 50 }, { x: 5950, y: 3950 }, { x: 50, y: 3950 }] });
  // Bygget: afbryder over stik (stikket er en indsats med egne klemmer) og to afbrydere i ét fag
  const b1 = buildComponent({ ...DEFAULT_BUILDER, fag: [[{ comp: 'afb-1', modules: 1 }, { comp: 'stik-jord', modules: 1.5 }]] }, { items: [], kits: {} }, uid);
  const b2 = buildComponent({ ...DEFAULT_BUILDER, fag: [[{ comp: 'afb-1', modules: 1 }, { comp: 'afb-1', modules: 1 }]] }, { items: [], kits: {} }, uid);
  const b2unit = b2.assembly.parts.find((x) => x.uid)!.uid!;
  s.devices.push(
    d('t', 'tavle', 300, 2000, { rotationDeg: 90 }),
    d('k', 'stik-2j', 2000, 100, { groupId: 'g2' }),
    d('a', 'afb-1', 3000, 100, { groupId: 'g1', controls: ['l'], smart: [{ id: 'm1', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['l'] }], inputs: [{ switchDeviceId: 'a', mode: 'afbryder' }] }] as any }),
    d('l', 'lampe', 3000, 2000, { groupId: 'g1' }),
    d('kr1', 'korr', 4000, 100, { groupId: 'g1', controls: ['l2'] }),
    d('kr2', 'korr', 5000, 3900, { groupId: 'g1', controls: ['l2'], rotationDeg: 180 }),
    d('l2', 'lampe', 4500, 2000, { groupId: 'g1' }),
    d('sp', 'spot', 1500, 1500, { groupId: 'g1' }),
    d('ds', 'samledaase', 2500, 1000, { groupId: 'g1' }),
    d('b1', b1.symbolId, 1000, 100, { groupId: 'g2', assembly: b1.assembly }),
    d('b2', b2.symbolId, 5900, 1000, { groupId: 'g1', rotationDeg: 270, assembly: b2.assembly, controls: ['sp'], unitControls: { [b2unit]: { controls: ['l2'] } } }),
    d('sh', 'samledaase', 5000, 1000, {
      groupId: 'g1',
      smart: [{ id: 'm2', productId: 'shelly-1pm', channels: [{ loadDeviceIds: ['l2', 'sp'] }], inputs: [{ switchDeviceId: `b2/${b2unit}`, mode: 'afbryder' }] }] as any,
    }),
    d('ctl', 'controller', 400, 3000, { dcSupplyId: 'psu1' }),
    d('sen', 'sensor-temp', 2000, 3900, { dcSupplyId: 'psu1', controllerId: 'ctl', props: { port: 'IO4' } as any }),
    // Under tagets udhæng (v0.35.2): lampe på facaden og spot i beklædningen
    d('lu', 'lampe-ude', 3000, -100, { groupId: 'g1', rotationDeg: 180 }),
    d('su', 'spot', 4500, -300, { groupId: 'g1' }),
  );
  s.roof = { ...ROOF_DEFAULTS };
  s.cables.push(
    c('c1', 't', 'ds', [{ x: 300, y: 2000 }, { x: 2500, y: 1000 }]),
    c('c2', 'ds', 'a', [{ x: 2500, y: 1000 }, { x: 3000, y: 100 }]),
    c('c3', 'ds', 'l', [{ x: 2500, y: 1000 }, { x: 3000, y: 2000 }]),
    c('c4', 't', 'k', [{ x: 300, y: 2000 }, { x: 2000, y: 100 }], { groupId: 'g2' }),
    c('c5', 'ds', 'kr1', [{ x: 2500, y: 1000 }, { x: 4000, y: 100 }]),
    c('c6', 'kr1', 'l2', [{ x: 4000, y: 100 }, { x: 4500, y: 2000 }]),
    c('c7', 'l2', 'kr2', [{ x: 4500, y: 2000 }, { x: 5000, y: 3900 }]),
    c('c8', 'ds', 'sp', [{ x: 2500, y: 1000 }, { x: 1500, y: 1500 }]),
    c('c9', 'k', 'b1', [{ x: 2000, y: 100 }, { x: 1000, y: 100 }], { groupId: 'g2' }),
    c('c10', 'l2', 'sh', [{ x: 4500, y: 2000 }, { x: 5000, y: 1000 }]),
    c('c11', 'sh', 'b2', [{ x: 5000, y: 1000 }, { x: 5900, y: 1000 }]),
    c('c12', 't', 'ctl', [{ x: 300, y: 2000 }, { x: 400, y: 3000 }], { dcSupplyId: 'psu1', spec: { type: 'LiYY', cores: 3, crossSectionMm2: 0.5, hasEarth: false, conductor: 'Cu', kind: 'svagstrøm' } as any }),
    c('c13', 'ctl', 'sen', [{ x: 400, y: 3000 }, { x: 2000, y: 3900 }], { dcSupplyId: 'psu1', spec: { type: 'LiYY', cores: 3, crossSectionMm2: 0.5, hasEarth: false, conductor: 'Cu', kind: 'svagstrøm' } as any }),
    c('c14', 'ds', 'lu', [{ x: 2500, y: 1000 }, { x: 3000, y: -100 }]),
    c('c15', 'lu', 'su', [{ x: 3000, y: -100 }, { x: 4500, y: -300 }]),
  );
  p.dcSupplies = [{ id: 'psu1', name: 'PSU1', outputV: 24, ratedA: 2.5, color: '#888', groupId: 'g3', boardDeviceId: 't', system: 'SELV' }];
  p.boardParts = [newPart('spd', p)];
  p.boardParts.push(newPart('maaler', p));
  p.boardParts[1].groupIds = ['g2'];
  const b = newBoard(p);
  p.boards = [b];
  Object.assign(b, suggestWiring(b, p));
  p.stages = [{ id: 'e1', name: '1: Køkken', roomIds: ['r1'] }];
  p.verifications = { '': newVerification(p, { name: 'X', contact: '' }) };
  return p;
}

/** Alt det, siderne regner ud – skal kunne køre efter enhver sletning. */
function runEverything(p: Project) {
  runRules(p, T);
  buildMaterials(p, null, T, C);
  for (const s of p.sheets) {
    const plan = planWiring(p, s);
    simulate(p, s, plan, { switches: {}, mcbOff: [] });
    sheetAssemblyIssues(s);
    ductPlan(s, p.settings, T);
    filterOptions(p, s);
    filterMatch(p, s, { ...EMPTY_FILTER, symbolIds: ['lampe', 'stik-2j'], groupIds: ['g1'] });
  }
  const calcs = new Map(p.groups.map((g) => [g.id, calcGroup(p, g, T)]));
  for (const g of p.groups) choiceModel(p, g, calcs.get(g.id)!, T);
  supplyLoad(p, calcs);
  for (const sup of p.dcSupplies ?? []) calcDcSupply(p, sup, T);
  for (const b of p.boards ?? []) {
    boardHeat(b, p, T);
    buildNet(b, p);
    routeAll(b);
    orphanItems(b, p);
    suggestWiring(b, p);
  }
  directoryRows(p);
  boardStrips(p, directoryBoard(p).board);
  const book = parsePriceBook(null);
  const budget = budgetFor(p, book, T, C);
  calcQuote(budget, newQuote(p, { name: 'X' } as any, 1));
  buildGuide(p, { name: 'X', contact: '', phone: '', email: '', authNo: '' });
  for (const sc of verifyScopes(p)) evaluateVerification(p, verifyContext(p, sc.id, T), p.verifications?.[''] ?? newVerification(p, { name: 'X', contact: '' }), T);
  const idx = stageIndex(p);
  for (const st of p.stages ?? []) {
    const sp = projectForStage(p, st.id, idx);
    buildMaterials(sp, null, T, C);
  }
  // Det gemte (cache): må ikke pege ind i en afsluttet ændring (v0.35.2: taget efter sletning)
  for (const s of p.sheets) {
    touchAll(roofGeom(s, p.settings));
    touchAll(wiringPlan(p, s));
    touchAll(baseSimulation(p, s));
    touchAll(sheetZones(p, s, T));
  }
  touchAll(groupCalcs(p, T));
  touchAll(stageIdx(p));
  touchAll(rulesFor(p, T, C));
  touchAll(materialsFor(p, null, T, C));
}

/** Læser alt i værdien. En ugyldig kladde fra immer (tilbagekaldt proxy) giver en fejl her. */
function touchAll(v: unknown, seen = new Set<unknown>()) {
  if (v === null || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  if (v instanceof Map) for (const [k, x] of v) touchAll(k, seen), touchAll(x, seen);
  else if (v instanceof Set) for (const x of v) touchAll(x, seen);
  else for (const k of Object.keys(v)) touchAll((v as Record<string, unknown>)[k], seen);
}

/** Som i programmet: gennem projektets store, så tag, inventar, katalog og tavle synkroniseres. */
function viaStore(base: Project, fn: (d: Draft<Project>) => void): Project {
  useProject.getState().load(base, null, null);
  useProject.getState().mutate(fn);
  return useProject.getState().project;
}

/** Alle device-id'er, som projektet stadig henviser til. */
function deviceRefs(p: Project): string[] {
  const out: string[] = [];
  for (const s of p.sheets) {
    for (const cb of s.cables) out.push(...[cb.fromDeviceId, cb.toDeviceId].filter((x): x is string => !!x));
    for (const dv of s.devices) {
      if (dv.controllerId) out.push(dv.controllerId);
      out.push(...(dv.controls ?? []), ...(dv.controls2 ?? []));
      for (const v of Object.values(dv.unitControls ?? {})) out.push(...(v.controls ?? []), ...(v.controls2 ?? []));
      for (const m of dv.smart ?? []) {
        for (const ch of m.channels) out.push(...ch.loadDeviceIds);
        for (const i of m.inputs) if (i.switchDeviceId) out.push(i.switchDeviceId);
      }
    }
  }
  for (const sup of p.dcSupplies ?? []) if (sup.boardDeviceId) out.push(sup.boardDeviceId);
  for (const b of p.boards ?? []) for (const it of b.items) if (it.smart) out.push(it.smart.deviceId);
  return out;
}

/** Findes symbolet (eller indsatsen '<symbol>/<uid>') stadig? */
function exists(p: Project, id: string): boolean {
  const [dev, u] = id.split('/');
  for (const s of p.sheets) {
    const x = s.devices.find((y) => y.id === dev);
    if (x) return !u || !!x.assembly?.parts.some((pt) => pt.uid === u);
  }
  return false;
}

describe('sletning (v0.35.1)', () => {
  const base = richHouse();

  it('udgangspunktet kan regnes igennem', () => {
    expect(() => runEverything(base)).not.toThrow();
    expect(deviceRefs(base).filter((id) => !exists(base, id))).toEqual([]);
  });

  for (const dv of base.sheets[0].devices)
    it(`slet symbolet ${dv.id} (${dv.symbolId})`, () => {
      const p = viaStore(base, (dr) => {
        deleteItems(dr.sheets[0], [{ kind: 'device', id: dv.id }]);
        pruneProjectRefs(dr);
      });
      expect(() => runEverything(p)).not.toThrow();
      expect(deviceRefs(p).filter((id) => !exists(p, id))).toEqual([]);
    });

  for (const cb of base.sheets[0].cables)
    it(`slet kablet ${cb.id}`, () => {
      const p = viaStore(base, (dr) => void deleteItems(dr.sheets[0], [{ kind: 'cable', id: cb.id }]));
      expect(() => runEverything(p)).not.toThrow();
    });

  it('slet alt på én gang', () => {
    const s = base.sheets[0];
    const refs = [...s.devices.map((x) => ({ kind: 'device' as const, id: x.id })), ...s.cables.map((x) => ({ kind: 'cable' as const, id: x.id }))];
    const p = viaStore(base, (dr) => {
      deleteItems(dr.sheets[0], refs);
      pruneProjectRefs(dr);
    });
    expect(() => runEverything(p)).not.toThrow();
    expect(deviceRefs(p)).toEqual([]);
  });

  for (const dv of base.sheets[0].devices.filter((x) => x.assembly?.parts.length))
    for (let i = 0; i < dv.assembly!.parts.length; i++)
      it(`fjern delen ${i} (${dv.assembly!.parts[i].role}: ${dv.assembly!.parts[i].name}) fra ${dv.id}`, () => {
        const p = viaStore(base, (dr) => void removeAssemblyPart(dr.sheets[0], dv.id, i));
        expect(() => runEverything(p)).not.toThrow();
        expect(deviceRefs(p).filter((id) => !exists(p, id))).toEqual([]);
      });

  it('fjernes indsatsen med egne klemmer, forsvinder dens "styrer" og Shelly-indgangen', () => {
    const b2 = base.sheets[0].devices.find((x) => x.id === 'b2')!;
    const i = b2.assembly!.parts.findIndex((x) => x.uid);
    const uid = b2.assembly!.parts[i].uid!;
    expect(b2.unitControls?.[uid]).toBeTruthy();
    const p = produce(base, (dr) => void removeAssemblyPart(dr.sheets[0], 'b2', i));
    const s = p.sheets[0];
    expect(s.devices.find((x) => x.id === 'b2')!.unitControls).toBeUndefined();
    expect(s.devices.find((x) => x.id === 'sh')!.smart![0].inputs[0].switchDeviceId).toBeUndefined();
    // Symbolets egen "styrer" og alt andet er urørt
    expect(s.devices.find((x) => x.id === 'b2')!.controls).toEqual(['sp']);
    expect(s.devices.find((x) => x.id === 'a')).toBe(base.sheets[0].devices.find((x) => x.id === 'a'));
  });

  it('en sletning uden løse henvisninger ændrer ikke de andre symboler', () => {
    const p = produce(base, (dr) => void deleteItems(dr.sheets[0], [{ kind: 'device', id: 'k' }]));
    for (const d of p.sheets[0].devices) expect(d).toBe(base.sheets[0].devices.find((x) => x.id === d.id));
  });
});
