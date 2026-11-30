/**
 * Samlet belastning på stikledningen pr. fase (typisk og maks.) og forslag til en bedre fasefordeling.
 * Grupperne regnes med deres Ib (typisk effekt eller angivet), se dimension.ts.
 */
import type { Group, Project } from '../model/types';
import type { GroupCalc } from './dimension';

export type Phase = 'L1' | 'L2' | 'L3';
export const PHASES: Phase[] = ['L1', 'L2', 'L3'];
export type PhaseLoad = Record<Phase, number>;

export interface PhaseMove {
  groupId: string;
  from: Phase;
  to: Phase;
}

export interface SupplyLoad {
  phases: 1 | 3;
  mainFuseA?: number;
  /** Strøm pr. fase med typisk effekt (eller angivet Ib). */
  typical: PhaseLoad;
  /** Strøm pr. fase, hvis alt kører maks. */
  max: PhaseLoad;
  /** Grupper uden kendt belastning (fx stikkontakter uden effekt). */
  unknown: Group[];
  /** Antal 2-fasede grupper (regnes på L1 og L2). */
  twoPhase: number;
  /** Forslag til at flytte enfasede grupper, så den mest belastede fase bliver lavere. */
  suggestion: { moves: PhaseMove[]; after: PhaseLoad } | null;
}

const zero = (): PhaseLoad => ({ L1: 0, L2: 0, L3: 0 });
const isPhase = (p: string): p is Phase => p === 'L1' || p === 'L2' || p === 'L3';
export const maxOf = (l: PhaseLoad) => Math.max(l.L1, l.L2, l.L3);
const r1 = (x: number) => Math.round(x * 10) / 10;

export function supplyLoad(project: Project, calcs: Map<string, GroupCalc>): SupplyLoad {
  const sup = project.settings.supply;
  const phases = sup.phases === 1 ? 1 : 3;
  const typical = zero();
  const max = zero();
  const unknown: Group[] = [];
  let twoPhase = 0;
  const movable: { g: Group; i: number; phase: Phase }[] = [];
  for (const g of project.groups) {
    const c = calcs.get(g.id);
    if (!c || c.ib === null) {
      unknown.push(g);
      continue;
    }
    const iT = c.ib;
    const iM = c.ibMax ?? c.ib;
    if (phases === 1) {
      // Enfaset forsyning: alt ligger på samme fase.
      const n = g.phase === '3-faset' ? 3 : g.phase === '2-faset' ? 2 : 1;
      typical.L1 += iT * n;
      max.L1 += iM * n;
      continue;
    }
    if (g.phase === '3-faset') {
      for (const p of PHASES) (typical[p] += iT), (max[p] += iM);
    } else if (g.phase === '2-faset') {
      twoPhase++;
      for (const p of ['L1', 'L2'] as Phase[]) (typical[p] += iT), (max[p] += iM);
    } else if (isPhase(g.phase)) {
      typical[g.phase] += iT;
      max[g.phase] += iM;
      movable.push({ g, i: iT, phase: g.phase });
    }
  }
  for (const p of PHASES) (typical[p] = r1(typical[p])), (max[p] = r1(max[p]));
  return { phases, mainFuseA: sup.mainFuseA, typical, max, unknown, twoPhase, suggestion: phases === 3 ? suggestMoves(typical, movable) : null };
}

/**
 * Flyt én enfaset gruppe ad gangen fra den mest til den mindst belastede fase, så længe det sænker den største
 * fasestrøm mærkbart (højst 6 flytninger). Få flytninger er vigtigere end den perfekte fordeling.
 */
export function suggestMoves(start: PhaseLoad, movable: { g: Group; i: number; phase: Phase }[]): SupplyLoad['suggestion'] {
  const load = { ...start };
  const where = new Map(movable.map((m) => [m.g.id, m.phase]));
  for (let iter = 0; iter < 6; iter++) {
    const hi = PHASES.reduce((a, b) => (load[b] > load[a] ? b : a));
    const lo = PHASES.reduce((a, b) => (load[b] < load[a] ? b : a));
    const before = maxOf(load);
    let best: { id: string; i: number; after: number } | null = null;
    for (const m of movable) {
      if (where.get(m.g.id) !== hi || m.i <= 0) continue;
      const after = Math.max(load[hi] - m.i, load[lo] + m.i, ...PHASES.filter((p) => p !== hi && p !== lo).map((p) => load[p]));
      if (after < before - 0.5 && (!best || after < best.after)) best = { id: m.g.id, i: m.i, after };
    }
    if (!best) break;
    load[hi] -= best.i;
    load[lo] += best.i;
    where.set(best.id, lo);
  }
  const moves: PhaseMove[] = movable.filter((m) => where.get(m.g.id) !== m.phase).map((m) => ({ groupId: m.g.id, from: m.phase, to: where.get(m.g.id)! }));
  for (const p of PHASES) load[p] = r1(load[p]);
  if (!moves.length || maxOf(start) - maxOf(load) < 1) return null;
  return { moves, after: load };
}
