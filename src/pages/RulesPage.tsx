import type { Draft } from 'immer';
import { useEffect, useMemo, useRef, useState } from 'react';
import { switchSheet, zoomToSelection } from '../app/commands';
import { CHECKLIST_AREAS, applicableChecklist } from '../calc/checklist';
import type { CheckLevel } from '../calc/dimension';
import { DEFAULT_BUILDING, RULE_AREAS, type Finding, type RuleRun } from '../calc/rules';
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
import { setRightHidden, useEditor } from '../store/editorStore';
import { promptText } from '../ui/dialogs';
import { LEVEL_LABEL, StatusBadge, UnverifiedBanner } from './common';

function upBuilding(fn: (b: Draft<BuildingSettings>) => void) {
  useProject.getState().mutate((d) => {
    d.settings.building = d.settings.building ?? { ...DEFAULT_BUILDING };
    fn(d.settings.building);
  });
}

export function showFinding(f: Finding, ruleId?: string) {
  if (f.items.length === 0) return;
  const sheetId = f.items[0].sheetId;
  useEditor.getState().set({ section: 'tegning' });
  if (useEditor.getState().activeSheetId !== sheetId) switchSheet(sheetId);
  // Vent til tegnefladen er vist og har fået sin størrelse.
  setTimeout(() => {
    useEditor.getState().setSelection(f.items.filter((i) => i.sheetId === sheetId).map((i) => i.ref));
    // Åbn den fane i Egenskaber, som fundet handler om.
    const propsTab = ruleId === 'assembly' ? 'komponenter' : ruleId === 'wiring' ? 'ledere' : ruleId?.startsWith('smart-') ? 'smart' : undefined;
    useEditor.getState().set({ rightTab: 'egenskaber', ...(propsTab ? { propsTab } : {}) });
    setRightHidden(false);
    zoomToSelection();
  }, 60);
}

/** Hop til tavledesigneren og markér komponenten eller lederen (v0.32). */
export function showBoardFinding(f: Finding) {
  if (!f.board) return;
  useEditor.setState({ boardFocus: f.board });
  useEditor.getState().set({ section: 'tavledesign' });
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
  const [onlyProblems, setOnlyProblems] = useState(false);
  const focusRule = useEditor((s) => (s.focusTarget?.kind === 'rule' ? s.focusTarget.id : null));
  useEffect(() => {
    // En regel valgt i søgningen skal kunne ses.
    if (!focusRule) return;
    setTab('auto');
    setOnlyProblems(false);
  }, [focusRule]);
  const b = project.settings.building ?? DEFAULT_BUILDING;
  const counts = { fejl: 0, advarsel: 0 };
  for (const r of runs) for (const f of r.findings) if (f.level === 'fejl' || f.level === 'advarsel') counts[f.level]++;
  const checklist = applicableChecklist(project);
  const done = checklist.filter((i) => project.checklist?.[i.id]?.status).length;

  const print = () => printDocument(rulesDoc(project, runs));
  usePagePrint(print);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Regeltjek</h2>
        <div className="btn-row">
          {counts.fejl > 0 ? <StatusBadge level="fejl" text={`${counts.fejl} fejl`} /> : <StatusBadge level="ok" text="ingen fejl" />}
          {counts.advarsel > 0 && <StatusBadge level="advarsel" text={`${counts.advarsel} advarsler`} />}
          <span className="muted small">
            Tjekliste {done}/{checklist.length}
          </span>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <UnverifiedBanner count={unverified} />
      <div className="banner">
        Tjekket bygger på BEK 1082 og DS/HD 60364 (DS-håndbog 183:2019). Reglerne er beskrevet med egne ord med henvisning til paragraf og afsnit –
        slå op i teksten ved tvivl. Programmet kan kun tjekke det, der er tegnet og angivet; resten står i tjeklisten. Den faglige vurdering er din.
      </div>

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

      <div className="tabs page-tabs">
        <button className={tab === 'auto' ? 'active' : ''} onClick={() => setTab('auto')}>
          Automatisk tjek
        </button>
        <button className={tab === 'tjekliste' ? 'active' : ''} onClick={() => setTab('tjekliste')}>
          Tjekliste ({done}/{checklist.length})
        </button>
      </div>

      {tab === 'auto' ? (
        <>
          <label className="check">
            <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            <span>Vis kun fejl og advarsler</span>
          </label>
          {RULE_AREAS.map((area) => {
            const list = runs
              .filter((r) => r.rule.area === area)
              .filter((r) => !onlyProblems || r.status === 'fejl' || r.status === 'advarsel')
              .sort((a, c) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(c.status));
            if (list.length === 0) return null;
            return (
              <section className="card" key={area}>
                <h3>{area}</h3>
                {list.map((r) => (
                  <RuleCard key={r.rule.id} run={r} onlyProblems={onlyProblems} />
                ))}
              </section>
            );
          })}
        </>
      ) : (
        <Checklist project={project} />
      )}
    </div>
  );
}

function statusBadge(s: RuleRun['status']) {
  if (s === 'ikke relevant') return <span className="badge">Ikke relevant</span>;
  if (s === 'slået fra') return <span className="badge">Slået fra</span>;
  return <StatusBadge level={s} />;
}

function RuleCard({ run, onlyProblems }: { run: RuleRun; onlyProblems: boolean }) {
  const [open, setOpen] = useState(run.status === 'fejl' || run.status === 'advarsel');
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
  const findings = run.findings.filter((f) => !onlyProblems || f.level === 'fejl' || f.level === 'advarsel');
  const order: CheckLevel[] = ['fejl', 'advarsel', 'info', 'ok'];
  const sorted = [...findings].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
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
      <button className="rule-head" onClick={() => setOpen(!open)}>
        {statusBadge(run.status)}
        <span className="rule-title">{run.rule.title}</span>
        <span className="rule-ref">{run.rule.ref}</span>
        <span className="rule-toggle">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="rule-body">
          <p className="rule-about">{run.rule.about}</p>
          {run.note && <p className="muted small">{run.status === 'slået fra' ? `Slået fra: ${run.note}` : run.note}</p>}
          {sorted.length > 0 && (
            <ul className="findings">
              {sorted.map((f, i) => (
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
          <div className="btn-row">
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
