/**
 * Tavledesign ud fra projektet: placering af komponenter på skinnerne og forslag til ledere.
 */
import { newId } from '../model/ids';
import type { BoardBusbar, BoardDesign, BoardItem, BoardTerminal, BoardWire, BoardWireKind, Group, Project } from '../model/types';
import { getProduct } from '../smart/catalog';
import { groupPoles, poleKind, psuWidth, smartWidth } from './catalog';
import { boardGeom, itemRect, terminalPos } from './layout';

type Draft = Omit<BoardItem, 'id' | 'row' | 'pos'>;

/** Komponenterne fra projektet i en fornuftig rækkefølge (blokke, der helst står samlet). */
export function projectBlocks(project: Project): Draft[][] {
  const blocks: Draft[][] = [];
  const three = (project.settings.supply.phases ?? 1) === 3;
  blocks.push([{ kind: 'hovedafbryder', width: three ? 4 : 2, poles: three ? 4 : 2, label: '', ratingA: project.settings.supply.mainFuseA }]);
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
  x.groupId ? `${x.kind === 'rcd' ? 'rcdg' : 'g'}:${x.groupId}` : x.rcdUnitId ? `u:${x.rcdUnitId}` : x.dcSupplyId ? `p:${x.dcSupplyId}` : x.smart ? `s:${x.smart.moduleId}` : null;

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

const phaseIndex = (k: BoardWireKind) => (k === 'L2' ? 1 : k === 'L3' ? 2 : 0);

/**
 * Lav et forslag til ledere: forsyning ind, hovedafbryder → RCD'er, kamskinner til automatsikringerne,
 * nul og jord til skinnerne og afgange for hver gruppe og 24 V-forsyning ud i bunden.
 */
export function suggestWiring(board: BoardDesign, project: Project): { wires: BoardWire[]; busbars: BoardBusbar[] } {
  const g = boardGeom(board);
  const wires: BoardWire[] = [];
  const busbars: BoardBusbar[] = [];
  const items = board.items;
  const main = items.find((i) => i.kind === 'hovedafbryder');
  const pe = items.find((i) => i.kind === 'pe-skinne');
  const nBars = items.filter((i) => i.kind === 'n-skinne');
  const three = (project.settings.supply.phases ?? 1) === 3;
  const feedCs = (project.settings.supply.mainFuseA ?? 25) > 35 ? 16 : 10;
  const W = (from: BoardTerminal, to: BoardTerminal, kind: BoardWireKind, cs: number) => wires.push({ id: newId('led'), from, to, kind, crossSectionMm2: cs });
  const top = (it: BoardItem, pole: number): BoardTerminal => ({ itemId: it.id, side: 'top', pole: Math.min(pole, Math.max(0, it.poles - 1)) });
  const bot = (it: BoardItem, pole: number): BoardTerminal => ({ itemId: it.id, side: 'bottom', pole: Math.min(pole, Math.max(0, it.poles - 1)) });
  const x = (t: BoardTerminal) => terminalPos(board, g, t)!.p.x;
  const nPole = (it: BoardItem) => it.poles - 1;
  // Kilde for en fase og for nul (hovedafbryderens udgang, ellers ind fra toppen).
  const srcL = (k: BoardWireKind, nearX: number): BoardTerminal => (main ? bot(main, main.poles >= 4 ? phaseIndex(k) : 0) : { edge: 'top', x: nearX });
  const srcN = (nearX: number): BoardTerminal => (main ? bot(main, nPole(main)) : { edge: 'top', x: nearX });
  const kOf = (gr: Group | undefined): BoardWireKind => (three && gr && ['L1', 'L2', 'L3'].includes(gr.phase) ? (gr.phase as BoardWireKind) : 'L');

  // Forsyning ind til hovedafbryderen og jord til jordskinnen
  if (main) for (let p = 0; p < main.poles; p++) W({ edge: 'top', x: x(top(main, p)) }, top(main, p), poleKind(main, 'top', p), feedCs);
  if (pe) W({ edge: 'top', x: x(top(pe, 0)) }, top(pe, 0), 'PE', feedCs);

  const nBarUse = new Map<string, number>();
  const nextN = (bar: BoardItem) => {
    const i = nBarUse.get(bar.id) ?? 0;
    nBarUse.set(bar.id, i + 1);
    return i % Math.max(1, bar.poles);
  };
  let peUse = 1;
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
    const lp = dev.kind === 'rcbo' ? dev.poles - 1 : dev.poles;
    const ex = exitX(itemRect(g, dev).x + itemRect(g, dev).w / 2);
    for (let p = 0; p < lp; p++) W(bot(dev, p), { edge: 'bottom', x: ex + p * 4, label: `Gr. ${gr.number}` }, lp >= 3 ? (['L1', 'L2', 'L3'] as const)[p] : kOf(gr), cs);
    if (nSrc) W(nSrc, { edge: 'bottom', x: ex + lp * 4, label: `Gr. ${gr.number}` }, 'N', cs);
    if (pe) W(bot(pe, peUse++ % pe.poles), { edge: 'bottom', x: ex + (lp + 1) * 4, label: `Gr. ${gr.number}` }, 'PE', cs);
  };

  // RCD-blokke
  let barIdx = 0;
  for (const rcd of items.filter((i) => i.kind === 'rcd' && i.rcdUnitId)) {
    const bar = nBars[barIdx++] ?? null;
    for (let p = 0; p < rcd.poles; p++) {
      const k = poleKind(rcd, 'top', p);
      W(k === 'N' ? srcN(x(top(rcd, p))) : srcL(k, x(top(rcd, p))), top(rcd, p), k, 6);
    }
    if (bar) W(bot(rcd, nPole(rcd)), top(bar, 0), 'N', 6);
    const gs = items.filter((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && project.groups.find((gr) => gr.id === i.groupId)?.rcdUnitId === rcd.rcdUnitId);
    const sameRow = gs.filter((i) => i.row === rcd.row).sort((a, b) => a.pos - b.pos);
    if (sameRow.length) {
      const first = sameRow[0];
      const lastI = sameRow[sameRow.length - 1];
      busbars.push({ id: newId('kam'), row: rcd.row, from: first.pos, to: lastI.pos + lastI.width - 1, side: 'top', phases: rcd.poles >= 4 ? 3 : 1 });
      // Fødning fra RCD'ens udgang til kamskinnen (én leder pr. fase)
      const phases = rcd.poles >= 4 ? 3 : 1;
      for (let p = 0; p < phases; p++) W(bot(rcd, p), top(first, 0), poleKind(rcd, 'bottom', p), 6);
    }
    for (const dev of gs) {
      const gr = project.groups.find((x) => x.id === dev.groupId)!;
      if (!sameRow.includes(dev)) W(bot(rcd, rcd.poles >= 4 ? phaseIndex(kOf(gr)) : 0), top(dev, 0), kOf(gr), 2.5);
      groupOut(gr, dev, bar ? bot(bar, nextN(bar)) : bot(rcd, nPole(rcd)));
    }
  }
  // Grupper med egen RCD
  for (const rcd of items.filter((i) => i.kind === 'rcd' && i.groupId)) {
    const gr = project.groups.find((x) => x.id === rcd.groupId);
    const dev = items.find((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && i.groupId === rcd.groupId);
    if (!gr) continue;
    const k = kOf(gr);
    W(srcL(k, x(top(rcd, 0))), top(rcd, 0), k, 6);
    W(srcN(x(top(rcd, nPole(rcd)))), top(rcd, nPole(rcd)), 'N', 6);
    if (dev) {
      W(bot(rcd, 0), top(dev, 0), k, groupCs(project, gr));
      groupOut(gr, dev, bot(rcd, nPole(rcd)));
    }
  }
  // Kombiafbrydere og grupper uden RCD
  const plainBar = nBars[barIdx] ?? null;
  if (plainBar) W(srcN(x(top(plainBar, 0))), top(plainBar, 0), 'N', 6);
  for (const dev of items.filter((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && i.groupId)) {
    const gr = project.groups.find((x) => x.id === dev.groupId);
    if (!gr || (gr.rcdUnitId && (project.rcdUnits ?? []).some((u) => u.id === gr.rcdUnitId))) continue;
    if (items.some((i) => i.kind === 'rcd' && i.groupId === gr.id)) continue;
    const k = kOf(gr);
    W(srcL(k, x(top(dev, 0))), top(dev, 0), k, groupCs(project, gr));
    if (dev.kind === 'rcbo') {
      W(srcN(x(top(dev, nPole(dev)))), top(dev, nPole(dev)), 'N', groupCs(project, gr));
      groupOut(gr, dev, bot(dev, nPole(dev)));
    } else groupOut(gr, dev, plainBar ? bot(plainBar, nextN(plainBar)) : null);
  }
  // 24 V-forsyninger: fødes fra deres gruppe, DC ud i bunden
  for (const psu of items.filter((i) => i.kind === 'psu' && i.dcSupplyId)) {
    const s = project.dcSupplies?.find((x) => x.id === psu.dcSupplyId);
    const dev = s?.groupId ? items.find((i) => (i.kind === 'mcb' || i.kind === 'rcbo') && i.groupId === s.groupId) : undefined;
    if (dev) W(bot(dev, 0), top(psu, 0), kOf(project.groups.find((x) => x.id === s!.groupId)), 1.5);
    else W(srcL('L', x(top(psu, 0))), top(psu, 0), 'L', 1.5);
    W(srcN(x(top(psu, 1))), top(psu, 1), 'N', 1.5);
    const ex = exitX(itemRect(g, psu).x + itemRect(g, psu).w / 2);
    W(bot(psu, 0), { edge: 'bottom', x: ex, label: s?.name ?? '24 V' }, 'DC+', 1.5);
    W(bot(psu, 1), { edge: 'bottom', x: ex + 4, label: s?.name ?? '24 V' }, 'DC-', 1.5);
  }
  return { wires, busbars };
}
