import { describe, expect, it } from 'vitest';
import { newBoard, suggestWiring } from '../src/board/autoplace';
import { buildNet, nodeKey, reach } from '../src/board/net';
import { applyCatalogToPart, newPart, syncBoardItems } from '../src/board/parts';
import { planProblems, sideDefs } from '../src/board/terminals';
import { buildMaterials } from '../src/calc/materials';
import { runRules, type RuleRun } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { categoryOf } from '../src/catalog/categories';
import { emptyCatalog, parseCatalog } from '../src/catalog/catalog';
import { findReady, READY_ITEMS, readyById, readyItem, readyItems } from '../src/catalog/ready';
import { newGroup, newProject } from '../src/model/defaults';
import type { BoardDesign, CatalogItem, Project } from '../src/model/types';

const T = defaultTables();
const rule = (p: Project, id: string): RuleRun => runRules(p, T).find((r) => r.rule.id === id)!;
const bad = (r: RuleRun) => r.findings.filter((f) => f.level === 'fejl' || f.level === 'advarsel').map((f) => f.message);

function project(): Project {
  const p = newProject('Test');
  p.settings.supply.phases = 3;
  p.settings.supply.mainFuseA = 25;
  p.rcdUnits = [{ id: 'r1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
  for (let i = 0; i < 3; i++) {
    const g = newGroup(p.groups);
    g.id = 'g' + i;
    g.rcdUnitId = 'r1';
    g.phase = (['L1', 'L2', 'L3'] as const)[i % 3];
    p.groups.push(g);
  }
  return p;
}

/** Projekt med færdige varer som SPD og omskifter, placeret og forbundet efter forslaget. */
function withReady(spdId: string, switchId: string): { p: Project; b: BoardDesign; C: ReturnType<typeof emptyCatalog> } {
  const p = project();
  const C = emptyCatalog();
  const add = (id: string): CatalogItem => {
    const it = { ...readyItem(readyById(id)!), id: 'v-' + id } as CatalogItem;
    C.items.push(it);
    return it;
  };
  const spd = newPart('spd', p);
  applyCatalogToPart(spd, add(spdId));
  const q = newPart('omskifter', p);
  p.boardParts = [spd, q];
  applyCatalogToPart(q, add(switchId));
  const b = newBoard(p);
  p.boards = [b];
  syncBoardItems(p, C);
  Object.assign(b, suggestWiring(b, p));
  return { p, b, C };
}

describe('færdige varer fra databladene', () => {
  it('har gyldige klemmeplaner og data', () => {
    expect(READY_ITEMS.length).toBeGreaterThanOrEqual(5);
    expect(new Set(READY_ITEMS.map((r) => r.id)).size).toBe(READY_ITEMS.length);
    for (const r of READY_ITEMS) {
      const b = r.item.board!;
      expect(b, r.id).toBeTruthy();
      expect(planProblems(b.terminals ?? []), r.id).toEqual([]);
      expect(r.item.kind).toBe('tavle');
      expect(r.source.length).toBeGreaterThan(5);
    }
    const spd = readyById('schneider-iprd40r-3pn')!.item;
    expect(spd.elNumber).toBe('3368162001');
    expect(spd.ean).toBe('3606480506345');
    expect(spd.board).toMatchObject({ kind: 'overspænding', width: 4, spdType: '2', phases: 3 });
    expect(sideDefs({ kind: 'overspænding', poles: 4, terminals: spd.board!.terminals }, 'top').map((d) => d.label)).toEqual(['N', 'L1', 'L2', 'L3']);
    expect(sideDefs({ kind: 'overspænding', poles: 4, terminals: spd.board!.terminals }, 'bottom').map((d) => d.label)).toEqual(['PE', '11', '12', '14']);
    // OT63F3C: 6 moduler (105 mm), forsyning I + II foroven og udgang forneden under begge halvdele
    const f3 = readyById('abb-ot63f3c')!.item.board!;
    expect(f3).toMatchObject({ kind: 'omskifter', width: 6, poles: 3, ratingA: 63 });
    expect(f3.terminals!.filter((d) => d.side === 'top').map((d) => d.role)).toEqual(['kilde1', 'kilde1', 'kilde1', 'kilde2', 'kilde2', 'kilde2']);
    expect(f3.terminals!.filter((d) => d.side === 'bottom')).toHaveLength(6);
    expect(f3.terminals!.every((d) => d.maxMm2 === 35)).toBe(true);
    const f4 = readyById('abb-ot63f4c')!.item.board!;
    expect(f4).toMatchObject({ width: 8, poles: 4 });
    expect(f4.terminals!.filter((d) => d.side === 'top').map((d) => d.fn)).toEqual(['N', 'L1', 'L2', 'L3', 'L1', 'L2', 'L3', 'N']);
    expect(readyItems('omskifter').map((r) => r.id)).toEqual(['abb-ot63f3c', 'abb-ot63f4c', 'abb-ot80f3c', 'abb-ot80f4c']);
    expect(readyItems('overspænding')).toHaveLength(1);
    // Samme navn to gange forneden er kun i orden, når udgangene er broet sammen (samme forbindelse)
    const out = (link: string) => ({ label: 'L1', side: 'bottom' as const, fn: 'L1' as const, role: 'fælles' as const, link });
    expect(planProblems([out('a'), out('a')])).toEqual([]);
    expect(planProblems([out('a'), out('b')])).toHaveLength(1);
  });

  it('en kopi til Mine varer, der kan findes igen', () => {
    const r = readyById('schneider-iprd40r-3pn')!;
    const a = readyItem(r);
    expect(a.readyId).toBe(r.id);
    a.board!.terminals![0].label = 'X';
    expect(r.item.board!.terminals![0].label).toBe('N');
    const items = [{ ...a, id: 'v1' }] as CatalogItem[];
    expect(findReady(items, r)?.id).toBe('v1');
    // Også en vare, ejeren selv har oprettet med samme EL-nr.
    expect(findReady([{ id: 'v2', kind: 'tavle', name: 'Min SPD', elNumber: '33 6816 2001' }], r)?.id).toBe('v2');
    expect(findReady([], r)).toBeUndefined();
    // readyId overlever gem og indlæsning, og varen havner under Overspænding
    const C = parseCatalog(JSON.stringify({ items, standard: {} }));
    expect(C.items[0].readyId).toBe(r.id);
    expect(categoryOf(C.items[0], C.categories)?.id).toBe('k-spd');
    expect(categoryOf({ ...readyItem(readyById('abb-ot63f4c')!), id: 'v3' } as CatalogItem, C.categories)?.id).toBe('k-omskifter');
  });

  it('udgangene under I og II hænger sammen, men forsyningerne aldrig', () => {
    const { b, p } = withReady('schneider-iprd40r-3pn', 'abb-ot63f4c');
    const q = b.items.find((i) => i.partId === p.boardParts![1].id)!;
    expect(q.width).toBe(8);
    expect(q.terminals).toHaveLength(16);
    const net = buildNet(b, p);
    const top = sideDefs(q, 'top');
    const i1L1 = nodeKey({ itemId: q.id, side: 'top', pole: top.findIndex((d) => d.role === 'kilde1' && d.fn === 'L1') });
    const i2L1 = nodeKey({ itemId: q.id, side: 'top', pole: top.findIndex((d) => d.role === 'kilde2' && d.fn === 'L1') });
    const outs = sideDefs(q, 'bottom')
      .map((d, i) => ({ d, k: nodeKey({ itemId: q.id, side: 'bottom', pole: i }) }))
      .filter((x) => x.d.fn === 'L1')
      .map((x) => x.k);
    expect(outs).toHaveLength(2);
    const r1 = reach(net, [i1L1], { switchPos: 'I' });
    expect(outs.every((k) => r1.seen.has(k))).toBe(true);
    expect(r1.seen.has(i2L1)).toBe(false);
    expect(reach(net, [i1L1], { switchPos: 'open' }).seen.has(outs[0])).toBe(false);
  });

  it('forslaget med de færdige varer giver ingen fejl', () => {
    const { p } = withReady('schneider-iprd40r-3pn', 'abb-ot63f4c');
    for (const id of ['board-terminals', 'board-spd', 'board-changeover']) expect(bad(rule(p, id)), id).toEqual([]);
    expect(rule(p, 'board-changeover').findings.some((f) => f.level === 'ok')).toBe(true);
  });

  it('en 3-polet omskifter på en 3-faset forsyning giver fejl (nullen afbrydes ikke)', () => {
    const { p } = withReady('schneider-iprd40r-3pn', 'abb-ot63f3c');
    expect(rule(p, 'board-changeover').findings.some((f) => f.level === 'fejl' && /463\.1\.4/.test(f.message))).toBe(true);
  });

  it('materialelisten bruger varens navn og EL-nr.', () => {
    const { p, C } = withReady('schneider-iprd40r-3pn', 'abb-ot80f4c');
    const lines = buildMaterials(p, null, T, C);
    expect(lines.find((l) => l.elNumber === '3368162001')?.name).toMatch(/iPRD 40r/);
    expect(lines.some((l) => /ABB OT80F4C/.test(l.name))).toBe(true);
  });
});
