/** "Problemer på dette ark" (v0.37): lille liste nederst til venstre over tegningen og knappen "Fejl" i statuslinjen. */
import { useEffect, useMemo, useRef } from 'react';
import { showFinding } from '../app/findings';
import { useBadges } from '../app/badges';
import { shortMessage, type Problem, type SheetProblems } from '../calc/problems';
import type { ItemRef } from '../model/types';
import { setProblemView, useEditor } from '../store/editorStore';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const key = (r: ItemRef) => `${r.kind}:${r.id}`;

function Counts({ list }: { list: Problem[] }) {
  const errors = list.filter((p) => p.level === 'fejl').length;
  const warnings = list.length - errors;
  return (
    <span className="problem-counts">
      {errors > 0 && <span className="lvl-fejl">{errors} fejl</span>}
      {warnings > 0 && <span className="lvl-advarsel">{count(warnings, 'advarsel', 'advarsler')}</span>}
    </span>
  );
}

export function ProblemList({ data }: { data: SheetProblems }) {
  const open = useEditor((s) => s.problems.list);
  const selection = useEditor((s) => s.selection);
  const ref = useRef<HTMLUListElement>(null);
  const { here, elsewhere, marks } = data;
  // Problemerne ved det, der er markeret på tegningen, fremhæves
  const active = useMemo(() => {
    const sel = new Set(selection.map(key));
    const on = new Set<Problem>();
    if (!sel.size) return on;
    for (const m of marks) if (sel.has(key(m.ref))) m.problems.forEach((p) => on.add(p));
    for (const p of here) if (p.finding.items.some((i) => sel.has(key(i.ref)))) on.add(p);
    return on;
  }, [selection, marks, here]);
  useEffect(() => {
    if (active.size) ref.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  if (!here.length) return null;
  if (!open)
    return (
      <button className="problem-pill" onClick={() => setProblemView({ list: true })} title="Vis listen med arkets problemer" aria-expanded={false} data-testid="problem-pill">
        <Counts list={here} />
        <span aria-hidden>▴</span>
      </button>
    );
  return (
    <section className="problem-list" aria-label="Problemer på dette ark" data-testid="problem-list">
      <header>
        <b>Problemer på dette ark</b>
        <Counts list={here} />
        <button className="problem-fold" onClick={() => setProblemView({ list: false })} title="Fold listen sammen" aria-label="Fold listen sammen" aria-expanded data-testid="problem-fold">
          ▾
        </button>
      </header>
      <ul ref={ref}>
        {here.map((p, i) => (
          <li key={`${p.id}-${i}`}>
            <button className={active.has(p) ? 'on' : ''} onClick={() => showFinding(p.finding, p.ruleId, true)} title={p.message} data-testid={`problem-${i}`} data-rule-id={p.ruleId}>
              <span className={`lvl-${p.level}`}>{p.level === 'fejl' ? 'Fejl' : 'Advarsel'}</span> <span>{shortMessage(p.message)}</span>
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <button className="link" onClick={() => useEditor.getState().set({ section: 'regler' })} data-testid="problem-rules">
          Åbn regeltjek
        </button>
        {elsewhere.length > 0 && <span className="muted">+ {elsewhere.length} uden for dette ark</span>}
      </footer>
    </section>
  );
}

/** Til/fra for mærkerne og listen, med antallet af fejl og advarsler i hele projektet. */
export function ProblemButton() {
  const on = useEditor((s) => s.problems.on);
  const errors = useBadges((s) => s.ruleErrors);
  const warnings = useBadges((s) => s.ruleWarnings);
  const n = errors || warnings;
  return (
    <button
      className={'toggle' + (on ? ' on' : '')}
      aria-pressed={on}
      onClick={() => setProblemView({ on: !on })}
      title={`${on ? 'Skjul' : 'Vis'} mærker og liste med regeltjekkets fejl og advarsler på tegningen. I alt ${errors} fejl og ${count(warnings, 'advarsel', 'advarsler')}. De kommer aldrig med på udskriften.`}
      data-testid="problems-toggle"
    >
      Fejl
      {n > 0 && <span className={'toggle-count ' + (errors ? 'lvl-fejl' : 'lvl-advarsel')}>{n}</span>}
    </button>
  );
}
