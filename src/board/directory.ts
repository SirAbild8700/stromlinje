/**
 * Gruppefortegnelse til tavlen (v0.29): en liste til tavlelågen og strimler til DIN-skinnerne i 17,5 mm-moduler.
 *
 * Teksten for hver gruppe er `Group.directoryText` eller programmets beskrivelse af, hvad gruppen forsyner (rum og
 * antal stik, lamper og apparater). Strimlerne følger tavledesignet; uden design placeres komponenterne automatisk
 * som i Tavledesign. Rene funktioner – bruges af siden, udskriften, brugervejledningen og tests.
 */
import { deviceGroupIds } from '../assembly/units';
import type { BoardDesign, BoardItem, Device, Group, Project } from '../model/types';
import { roomAt } from '../stages/stages';
import { getSymbol } from '../symbols/library';
import { newBoard } from './autoplace';
import { KIND_LABEL, MODULE_MM, itemLabel } from './catalog';

export { MODULE_MM };

/** Ord for et symbol i beskrivelsen: [ental, flertal] – eller null, når symbolet ikke "forsynes" (afbrydere, dåser …). */
export function supplyWord(symbolId: string): [string, string] | null {
  const sym = getSymbol(symbolId);
  switch (symbolId) {
    case 'komfur':
      return ['komfurudtag', 'komfurudtag'];
    case 'elbil':
      return ['elbil-lader', 'elbil-ladere'];
    case 'stik-cee':
      return ['kraftstik', 'kraftstik'];
    case 'shaver':
      return ['shaverstik', 'shaverstik'];
    case 'spot':
      return ['spot', 'spots'];
    case 'noedlys':
      return ['nødlys', 'nødlys'];
    case 'roeg':
      return ['røgalarm', 'røgalarmer'];
    case 'co-alarm':
      return ['CO-alarm', 'CO-alarmer'];
    case 'smart-hub':
      return ['hub', 'hubs'];
    case 'inverter':
      return ['solcelle-inverter', 'solcelle-invertere'];
    case 'ringeklokke':
      return ['ringeklokke', 'ringeklokker'];
  }
  if (sym.category === 'Stikkontakter') return ['stik', 'stik'];
  if (sym.category === 'Belysning') return ['lampe', 'lamper'];
  if (sym.category === 'Varme og apparater') {
    const w = sym.name.split(/ \/ | \(|,/)[0].toLowerCase();
    return [w, w];
  }
  return null;
}

/** Hvad gruppen forsyner, fx "Køkken (4 stik, 2 lamper), Bad (1 lampe)". */
export function groupSupplies(p: Project, g: Group): string {
  const byRoom = new Map<string, Map<string, { word: [string, string]; n: number }>>();
  for (const s of p.sheets)
    for (const d of s.devices) {
      if (!deviceGroupIds(d).includes(g.id)) continue;
      const word = supplyWord(d.symbolId);
      if (!word) continue;
      const room = roomAt(s, d)?.name?.trim() || 'Andet';
      const m = byRoom.get(room) ?? byRoom.set(room, new Map()).get(room)!;
      const qty = d.symbolId.startsWith('stik-2') ? 2 : d.symbolId.startsWith('stik-3') ? 3 : 1;
      const e = m.get(word[0]) ?? m.set(word[0], { word, n: 0 }).get(word[0])!;
      e.n += qty * Math.max(1, d.props.quantity ?? 1);
    }
  return [...byRoom]
    .map(([room, m]) => `${room} (${[...m.values()].map((e) => `${e.n} ${e.n === 1 ? e.word[0] : e.word[1]}`).join(', ')})`)
    .join(', ');
}

/** Gruppens tekst på fortegnelsen: egen tekst, ellers navnet og hvad den forsyner. */
export function groupText(p: Project, g: Group): string {
  if (g.directoryText?.trim()) return g.directoryText.trim();
  const sup = groupSupplies(p, g);
  return sup || g.name;
}

export interface DirectoryRow {
  group: Group;
  protection: string;
  rcd: string;
  phase: string;
  text: string;
  /** Programmets tekst (vises, når der ikke er skrevet en). */
  auto: string;
}

export function protectionText(g: Group): string {
  const p = g.protection;
  if (p.type === 'ingen') return '–';
  const pole = p.poles > 1 ? ` ${p.poles}-polet` : '';
  if (p.type === 'smeltesikring') return `${p.ratingA} A ${p.curve || 'gG'}${pole}`;
  if (p.type === 'motorværn') return `Motorværn ${p.ratingA} A`;
  return `${p.curve}${p.ratingA}${p.type === 'RCBO' ? ' kombi' : ''}${pole}`;
}

export function rcdText(p: Project, g: Group): string {
  const u = g.rcdUnitId ? p.rcdUnits?.find((x) => x.id === g.rcdUnitId) : undefined;
  if (u) return `${u.name} (${u.ratingMa} mA)`;
  if (g.protection.type === 'RCBO') return `I kombiafbryderen (${g.rcd.ratingMa} mA)`;
  if (g.rcd.present) return `Egen (${g.rcd.ratingMa} mA)`;
  return 'Ingen';
}

export function directoryRows(p: Project): DirectoryRow[] {
  return p.groups.map((g) => {
    const auto = groupSupplies(p, g) || g.name;
    return { group: g, protection: protectionText(g), rcd: rcdText(p, g), phase: g.phase, text: g.directoryText?.trim() || auto, auto };
  });
}

// --- Strimler til DIN-skinnerne --------------------------------------------------------------------------

/** Tavlen til fortegnelsen: det valgte (eller første) tavledesign, ellers en automatisk placering. */
export function directoryBoard(p: Project, boardId?: string): { board: BoardDesign; auto: boolean } {
  const boards = p.boards ?? [];
  const b = boards.find((x) => x.id === boardId) ?? boards[0];
  return b ? { board: b, auto: false } : { board: newBoard(p), auto: true };
}

export interface StripCell {
  /** Første modul (0 = længst til venstre). */
  pos: number;
  width: number;
  title: string;
  sub: string;
  /** Gruppens farve (til en tynd streg øverst), hvis der er en. */
  color?: string;
  empty?: boolean;
}

export interface Strip {
  row: number;
  /** Første og sidste modul + 1 (en del af skinnen, når strimlen er delt). */
  from: number;
  to: number;
  part: number;
  parts: number;
  cells: StripCell[];
}

function itemCell(p: Project, item: BoardItem): StripCell {
  const base = { pos: item.pos, width: item.width };
  if (item.groupId) {
    const g = p.groups.find((x) => x.id === item.groupId);
    if (g) {
      if (item.kind === 'rcd') return { ...base, title: `RCD ${g.number}`, sub: `${g.rcd.ratingMa} mA`, color: g.color };
      return { ...base, title: itemLabel(item, p), sub: g.directoryText?.trim() || g.name, color: g.color };
    }
  }
  if (item.rcdUnitId) {
    const u = p.rcdUnits?.find((x) => x.id === item.rcdUnitId);
    if (u) {
      const nums = p.groups.filter((g) => g.rcdUnitId === u.id).map((g) => g.number);
      return { ...base, title: u.name, sub: `${u.ratingMa} mA${nums.length ? ' · gr. ' + nums.join(', ') : ''}` };
    }
  }
  if (item.kind === 'n-skinne') return { ...base, title: 'N', sub: '' };
  if (item.kind === 'pe-skinne') return { ...base, title: 'PE', sub: '' };
  if (item.kind === 'blind') return { ...base, title: '', sub: '', empty: true };
  if (item.kind === 'hovedafbryder') return { ...base, title: item.label || 'Hovedafbryder', sub: '' };
  const label = itemLabel(item, p);
  return { ...base, title: label, sub: label === KIND_LABEL[item.kind] ? '' : KIND_LABEL[item.kind] };
}

/** Én strimmel pr. DIN-skinne med komponenter – en celle pr. komponent; tomme moduler bliver tomme celler. */
export function boardStrips(p: Project, board: BoardDesign): Strip[] {
  const out: Strip[] = [];
  for (let row = 0; row < board.rows; row++) {
    const items = board.items.filter((i) => i.row === row).sort((a, b) => a.pos - b.pos);
    // En tom skinne får ingen strimmel
    if (!items.length) continue;
    const cells: StripCell[] = [];
    let at = 0;
    for (const it of items) {
      if (it.pos < at) continue; // overlap – første vinder
      for (; at < it.pos; at++) cells.push({ pos: at, width: 1, title: '', sub: '', empty: true });
      cells.push(itemCell(p, it));
      at = it.pos + it.width;
    }
    for (; at < board.modulesPerRow; at++) cells.push({ pos: at, width: 1, title: '', sub: '', empty: true });
    out.push({ row, from: 0, to: board.modulesPerRow, part: 1, parts: 1, cells });
  }
  return out;
}

/**
 * Del strimler, der er længere end papiret, ved en grænse mellem komponenter (så ingen celle skæres over).
 * `maxModules` er det antal moduler, der kan være på én linje.
 */
export function splitStrips(strips: Strip[], maxModules: number): Strip[] {
  const out: Strip[] = [];
  for (const s of strips) {
    if (s.to - s.from <= maxModules) {
      out.push(s);
      continue;
    }
    const pieces: StripCell[][] = [];
    let cur: StripCell[] = [];
    let start = s.from;
    for (const c of s.cells) {
      if (cur.length && c.pos + c.width - start > maxModules) {
        pieces.push(cur);
        cur = [];
        start = c.pos;
      }
      cur.push(c);
    }
    if (cur.length) pieces.push(cur);
    pieces.forEach((cells, i) => {
      const last = cells[cells.length - 1];
      out.push({ row: s.row, from: cells[0].pos, to: last.pos + last.width, part: i + 1, parts: pieces.length, cells });
    });
  }
  return out;
}

/** Hvor mange moduler der kan være på en linje på papiret (A4/A3 på langs, 12 mm margen). */
export function modulesPerLine(paper: 'A4' | 'A3'): number {
  const width = (paper === 'A4' ? 297 : 420) - 24 - 2;
  return Math.floor(width / MODULE_MM);
}

/** Symbolet er en tavle (til "tavlens placering" i brugervejledningen). */
export const isBoardDevice = (d: Device) => d.symbolId === 'tavle' || d.symbolId === 'tavle-under';
