/**
 * Tavlens net (v0.32): hvilke klemmer hænger sammen via ledere, kamskinner og gennem komponenterne.
 * Bruges af regeltjekket til at følge strømmen (fx om en måler vender rigtigt, eller om en omskifter kan
 * forbinde to forsyninger). Ren kode.
 *
 * Knuder er klemmer ('<komponent>:<side>:<nr>') og kanter ('edge:<top|bottom>:<x>'). Gennem en komponent går
 * man mellem klemmer med samme `link`. En omskifter forbinder fælles med forsyning I eller II – efter hvilken
 * stilling, der regnes med ('open' = ingen af dem).
 */
import type { BoardDesign, BoardItem, BoardTerminal, BoardWire, Project } from '../model/types';
import { conductorClass, sideDefs } from './terminals';

export const nodeKey = (t: BoardTerminal) => ('edge' in t ? `edge:${t.edge}:${Math.round(t.x)}` : `${t.itemId}:${t.side}:${t.pole}`);

type Via = { to: string; kind: 'wire' | 'bus' | 'link'; itemId?: string; wireId?: string; pos?: 'I' | 'II' };

export interface BoardNet {
  adj: Map<string, Via[]>;
  /** Kantknuder: top (forsyninger) og bund (afgange) med mærkat. */
  edges: Map<string, { edge: 'top' | 'bottom'; label?: string }>;
  items: Map<string, BoardItem>;
}

/**
 * Fasen på en klemme under en 3-faset kamskinne: klemmens egen fase (L1–L3), ellers gruppens fase
 * (flerpolede: L1 + polnummer), ellers efter pladsen på skinnen (L1, L2, L3, L1 …).
 */
function busPhase(it: BoardItem, fn: string | undefined, index: number, from: number, project?: Project): string {
  if (fn === 'L1' || fn === 'L2' || fn === 'L3') return fn;
  const gp = it.groupId ? project?.groups.find((g) => g.id === it.groupId)?.phase : undefined;
  if (gp === 'L1' || gp === 'L2' || gp === 'L3') return index === 0 ? gp : `L${((Number(gp[1]) - 1 + index) % 3) + 1}`;
  if (gp === '2-faset' || gp === '3-faset') return `L${(index % 3) + 1}`;
  return `L${((it.pos - from + index) % 3) + 1}`;
}

export function buildNet(b: BoardDesign, project?: Project): BoardNet {
  const adj = new Map<string, Via[]>();
  const edges = new Map<string, { edge: 'top' | 'bottom'; label?: string }>();
  const add = (a: string, v: Via) => {
    let l = adj.get(a);
    if (!l) adj.set(a, (l = []));
    l.push(v);
  };
  const both = (a: string, c: string, v: Omit<Via, 'to'>) => {
    add(a, { ...v, to: c });
    add(c, { ...v, to: a });
  };
  for (const w of b.wires) {
    for (const t of [w.from, w.to]) if ('edge' in t) edges.set(nodeKey(t), { edge: t.edge, label: t.label });
    both(nodeKey(w.from), nodeKey(w.to), { kind: 'wire', wireId: w.id });
  }
  // Gennem komponenterne
  for (const it of b.items) {
    const nodes = (['top', 'bottom'] as const).flatMap((side) => sideDefs(it, side).map((d, i) => ({ d, key: `${it.id}:${side}:${i}` })));
    const byLink = new Map<string, typeof nodes>();
    for (const n of nodes) if (n.d.link) byLink.set(n.d.link, [...(byLink.get(n.d.link) ?? []), n]);
    for (const grp of byLink.values())
      for (let i = 0; i < grp.length; i++)
        for (let j = i + 1; j < grp.length; j++) {
          const a = grp[i];
          const c = grp[j];
          if (it.kind === 'omskifter') {
            // Kun fælles ↔ forsyning I/II (aldrig I ↔ II)
            const pair = [a.d.role, c.d.role];
            if (!pair.includes('fælles')) continue;
            const pos = pair.includes('kilde1') ? 'I' : pair.includes('kilde2') ? 'II' : undefined;
            if (!pos) continue;
            both(a.key, c.key, { kind: 'link', itemId: it.id, pos });
          } else both(a.key, c.key, { kind: 'link', itemId: it.id });
        }
  }
  // Kamskinner: faseklemmerne på siden for komponenterne under skinnen (3-faset: hver fase for sig)
  for (const bb of b.busbars) {
    const byPhase = new Map<string, string[]>();
    for (const it of b.items) {
      if (it.row !== bb.row || it.pos > bb.to || it.pos + it.width - 1 < bb.from) continue;
      let n = 0;
      sideDefs(it, bb.side).forEach((d, i) => {
        if (d.fn && conductorClass(d.fn) !== 'fase') return;
        const ph = bb.phases === 3 ? busPhase(it, d.fn, n++, bb.from, project) : 'L';
        byPhase.set(ph, [...(byPhase.get(ph) ?? []), `${it.id}:${bb.side}:${i}`]);
      });
    }
    for (const keys of byPhase.values()) for (let i = 1; i < keys.length; i++) both(keys[0], keys[i], { kind: 'bus' });
  }
  return { adj, edges, items: new Map(b.items.map((i) => [i.id, i])) };
}

export interface ReachOpts {
  /** Komponenter, man ikke kan gå igennem. */
  block?: Set<string>;
  /** Omskifternes stilling (standard 'I' = normal drift). */
  switchPos?: 'I' | 'II' | 'open';
}

export interface Reach {
  seen: Set<string>;
  prev: Map<string, { from: string; via: Via }>;
}

/** Alle knuder, der kan nås fra startknuderne. */
export function reach(net: BoardNet, start: string[], o: ReachOpts = {}): Reach {
  const pos = o.switchPos ?? 'I';
  const seen = new Set(start);
  const prev = new Map<string, { from: string; via: Via }>();
  const queue = [...start];
  while (queue.length) {
    const n = queue.shift()!;
    for (const v of net.adj.get(n) ?? []) {
      if (seen.has(v.to)) continue;
      if (v.kind === 'link' && v.itemId) {
        if (o.block?.has(v.itemId)) continue;
        if (v.pos && v.pos !== pos) continue;
      }
      seen.add(v.to);
      prev.set(v.to, { from: n, via: v });
      queue.push(v.to);
    }
  }
  return { seen, prev };
}

/** Komponenterne, vejen til en knude går igennem. */
export function pathItems(r: Reach, node: string): string[] {
  const out: string[] = [];
  let cur = node;
  for (let guard = 0; guard < 10000; guard++) {
    const p = r.prev.get(cur);
    if (!p) break;
    if (p.via.kind === 'link' && p.via.itemId && out[out.length - 1] !== p.via.itemId) out.push(p.via.itemId);
    cur = p.from;
  }
  return out.reverse();
}

/** Forsyningsknuderne (kanter i toppen), der kan nås. */
export const suppliesIn = (net: BoardNet, r: Reach) => [...r.seen].filter((k) => net.edges.get(k)?.edge === 'top');

/** Afgangene ("Gr. 3" …), der kan nås. */
export function exitsIn(net: BoardNet, r: Reach): Set<string> {
  const out = new Set<string>();
  for (const k of r.seen) {
    const e = net.edges.get(k);
    if (e?.edge === 'bottom' && e.label) out.add(e.label);
  }
  return out;
}

/** Klemmerne (knuder) på en komponent, der opfylder betingelsen. */
export function itemNodes(it: BoardItem, pred: (d: ReturnType<typeof sideDefs>[number]) => boolean): string[] {
  return (['top', 'bottom'] as const).flatMap((side) =>
    sideDefs(it, side)
      .map((d, i) => ({ d, k: `${it.id}:${side}:${i}` }))
      .filter((x) => pred(x.d))
      .map((x) => x.k),
  );
}

/** Ledere på en klemme. */
export function wiresAt(b: BoardDesign, itemId: string, side: 'top' | 'bottom', index: number): BoardWire[] {
  return b.wires.filter((w) => [w.from, w.to].some((t) => 'itemId' in t && t.itemId === itemId && t.side === side && t.pole === index));
}
