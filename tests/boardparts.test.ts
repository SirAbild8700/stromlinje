import { describe, expect, it } from 'vitest';
import { newBoard, suggestWiring } from '../src/board/autoplace';
import { buildNet, nodeKey, reach, suppliesIn } from '../src/board/net';
import { applyCatalogToPart, newPart, placePart, removePart, syncBoardItems } from '../src/board/parts';
import { defaultTerminals, fitsTerminal, planProblems, sideDefs } from '../src/board/terminals';
import { buildMaterials } from '../src/calc/materials';
import { runRules, type RuleRun } from '../src/calc/rules';
import { defaultTables } from '../src/calc/tables';
import { emptyCatalog } from '../src/catalog/catalog';
import { DEFAULT_CATEGORIES, parseCategories } from '../src/catalog/categories';
import { newGroup, newProject } from '../src/model/defaults';
import type { BoardDesign, BoardItem, BoardPart, BoardTerminal, CatalogItem, Project } from '../src/model/types';

const T = defaultTables();

function project(): Project {
  const p = newProject('Test');
  p.settings.supply.phases = 3;
  p.settings.supply.mainFuseA = 25;
  p.rcdUnits = [{ id: 'r1', name: 'RCD1', ratingA: 40, ratingMa: 30, type: 'A', poles: 4 }];
  for (let i = 0; i < 6; i++) {
    const g = newGroup(p.groups);
    g.id = 'g' + i;
    g.rcdUnitId = 'r1';
    g.phase = (['L1', 'L2', 'L3'] as const)[i % 3];
    p.groups.push(g);
  }
  const k = newGroup(p.groups);
  k.id = 'gk';
  k.protection = { type: 'RCBO', curve: 'B', ratingA: 16, poles: 1 };
  k.rcdUnitId = undefined;
  p.groups.push(k);
  return p;
}

/** Projekt med SPD, måler (gruppe 7) og omskifter (hele tavlen), placeret og forbundet efter forslaget. */
function wired(patch?: (p: Project, parts: { spd: BoardPart; m: BoardPart; q: BoardPart }) => void): { p: Project; b: BoardDesign } {
  const p = project();
  const spd = newPart('spd', p);
  p.boardParts = [spd];
  const m = newPart('maaler', p);
  p.boardParts.push(m);
  const q = newPart('omskifter', p);
  p.boardParts.push(q);
  m.groupIds = ['gk'];
  patch?.(p, { spd, m, q });
  const b = newBoard(p);
  p.boards = [b];
  Object.assign(b, suggestWiring(b, p));
  return { p, b };
}
const rule = (p: Project, id: string): RuleRun => runRules(p, T).find((r) => r.rule.id === id)!;
const levels = (r: RuleRun) => r.findings.map((f) => f.level);
const itemOf = (b: BoardDesign, partId: string) => b.items.find((i) => i.partId === partId)!;
const onItem = (t: BoardTerminal, it: BoardItem, side?: 'top' | 'bottom') => 'itemId' in t && t.itemId === it.id && (!side || t.side === side);

describe('klemmeplaner', () => {
  it('typiske planer pr. komponent', () => {
    const spd = defaultTerminals({ kind: 'overspænding', poles: 4, aux: ['meld'] });
    expect(spd.filter((d) => d.side === 'top').map((d) => d.fn)).toEqual(['L1', 'L2', 'L3', 'N']);
    expect(spd.filter((d) => d.side === 'bottom').map((d) => d.label)).toEqual(['PE', '11', '12', '14']);
    const m = defaultTerminals({ kind: 'måler', poles: 2, aux: ['S0'] });
    expect(m.filter((d) => d.role === 'ind').map((d) => d.fn)).toEqual(['L', 'N']);
    expect(m.filter((d) => d.role === 'ud').map((d) => d.fn)).toEqual(['L', 'N']);
    expect(m.some((d) => d.label === 'S0+')).toBe(true);
    const q = defaultTerminals({ kind: 'omskifter', poles: 4 });
    expect(q.filter((d) => d.role === 'kilde1')).toHaveLength(4);
    expect(q.filter((d) => d.role === 'kilde2')).toHaveLength(4);
    expect(q.filter((d) => d.role === 'fælles').map((d) => d.fn)).toEqual(['L1', 'L2', 'L3', 'N']);
    // Ældre komponenter: lige så mange klemmer pr. side som poler
    const mcb = defaultTerminals({ kind: 'mcb', poles: 1 });
    expect(sideDefs({ kind: 'mcb', poles: 1 }, 'top')).toHaveLength(1);
    expect(mcb[0].fn).toBe('L');
  });

  it('leder og klemme skal passe sammen', () => {
    const [l, n] = defaultTerminals({ kind: 'måler', poles: 2 });
    expect(fitsTerminal(l, 'L2')).toBe(true);
    expect(fitsTerminal(l, 'N')).toBe(false);
    expect(fitsTerminal(n, 'N')).toBe(true);
    expect(fitsTerminal(n, 'PE')).toBe(false);
    expect(fitsTerminal({ label: '1', side: 'top' }, 'PE')).toBe(true);
  });

  it('finder fejl i en tastet klemmeplan', () => {
    expect(planProblems(defaultTerminals({ kind: 'omskifter', poles: 4 }))).toEqual([]);
    const bad = [
      { label: '1', side: 'top' as const },
      { label: '1', side: 'top' as const },
      { label: '', side: 'bottom' as const },
    ];
    expect(planProblems(bad).length).toBeGreaterThanOrEqual(2);
  });
});

describe('tavlekomponenter', () => {
  it('nye navne, placering og sletning', () => {
    const p = project();
    const a = newPart('spd', p);
    p.boardParts = [a];
    const c = newPart('spd', p);
    expect(a.name).toBe('SPD1');
    expect(c.name).toBe('SPD2');
    expect(a.phases).toBe(3);
    const b = newBoard(p);
    p.boards = [b];
    // newBoard sætter den med i tavlen
    expect(b.items.some((i) => i.partId === a.id)).toBe(true);
    p.boardParts.push(c);
    const id = placePart(p, b.id, c.id);
    expect(id).toBeTruthy();
    const it2 = b.items.find((i) => i.id === id)!;
    expect(it2.kind).toBe('overspænding');
    expect(it2.poles).toBe(4);
    removePart(p, c.id);
    expect(b.items.some((i) => i.partId === c.id)).toBe(false);
    expect(p.boardParts.map((x) => x.id)).toEqual([a.id]);
  });

  it('klemmeplanen fra varen i kataloget bruges i tavlen', () => {
    const { p, b } = wired();
    const q = p.boardParts!.find((x) => x.kind === 'omskifter')!;
    const C = emptyCatalog();
    const terms = [
      { label: '1', side: 'top' as const, fn: 'L' as const, role: 'kilde1' as const, link: 'a' },
      { label: '3', side: 'top' as const, fn: 'N' as const, role: 'kilde1' as const, link: 'b' },
      { label: '5', side: 'top' as const, fn: 'L' as const, role: 'kilde2' as const, link: 'a' },
      { label: '7', side: 'top' as const, fn: 'N' as const, role: 'kilde2' as const, link: 'b' },
      { label: '2', side: 'bottom' as const, fn: 'L' as const, role: 'fælles' as const, link: 'a', maxMm2: 16 },
      { label: '4', side: 'bottom' as const, fn: 'N' as const, role: 'fælles' as const, link: 'b', maxMm2: 16 },
    ];
    const ci: CatalogItem = { id: 'v1', kind: 'tavle', name: 'Omskifter 40 A 2P', elNumber: '1234567890', unit: 'stk', board: { kind: 'omskifter', poles: 2, ratingA: 40, terminals: terms } } as CatalogItem;
    C.items.push(ci);
    q.catalogId = 'v1';
    applyCatalogToPart(q, ci);
    expect(q.poles).toBe(2);
    expect(q.ratingA).toBe(40);
    syncBoardItems(p, C);
    const it = itemOf(b, q.id);
    expect(it.terminals?.map((d) => d.label)).toEqual(['1', '3', '5', '7', '2', '4']);
    expect(sideDefs(it, 'bottom')).toHaveLength(2);
    // Materialelisten bruger varen
    const line = buildMaterials(p, null, T, C).find((l) => l.elNumber === '1234567890');
    expect(line?.name).toBe('Omskifter 40 A 2P');
  });

  it('kommer i materialelisten uden vare', () => {
    const { p } = wired();
    const names = buildMaterials(p, null, T, emptyCatalog())
      .filter((l) => l.category === 'Tavle')
      .map((l) => l.name);
    expect(names.some((n) => /overspænding/i.test(n))).toBe(true);
    expect(names.some((n) => /måler/i.test(n))).toBe(true);
    expect(names.some((n) => /omskifter/i.test(n))).toBe(true);
  });

  it('nye kategorier lægges ind i gamle kataloger', () => {
    const old = DEFAULT_CATEGORIES.filter((c) => !['k-spd', 'k-maaler', 'k-omskifter'].includes(c.id));
    const cats = parseCategories(old, 1);
    expect(cats.some((c) => c.id === 'k-spd' && c.parentId === 'k-tavle')).toBe(true);
    expect(cats.some((c) => c.id === 'k-omskifter')).toBe(true);
    // En slettet kategori kommer ikke igen i et katalog i ny udgave
    expect(parseCategories(old, 2).some((c) => c.id === 'k-spd')).toBe(false);
  });
});

describe('forslag til ledere og regeltjek af tavlen', () => {
  it('forslaget giver ingen fejl eller advarsler', () => {
    const { p, b } = wired();
    for (const id of ['board-terminals', 'board-spd', 'board-meter', 'board-changeover']) {
      const r = rule(p, id);
      expect(levels(r).filter((l) => l === 'fejl' || l === 'advarsel'), `${id}: ${r.findings.map((f) => f.message).join(' / ')}`).toEqual([]);
    }
    // Kamskinnen fødes med hver fase til sin egen automatsikring
    const rcd = b.items.find((i) => i.kind === 'rcd')!;
    const targets = b.wires.filter((w) => onItem(w.from, rcd, 'bottom') && w.kind !== 'N').map((w) => ('itemId' in w.to ? `${w.to.itemId}:${w.to.pole}` : ''));
    expect(new Set(targets).size).toBe(targets.length);
    // Måleren sidder efter kombiafbryderen for gruppe 7
    const m = itemOf(b, p.boardParts!.find((x) => x.kind === 'maaler')!.id);
    expect(b.wires.some((w) => onItem(w.from, m, 'bottom') && 'edge' in w.to && w.to.label === 'Gr. 7')).toBe(true);
    // SPD'en har korte, buede ledere
    const s = itemOf(b, p.boardParts!.find((x) => x.kind === 'spd')!.id);
    expect(b.wires.filter((w) => onItem(w.to, s) || onItem(w.from, s)).every((w) => w.style === 'bue')).toBe(true);
  });

  it('en leder på en forkert klemme', () => {
    const { p, b } = wired();
    const m = itemOf(b, p.boardParts!.find((x) => x.kind === 'maaler')!.id);
    const w = b.wires.find((x) => x.kind !== 'N' && (onItem(x.to, m, 'top') || onItem(x.from, m, 'top')))!;
    w.kind = 'PE';
    const r = rule(p, 'board-terminals');
    expect(r.status).toBe('fejl');
    expect(r.findings.find((f) => f.level === 'fejl')?.board?.wireId).toBe(w.id);
  });

  it('SPD uden jord, for tynd jordleder og type 1 efter en fejlstrømsafbryder', () => {
    let { p, b } = wired();
    const spdItem = () => itemOf(b, p.boardParts!.find((x) => x.kind === 'spd')!.id);
    const peWire = () => b.wires.find((w) => w.kind === 'PE' && (onItem(w.from, spdItem()) || onItem(w.to, spdItem())))!;
    peWire().crossSectionMm2 = 2.5;
    expect(rule(p, 'board-spd').findings.some((f) => f.level === 'fejl' && /jordlederen/.test(f.message))).toBe(true);
    b.wires = b.wires.filter((w) => w !== peWire());
    expect(rule(p, 'board-spd').findings.some((f) => f.level === 'fejl' && /jord \(PE\)/.test(f.message))).toBe(true);

    // Type 1 fødes fra en fejlstrømsafbryder
    ({ p, b } = wired((_, { spd }) => (spd.spdType = '1')));
    const rcd = b.items.find((i) => i.kind === 'rcd')!;
    const s = spdItem();
    for (const w of b.wires.filter((x) => onItem(x.to, s, 'top'))) {
      const k = sideDefs(rcd, 'bottom').findIndex((d) => d.fn === w.kind);
      w.from = { itemId: rcd.id, side: 'bottom', pole: k };
    }
    const r = rule(p, 'board-spd');
    expect(r.findings.some((f) => f.level === 'advarsel' && /534\.4\.7/.test(f.message))).toBe(true);
  });

  it('for lange ledere til SPD', () => {
    const { p, b } = wired();
    const s = itemOf(b, p.boardParts!.find((x) => x.kind === 'spd')!.id);
    for (const w of b.wires) if (onItem(w.from, s) || onItem(w.to, s)) w.style = 'bundt';
    const r = rule(p, 'board-spd');
    const long = r.findings.find((f) => /tilslutningslederne/.test(f.message));
    expect(long?.level).toBe('advarsel');
  });

  it('en måler, der vender forkert', () => {
    const { p, b } = wired();
    const m = itemOf(b, p.boardParts!.find((x) => x.kind === 'maaler')!.id);
    const flip = (t: BoardTerminal): BoardTerminal => (onItem(t, m) && 'itemId' in t ? { ...t, side: t.side === 'top' ? 'bottom' : 'top' } : t);
    for (const w of b.wires) {
      w.from = flip(w.from);
      w.to = flip(w.to);
    }
    const r = rule(p, 'board-meter');
    expect(r.findings.some((f) => f.level === 'fejl' && /vender forkert/.test(f.message))).toBe(true);
  });

  it('en 1-faset måler til en 3-faset gruppe og for lille Imax', () => {
    const { p } = wired((pp, { m }) => {
      const g = pp.groups.find((x) => x.id === 'g0')!;
      g.phase = '3-faset';
      g.protection = { ...g.protection, ratingA: 50, poles: 3 };
      m.groupIds = ['g0'];
    });
    const msgs = rule(p, 'board-meter').findings.filter((f) => f.level === 'fejl').map((f) => f.message);
    expect(msgs.some((x) => /3-faset måler/.test(x))).toBe(true);
    expect(msgs.some((x) => /tåler/.test(x))).toBe(true);
  });

  it('en omskifter, der kan forbinde nettet og generatoren', () => {
    const { p, b } = wired();
    expect(rule(p, 'board-changeover').findings.some((f) => f.level === 'ok')).toBe(true);
    // En leder fra generatoren direkte til fejlstrømsafbryderen
    const gen = b.wires.find((w) => 'edge' in w.from && w.from.label === 'Generator' && w.kind === 'L1')!;
    const rcd = b.items.find((i) => i.kind === 'rcd')!;
    b.wires.push({ id: 'x', from: gen.from, to: { itemId: rcd.id, side: 'top', pole: 0 }, kind: 'L1', crossSectionMm2: 10 });
    const r = rule(p, 'board-changeover');
    expect(r.findings.some((f) => f.level === 'fejl' && /parallel/.test(f.message))).toBe(true);
  });

  it('en 2-polet omskifter i en 3-faset tavle', () => {
    const { p } = wired((_, { q }) => (q.poles = 2));
    expect(rule(p, 'board-changeover').findings.some((f) => f.level === 'fejl' && /463\.1\.4/.test(f.message))).toBe(true);
  });

  it('nettet følger kamskinnens faser', () => {
    const { p, b } = wired();
    const net = buildNet(b, p);
    const mcbs = b.items.filter((i) => i.kind === 'mcb').sort((a, c) => a.pos - c.pos);
    const k = (it: BoardItem) => nodeKey({ itemId: it.id, side: 'top', pole: 0 });
    const r = reach(net, [k(mcbs[0])], { block: new Set(b.items.filter((i) => i.kind === 'rcd').map((i) => i.id)) });
    expect(r.seen.has(k(mcbs[3]))).toBe(true); // samme fase (L1)
    expect(r.seen.has(k(mcbs[1]))).toBe(false); // L2
    expect(suppliesIn(net, reach(net, [k(mcbs[0])])).length).toBeGreaterThan(0);
  });
});
