/**
 * Rumplan: placér rum ud fra deres indvendige mål og beregn vægtykkelserne.
 *
 * Hvert rum er et rektangel (L-formede rum er to rektangler uden væg imellem).
 * Placeringen løses som et vægtet mindste kvadraters problem:
 * - "hårde" ligninger: rummenes mål og placering i forhold til hinanden, låste vægge,
 *   facader der flugter (rektangulært hus) og husets udvendige mål.
 * - "bløde" ligninger: hver væg ønsker sin standardtykkelse.
 * Når målene ikke går op, fordeles forskellen dermed på de ikke-låste indervægge.
 */
import type { PlanAlign, PlanLink, PlanSide, PlanSideWall, RoomPlan, WallKind } from '../model/types';

export interface Cell {
  id: string;
  roomId: string;
  w: number;
  d: number;
}

/** Indvendigt rektangel: x/y = nordvestligt hjørne (mm). */
export interface CellRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface ResolvedLink {
  id: string;
  a: string;
  b: string;
  side: PlanSide;
  align: PlanAlign | null;
  offsetMm?: number;
  wallKind: WallKind;
  lockedMm?: number;
  /** Fundet automatisk (rummene ligger op ad hinanden). */
  auto?: boolean;
  /** Samme rum (L-form) – ingen væg. */
  open?: boolean;
}

export interface PlanWarning {
  level: 'fejl' | 'advarsel' | 'info';
  message: string;
  linkId?: string;
  roomId?: string;
}

export interface PlanSolution {
  cells: Map<string, CellRect>;
  links: { link: ResolvedLink; thicknessMm: number; overlapMm: number }[];
  exteriorMm: number;
  /** Facadelinjer (udvendigt) ved rektangulært hus. */
  outer: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Facadesider pr. celle (sider uden nabo). */
  facade: Map<string, Set<PlanSide>>;
  /** Sider uden nabo med egen vægtype/tykkelse (v0.21). */
  sides: Map<string, Partial<Record<PlanSide, { kind: WallKind; t: number }>>>;
  warnings: PlanWarning[];
}

export const SIDE_LABEL: Record<PlanSide, string> = { n: 'nord (over)', s: 'syd (under)', e: 'øst (til højre)', w: 'vest (til venstre)' };
export const OPPOSITE: Record<PlanSide, PlanSide> = { n: 's', s: 'n', e: 'w', w: 'e' };

const WALL_DEFAULT: Record<WallKind, number> = { ydervæg: 350, indervæg: 110, letvæg: 95 };

export function defaultThickness(plan: RoomPlan, kind: WallKind): number {
  if (kind === 'indervæg') return plan.interiorMm;
  if (kind === 'ydervæg') return plan.exteriorMm;
  return WALL_DEFAULT[kind];
}

/** 'side:<celle>:<side>' → celle og side (cellen kan selv indeholde ':ext'). */
export function parseSideRef(ref: string): { cell: string; side: PlanSide } | null {
  if (!ref.startsWith('side:')) return null;
  const i = ref.lastIndexOf(':');
  return { cell: ref.slice(5, i), side: ref.slice(i + 1) as PlanSide };
}

/** Nøglen i `PlanRoom.sideWalls` for en celle og side ('n' for rummet, 'ext-n' for L-delen). */
export const sideKey = (cellId: string, side: PlanSide) => (cellId.endsWith(':ext') ? `ext-${side}` : side);
export const cellRoomId = (cellId: string) => cellId.replace(/:ext$/, '');

/** Sidens egen væg (sider uden nabo), hvis den er sat. */
export function sideWallOf(plan: RoomPlan, cellId: string, side: PlanSide): PlanSideWall | undefined {
  return plan.rooms.find((r) => r.id === cellRoomId(cellId))?.sideWalls?.[sideKey(cellId, side)];
}

/** Tykkelsen af en sides egen væg (ydervæg uden låst tykkelse = planens ydervæg). */
export function sideWallThickness(plan: RoomPlan, sw: PlanSideWall, exteriorMm: number): number {
  return sw.lockedMm ?? (sw.kind === 'ydervæg' ? exteriorMm : defaultThickness(plan, sw.kind));
}

export function planCells(plan: RoomPlan): Cell[] {
  const out: Cell[] = [];
  for (const r of plan.rooms) {
    out.push({ id: r.id, roomId: r.id, w: r.widthMm, d: r.depthMm });
    if (r.ext) {
      const along = r.ext.side === 'e' || r.ext.side === 'w';
      out.push({ id: `${r.id}:ext`, roomId: r.id, w: along ? r.ext.depthMm : r.ext.lengthMm, d: along ? r.ext.lengthMm : r.ext.depthMm });
    }
  }
  return out;
}

export function resolvedExplicitLinks(plan: RoomPlan): ResolvedLink[] {
  const out: ResolvedLink[] = plan.links.map((l: PlanLink) => ({ ...l }));
  for (const r of plan.rooms)
    if (r.ext) out.push({ id: `${r.id}:ext-link`, a: r.id, b: `${r.id}:ext`, side: r.ext.side, align: r.ext.align, wallKind: 'indervæg', open: true });
  return out;
}

/** Tværgående forskydning af b i forhold til a for en given flugtning. */
function crossOffset(align: PlanAlign | null, sizeA: number, sizeB: number, off = 0): number | null {
  switch (align) {
    case 'start':
      return 0;
    case 'end':
      return sizeA - sizeB;
    case 'center':
      return (sizeA - sizeB) / 2;
    case 'offset':
      return off;
    default:
      return null;
  }
}

/** Placér b ud fra a (eller a ud fra b, hvis reverse). prevOff: b's tidligere tværforskydning i forhold til a (fri placering). */
function place(from: CellRect, other: Cell, link: ResolvedLink, t: number, reverse: boolean, prevOff: number | null = null): CellRect {
  const side = reverse ? OPPOSITE[link.side] : link.side;
  const horiz = side === 'e' || side === 'w';
  const r: CellRect = { x: from.x, y: from.y, w: other.w, d: other.d };
  if (side === 'e') r.x = from.x + from.w + t;
  if (side === 'w') r.x = from.x - t - other.w;
  if (side === 's') r.y = from.y + from.d + t;
  if (side === 'n') r.y = from.y - t - other.d;
  // Tværgående flugtning er defineret for b i forhold til a.
  const aSize = horiz ? (reverse ? other.d : from.d) : reverse ? other.w : from.w;
  const bSize = horiz ? (reverse ? from.d : other.d) : reverse ? from.w : other.w;
  const off = crossOffset(link.align, aSize, bSize, link.offsetMm ?? 0) ?? prevOff;
  if (off !== null) {
    if (horiz) r.y = reverse ? from.y - off : from.y + off;
    else r.x = reverse ? from.x - off : from.x + off;
  }
  return r;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

export function solvePlan(plan: RoomPlan): PlanSolution {
  const warnings: PlanWarning[] = [];
  const cells = planCells(plan);
  const cellById = new Map(cells.map((c) => [c.id, c]));
  const explicit = resolvedExplicitLinks(plan).filter((l) => cellById.has(l.a) && cellById.has(l.b) && l.a !== l.b);
  const thick = (l: ResolvedLink) => (l.open ? 0 : (l.lockedMm ?? defaultThickness(plan, l.wallKind)));

  // 1. Første placering (bredde-først fra første rum).
  const pos = new Map<string, CellRect>();
  if (cells.length === 0) return { cells: pos, links: [], exteriorMm: plan.exteriorMm, outer: null, facade: new Map(), sides: new Map(), warnings };
  pos.set(cells[0].id, { x: plan.origin.x, y: plan.origin.y, w: cells[0].w, d: cells[0].d });
  const prev = plan.cells ?? {};
  const prevOff = (l: ResolvedLink): number | null => {
    const A = prev[l.a];
    const B = prev[l.b];
    if (!A || !B) return null;
    return l.side === 'e' || l.side === 'w' ? B.y - A.y : B.x - A.x;
  };
  for (let guard = 0; guard < cells.length * 2; guard++) {
    let progress = false;
    for (const l of explicit) {
      const pa = pos.get(l.a);
      const pb = pos.get(l.b);
      if (pa && !pb) {
        pos.set(l.b, place(pa, cellById.get(l.b)!, l, thick(l), false, prevOff(l)));
        progress = true;
      } else if (pb && !pa) {
        const po = prevOff(l);
        pos.set(l.a, place(pb, cellById.get(l.a)!, l, thick(l), true, po === null ? null : po));
        progress = true;
      }
    }
    if (!progress) break;
  }
  // Rum uden forbindelse placeres til højre for resten.
  let maxX = Math.max(...[...pos.values()].map((r) => r.x + r.w));
  for (const c of cells)
    if (!pos.has(c.id)) {
      pos.set(c.id, { x: maxX + 1000, y: plan.origin.y, w: c.w, d: c.d });
      maxX += 1000 + c.w;
      const room = plan.rooms.find((r) => r.id === c.roomId);
      warnings.push({ level: 'advarsel', roomId: c.roomId, message: `${room?.name ?? 'Et rum'} er ikke placeret i forhold til et andet rum.` });
    }

  // 2. Find rum, der ligger op ad hinanden uden at være forbundet.
  const linked = new Set(explicit.map((l) => [l.a, l.b].sort().join('|')));
  const auto: ResolvedLink[] = [];
  for (let i = 0; i < cells.length; i++)
    for (let j = i + 1; j < cells.length; j++) {
      const A = pos.get(cells[i].id)!;
      const B = pos.get(cells[j].id)!;
      if (cells[i].roomId === cells[j].roomId || linked.has([cells[i].id, cells[j].id].sort().join('|'))) continue;
      const oy = overlap(A.y, A.y + A.d, B.y, B.y + B.d);
      const ox = overlap(A.x, A.x + A.w, B.x, B.x + B.w);
      const tryLink = (a: string, b: string, side: PlanSide, gap: number, ov: number) => {
        if (gap > -250 && gap < 800 && ov >= 200)
          auto.push({ id: `auto:${a}:${b}`, a, b, side, align: null, wallKind: 'indervæg', auto: true });
      };
      if (A.x + A.w <= B.x + 250) tryLink(cells[i].id, cells[j].id, 'e', B.x - (A.x + A.w), oy);
      else if (B.x + B.w <= A.x + 250) tryLink(cells[j].id, cells[i].id, 'e', A.x - (B.x + B.w), oy);
      else if (A.y + A.d <= B.y + 250) tryLink(cells[i].id, cells[j].id, 's', B.y - (A.y + A.d), ox);
      else if (B.y + B.d <= A.y + 250) tryLink(cells[j].id, cells[i].id, 's', A.y - (B.y + B.d), ox);
    }
  const links = [...explicit, ...auto];

  // 3. Facader: sider uden nabo.
  const facade = new Map<string, Set<PlanSide>>(cells.map((c) => [c.id, new Set<PlanSide>(['n', 's', 'e', 'w'])]));
  for (const l of links) {
    facade.get(l.a)?.delete(l.side);
    facade.get(l.b)?.delete(OPPOSITE[l.side]);
  }

  // 4. Opstil ligningssystemet (meter).
  const S = 1 / 1000;
  const vars = new Map<string, number>();
  const v = (name: string) => {
    let i = vars.get(name);
    if (i === undefined) vars.set(name, (i = vars.size));
    return i;
  };
  for (const c of cells) (v('x:' + c.id), v('y:' + c.id));
  type Row = { coef: [number, number][]; rhs: number; w: number; tag?: string };
  const rows: Row[] = [];
  const HARD = 1e6;
  const outerGiven = plan.rectangular && (plan.outerWidthMm !== undefined || plan.outerDepthMm !== undefined);
  const Tvar = v('T');
  const computeT = outerGiven && !plan.exteriorLocked;
  rows.push({ coef: [[Tvar, 1]], rhs: plan.exteriorMm * S, w: HARD, tag: 'T' });
  // Anker
  rows.push({ coef: [[v('x:' + cells[0].id), 1]], rhs: plan.origin.x * S, w: HARD });
  rows.push({ coef: [[v('y:' + cells[0].id), 1]], rhs: plan.origin.y * S, w: HARD });
  for (const l of links) {
    const A = cellById.get(l.a)!;
    const B = cellById.get(l.b)!;
    const tName = 't:' + l.id;
    const t = v(tName);
    if (l.open) rows.push({ coef: [[t, 1]], rhs: 0, w: HARD });
    else if (l.lockedMm !== undefined) rows.push({ coef: [[t, 1]], rhs: l.lockedMm * S, w: HARD });
    else rows.push({ coef: [[t, 1]], rhs: defaultThickness(plan, l.wallKind) * S, w: 1, tag: 'tprior' });
    const xa = v('x:' + l.a);
    const xb = v('x:' + l.b);
    const ya = v('y:' + l.a);
    const yb = v('y:' + l.b);
    const tag = l.id;
    // Langs siden
    if (l.side === 'e') rows.push({ coef: [[xb, 1], [xa, -1], [t, -1]], rhs: A.w * S, w: HARD, tag });
    if (l.side === 'w') rows.push({ coef: [[xa, 1], [xb, -1], [t, -1]], rhs: B.w * S, w: HARD, tag });
    if (l.side === 's') rows.push({ coef: [[yb, 1], [ya, -1], [t, -1]], rhs: A.d * S, w: HARD, tag });
    if (l.side === 'n') rows.push({ coef: [[ya, 1], [yb, -1], [t, -1]], rhs: B.d * S, w: HARD, tag });
    // Tværgående flugtning
    const horiz = l.side === 'e' || l.side === 'w';
    const off = crossOffset(l.align, horiz ? A.d : A.w, horiz ? B.d : B.w, l.offsetMm ?? 0);
    if (off !== null) {
      if (horiz) rows.push({ coef: [[yb, 1], [ya, -1]], rhs: off * S, w: HARD, tag });
      else rows.push({ coef: [[xb, 1], [xa, -1]], rhs: off * S, w: HARD, tag });
    }
  }
  if (plan.rectangular) {
    const Xw = v('Xw');
    const Xe = v('Xe');
    const Yn = v('Yn');
    const Ys = v('Ys');
    // Kun sider, der ligger yderst, skal flugte med facaden (et rum kan godt ligge tilbagetrukket).
    const TOL = 400;
    const all = [...pos.values()];
    const minX = Math.min(...all.map((r) => r.x));
    const maxX = Math.max(...all.map((r) => r.x + r.w));
    const minY = Math.min(...all.map((r) => r.y));
    const maxY = Math.max(...all.map((r) => r.y + r.d));
    for (const c of cells) {
      const f0 = facade.get(c.id)!;
      const p = pos.get(c.id)!;
      const f = new Set<PlanSide>();
      if (f0.has('w') && p.x - minX < TOL) f.add('w');
      if (f0.has('e') && maxX - (p.x + p.w) < TOL) f.add('e');
      if (f0.has('n') && p.y - minY < TOL) f.add('n');
      if (f0.has('s') && maxY - (p.y + p.d) < TOL) f.add('s');
      const x = v('x:' + c.id);
      const y = v('y:' + c.id);
      // En side med egen væg: indervæg/letvæg flugter ikke med facaden (der ligger noget udenfor);
      // en ydervæg med låst tykkelse bruger den i stedet for planens ydervæg.
      for (const sd of [...f]) {
        const sw = sideWallOf(plan, c.id, sd);
        if (sw && sw.kind !== 'ydervæg') f.delete(sd);
      }
      const fixed = (sd: PlanSide) => {
        const sw = sideWallOf(plan, c.id, sd);
        return sw?.kind === 'ydervæg' && sw.lockedMm !== undefined ? sw.lockedMm : null;
      };
      const tw = fixed('w');
      const te = fixed('e');
      const tn = fixed('n');
      const ts = fixed('s');
      if (f.has('w')) rows.push(tw === null ? { coef: [[x, 1], [Tvar, -1], [Xw, -1]], rhs: 0, w: HARD, tag: 'facade' } : { coef: [[x, 1], [Xw, -1]], rhs: tw * S, w: HARD, tag: 'facade' });
      if (f.has('e')) rows.push(te === null ? { coef: [[x, 1], [Tvar, 1], [Xe, -1]], rhs: -c.w * S, w: HARD, tag: 'facade' } : { coef: [[x, 1], [Xe, -1]], rhs: (-c.w - te) * S, w: HARD, tag: 'facade' });
      if (f.has('n')) rows.push(tn === null ? { coef: [[y, 1], [Tvar, -1], [Yn, -1]], rhs: 0, w: HARD, tag: 'facade' } : { coef: [[y, 1], [Yn, -1]], rhs: tn * S, w: HARD, tag: 'facade' });
      if (f.has('s')) rows.push(ts === null ? { coef: [[y, 1], [Tvar, 1], [Ys, -1]], rhs: -c.d * S, w: HARD, tag: 'facade' } : { coef: [[y, 1], [Ys, -1]], rhs: (-c.d - ts) * S, w: HARD, tag: 'facade' });
    }
    if (plan.outerWidthMm !== undefined) rows.push({ coef: [[Xe, 1], [Xw, -1]], rhs: plan.outerWidthMm * S, w: HARD, tag: 'outer' });
    if (plan.outerDepthMm !== undefined) rows.push({ coef: [[Ys, 1], [Yn, -1]], rhs: plan.outerDepthMm * S, w: HARD, tag: 'outer' });
  } else if (plan.outerWidthMm !== undefined || plan.outerDepthMm !== undefined) {
    warnings.push({ level: 'info', message: 'Udvendige mål bruges kun, når huset er markeret som rektangulært udvendigt.' });
  }
  // Svage ankre, så løsningen altid er entydig.
  for (const [name, i] of vars) {
    if (name.startsWith('x:')) rows.push({ coef: [[i, 1]], rhs: pos.get(name.slice(2))!.x * S, w: 1e-6 });
    if (name.startsWith('y:')) rows.push({ coef: [[i, 1]], rhs: pos.get(name.slice(2))!.y * S, w: 1e-6 });
  }

  const n = vars.size;
  let finalRows = rows;
  if (computeT) {
    // Trin 1: ydervæggens tykkelse ud fra de udvendige mål, med indervæggene på standardtykkelse.
    const s1 = solveLeastSquares(
      rows.map((r) => (r.tag === 'T' ? { ...r, w: 1e-6 } : r.tag === 'tprior' ? { ...r, w: HARD } : r)),
      n,
    );
    // Trin 2: ydervæggen ligger fast; resten af forskellen lægges på indervæggene.
    finalRows = rows.map((r) => (r.tag === 'T' ? { ...r, rhs: s1[Tvar] } : r));
  }
  const sol = solveLeastSquares(finalRows, n);
  // Afrund til 0,01 mm, så små regnefejl ikke giver skæve tal.
  const val = (name: string) => (Math.round((sol[vars.get(name)!] / S) * 100) / 100 + 0) * S + 0;

  // 5. Resultat
  const rects = new Map<string, CellRect>();
  for (const c of cells) rects.set(c.id, { x: val('x:' + c.id) / S, y: val('y:' + c.id) / S, w: c.w, d: c.d });
  const T = val('T') / S;
  const out: PlanSolution['links'] = [];
  for (const l of links) {
    const A = rects.get(l.a)!;
    const B = rects.get(l.b)!;
    const horiz = l.side === 'e' || l.side === 'w';
    const ov = horiz ? overlap(A.y, A.y + A.d, B.y, B.y + B.d) : overlap(A.x, A.x + A.w, B.x, B.x + B.w);
    out.push({ link: l, thicknessMm: l.open ? 0 : val('t:' + l.id) / S, overlapMm: ov });
  }
  // Uopfyldte hårde ligninger
  const bad = new Set<string>();
  for (const r of finalRows) {
    if (r.w < HARD || !r.tag || r.tag === 'T') continue;
    const res = r.coef.reduce((s, [i, c]) => s + c * sol[i], 0) - r.rhs;
    if (Math.abs(res) > 0.002) bad.add(r.tag);
  }
  const roomName = (cellId: string) => plan.rooms.find((r) => r.id === cellById.get(cellId)?.roomId)?.name ?? '?';
  for (const tag of bad) {
    if (tag === 'facade' || tag === 'outer')
      warnings.push({ level: 'fejl', message: 'Målene kan ikke gå op med de låste vægge og udvendige mål. Tjek målene eller lås færre vægge.' });
    else {
      const l = links.find((x) => x.id === tag);
      if (l) warnings.push({ level: 'fejl', linkId: l.id, message: `${roomName(l.a)} og ${roomName(l.b)}: placeringen kan ikke opfyldes sammen med de andre mål.` });
    }
  }
  for (const o of out) {
    if (o.link.open) continue;
    const names = `${roomName(o.link.a)} / ${roomName(o.link.b)}`;
    const t = Math.round(o.thicknessMm);
    if (o.thicknessMm < 0) warnings.push({ level: 'fejl', linkId: o.link.id, message: `${names}: rummene overlapper (${t} mm) – tjek målene.` });
    else if (o.thicknessMm < 50) warnings.push({ level: 'advarsel', linkId: o.link.id, message: `${names}: væggen bliver kun ${t} mm – tjek målene.` });
    else if (o.thicknessMm > 450) warnings.push({ level: 'advarsel', linkId: o.link.id, message: `${names}: væggen bliver ${t} mm – tjek målene eller om der mangler et rum.` });
    if (o.overlapMm < 100) warnings.push({ level: 'advarsel', linkId: o.link.id, message: `${names}: rummene ligger næsten ikke op ad hinanden (${Math.round(o.overlapMm)} mm).` });
  }
  if (T < 200 || T > 600)
    warnings.push({
      level: 'advarsel',
      message: `Ydervæggene bliver ${Math.round(T)} mm – tjek de udvendige mål, eller skriv ydervæggens tykkelse og sæt flueben ved "kendt".`,
    });
  if (plan.rectangular && warnings.some((w) => w.level === 'fejl'))
    warnings.push({
      level: 'info',
      message: 'Facaderne er sat til at flugte, så de yderste rum skubbes ud til samme linje. Har huset spring i facaden, så slå "Facaderne flugter" fra.',
    });
  const outer = plan.rectangular ? { x0: val('Xw') / S, y0: val('Yn') / S, x1: val('Xe') / S, y1: val('Ys') / S } : null;
  // Sider uden nabo med egen væg
  const sides: PlanSolution['sides'] = new Map();
  for (const c of cells)
    for (const sd of facade.get(c.id) ?? []) {
      const sw = sideWallOf(plan, c.id, sd);
      if (!sw) continue;
      const m = sides.get(c.id) ?? {};
      m[sd] = { kind: sw.kind, t: sideWallThickness(plan, sw, T) };
      sides.set(c.id, m);
    }
  return { cells: rects, links: out, exteriorMm: T, outer, facade, sides, warnings };
}

/** Vægtet mindste kvadraters løsning via normalligningerne (små systemer). */
export function solveLeastSquares(rows: { coef: [number, number][]; rhs: number; w: number }[], n: number): number[] {
  const N = Array.from({ length: n }, () => new Float64Array(n));
  const b = new Float64Array(n);
  for (const r of rows) {
    for (const [i, ci] of r.coef) {
      b[i] += r.w * ci * r.rhs;
      for (const [j, cj] of r.coef) N[i][j] += r.w * ci * cj;
    }
  }
  // Gauss med delvis pivotering
  const x = new Array(n).fill(0);
  const M = N.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-18) continue;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  for (let i = 0; i < n; i++) x[i] = Math.abs(M[i][i]) < 1e-18 ? 0 : M[i][n] / M[i][i];
  return x;
}
