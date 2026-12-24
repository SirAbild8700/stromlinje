/**
 * Regeltjekkets fejl og advarsler pr. ark (v0.37): listen "Problemer på dette ark" og mærkerne på tegningen. Ren –
 * bygger på de samme fund som siden Regeltjek, så tallene er ens alle steder.
 */
import { inGroup } from '../assembly/units';
import type { ItemRef, Sheet } from '../model/types';
import type { Finding, RuleRun } from './rules';

export type ProblemLevel = 'fejl' | 'advarsel';

export interface Problem {
  /** Entydig, så listen kan huske, hvad der er valgt. */
  id: string;
  level: ProblemLevel;
  message: string;
  ruleId: string;
  finding: Finding;
}

/** Fejl først, derefter advarsler; ellers regeltjekkets rækkefølge. */
export function problemsOf(runs: RuleRun[]): Problem[] {
  const out: Problem[] = [];
  for (const level of ['fejl', 'advarsel'] as const)
    for (const r of runs) for (const f of r.findings) if (f.level === level) out.push({ id: `${r.rule.id}:${level}:${f.message}`, level, message: f.message, ruleId: r.rule.id, finding: f });
  return out;
}

export interface Mark {
  ref: ItemRef;
  level: ProblemLevel;
  /** Lille prik: fejlen gælder hele gruppen, ikke netop dette symbol. */
  small: boolean;
  problems: Problem[];
}

export interface SheetProblems {
  /** Problemer med noget på arket. */
  here: Problem[];
  /** Resten: andre ark, tavlen og projektet som helhed. */
  elsewhere: Problem[];
  marks: Mark[];
}

const isBoard = (symbolId: string) => symbolId === 'tavle' || symbolId === 'tavle-under';

/** Fejlen gælder en gruppe som helhed (fx spændingsfald eller manglende RCD) og ikke ét bestemt symbol eller kabel. */
const wholeGroup = (f: Finding) => !!f.groupId && f.items.length > 1;

/** Beskedens første sætning, så listen på tegningen er til at overskue (hele teksten ses i regeltjekket og ved hover). */
export function shortMessage(m: string): string {
  const re = /\. (?=\S)/g;
  for (let x = re.exec(m); x; x = re.exec(m)) if (!/\b(stk|gr|evt|maks|min|nr|ca|pr|fx|inkl|ekskl|bl|a)$/i.test(m.slice(0, x.index))) return m.slice(0, x.index + 1);
  return m;
}

/**
 * Arkets problemer og mærker. Et symbol eller kabel får højst ét mærke: det alvorligste niveau, og et mærke for selve
 * symbolet går forud for gruppens prik. Ting, der er slettet siden tjekket, springes over.
 */
export function sheetProblems(problems: Problem[], sheet: Sheet): SheetProblems {
  const has: Record<string, Set<string>> = {
    device: new Set(sheet.devices.map((x) => x.id)),
    cable: new Set(sheet.cables.map((x) => x.id)),
    room: new Set(sheet.rooms.map((x) => x.id)),
    wall: new Set(sheet.walls.map((x) => x.id)),
    opening: new Set(sheet.openings.map((x) => x.id)),
    furniture: new Set((sheet.furniture ?? []).map((x) => x.id)),
  };
  const marks = new Map<string, Mark>();
  const add = (ref: ItemRef, p: Problem, small: boolean) => {
    const k = `${ref.kind}:${ref.id}`;
    const m = marks.get(k);
    if (!m) return void marks.set(k, { ref, level: p.level, small, problems: [p] });
    if (!m.problems.includes(p)) m.problems.push(p);
    if (m.small && !small) (m.small = false), (m.level = p.level);
    else if (m.small === small && p.level === 'fejl') m.level = 'fejl';
  };
  const here: Problem[] = [];
  const elsewhere: Problem[] = [];
  for (const p of problems) {
    const f = p.finding;
    const items = f.items.filter((i) => i.sheetId === sheet.id && has[i.ref.kind]?.has(i.ref.id));
    if (!items.length) {
      // Alt, fejlen handler om, er slettet: den forsvinder ved næste tjek
      if (!f.items.some((i) => i.sheetId === sheet.id)) elsewhere.push(p);
      continue;
    }
    here.push(p);
    if (!wholeGroup(f)) for (const i of items) add(i.ref, p, false);
    else for (const d of sheet.devices) if (!isBoard(d.symbolId) && inGroup(d, f.groupId!)) add({ kind: 'device', id: d.id }, p, true);
  }
  return { here, elsewhere, marks: [...marks.values()] };
}
