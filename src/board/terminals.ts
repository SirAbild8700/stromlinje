/**
 * Klemmeplaner for komponenterne i tavlen (v0.32).
 *
 * Hver komponent har en liste af klemmer (`BoardTerminalDef`) med påtrykt nummer/navn, side (top/bund), hvilken
 * leder der hører til og en intern forbindelse (`link`), der siger, hvilke klemmer der hænger sammen gennem
 * komponenten. En leders `BoardTerminal.pole` er klemmens nummer i rækken på den side (0 = længst til venstre).
 *
 * Planen kommer fra varen i kataloget (tastet fra databladet) og ellers fra programmets typiske plan for typen.
 * De typiske planer for de ældre typer har lige så mange klemmer pr. side som `poles`, så eksisterende ledere
 * bliver siddende. Ren kode – ingen stores.
 */
import type { BoardAux, BoardItem, BoardItemKind, BoardTerminalDef, BoardTermRole, BoardWireKind } from '../model/types';

const PH = ['L1', 'L2', 'L3'] as const;

/** Ledernes navne for n poler: 1 → L, 2 → L N, 3 → L1 L2 L3, 4 → L1 L2 L3 N. */
export function conductorsFor(n: number, withN = true): BoardWireKind[] {
  if (n <= 0) return [];
  if (n === 1) return ['L'];
  if (n === 2) return withN ? ['L', 'N'] : ['L1', 'L2'];
  if (n === 3) return [...PH];
  return [...PH, 'N', ...Array.from({ length: n - 4 }, () => 'L' as const)];
}

const def = (label: string, side: 'top' | 'bottom', fn: BoardWireKind | undefined, role: BoardTermRole | undefined, link?: string): BoardTerminalDef => ({
  label,
  side,
  ...(fn ? { fn } : {}),
  ...(role ? { role } : {}),
  ...(link ? { link } : {}),
});

/** Ekstra klemmer: meldekontakt 11-12-14, S0 (+/−) og Modbus (A/B). */
function auxDefs(aux: BoardAux[] | undefined): BoardTerminalDef[] {
  const out: BoardTerminalDef[] = [];
  for (const a of aux ?? []) {
    if (a === 'meld') out.push(def('11', 'bottom', 'styring', 'signal', 'meld'), def('12', 'bottom', 'styring', 'signal', 'meld'), def('14', 'bottom', 'styring', 'signal', 'meld'));
    if (a === 'S0') out.push(def('S0+', 'bottom', 'styring', 'signal'), def('S0−', 'bottom', 'styring', 'signal'));
    if (a === 'Modbus') out.push(def('A', 'bottom', 'styring', 'signal'), def('B', 'bottom', 'styring', 'signal'));
  }
  return out;
}

/** Komponenter med N på sidste pol (2-polet: L+N, 4-polet: L1 L2 L3 N). */
const HAS_N: BoardItemKind[] = ['rcd', 'rcbo', 'hovedafbryder', 'stik'];

/** Programmets typiske klemmeplan for en komponent. */
export function defaultTerminals(it: Pick<BoardItem, 'kind' | 'poles' | 'aux'>): BoardTerminalDef[] {
  const n = Math.max(0, Math.round(it.poles || 0));
  const out: BoardTerminalDef[] = [];
  const both = (fn: (i: number, side: 'top' | 'bottom') => BoardTerminalDef) => {
    for (const side of ['top', 'bottom'] as const) for (let i = 0; i < n; i++) out.push(fn(i, side));
  };
  switch (it.kind) {
    case 'n-skinne':
      both((_, side) => def('N', side, 'N', 'skinne', 'skinne'));
      return out;
    case 'pe-skinne':
      both((_, side) => def('PE', side, 'PE', 'skinne', 'skinne'));
      return out;
    case 'psu':
      for (let i = 0; i < n; i++) out.push(i === 0 ? def('L', 'top', 'L', 'ind', 'ac') : i === 1 ? def('N', 'top', 'N', 'ind', 'ac') : def(String(i + 1), 'top', undefined, 'ind'));
      for (let i = 0; i < n; i++) out.push(i === 0 ? def('+', 'bottom', 'DC+', 'ud', 'dc') : i === 1 ? def('−', 'bottom', 'DC-', 'ud', 'dc') : def(String(i + 1), 'bottom', undefined, 'ud'));
      return out;
    case 'klemme':
      both((i, side) => def(String(i + 1), side, undefined, undefined, `p${i}`));
      return out;
    case 'smart':
    case 'andet':
    case 'blind':
      both((i, side) => def(String(i + 1 + (side === 'bottom' ? n : 0)), side, undefined, undefined));
      return out;
    case 'overspænding': {
      // Beskyttede ledere foroven, jord (og evt. meldekontakt) forneden.
      const cs = conductorsFor(n);
      cs.forEach((c, i) => out.push(def(c, 'top', c, 'ind', `p${i}`)));
      out.push(def('PE', 'bottom', 'PE', 'jord'), ...auxDefs(it.aux));
      return out;
    }
    case 'måler': {
      // Ind foroven, ud forneden (strømmen tælles fra top mod bund).
      const cs = conductorsFor(n);
      cs.forEach((c, i) => out.push(def(c, 'top', c, 'ind', `p${i}`)));
      cs.forEach((c, i) => out.push(def(c, 'bottom', c, 'ud', `p${i}`)));
      out.push(...auxDefs(it.aux));
      return out;
    }
    case 'omskifter': {
      // Pr. pol: forsyning I og II foroven (I til venstre, II til højre), fælles udgang forneden.
      const cs = conductorsFor(n);
      cs.forEach((c, i) => out.push(def(c, 'top', c, 'kilde1', `p${i}`)));
      cs.forEach((c, i) => out.push(def(c, 'top', c, 'kilde2', `p${i}`)));
      cs.forEach((c, i) => out.push(def(c, 'bottom', c, 'fælles', `p${i}`)));
      return out;
    }
    default: {
      const hasN = HAS_N.includes(it.kind);
      both((i, side) => {
        const isN = hasN && n >= 2 && i === n - 1;
        const label = isN ? 'N' : String(2 * i + (side === 'top' ? 1 : 2));
        // 2-polet automatsikring: anden pol kan være N eller en fase.
        const fn: BoardWireKind | undefined = isN ? 'N' : n >= 3 ? PH[Math.min(i, 2)] : it.kind === 'mcb' && n === 2 && i === 1 ? undefined : 'L';
        return def(label, side, fn, side === 'top' ? 'ind' : 'ud', `p${i}`);
      });
      return out;
    }
  }
}

/** Komponentens klemmeplan: varens plan, ellers den typiske. */
export function terminalDefs(it: Pick<BoardItem, 'kind' | 'poles' | 'aux' | 'terminals'>): BoardTerminalDef[] {
  return it.terminals?.length ? it.terminals : defaultTerminals(it);
}

/** Klemmerne på én side i rækkefølge (indeks = `BoardTerminal.pole`). */
export function sideDefs(it: Pick<BoardItem, 'kind' | 'poles' | 'aux' | 'terminals'>, side: 'top' | 'bottom'): BoardTerminalDef[] {
  return terminalDefs(it).filter((d) => d.side === side);
}

/** Klemmen for en leders ende (null for kanten eller en ukendt klemme). */
export function defAt(it: Pick<BoardItem, 'kind' | 'poles' | 'aux' | 'terminals'>, side: 'top' | 'bottom', index: number): BoardTerminalDef | null {
  return sideDefs(it, side)[index] ?? null;
}

/** Lederens klasse: alle faser er én klasse; N, PE, DC og styring hver for sig. */
export type ConductorClass = 'fase' | 'N' | 'PE' | 'DC+' | 'DC-' | 'styring';
export function conductorClass(k: BoardWireKind): ConductorClass {
  return k === 'L' || k === 'L1' || k === 'L2' || k === 'L3' ? 'fase' : k;
}

/** Passer lederen til klemmen? (Klemmer uden funktion tager alt.) */
export function fitsTerminal(d: BoardTerminalDef | null, kind: BoardWireKind): boolean {
  return !d?.fn || conductorClass(d.fn) === conductorClass(kind);
}

export const ROLE_LABEL: Record<BoardTermRole, string> = {
  ind: 'ind',
  ud: 'ud',
  kilde1: 'forsyning I',
  kilde2: 'forsyning II',
  fælles: 'fælles udgang',
  signal: 'signal',
  jord: 'jord',
  skinne: 'skinne',
};

export const FN_LABEL: Record<BoardWireKind, string> = {
  L: 'fase',
  L1: 'L1',
  L2: 'L2',
  L3: 'L3',
  N: 'nul',
  PE: 'jord',
  'DC+': 'DC +',
  'DC-': 'DC −',
  styring: 'styring/signal',
};

/** "N – nul, ind" til hover og lister. */
export function terminalText(d: BoardTerminalDef): string {
  const parts = [d.fn ? FN_LABEL[d.fn] : 'fri', d.role ? ROLE_LABEL[d.role] : ''].filter(Boolean);
  return `${d.label} – ${parts.join(', ')}${d.maxMm2 ? ` (maks. ${String(d.maxMm2).replace('.', ',')} mm²)` : ''}`;
}

/** Tjek en klemmeplan fra databladet: tomme navne, dubletter på samme side og manglende klemmer. */
export function planProblems(defs: BoardTerminalDef[]): string[] {
  const out: string[] = [];
  if (!defs.length) return out;
  if (defs.some((d) => !d.label.trim())) out.push('Nogle klemmer mangler et nummer/navn.');
  for (const side of ['top', 'bottom'] as const) {
    const seen = new Map<string, BoardTerminalDef>();
    for (const d of defs.filter((x) => x.side === side)) {
      // Samme navn må gå igen for forsyning I og II på en omskifter …
      const k = `${d.label.trim()}|${d.role === 'kilde2' ? 2 : 1}`;
      const prev = seen.get(k);
      // … og for fælles udgange, der er broet sammen (samme forbindelse, fx under I og II).
      const bridged = prev && d.role === 'fælles' && prev.role === 'fælles' && !!d.link && d.link === prev.link;
      if (d.label.trim() && prev && !bridged && d.role !== 'skinne') out.push(`Klemme ${d.label} står to gange ${side === 'top' ? 'foroven' : 'forneden'}.`);
      seen.set(k, d);
    }
  }
  return [...new Set(out)];
}
