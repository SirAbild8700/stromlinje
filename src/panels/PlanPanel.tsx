import { WALL_KINDS } from '../model/catalog';
import type { PlanSide, PlanSideWall, RoomPlan, WallKind } from '../model/types';
import { formatM, mutatePlan, roomName, setSideWall, setWallLock, solutionFor, usePlanDialog } from '../plan/actions';
import { sideWallOf } from '../plan/solve';
import { releasePlan } from '../plan/generate';
import { draftSheet, findSheet, useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { confirmDialog } from '../ui/dialogs';
import { Check, Field, NumberInput, Section } from './fields';

const SIDE_SHORT: Record<PlanSide, string> = { n: 'nord', s: 'syd', e: 'øst', w: 'vest' };
const WALL_LABEL = Object.fromEntries(WALL_KINDS.map((k) => [k.id, k.label.split(' ')[0].toLowerCase()]));

function startPlanTool() {
  useEditor.getState().setTool('plan');
}

export function PlanPanel() {
  const sheetId = useEditor((s) => s.activeSheetId);
  const plan = useProject((s) => findSheet(s.project, sheetId)?.plan);

  if (!plan || plan.rooms.length === 0) {
    return (
      <div className="props plan-panel">
        <div className="props-title">
          <h3>Rumplan</h3>
        </div>
        <p className="muted small">
          Skriv rummenes <b>indvendige mål</b> ét rum ad gangen, og angiv hvor de ligger i forhold til hinanden. Programmet tegner væggene og
          retter vægtykkelserne, så de indvendige mål passer præcist.
        </p>
        <ol className="muted small plan-steps">
          <li>Vælg værktøjet Rumplan (P) og klik på tegningen, hvor det første rum skal ligge.</li>
          <li>Klik ved siden af et rum for at sætte det næste rum ind på den side.</li>
          <li>Kender du husets udvendige mål, kan du skrive dem her – så beregnes ydervæggen.</li>
        </ol>
        <button className="primary" onClick={startPlanTool} data-testid="plan-start">
          Tegn første rum
        </button>
      </div>
    );
  }
  return <PlanEditor plan={plan} sheetId={sheetId} />;
}

function PlanEditor({ plan, sheetId }: { plan: RoomPlan; sheetId: string | null }) {
  const sol = solutionFor(plan);
  const outerW = sol.outer ? sol.outer.x1 - sol.outer.x0 : null;
  const outerD = sol.outer ? sol.outer.y1 - sol.outer.y0 : null;
  const linkRows = sol.links.filter((l) => !l.link.open);
  const errors = sol.warnings.filter((w) => w.level === 'fejl').length;
  // Rummenes sider uden nabo (ydervæg som standard – kan gøres til indervæg osv.)
  const facadeRows: { cell: string; side: PlanSide; sw?: PlanSideWall; t: number }[] = [];
  for (const r of plan.rooms)
    for (const cell of [r.id, ...(r.ext ? [r.id + ':ext'] : [])])
      for (const side of ['n', 'e', 's', 'w'] as PlanSide[]) {
        if (!sol.facade.get(cell)?.has(side)) continue;
        facadeRows.push({ cell, side, sw: sideWallOf(plan, cell, side), t: sol.sides.get(cell)?.[side]?.t ?? sol.exteriorMm });
      }
  return (
    <div className="props plan-panel" data-testid="plan-panel">
      <div className="props-title">
        <h3>Rumplan</h3>
        <button onClick={startPlanTool} title="Klik ved siden af et rum på tegningen for at tilføje et nyt">
          + Rum
        </button>
      </div>

      <Section title="Vægge">
        <div className="row2">
          <Field label="Indervæg (udgangspunkt)">
            <NumberInput value={plan.interiorMm} unit="mm" min={10} max={1000} onChange={(v) => mutatePlan((p) => void (p.interiorMm = v ?? 110))} />
          </Field>
          <Field label={plan.exteriorLocked || plan.outerWidthMm === undefined ? 'Ydervæg' : 'Ydervæg (udgangspunkt)'}>
            <NumberInput value={plan.exteriorMm} unit="mm" min={10} max={1500} onChange={(v) => mutatePlan((p) => void (p.exteriorMm = v ?? 350))} />
          </Field>
        </div>
        <Check
          checked={plan.rectangular}
          onChange={(v) => mutatePlan((p) => void (p.rectangular = v))}
          label="Facaderne flugter (huset er rektangulært udvendigt)"
        />
        {plan.rectangular && (
          <>
            <div className="row2">
              <Field label="Udvendig bredde" hint="Tom = ukendt">
                <NumberInput
                  value={plan.outerWidthMm !== undefined ? plan.outerWidthMm / 1000 : undefined}
                  unit="m"
                  allowEmpty
                  decimals={3}
                  placeholder={outerW ? formatM(outerW) : ''}
                  onChange={(v) => mutatePlan((p) => void (p.outerWidthMm = v !== undefined ? Math.round(v * 1000) : undefined))}
                />
              </Field>
              <Field label="Udvendig dybde" hint="Tom = ukendt">
                <NumberInput
                  value={plan.outerDepthMm !== undefined ? plan.outerDepthMm / 1000 : undefined}
                  unit="m"
                  allowEmpty
                  decimals={3}
                  placeholder={outerD ? formatM(outerD) : ''}
                  onChange={(v) => mutatePlan((p) => void (p.outerDepthMm = v !== undefined ? Math.round(v * 1000) : undefined))}
                />
              </Field>
            </div>
            {(plan.outerWidthMm !== undefined || plan.outerDepthMm !== undefined) && (
              <Check
                checked={!!plan.exteriorLocked}
                onChange={(v) => mutatePlan((p) => void (p.exteriorLocked = v || undefined))}
                label="Ydervæggens tykkelse er kendt (ellers beregnes den)"
              />
            )}
            {(plan.outerWidthMm !== undefined || plan.outerDepthMm !== undefined) && (
              <p className="muted small">
                {plan.exteriorLocked
                  ? 'Hele forskellen mellem udvendige og indvendige mål lægges på indervæggene.'
                  : 'Ydervæggen beregnes ud fra de udvendige mål (med indervæggene på standardtykkelse). Resten af forskellen lægges på indervæggene.'}
              </p>
            )}
          </>
        )}
        <p className="plan-result" data-testid="plan-result">
          Ydervæg: <b>{Math.round(sol.exteriorMm)} mm</b>
          {plan.rectangular && !plan.exteriorLocked && (plan.outerWidthMm !== undefined || plan.outerDepthMm !== undefined) ? ' (beregnet)' : ''}
          {outerW && outerD ? (
            <>
              {' '}
              · udvendigt <b>{formatM(outerW)} × {formatM(outerD)} m</b>
            </>
          ) : null}
        </p>
      </Section>

      <Section title={`Rum (${plan.rooms.length})`}>
        <table className="plan-table">
          <thead>
            <tr>
              <th>Navn</th>
              <th>Indv. mål (m)</th>
              <th className="num">m²</th>
            </tr>
          </thead>
          <tbody>
            {plan.rooms.map((r) => {
              const area = (r.widthMm * r.depthMm + (r.ext ? r.ext.lengthMm * r.ext.depthMm : 0)) / 1e6;
              return (
                <tr key={r.id} className="clickable" onClick={() => usePlanDialog.getState().open({ mode: 'edit', roomId: r.id })} title="Klik for at rette">
                  <td>{r.name}</td>
                  <td>
                    {formatM(r.widthMm)} × {formatM(r.depthMm)}
                    {r.ext && <span className="muted"> + L</span>}
                  </td>
                  <td className="num">{area.toFixed(1).replace('.', ',')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>

      <Section title="Vægge mellem rum">
        {linkRows.length === 0 ? (
          <p className="muted small">Ingen endnu.</p>
        ) : (
          <table className="plan-table">
            <thead>
              <tr>
                <th>Mellem</th>
                <th className="num">Beregnet</th>
                <th>Kendt (lås)</th>
              </tr>
            </thead>
            <tbody>
              {linkRows.map(({ link, thicknessMm }) => {
                const bad = sol.warnings.some((w) => w.linkId === link.id && w.level !== 'info');
                return (
                  <tr key={link.id} className={bad ? 'warn' : ''}>
                    <td>
                      {roomName(plan, link.a)} | {roomName(plan, link.b)}
                      <div className="muted small">
                        {WALL_LABEL[link.wallKind] ?? link.wallKind}
                        {link.auto ? ' · fundet automatisk' : ''}
                      </div>
                    </td>
                    <td className="num">{Math.round(thicknessMm)} mm</td>
                    <td>
                      <NumberInput
                        value={link.lockedMm}
                        unit="mm"
                        allowEmpty
                        width={84}
                        placeholder="–"
                        onChange={(v) => setWallLock(link.id, link.auto ? { a: link.a, b: link.b, side: link.side as PlanSide } : null, v)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="muted small">
          Vægge uden kendt tykkelse justeres, så rummenes mål passer. Kender du en vægs tykkelse, så skriv den – så tager de andre vægge
          forskellen.
        </p>
      </Section>

      <Section title="Sider uden nabo-rum">
        <table className="plan-table" data-testid="plan-sides">
          <thead>
            <tr>
              <th>Side</th>
              <th>Væg</th>
              <th>Kendt (lås)</th>
            </tr>
          </thead>
          <tbody>
            {facadeRows.map(({ cell, side, sw, t }) => (
              <tr key={cell + side}>
                <td>
                  {roomName(plan, cell)}
                  <div className="muted small">
                    {SIDE_SHORT[side]} · {Math.round(t)} mm
                  </div>
                </td>
                <td>
                  <select
                    value={sw?.kind ?? ''}
                    onChange={(e) => setSideWall(cell, side, { kind: (e.target.value || 'ydervæg') as WallKind, ...(e.target.value ? {} : { lockedMm: null }) })}
                    onKeyDown={(e) => e.stopPropagation()}
                    data-testid={`plan-side-${cell}-${side}`}
                  >
                    <option value="">Ydervæg (standard)</option>
                    {WALL_KINDS.filter((k) => k.id !== 'ydervæg').map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <NumberInput value={sw?.lockedMm} unit="mm" allowEmpty width={84} placeholder="–" onChange={(v) => setSideWall(cell, side, { lockedMm: v ?? null })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Fx en indervæg mod et rum, du tegner i fri hånd (Rum → Hjørner → "Lav vægge udenom"). Et rum tegnet op ad en side følger med, når du
          retter planen. Du kan også klikke på væggen på tegningen og rette den under Egenskaber.
        </p>
      </Section>

      <Section title={errors ? `Kontrol (${errors} fejl)` : 'Kontrol'}>
        {sol.warnings.length === 0 ? (
          <p className="ok small">Målene går op.</p>
        ) : (
          <ul className="plan-warnings">
            {sol.warnings.map((w, i) => (
              <li key={i} className={w.level}>
                {w.message}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Avanceret">
        <p className="muted small">
          Væggene og rummene fra rumplanen opdateres, hver gang du retter et mål. Døre, vinduer og symboler flytter med. Vil du rette væggene i
          hånden, kan du frigøre dem – så bliver de almindelige vægge, og rumplanen fjernes.
        </p>
        <button
          onClick={async () => {
            if (!(await confirmDialog('Frigør vægge', 'Gør rumplanens vægge og rum til almindelige vægge og rum? Rumplanen fjernes fra arket.', 'Frigør')))
              return;
            useProject.getState().mutate((d) => {
              const s = draftSheet(d, sheetId);
              if (s) releasePlan(s);
            });
          }}
        >
          Frigør vægge og rum
        </button>
      </Section>
    </div>
  );
}
