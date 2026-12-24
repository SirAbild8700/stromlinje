import type { Draft } from 'immer';
import { useEffect, useMemo, useRef, useState } from 'react';
import { showBoardFinding, showFinding } from '../app/findings';
import { CHECKLIST_AREAS, applicableChecklist } from '../calc/checklist';
import type { CheckLevel } from '../calc/dimension';
import { DEFAULT_BUILDING, RULES, RULE_AREAS, type RuleArea, type RuleRun } from '../calc/rules';
import { currentTables, unverifiedTables, useTables } from '../calc/tables';
import { rulesFor } from '../calc/derived';
import { currentCatalog, useCatalog } from '../catalog/store';
import { useKits } from '../assembly/catalog';
import { useSmartProducts } from '../smart/catalog';
import type { BuildingSettings, ChecklistStatus, Project } from '../model/types';
import { Check, Field, NumberInput, Select, TextInput } from '../panels/fields';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { promptText } from '../ui/dialogs';
import { LEVEL_LABEL, StatusBadge, UnverifiedBanner } from './common';
import { EmptyState, toDrawing } from '../ui/EmptyState';
import { hasInstallation } from '../app/start';

function upBuilding(fn: (b: Draft<BuildingSettings>) => void) {
  useProject.getState().mutate((d) => {
    d.settings.building = d.settings.building ?? { ...DEFAULT_BUILDING };
    fn(d.settings.building);
  });
}

function useRuleRuns(): { runs: RuleRun[]; unverified: number } {
  const project = useProject((s) => s.project);
  const values = useTables((s) => s.values);
  const verified = useTables((s) => s.verified);
  const smartOverrides = useSmartProducts((s) => s.overrides);
  const catalog = useCatalog((s) => s.catalog);
  const kits = useKits((s) => s.kits);
  return useMemo(() => {
    const state = { values, verified };
    return { runs: rulesFor(project, currentTables(), catalog), unverified: unverifiedTables(state).length };
  }, [project, values, verified, smartOverrides, catalog, kits]);
}

const STATUS_ORDER: RuleRun['status'][] = ['fejl', 'advarsel', 'info', 'ok', 'ikke relevant', 'slået fra'];

export function RulesPage() {
  const project = useProject((s) => s.project);
  const { runs, unverified } = useRuleRuns();
  const [tab, setTab] = useState<'auto' | 'tjekliste'>('auto');
  // Områder, der er foldet ud (alt i orden ligger som én linje pr. område, v0.37)
  const [openAreas, setOpenAreas] = useState<ReadonlySet<RuleArea>>(new Set());
  const focusRule = useEditor((s) => (s.focusTarget?.kind === 'rule' ? s.focusTarget.id : null));
  useEffect(() => {
    // En regel valgt i søgningen skal kunne ses.
    if (!focusRule) return;
    setTab('auto');
    const area = RULES.find((r) => r.id === focusRule)?.area;
    if (area) setOpenAreas((o) => new Set([...o, area]));
  }, [focusRule]);
  const counts = { fejl: 0, advarsel: 0 };
  for (const r of runs) for (const f of r.findings) if (f.level === 'fejl' || f.level === 'advarsel') counts[f.level]++;
  // Fejl først, så advarsler; inden for hvert niveau i reglernes rækkefølge
  const problems = [...runs.filter((r) => r.status === 'fejl'), ...runs.filter((r) => r.status === 'advarsel')];
  const nothing = problems.length === 0 && !hasInstallation(project);
  const checklist = applicableChecklist(project);
  const done = checklist.filter((i) => project.checklist?.[i.id]?.status).length;

  const print = () => printDocument(rulesDoc(project, runs));
  usePagePrint(print);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Regeltjek</h2>
        <div className="btn-row">
          {counts.fejl > 0 ? <StatusBadge level="fejl" text={`${counts.fejl} fejl`} /> : !nothing && <StatusBadge level="ok" text="ingen fejl" />}
          {counts.advarsel > 0 && <StatusBadge level="advarsel" text={`${counts.advarsel} ${counts.advarsel === 1 ? 'advarsel' : 'advarsler'}`} />}
          <span className="muted small">
            Tjekliste {done}/{checklist.length}
          </span>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <UnverifiedBanner count={unverified} />

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'auto'} className={tab === 'auto' ? 'on' : ''} onClick={() => setTab('auto')}>
          Automatisk tjek
        </button>
        <button role="tab" aria-selected={tab === 'tjekliste'} className={tab === 'tjekliste' ? 'on' : ''} onClick={() => setTab('tjekliste')}>
          Tjekliste ({done}/{checklist.length})
        </button>
      </div>

      {tab === 'auto' ? (
        <>
          <section className="card" data-testid="rules-problems">
            <h3>Fejl og advarsler</h3>
            {nothing ? (
              <EmptyState action={toDrawing} testId="rules-empty">
                Der er ikke noget at tjekke endnu – fejl og advarsler kommer her, når du har tegnet symboler, kabler eller grupper.
              </EmptyState>
            ) : problems.length === 0 ? (
              <p className="status-line lvl-ok">✓ Ingen fejl eller advarsler i det, der er tegnet.</p>
            ) : (
              problems.map((r) => <RuleCard key={r.rule.id} run={r} />)
            )}
          </section>
          <section className="card rule-areas" data-testid="rules-ok">
            <h3>Det øvrige</h3>
            {RULE_AREAS.map((area) => {
              const all = runs.filter((r) => r.rule.area === area);
              const rest = all.filter((r) => !isProblem(r)).sort((a, c) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(c.status));
              if (!rest.length) return null;
              const open = openAreas.has(area);
              return (
                <div key={area} className="rule-area">
                  <button
                    className="rule-area-head"
                    aria-expanded={open}
                    onClick={() => setOpenAreas((o) => new Set(open ? [...o].filter((x) => x !== area) : [...o, area]))}
                    data-area-rules={area}
                  >
                    <span className="rule-toggle">{open ? '▾' : '▸'}</span>
                    <span className="rule-title">{area}</span>
                    <span className="rule-area-text">{areaText(rest)}</span>
                  </button>
                  {open && rest.map((r) => <RuleCard key={r.rule.id} run={r} />)}
                </div>
              );
            })}
          </section>
          <BuildingCard />
        </>
      ) : (
        <Checklist project={project} />
      )}
      <p className="muted small">
        Tjekket bygger på BEK 1082 og DS/HD 60364 (DS-håndbog 183:2019). Reglerne er beskrevet med egne ord med henvisning til paragraf og afsnit –
        slå op i teksten ved tvivl. Programmet kan kun tjekke det, der er tegnet og angivet; resten står i tjeklisten. Den faglige vurdering er din.
      </p>
    </div>
  );
}

const isProblem = (r: RuleRun) => r.status === 'fejl' || r.status === 'advarsel';

/** "3 i orden · 1 oplysning · 2 ikke relevante". */
function areaText(list: RuleRun[]): string {
  const n = (st: RuleRun['status']) => list.filter((r) => r.status === st).length;
  const part = (k: number, one: string, many = one) => (k ? `${k} ${k === 1 ? one : many}` : '');
  return [part(n('ok'), 'i orden'), part(n('info'), 'oplysning', 'oplysninger'), part(n('ikke relevant'), 'ikke relevant', 'ikke relevante'), part(n('slået fra'), 'slået fra')].filter(Boolean).join(' · ');
}

/** Det, reglerne skal vide om bygningen. Sættes op én gang og står derfor under resultatet (v0.37). */
function BuildingCard() {
  const b = useProject((s) => s.project.settings.building) ?? DEFAULT_BUILDING;
  return (
    <section className="card">
      <h3>Bygning og installation</h3>
      <div className="row4">
        <Field label="Arbejdet">
          <Select
            value={b.installation}
            options={[
              { value: 'ny', label: 'Ny installation' },
              { value: 'ændring', label: 'Ændring/udvidelse af eksisterende' },
            ]}
            onChange={(v) => upBuilding((x) => void (x.installation = v))}
          />
        </Field>
        <Field label="Bygning">
          <Select
            value={b.kind}
            options={[
              { value: 'enfamiliehus', label: 'Enfamiliehus' },
              { value: 'lejlighed', label: 'Lejlighed' },
              { value: 'fritidshus', label: 'Fritidshus' },
              { value: 'andet', label: 'Andet (ikke bolig)' },
            ]}
            onChange={(v) => upBuilding((x) => void (x.kind = v))}
          />
        </Field>
        <Field label="Boligareal (BBR)" hint="Til § 56. Tom: summen af de tegnede rum.">
          <NumberInput value={b.dwellingAreaM2} unit="m²" allowEmpty min={0} onChange={(v) => upBuilding((x) => void (x.dwellingAreaM2 = v))} />
        </Field>
        <Field label="Opført">
          <Check checked={!!b.builtAfter2017} onChange={(v) => upBuilding((x) => void (x.builtAfter2017 = v || undefined))} label="Efter 1. juli 2017" />
        </Field>
      </div>
    </section>
  );
}

function statusBadge(s: RuleRun['status']) {
  if (s === 'ikke relevant') return <span className="badge">Ikke relevant</span>;
  if (s === 'slået fra') return <span className="badge">Slået fra</span>;
  return <StatusBadge level={s} />;
}

function RuleCard({ run }: { run: RuleRun }) {
  const problem = isProblem(run);
  const [open, setOpen] = useState(problem);
  const [all, setAll] = useState(false);
  const focused = useEditor((s) => s.focusTarget?.kind === 'rule' && s.focusTarget.id === run.rule.id);
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focused) return;
    // Valgt i søgningen: fold ud og rul hen til reglen.
    setOpen(true);
    requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    const t = setTimeout(() => useEditor.getState().set({ focusTarget: null }), 2500);
    return () => clearTimeout(t);
  }, [focused]);
  const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
  const sorted = [...run.findings].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  // Ved en fejl eller advarsel ses kun problemerne; det, der er i orden, foldes ud
  const wrong = sorted.filter((f) => f.level === 'fejl' || f.level === 'advarsel');
  const shown = problem && !all ? wrong : sorted;
  const hidden = sorted.length - shown.length;
  const toggleDisabled = async () => {
    if (run.status === 'slået fra') {
      useProject.getState().mutate((d) => {
        if (d.ruleOverrides) delete d.ruleOverrides[run.rule.id];
      });
      return;
    }
    const reason = await promptText('Slå regel fra', '', `Hvorfor er "${run.rule.title}" ikke relevant i dette projekt?`);
    if (reason === null) return;
    useProject.getState().mutate((d) => {
      d.ruleOverrides = d.ruleOverrides ?? {};
      d.ruleOverrides[run.rule.id] = { disabled: true, reason: reason || undefined };
    });
  };
  return (
    <div ref={cardRef} className={'rule-card rule-' + run.status.replace(' ', '-') + (focused ? ' search-focus' : '')} data-rule={run.rule.id}>
      <button className="rule-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        {statusBadge(run.status)}
        <span className="rule-title">{run.rule.title}</span>
        <span className="rule-ref">{run.rule.ref}</span>
        <span className="rule-toggle">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="rule-body">
          {!problem && <p className="rule-about">{run.rule.about}</p>}
          {run.note && <p className="muted small">{run.status === 'slået fra' ? `Slået fra: ${run.note}` : run.note}</p>}
          {shown.length > 0 && (
            <ul className="findings">
              {shown.map((f, i) => (
                <li key={i}>
                  <StatusBadge level={f.level} text={LEVEL_LABEL[f.level]} />
                  <span>{f.message}</span>
                  {f.items.length > 0 && (
                    <button className="small" onClick={() => showFinding(f, run.rule.id)}>
                      Vis
                    </button>
                  )}
                  {f.board && (
                    <button className="small" data-testid="show-in-board" onClick={() => showBoardFinding(f)}>
                      Vis i tavlen
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="rule-foot">
            {problem && <p className="rule-about muted">{run.rule.about}</p>}
            {(hidden > 0 || all) && (
              <button className="small" onClick={() => setAll(!all)}>
                {all ? 'Vis kun fejl og advarsler' : `Vis også ${hidden === 1 ? 'det ene punkt' : `de ${hidden} punkter`}, der er i orden`}
              </button>
            )}
            <button className="small" onClick={toggleDisabled}>
              {run.status === 'slået fra' ? 'Slå reglen til igen' : 'Slå fra for dette projekt…'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Checklist({ project }: { project: Project }) {
  const items = applicableChecklist(project);
  const state = project.checklist ?? {};
  const set = (id: string, status: ChecklistStatus | null) =>
    useProject.getState().mutate((d) => {
      d.checklist = d.checklist ?? {};
      const cur = d.checklist[id] ?? { status: null };
      d.checklist[id] = { ...cur, status: cur.status === status ? null : status, date: new Date().toISOString() };
    });
  const setNote = (id: string, note: string) =>
    useProject.getState().mutate((d) => {
      d.checklist = d.checklist ?? {};
      const cur = d.checklist[id] ?? { status: null };
      d.checklist[id] = { ...cur, note: note || undefined };
    });
  return (
    <>
      <p className="muted small">Punkter, som programmet ikke kan se på tegningen. Markér hvert punkt, når du har tjekket det. Status gemmes i projektet.</p>
      {CHECKLIST_AREAS.map((area) => {
        const list = items.filter((i) => i.area === area);
        if (list.length === 0) return null;
        return (
          <section className="card" key={area}>
            <h3>{area}</h3>
            <ul className="checklist">
              {list.map((i) => {
                const st = state[i.id]?.status ?? null;
                return (
                  <li key={i.id} className={st ? 'cl-' + st.replace(' ', '-') : ''}>
                    <div className="cl-text">
                      <span>{i.text}</span>
                      <span className="rule-ref">{i.ref}</span>
                    </div>
                    <div className="cl-actions">
                      <span className="seg">
                        {(['ok', 'mangler', 'ikke relevant'] as ChecklistStatus[]).map((s) => (
                          <button key={s} className={st === s ? 'on' : ''} onClick={() => set(i.id, s)}>
                            {s === 'ok' ? 'OK' : s === 'mangler' ? 'Mangler' : 'Ikke relevant'}
                          </button>
                        ))}
                      </span>
                      <TextInput value={state[i.id]?.note ?? ''} onChange={(v) => setNote(i.id, v)} placeholder="Note" />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** Regeltjekket til udskrift (også i PDF-mappen). */
export function rulesDoc(project: Project, runs = rulesFor(project, currentTables(), currentCatalog())): DocSpec {
  return { name: `${project.name} – regeltjek`, paper: 'A4', landscape: false, render: () => <RulesPrint project={project} runs={runs} /> };
}

function RulesPrint({ project, runs }: { project: Project; runs: RuleRun[] }) {
  const items = applicableChecklist(project);
  const state = project.checklist ?? {};
  const label = (s: RuleRun['status']) => (s === 'ok' ? 'OK' : s === 'fejl' ? 'FEJL' : s === 'advarsel' ? 'Advarsel' : s === 'info' ? 'Info' : s === 'ikke relevant' ? 'Ikke relevant' : 'Slået fra');
  return (
    <div>
      <h1 className="doc-title">Regeltjek – {project.name}</h1>
      <p className="doc-sub">Efter BEK 1082 og DS/HD 60364 · {new Date().toLocaleDateString('da-DK')}</p>
      <h2>Automatisk tjek</h2>
      <table className="doc-table">
        <thead>
          <tr>
            <th style={{ width: '30%' }}>Regel</th>
            <th style={{ width: '12%' }}>Status</th>
            <th>Bemærkninger</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.rule.id}>
              <td>
                <b>{r.rule.title}</b>
                <br />
                <span style={{ fontSize: '8pt', color: '#555' }}>{r.rule.ref}</span>
              </td>
              <td>{label(r.status)}</td>
              <td>
                {r.note}
                {r.findings
                  .filter((f) => f.level === 'fejl' || f.level === 'advarsel')
                  .map((f, i) => (
                    <div key={i}>
                      {f.level === 'fejl' ? 'FEJL: ' : 'Advarsel: '}
                      {f.message}
                    </div>
                  ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Tjekliste</h2>
      <table className="doc-table">
        <thead>
          <tr>
            <th>Punkt</th>
            <th style={{ width: '14%' }}>Status</th>
            <th style={{ width: '22%' }}>Note</th>
          </tr>
        </thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id}>
              <td>
                {i.text}
                <br />
                <span style={{ fontSize: '8pt', color: '#555' }}>{i.ref}</span>
              </td>
              <td>{state[i.id]?.status ?? '–'}</td>
              <td>{state[i.id]?.note ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="doc-note">Lavet med Strømlinje. Regeltjekket er en hjælp og erstatter ikke verifikation efter DS/HD 60364-6.</p>
    </div>
  );
}
