/**
 * Tavledesign ud fra projektet: placering af komponenter på skinnerne og forslag til ledere.
 */
import { newId } from '../model/ids';
import type { BoardBusbar, BoardDesign, BoardItem, BoardTerminal, BoardTermRole, BoardWire, BoardWireKind, BoardWireStyle, Group, Project } from '../model/types';
import { getProduct } from '../smart/catalog';
import { groupPoles, PART_ITEM_KIND, partAux, partPoles, partWidth, poleKind, psuWidth, smartWidth } from './catalog';
import { boardGeom, itemRect, terminalPos } from './layout';
import { conductorClass, sideDefs } from './terminals';

type Draft = Omit<BoardItem, 'id' | 'row' | 'pos'>;

/** Komponenterne fra projektet i en fornuftig rækkefølge (blokke, der helst står samlet). */
export function projectBlocks(project: Project): Draft[][] {
  const blocks: Draft[][] = [];
  const three = (project.settings.supply.phases ?? 1) === 3;
  blocks.push([{ kind: 'hovedafbryder', width: three ? 4 : 2, poles: three ? 4 : 2, label: '', ratingA: project.settings.supply.mainFuseA }]);
  // Tavlekomponenter (v0.32): omskifter og SPD lige efter hovedafbryderen, så målerne.
  const order = { omskifter: 0, spd: 1, maaler: 2 } as const;
  const parts = [...(project.boardParts ?? [])].sort((a, b) => order[a.kind] - order[b.kind]);
  if (parts.length)
    blocks.push(
      parts.map((p) => {
        const aux = partAux(p);
        return { kind: PART_ITEM_KIND[p.kind], width: partWidth(p), poles: partPoles(p), label: '', partId: p.id, ...(aux ? { aux } : {}) };
      }),
    );
  const mcb = (g: Group): Draft => {
    const p = groupPoles(g);
    if (g.protection.type === 'RCBO') return { kind: 'rcbo', width: p === 1 ? 1 : p + 1, poles: p + 1, label: '', groupId: g.id };
    return { kind: 'mcb', width: p, poles: p, label: '', groupId: g.id };
  };
  for (const u of project.rcdUnits ?? []) {
    const gs = project.groups.filter((g) => g.rcdUnitId === u.id);
    const p = u.poles >= 4 ? 4 : 2;
    blocks.push([{ kind: 'rcd', width: p, poles: p, label: '', rcdUnitId: u.id, ratingA: u.ratingA }, ...gs.map(mcb)]);
  }
  const free = project.groups.filter((g) => !g.rcdUnitId || !(project.rcdUnits ?? []).some((u) => u.id === g.rcdUnitId));
  for (const g of free) {
    if (g.protection.type !== 'RCBO' && g.rcd.present) {
      const p = groupPoles(g) >= 3 ? 4 : 2;
      blocks.push([{ kind: 'rcd', width: p, poles: p, label: '', groupId: g.id }, mcb(g)]);
    }
  }
  const rcbos = free.filter((g) => g.protection.type === 'RCBO');
  if (rcbos.length) blocks.push(rcbos.map(mcb));
  const plain = free.filter((g) => g.protection.type !== 'RCBO' && !g.rcd.present && g.protection.type !== 'ingen');
  if (plain.length) blocks.push(plain.map(mcb));
  for (const s of project.dcSupplies ?? []) blocks.push([{ kind: 'psu', width: psuWidth(s.outputV * s.ratedA), poles: 2, label: '', dcSupplyId: s.id }]);
  const smart: Draft[] = [];
  for (const sh of project.sheets)
    for (const d of sh.devices)
      for (const m of d.smart ?? []) {
        const p = getProduct(m.productId);
        if (p.mount === 'din') smart.push({ kind: 'smart', width: smartWidth(p.id), poles: Math.max(2, p.outputs || 2), label: '', smart: { deviceId: d.id, moduleId: m.id } });
      }
  if (smart.length) blocks.push(smart);
  // Nulskinner til fejlstrømsafbryderne og én jordskinne.
  const bars: Draft[] = (project.rcdUnits ?? []).map((u) => ({ kind: 'n-skinne' as const, width: 2, poles: 4, label: `N ${u.name}`, rcdUnitId: undefined }));
  if (plain.length) bars.push({ kind: 'n-skinne', width: 2, poles: 4, label: 'N' });
  bars.push({ kind: 'pe-skinne', width: 3, poles: 6, label: 'PE' });
  blocks.push(bars);
  return blocks;
}

/** Fyld blokkene ind på rækkerne (en blok holdes samlet, hvis den kan være på én række). */
export function packBlocks(blocks: Draft[][], modulesPerRow: number, startRow = 0): BoardItem[] {
  const out: BoardItem[] = [];
  let row = startRow;
  let pos = 0;
  for (const blk of blocks) {
    const w = blk.reduce((s, x) => s + x.width, 0);
    if (pos > 0 && pos + w > modulesPerRow && w <= modulesPerRow) {
      row++;
      pos = 0;
    }
    for (const it of blk) {
      if (pos + it.width > modulesPerRow) {
        row++;
        pos = 0;
      }
      out.push({ ...it, id: newId('tk'), row, pos });
      pos += it.width;
    }
  }
  return out;
}

export function newBoard(project: Project, name = 'Hovedtavle'): BoardDesign {
  const blocks = projectBlocks(project);
  const need = blocks.flat().reduce((s, x) => s + x.width, 0);
  const modulesPerRow = 18;
  // Plads til ca. 30 % reserve.
  const rows = Math.min(8, Math.max(2, Math.ceil((need * 1.3) / modulesPerRow)));
  const board: BoardDesign = {
    id: newId('tavle'),
    name,
    rows,
    modulesPerRow,
    railPitchMm: 125,
    depthMm: 100,
    material: 'plast',
    mounting: 'påvæg',
    ambientC: 25,
    style: 'bundt',
    ducts: false,
    ductMm: 30,
    items: [],
    wires: [],
    busbars: [],
  };
  board.items = packBlocks(blocks, modulesPerRow);
  board.rows = Math.max(board.rows, ...board.items.map((i) => i.row + 1));
  return board;
}

const refKey = (x: Partial<BoardItem>) =>
  x.partId ? `b:${x.partId}` : x.groupId ? `${x.kind === 'rcd' ? 'rcdg' : 'g'}:${x.groupId}` : x.rcdUnitId ? `u:${x.rcdUnitId}` : x.dcSupplyId ? `p:${x.dcSupplyId}` : x.smart ? `s:${x.smart.moduleId}` : null;

/** Komponenter i tavlen, hvis gruppe/RCD/forsyning/modul ikke findes i projektet længere. */
export function orphanItems(board: BoardDesign, project: Project): BoardItem[] {
  const keys = new Set(projectBlocks(project).flat().map(refKey).filter(Boolean));
  return board.items.filter((it) => {
    const k = refKey(it);
    return k !== null && !keys.has(k);
  });
}

/** Find første ledige plads med plads til en bredde. */
export function findFree(board: BoardDesign, width: number, skip?: Set<string>): { row: number; pos: number } | null {
  for (let row = 0; row < board.rows; row++) {
    const used = board.items.filter((i) => i.row === row && !skip?.has(i.id)).sort((a, b) => a.pos - b.pos);
    let pos = 0;
    for (const it of used) {
      if (it.pos - pos >= width) return { row, pos };
      pos = Math.max(pos, it.pos + it.width);
    }
    if (board.modulesPerRow - pos >= width) return { row, pos };
  }
  return null;
}

/** Tilføj komponenter fra projektet, der mangler i tavlen. Returnerer antal tilføjede og antal uden plads. */
export function addMissing(board: BoardDesign, project: Project): { added: number; noRoom: number } {
  const have = new Set(board.items.map(refKey).filter(Boolean));
  let added = 0;
  let noRoom = 0;
  for (const d of projectBlocks(project).flat()) {
    const k = refKey(d);
    if (!k || have.has(k)) continue;
    const at = findFree(board, d.width);
    if (!at) {
      noRoom++;
      continue;
    }
    board.items.push({ ...d, id: newId('tk'), ...at });
    have.add(k);
    added++;
  }
  return { added, noRoom };
}

/** Kan komponenten stå her (inden for rækken og uden at overlappe)? */
export function canPlace(board: BoardDesign, itemId: string, row: number, pos: number, width: number): boolean {
  if (row < 0 || row >= board.rows || pos < 0 || pos + width > board.modulesPerRow) return false;
  return !board.items.some((o) => o.id !== itemId && o.row === row && pos < o.pos + o.width && o.pos < pos + width);
}

// --- Forslag til ledere ---------------------------------------------------------------------

function groupCs(project: Project, g: Group): number {
  let cs = 0;
  for (const s of project.sheets) for (const c of s.cables) if (c.groupId === g.id && c.spec.kind === 'stærkstrøm') cs = Math.max(cs, c.spec.crossSectionMm2);
  return cs || (g.protection.ratingA > 13 ? 2.5 : 1.5);
}


/** SPD-lederes tværsnit (mm²) – fra tabellen 'tavle-tjek'. */
export interface SpdCs {
  line1: number;
  pe1: number;
  line2: number;
  pe2: number;
}
const SPD_CS: SpdCs = { line1: 6, pe1: 16, line2: 2.5, pe2: 6 };

/** Klemmen på siden, der passer til lederen (samme fase først, så en vilkårlig fase, så en fri klemme). */
export function termFor(it: BoardItem, side: 'top' | 'bottom', kind: BoardWireKind, role?: BoardTermRole): BoardTerminal | null {
  const defs = sideDefs(it, side);
  const ok = (d: (typeof defs)[number]) => !role || d.role === role;
  let i = defs.findIndex((d) => ok(d) && d.fn === kind);
  if (i < 0 && conductorClass(kind) === 'fase') i = defs.findIndex((d) => ok(d) && !!d.fn && conductorClass(d.fn) === 'fase');
  if (i < 0) i = defs.findIndex((d) => ok(d) && !d.fn);
  return i < 0 ? null : { itemId: it.id, side, pole: i };
}

/** Faseklemmerne på en side (alt andet end N, PE, DC og styring). */
const phaseIdx = (it: BoardItem, side: 'top' | 'bottom') =>
  sideDefs(it, side)
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => !d.fn || conductorClass(d.fn) === 'fase')
    .map(({ i }) => i);

const sameTerm = (a: BoardTerminal, b: BoardTerminal) =>
  'itemId' in a && 'itemId' in b ? a.itemId === b.itemId && a.side === b.side && a.pole === b.pole : 'edge' in a && 'edge' in b && a.edge === b.edge && Math.round(a.x) === Math.round(b.x);

/**
 * Lav et forslag til ledere: forsyning ind, hovedafbryder → RCD'er, kamskinner til automatsikringerne,
 * nul og jord til skinnerne og afgange for hver gruppe og 24 V-forsyning ud i bunden.
 * Tavlekomponenter (v0.32): SPD parallelt efter hovedafbryderen med jord til jordskinnen, omskifter mellem
 * hovedafbryderen og resten (eller de valgte grupper) med forsyning II ind fra toppen, og bimålere efter
 * gruppens automatsikring (én gruppe) eller foran grupperne (flere).
 */
export function suggestWiring(board: BoardDesign, project: Project, spdCs: SpdCs = SPD_CS): { wires: BoardWire[]; busbars: BoardBusbar[] } {
  const g = boardGeom(board);
  const wires: BoardWire[] = [];
  const busbars: BoardBusbar[] = [];
  const items = board.items;
  const main = items.find((i) => i.kind === 'hovedafbryder');
  const pe = items.find((i) => i.kind === 'pe-skinne');
  const nBars = items.filter((i) => i.kind === 'n-skinne');
  const three = (project.settings.supply.phases ?? 1) === 3;
  const feedCs = (project.settings.supply.mainFuseA ?? 25) > 35 ? 16 : 10;
  const W = (from: BoardTerminal | null, to: BoardTerminal | null, kind: BoardWireKind, cs: number, style?: BoardWireStyle) => {
    if (from && to) wires.push({ id: newId('led'), from, to, kind, crossSectionMm2: cs, ...(style ? { style } : {}) });
  };
  const nSide = (it: BoardItem, side: 'top' | 'bottom') => sideDefs(it, side).length;
  const top = (it: BoardItem, pole: number): BoardTerminal => ({ itemId: it.id, side: 'top', pole: Math.min(pole, Math.max(0, nSide(it, 'top') - 1)) });
  const bot = (it: BoardItem, pole: number): BoardTerminal => ({ itemId: it.id, side: 'bottom', pole: Math.min(pole, Math.max(0, nSide(it, 'bottom') - 1)) });
  const x = (t: BoardTerminal) => terminalPos(board, g, t)!.p.x;
  const nTerm = (it: BoardItem, side: 'top' | 'bottom') => termFor(it, side, 'N') ?? (side === 'top' ? top(it, nSide(it, side) - 1) : bot(it, nSide(it, side) - 1));
  // Kilde for en fase og for nul (hovedafbryderens udgang, ellers ind fra toppen).
  const srcL = (k: BoardWireKind, nearX: number): BoardTerminal => (main ? (termFor(main, 'bottom', k) ?? bot(main, 0)) : { edge: 'top', x: nearX });
  const srcN = (nearX: number): BoardTerminal => (main ? nTerm(main, 'bottom') : { edge: 'top', x: nearX });
  const kOf = (gr: Group | undefined): BoardWireKind => (three && gr && ['L1', 'L2', 'L3'].includes(gr.phase) ? (gr.phase as BoardWireKind) : 'L');
  const isGroupDev = (i: BoardItem) => (i.kind === 'mcb' || i.kind === 'rcbo') && !!i.groupId;

  // Forsyning ind til hovedafbryderen og jord til jordskinnen
  if (main) sideDefs(main, 'top').forEach((_, p) => W({ edge: 'top', x: x(top(main, p)) }, top(main, p), poleKind(main, 'top', p), feedCs));
  if (pe) W({ edge: 'top', x: x(top(pe, 0)) }, top(pe, 0), 'PE', feedCs);

  const nBarUse = new Map<string, number>();
  const nextN = (bar: BoardItem) => {
    const i = nBarUse.get(bar.id) ?? 0;
    nBarUse.set(bar.id, i + 1);
    return i % Math.max(1, nSide(bar, 'bottom'));
  };
  let peUse = 1;
  const nextPe = () => (pe ? bot(pe, peUse++ % Math.max(1, nSide(pe, 'bottom'))) : null);
  const exits = new Map<number, number>();
  const exitX = (x0: number) => {
    // Afgange spredes lidt, så de ikke ligger oven i hinanden.
    let xx = Math.round(x0);
    while (exits.has(xx)) xx += 6;
    exits.set(xx, 1);
    return xx;
  };
  const groupOut = (gr: Group, dev: BoardItem, nSrc: BoardTerminal | null) => {
    const cs = groupCs(project, gr);
    const ph = phaseIdx(dev, 'bottom');
    const ex = exitX(itemRect(g, dev).x + itemRect(g, dev).w / 2);
    ph.forEach((p, k) => W(bot(dev, p), { edge: 'bottom', x: ex + k * 4, label: `Gr. ${gr.number}` }, ph.length >= 3 ? (['L1', 'L2', 'L3'] as const)[Math.min(k, 2)] : kOf(gr), cs));
    if (nSrc) W(nSrc, { edge: 'bottom', x: ex + ph.length * 4, label: `Gr. ${gr.number}` }, 'N', cs);
    if (pe) W(nextPe(), { edge: 'bottom', x: ex + (ph.length + 1) * 4, label: `Gr. ${gr.number}` }, 'PE', cs);
  };

  // RCD-blokke
  let barIdx = 0;
  for (const rcd of items.filter((i) => i.kind === 'rcd' && i.rcdUnitId)) {
    const bar = nBars[barIdx++] ?? null;
    sideDefs(rcd, 'top').forEach((_, p) => {
      const k = poleKind(rcd, 'top', p);
      W(k === 'N' ? srcN(x(top(rcd, p))) : srcL(k, x(top(rcd, p))), top(rcd, p), k, 6);
    });
    if (bar) W(nTerm(rcd, 'bottom'), top(bar, 0), 'N', 6);
    const gs = items.filter((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && project.groups.find((gr) => gr.id === i.groupId)?.rcdUnitId === rcd.rcdUnitId);
    const sameRow = gs.filter((i) => i.row === rcd.row).sort((a, b) => a.pos - b.pos);
    const rcdPh = phaseIdx(rcd, 'bottom');
    if (sameRow.length) {
      const first = sameRow[0];
      const lastI = sameRow[sameRow.length - 1];
      busbars.push({ id: newId('kam'), row: rcd.row, from: first.pos, to: lastI.pos + lastI.width - 1, side: 'top', phases: rcdPh.length >= 3 ? 3 : 1 });
      // Fødning fra RCD'ens udgang til kamskinnen: hver fase til den første automatsikring på den fase.
      const feeds = rcdPh.slice(0, 3).map((p) => {
        const k = poleKind(rcd, 'bottom', p);
        return { p, k, dev: sameRow.find((d) => kOf(project.groups.find((gr) => gr.id === d.groupId)) === k) };
      });
      if (!feeds.some((f) => f.dev) && feeds.length) feeds[0].dev = first;
      for (const f of feeds) if (f.dev) W(bot(rcd, f.p), termFor(f.dev, 'top', f.k) ?? top(f.dev, 0), f.k, 6);
    }
    for (const dev of gs) {
      const gr = project.groups.find((x) => x.id === dev.groupId)!;
      if (!sameRow.includes(dev)) W(termFor(rcd, 'bottom', kOf(gr)) ?? bot(rcd, 0), termFor(dev, 'top', kOf(gr)) ?? top(dev, 0), kOf(gr), 2.5);
      groupOut(gr, dev, bar ? bot(bar, nextN(bar)) : nTerm(rcd, 'bottom'));
    }
  }
  // Grupper med egen RCD
  for (const rcd of items.filter((i) => i.kind === 'rcd' && i.groupId)) {
    const gr = project.groups.find((x) => x.id === rcd.groupId);
    const dev = items.find((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && i.groupId === rcd.groupId);
    if (!gr) continue;
    const k = kOf(gr);
    const rl = termFor(rcd, 'top', k) ?? top(rcd, 0);
    W(srcL(k, x(rl)), rl, k, 6);
    const rn = nTerm(rcd, 'top');
    W(srcN(x(rn)), rn, 'N', 6);
    if (dev) {
      W(termFor(rcd, 'bottom', k) ?? bot(rcd, 0), termFor(dev, 'top', k) ?? top(dev, 0), k, groupCs(project, gr));
      groupOut(gr, dev, nTerm(rcd, 'bottom'));
    }
  }
  // Kombiafbrydere og grupper uden RCD
  const plainBar = nBars[barIdx] ?? null;
  if (plainBar) W(srcN(x(top(plainBar, 0))), top(plainBar, 0), 'N', 6);
  for (const dev of items.filter(isGroupDev)) {
    const gr = project.groups.find((x) => x.id === dev.groupId);
    if (!gr || (gr.rcdUnitId && (project.rcdUnits ?? []).some((u) => u.id === gr.rcdUnitId))) continue;
    if (items.some((i) => i.kind === 'rcd' && i.groupId === gr.id)) continue;
    const k = kOf(gr);
    const dl = termFor(dev, 'top', k) ?? top(dev, 0);
    W(srcL(k, x(dl)), dl, k, groupCs(project, gr));
    if (dev.kind === 'rcbo') {
      const dn = nTerm(dev, 'top');
      W(srcN(x(dn)), dn, 'N', groupCs(project, gr));
      groupOut(gr, dev, nTerm(dev, 'bottom'));
    } else groupOut(gr, dev, plainBar ? bot(plainBar, nextN(plainBar)) : null);
  }
  // 24 V-forsyninger: fødes fra deres gruppe, DC ud i bunden
  for (const psu of items.filter((i) => i.kind === 'psu' && i.dcSupplyId)) {
    const s = project.dcSupplies?.find((x) => x.id === psu.dcSupplyId);
    const dev = s?.groupId ? items.find((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && i.groupId === s.groupId) : undefined;
    const pl = termFor(psu, 'top', 'L') ?? top(psu, 0);
    const pn = nTerm(psu, 'top');
    if (dev) W(bot(dev, phaseIdx(dev, 'bottom')[0] ?? 0), pl, kOf(project.groups.find((x) => x.id === s!.groupId)), 1.5);
    else W(srcL('L', x(pl)), pl, 'L', 1.5);
    W(srcN(x(pn)), pn, 'N', 1.5);
    const ex = exitX(itemRect(g, psu).x + itemRect(g, psu).w / 2);
    W(termFor(psu, 'bottom', 'DC+') ?? bot(psu, 0), { edge: 'bottom', x: ex, label: s?.name ?? '24 V' }, 'DC+', 1.5);
    W(termFor(psu, 'bottom', 'DC-') ?? bot(psu, 1), { edge: 'bottom', x: ex + 4, label: s?.name ?? '24 V' }, 'DC-', 1.5);
  }

  // --- Tavlekomponenter (v0.32) -------------------------------------------------------------
  const parts = project.boardParts ?? [];
  const itemOf = (id: string) => items.find((i) => i.partId === id);
  // Komponenten, der føder gruppen fra oven (fælles RCD, egen RCD eller automatsikringen/RCBO'en).
  const feedDevice = (gr: Group): BoardItem | undefined =>
    (gr.rcdUnitId ? items.find((i) => i.kind === 'rcd' && i.rcdUnitId === gr.rcdUnitId) : undefined) ??
    items.find((i) => i.kind === 'rcd' && i.groupId === gr.id) ??
    items.find((i) => isGroupDev(i) && i.groupId === gr.id);
  const groupsOf = (ids: string[] | undefined) => (ids ?? []).map((id) => project.groups.find((x) => x.id === id)).filter((x): x is Group => !!x);
  // Fødekomponenterne for de valgte grupper – kun dem, der ikke også føder andre grupper (en fælles RCD med
  // kamskinne kan ikke deles; så bliver lederne, hvor de er, og regeltjekket siger til).
  const ownFeeds = (sel: Group[]) => {
    const out = new Set<string>();
    for (const gr of sel) {
      const fd = feedDevice(gr);
      if (fd && project.groups.every((o) => feedDevice(o) !== fd || sel.includes(o))) out.add(fd.id);
    }
    return out;
  };
  const exitWires = (gr: Group) => wires.filter((w) => w.kind !== 'PE' && [w.from, w.to].some((t) => 'edge' in t && t.label === `Gr. ${gr.number}`));
  const endOn = (w: BoardWire, pred: (t: BoardTerminal) => boolean): 'from' | 'to' | null => (pred(w.from) ? 'from' : pred(w.to) ? 'to' : null);
  const other = (e: 'from' | 'to') => (e === 'from' ? 'to' : 'from');
  const onTop = (set: Set<string>) => (t: BoardTerminal) => 'itemId' in t && t.side === 'top' && set.has(t.itemId);
  // En klemme får kun én fase (en 1-faset måler kan ikke tage tre faser – så bliver lederen, hvor den er).
  const used = new Map<string, BoardWireKind>();
  const pick = (it: BoardItem, side: 'top' | 'bottom', kind: BoardWireKind, role: BoardTermRole): BoardTerminal | null => {
    const t = termFor(it, side, kind, role);
    if (!t || !('itemId' in t)) return null;
    const key = `${t.itemId}:${t.side}:${t.pole}`;
    const was = used.get(key);
    if (was && was !== kind) return null;
    used.set(key, kind);
    return t;
  };

  /**
   * Sæt en komponent ind foran nogle ledere: hver leder, der ender på `isLoad`, flyttes til komponentens udgang
   * (rolle `outRole`), og en ny leder går fra den gamle kilde til komponentens indgang (`inRole`) – én pr. leder-type.
   */
  const insertBefore = (it: BoardItem, ws: BoardWire[], isLoad: (t: BoardTerminal) => boolean, inRole: BoardTermRole, outRole: BoardTermRole) => {
    const fed = new Map<string, BoardTerminal>();
    for (const w of ws) {
      const le = endOn(w, isLoad);
      if (!le) continue;
      const se = other(le);
      const src = w[se];
      const out = pick(it, 'bottom', w.kind, outRole);
      const inp = out ? pick(it, 'top', w.kind, inRole) : null;
      if (!out || !inp) continue;
      const key = `${w.kind}|${'itemId' in src ? `${src.itemId}:${src.side}:${src.pole}` : `${src.edge}:${Math.round(src.x)}`}`;
      if (!fed.has(key) && !wires.some((x) => sameTerm(x.to, inp) && sameTerm(x.from, src))) {
        fed.set(key, inp);
        W(src, inp, w.kind, Math.max(w.crossSectionMm2, 2.5));
      }
      w[se] = out;
    }
  };

  // Overspændingsbeskyttelse: parallelt på hovedafbryderens udgang, jord til jordskinnen.
  for (const p of parts.filter((x) => x.kind === 'spd')) {
    const it = itemOf(p.id);
    if (!it) continue;
    const t1 = p.spdType === '1' || p.spdType === '1+2';
    sideDefs(it, 'top').forEach((d, i) => {
      if (!d.fn || d.fn === 'PE' || d.fn === 'styring') return;
      const t = top(it, i);
      W(d.fn === 'N' ? srcN(x(t)) : srcL(d.fn, x(t)), t, d.fn, t1 ? spdCs.line1 : spdCs.line2, 'bue');
    });
    const peT = termFor(it, 'bottom', 'PE');
    if (peT) W(peT, pe ? top(pe, Math.min(1, nSide(pe, 'top') - 1)) : { edge: 'top', x: x(peT) }, 'PE', t1 ? spdCs.pe1 : spdCs.pe2, 'bue');
  }

  // Omskifter 1-0-2: mellem hovedafbryderen og tavlen (eller de valgte grupper), forsyning II ind fra toppen.
  for (const p of parts.filter((x) => x.kind === 'omskifter')) {
    const it = itemOf(p.id);
    if (!it) continue;
    const sel = groupsOf(p.groupIds);
    const isSrc = (t: BoardTerminal) => (main ? 'itemId' in t && t.itemId === main.id && t.side === 'bottom' : 'edge' in t && t.edge === 'top' && !t.label);
    let moving: BoardWire[];
    let isLoad: (t: BoardTerminal) => boolean;
    if (!sel.length) {
      // Hele tavlen: alt, der fødes fra hovedafbryderen (undtagen jord).
      moving = wires.filter((w) => w.kind !== 'PE' && endOn(w, isSrc) && !(main && endOn(w, (t) => 'itemId' in t && t.itemId === main.id && t.side === 'top')));
      isLoad = (t) => !isSrc(t);
    } else {
      const feeds = ownFeeds(sel);
      moving = wires.filter((w) => w.kind !== 'PE' && endOn(w, isSrc) && endOn(w, onTop(feeds)));
      isLoad = onTop(feeds);
      // Grupper med nul fra den fælles nulskinne: nullen skal også gennem omskifteren.
      for (const gr of sel) {
        const dev = feedDevice(gr);
        if (!dev || dev.kind !== 'mcb' || !feeds.has(dev.id)) continue;
        for (const w of exitWires(gr).filter((w) => w.kind === 'N')) {
          const e = endOn(w, (t) => 'itemId' in t && nBars.some((b) => b.id === t.itemId));
          const out = pick(it, 'bottom', 'N', 'fælles');
          if (e && out) w[e] = out;
        }
      }
    }
    // Udgangen: flyt kildeenden af lederne til omskifterens fælles klemmer.
    for (const w of moving) {
      const se = endOn(w, isSrc);
      const out = se ? pick(it, 'bottom', w.kind, 'fælles') : null;
      if (se && out && isLoad(w[other(se)])) w[se] = out;
    }
    // Forsyning I fra hovedafbryderen og forsyning II fra toppen
    sideDefs(it, 'top').forEach((d, i) => {
      if (d.role !== 'kilde1' && d.role !== 'kilde2') return;
      const k = d.fn ?? 'L';
      const t = top(it, i);
      if (d.role === 'kilde1') W(k === 'N' ? srcN(x(t)) : srcL(k, x(t)), t, k, feedCs);
      else W({ edge: 'top', x: Math.round(x(t)), label: p.source2 || 'Forsyning II' }, t, k, feedCs);
    });
  }

  // Bimålere: efter automatsikringen for én gruppe, foran grupperne for flere.
  for (const p of parts.filter((x) => x.kind === 'maaler')) {
    const it = itemOf(p.id);
    const sel = groupsOf(p.groupIds);
    if (!it || !sel.length) continue;
    if (sel.length === 1) {
      const gr = sel[0];
      insertBefore(it, exitWires(gr), (t) => 'edge' in t && t.label === `Gr. ${gr.number}`, 'ind', 'ud');
    } else {
      const feeds = ownFeeds(sel);
      const ws = wires.filter((w) => w.kind !== 'PE' && endOn(w, onTop(feeds)) && !endOn(w, (t) => 'itemId' in t && feeds.has(t.itemId) && t.side === 'bottom'));
      insertBefore(it, ws, onTop(feeds), 'ind', 'ud');
      for (const gr of sel) {
        const dev = feedDevice(gr);
        if (dev?.kind === 'mcb' && feeds.has(dev.id)) insertBefore(it, exitWires(gr).filter((w) => w.kind === 'N' && endOn(w, (t) => 'itemId' in t && nBars.some((b) => b.id === t.itemId))), (t) => 'edge' in t, 'ind', 'ud');
      }
    }
  }
  return { wires, busbars };
}
