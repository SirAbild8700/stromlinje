/**
 * Måleskema (v0.29) under Kontrol: slutkontrol med eftersyn og afprøvning – ét pr. etape. Programmet udfylder
 * gruppernes data og krav; de målte værdier tastes ind og markeres OK, advarsel eller fejl. Kan udskrives udfyldt
 * eller tomt til papir.
 */
import { useMemo, useState } from 'react';
import { currentTables, useCurrentTables } from '../calc/tables';
import type { GroupMeasure, OkFail, Project, RcdMeasure, Verification, VerifyAnswer } from '../model/types';
import { Field, NumberInput, TextInput } from '../panels/fields';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import { useSender } from '../quote/sender';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';
import {
  applySuggestions,
  clearVerification,
  createVerification,
  deleteVerification,
  setAnswer,
  setGroupMeasure,
  setRcdMeasure,
  setSupplyMeasure,
  updateVerification,
} from '../verify/actions';
import { ANSWER_LABEL, SECTION_LABEL, VERIFY_ITEMS, type VerifySection } from '../verify/items';
import { VerifyPrint } from '../verify/VerifyPrint';
import {
  blankVerification,
  evaluateVerification,
  groupLabel,
  hasPulseTest,
  newVerification,
  rcdLimits,
  verifyContext,
  verifyScopes,
  WHOLE,
  type Mark,
  type VerifyContext,
  type VerifyResult,
} from '../verify/verify';
import { EmptyState, toGroups } from '../ui/EmptyState';

const SECTIONS: VerifySection[] = ['generelt', 'eftersyn', 'saerlige', 'afproevning'];
const n = (v: number | null | undefined, d = 2) => (v === null || v === undefined ? '' : v.toLocaleString('da-DK', { maximumFractionDigits: d }));
const markClass = (m: Mark | undefined) => (m ? ' vm-' + m.level : '');
const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

const STATUS_TEXT: Record<VerifyResult['status'], string> = { godkendt: 'Godkendt', fejl: 'Fejl', 'ikke færdig': 'Ikke færdig' };

/**
 * Måleskemaet for en etape (eller hele projektet) til udskrift – også i PDF-mappen. Er der ikke lavet et skema endnu,
 * eller er `blank` sat, udskrives et tomt skema til papir.
 */
export function verifyDoc(project: Project, scopeId: string, blank: boolean, T = currentTables(), ctx = verifyContext(project, scopeId, T)): DocSpec {
  const scopes = verifyScopes(project);
  const scopeName = scopes.find((s) => s.id === scopeId)?.name ?? 'Hele projektet';
  const v = project.verifications?.[scopeId];
  const base = v ?? newVerification(project, useSender.getState().sender);
  const empty = blank || !v;
  const ver = empty ? blankVerification(base) : base;
  return {
    name: `${project.name} – måleskema${scopes.length > 1 ? ' – ' + scopeName : ''}${empty ? ' (tomt)' : ''}`,
    paper: 'A4',
    landscape: false,
    render: () => <VerifyPrint project={project} ctx={ctx} v={ver} T={T} scopeName={scopes.length > 1 ? scopeName : ''} blank={empty} />,
  };
}

/** Valgt måleskema (etape eller hele projektet) – huskes, mens programmet kører. */
let lastScope: string | null = null;

export function VerifyPage() {
  const project = useProject((s) => s.project);
  const T = useCurrentTables();
  const scopes = verifyScopes(project);
  const [scopeState, setScope] = useState<string>(lastScope ?? scopes[0].id);
  const scopeId = scopes.some((s) => s.id === scopeState) ? scopeState : scopes[0].id;
  const select = (id: string) => {
    lastScope = id;
    setScope(id);
  };
  const ctx = useMemo(() => verifyContext(project, scopeId, T), [project, scopeId, T]);
  const v = project.verifications?.[scopeId];
  const scopeName = scopes.find((s) => s.id === scopeId)?.name ?? 'Hele projektet';

  const print = (blank: boolean) => printDocument(verifyDoc(project, scopeId, blank, T, ctx));
  usePagePrint(() => print(!v));

  return (
    <div className="page verify-page" data-testid="verify-page">
      <div className="page-head">
        <h2>Måleskema</h2>
        <div className="btn-row">
          <button onClick={() => print(true)} data-testid="verify-print-blank" title="Skemaet med grupperne og de krævede værdier, men uden svar og målinger">
            Tomt skema til papir…
          </button>
          {v && (
            <button className="primary" onClick={() => print(false)} data-testid="verify-print">
              Udskriv / PDF…
            </button>
          )}
        </div>
      </div>
      <p className="muted small">
        Slutkontrol: eftersyn og afprøvning af installationen, før den tages i brug. Grupperne, værnene og de krævede værdier kommer fra gruppeskemaet; tast
        de målte værdier, så markerer programmet dem. Grænserne står under Tabelværdier ("Måleskema: grænseværdier") og er ikke verificeret, før du har
        tjekket dem.
      </p>

      {scopes.length > 1 && (
        <div className="tabs verify-scopes" role="tablist">
          {scopes.map((s) => {
            const has = !!project.verifications?.[s.id];
            return (
              <button key={s.id || 'alt'} role="tab" aria-selected={s.id === scopeId} className={s.id === scopeId ? 'on' : ''} onClick={() => select(s.id)} data-testid={`verify-scope-${s.id || 'alt'}`}>
                {s.name}
                {has && <span className="muted"> ✎</span>}
              </button>
            );
          })}
        </div>
      )}

      {!v && ctx.groups.length === 0 ? (
        <EmptyState action={toGroups} testId="verify-empty">
          {scopeId === WHOLE ? 'Skemaet laves af grupperne' : `Etapen "${scopeName}" har ingen grupper endnu, og skemaet laves af dem`}, så opret dem først – eller
          udskriv et tomt skema til papir.
        </EmptyState>
      ) : !v ? (
        <section className="card">
          <p className="muted small">
            {scopeId === WHOLE
              ? `Måleskemaet for ${scopes.length > 1 ? 'hele projektet' : 'projektet'} har ${ctx.groups.length} grupper og ${ctx.rcds.length} fejlstrømsafbrydere.`
              : `Etapen "${scopeName}" har ${ctx.groups.length} grupper og ${ctx.rcds.length} fejlstrømsafbrydere. En gruppe, der går over flere etaper, er med i hver af dem.`}
          </p>
          <div className="btn-row">
            <button className="primary" onClick={() => createVerification(scopeId)} data-testid="verify-create">
              Lav måleskema
            </button>
          </div>
        </section>
      ) : (
        <VerifyEditor project={project} scopeId={scopeId} v={v} ctx={ctx} />
      )}
    </div>
  );
}

function VerifyEditor({ project, scopeId, v, ctx }: { project: Project; scopeId: string; v: Verification; ctx: VerifyContext }) {
  const T = useCurrentTables();
  const res = useMemo(() => evaluateVerification(project, ctx, v, T), [project, ctx, v, T]);
  const nSugg = Object.keys(res.suggestions).length;
  const up = (patch: Parameters<typeof updateVerification>[1]) => updateVerification(scopeId, patch);
  const threePhase = ctx.facts.threePhase || project.settings.supply.phases === 3;
  const limits = rcdLimits(project, T);

  return (
    <>
      <div className={'banner verify-status vs-' + res.status.replace(' ', '-')} data-testid="verify-status">
        <b>{STATUS_TEXT[res.status]}</b>
        {res.fejl > 0 && <span> · {plural(res.fejl, 'måling', 'målinger')} med fejl</span>}
        {res.nej > 0 && <span> · {plural(res.nej, 'punkt', 'punkter')} med "Nej"</span>}
        {res.advarsel > 0 && <span> · {plural(res.advarsel, 'advarsel', 'advarsler')}</span>}
        {res.missing > 0 && (
          <span>
            {' '}
            · {plural(res.missing, 'måling', 'målinger')} mangler
          </span>
        )}
        {res.unanswered > 0 && <span> · {plural(res.unanswered, 'punkt', 'punkter')} uden svar</span>}
        {nSugg > 0 && (
          <button className="small" onClick={() => applySuggestions(scopeId, res.suggestions)} data-testid="verify-apply-all" title="Brug programmets forslag på alle punkter uden svar">
            Brug {nSugg} forslag
          </button>
        )}
      </div>

      <section className="card" data-testid="verify-info">
        <h3>Oplysninger</h3>
        <div className="verify-grid">
          <Field label="Installationens adresse">
            <TextInput value={v.address} onChange={(x) => up({ address: x })} />
          </Field>
          <Field label="Dato">
            <input type="date" value={v.date} onChange={(e) => e.target.value && up({ date: e.target.value })} />
          </Field>
          <Field label="Sags- eller ordrenr.">
            <TextInput value={v.orderNo ?? ''} onChange={(x) => up({ orderNo: x })} />
          </Field>
          <Field label="Installationen udført af">
            <TextInput value={v.installer} onChange={(x) => up({ installer: x })} />
          </Field>
          <Field label="Slutkontrol udført af">
            <TextInput value={v.inspector} onChange={(x) => up({ inspector: x })} />
          </Field>
          <Field label="Instrument">
            <TextInput value={v.instrument ?? ''} onChange={(x) => up({ instrument: x })} placeholder="Fabrikat, type og nr." />
          </Field>
        </div>
      </section>

      <section className="card" data-testid="verify-items">
        <h3>Eftersyn og afprøvning</h3>
        {SECTIONS.map((sec) => (
          <div key={sec} className="verify-section">
            <h4>{SECTION_LABEL[sec]}</h4>
            <table className="grid-table verify-items">
              <tbody>
                {VERIFY_ITEMS.filter((i) => i.section === sec).map((item) => {
                  const a = v.answers[item.id];
                  const s = res.suggestions[item.id];
                  return (
                    <tr key={item.id} data-testid={`verify-item-${item.id}`} className={a === 'nej' ? 'vi-nej' : ''}>
                      <td className="vi-letter">{item.letter ?? ''}</td>
                      <td>
                        <div>{item.text}</div>
                        <div className="muted small">{item.ref}</div>
                        {s && (
                          <div className="vi-suggest small">
                            Forslag: <b>{ANSWER_LABEL[s.answer]}</b> – {s.reason}{' '}
                            <button className="link small" onClick={() => setAnswer(scopeId, item.id, s.answer)} data-testid={`verify-use-${item.id}`}>
                              Brug
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="vi-answer">
                        <AnswerButtons value={a} onChange={(x) => setAnswer(scopeId, item.id, x)} testid={item.id} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      <section className="card" data-testid="verify-supply">
        <h3>Forsyning og jord</h3>
        <p className="muted small">
          Jordingssystem: {project.settings.supply.system} ({project.settings.supply.voltageV || 230} V, {project.settings.supply.phases}-faset).
        </p>
        <div className="verify-grid">
          <Field label="Overgangsmodstand jordelektrode (RA)" hint={res.supply.raMax !== null ? `Højst ${n(res.supply.raMax, 1)} Ω` : undefined}>
            <MeasureInput value={v.supply.raOhm} unit="Ω" mark={res.supply.ra} onChange={(x) => setSupplyMeasure(scopeId, { raOhm: x })} testid="supply-ra" />
          </Field>
          <Field label="Isolation, hele installationen">
            <MeasureInput value={v.supply.insMOhm} unit="MΩ" mark={res.supply.ins} onChange={(x) => setSupplyMeasure(scopeId, { insMOhm: x })} testid="supply-ins" />
          </Field>
          <Field label="Ik ved tavlen">
            <MeasureInput value={v.supply.ikA} unit="A" onChange={(x) => setSupplyMeasure(scopeId, { ikA: x })} testid="supply-ik" />
          </Field>
          <Field label="Hovedudligning">
            <OkFailToggle value={v.supply.bonding} onChange={(x) => setSupplyMeasure(scopeId, { bonding: x })} testid="supply-bonding" />
          </Field>
          {threePhase && (
            <Field label="Fasefølge">
              <OkFailToggle value={v.supply.phaseSeq} onChange={(x) => setSupplyMeasure(scopeId, { phaseSeq: x })} testid="supply-phase" />
            </Field>
          )}
        </div>
      </section>

      <section className="card" data-testid="verify-groups">
        <h3>Grupper</h3>
        {ctx.groups.length === 0 ? (
          <p className="muted small">Ingen grupper i dette skema.</p>
        ) : (
          <div className="table-scroll">
            <table className="grid-table verify-table">
              <thead>
                <tr>
                  <th>Gruppe</th>
                  <th>Værn</th>
                  <th className="num">mm²</th>
                  <th title="Gennemgang af beskyttelseslederen til fjerneste punkt. Forventet værdi ved 30 °C under feltet.">Gennemgang Ω</th>
                  <th title="Isolationsmodstand ved 500 V">Isolation MΩ</th>
                  <th title="Kortslutningsstrøm i yderste punkt – eller tast Zs. Krævet = Ia for værnet.">Ik A</th>
                  <th title="Fejlsløjfeimpedans – bruges, hvis Ik ikke er tastet">Zs Ω</th>
                  <th title="Spændingsfald. Er det ikke målt, bruges det beregnede.">ΔU %</th>
                  <th>Målt i punkt</th>
                  <th>Polaritet</th>
                  <th>Funktion</th>
                </tr>
              </thead>
              <tbody>
                {ctx.groups.map((row) => {
                  const g = row.group;
                  const m = v.groups[g.id] ?? {};
                  const e = res.groups.get(g.id)!;
                  const set = (patch: Partial<GroupMeasure>) => setGroupMeasure(scopeId, g.id, patch);
                  return (
                    <tr key={g.id} data-testid={`verify-group-${g.number}`}>
                      <td>
                        <span className="swatch inline" style={{ background: g.color }} /> {groupLabel(g)}
                      </td>
                      <td>
                        {row.protection}
                        {row.rcd && <div className="muted small">RCD</div>}
                      </td>
                      <td className="num">{n(row.crossSection)}</td>
                      <td className={'vm' + markClass(e.rpe)} title={e.rpe?.text}>
                        <NumberInput value={m.rpeOhm} onChange={(x) => set({ rpeOhm: x })} allowEmpty width={70} decimals={3} />
                        {row.rpeExpected !== null && <div className="muted small">ca. {n(row.rpeExpected)}</div>}
                      </td>
                      <td className={'vm' + markClass(e.ins)} title={e.ins?.text}>
                        <NumberInput value={m.insMOhm} onChange={(x) => set({ insMOhm: x })} allowEmpty width={70} />
                      </td>
                      <td className={'vm' + markClass(e.ik)} title={e.ik?.text}>
                        <NumberInput value={m.ikA} onChange={(x) => set({ ikA: x })} allowEmpty width={70} decimals={0} placeholder={!m.ikA && e.ikA ? String(e.ikA) : ''} />
                        {row.ikReq !== null && <div className="muted small">krævet {n(row.ikReq, 0)}</div>}
                      </td>
                      <td>
                        <NumberInput value={m.zsOhm} onChange={(x) => set({ zsOhm: x })} allowEmpty width={64} decimals={3} />
                      </td>
                      <td className={'vm' + markClass(e.vd)} title={e.vd?.text}>
                        <NumberInput value={m.vdropPct} onChange={(x) => set({ vdropPct: x })} allowEmpty width={56} decimals={1} placeholder={row.vdCalc !== null ? n(row.vdCalc, 1) : ''} />
                        {row.vdLimit > 0 && <div className="muted small">højst {n(row.vdLimit, 1)}</div>}
                      </td>
                      <td>
                        <TextInput value={m.point ?? ''} onChange={(x) => set({ point: x })} />
                      </td>
                      <td className={'vm' + markClass(e.polarity)}>
                        <OkFailToggle value={m.polarity} onChange={(x) => set({ polarity: x })} testid={`g${g.number}-pol`} />
                      </td>
                      <td className={'vm' + markClass(e.func)}>
                        <OkFailToggle value={m.func} onChange={(x) => set({ func: x })} testid={`g${g.number}-func`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <MarkList res={res} ctx={ctx} />
      </section>

      <section className="card" data-testid="verify-rcds">
        <h3>Fejlstrømsafbrydere (RCD)</h3>
        {ctx.rcds.length === 0 ? (
          <p className="muted small">Ingen fejlstrømsafbrydere i dette skema.</p>
        ) : (
          <div className="table-scroll">
            <table className="grid-table verify-table">
              <thead>
                <tr>
                  <th>RCD</th>
                  <th>Grupper</th>
                  <th title="Udløsetid ved 1 × IΔn, sinus, start ved 0°">1× 0° ms</th>
                  <th title="Udløsetid ved 1 × IΔn, sinus, start ved 180°">1× 180° ms</th>
                  <th title="Udløsetid ved 5 × IΔn">5× ms</th>
                  <th title="Ved ½ × IΔn må RCD'en ikke udløse">½× udløser ikke</th>
                  <th title="Pulserende jævnstrøm (type A, F og B), 0°">Puls 0° ms</th>
                  <th title="Pulserende jævnstrøm (type A, F og B), 180°">Puls 180° ms</th>
                  <th>Prøveknap</th>
                </tr>
              </thead>
              <tbody>
                {ctx.rcds.map((r) => {
                  const m = v.rcds[r.key] ?? {};
                  const e = res.rcds.get(r.key)!;
                  const set = (patch: Partial<RcdMeasure>) => setRcdMeasure(scopeId, r.key, patch);
                  const pulse = hasPulseTest(r);
                  return (
                    <tr key={r.key} data-testid={`verify-rcd-${r.key}`}>
                      <td>
                        {r.name}
                        <div className="muted small">
                          {r.ratingMa} mA type {r.type}
                        </div>
                      </td>
                      <td className="small">{r.groups.map((g) => g.number).join(', ') || '–'}</td>
                      <td className={'vm' + markClass(e.t1)} title={e.t1?.text}>
                        <NumberInput value={m.t1} onChange={(x) => set({ t1: x })} allowEmpty width={56} decimals={0} />
                      </td>
                      <td className={'vm' + markClass(e.t1r)} title={e.t1r?.text}>
                        <NumberInput value={m.t1r} onChange={(x) => set({ t1r: x })} allowEmpty width={56} decimals={0} />
                      </td>
                      <td className={'vm' + markClass(e.t5)} title={e.t5?.text}>
                        <NumberInput value={m.t5} onChange={(x) => set({ t5: x })} allowEmpty width={56} decimals={0} />
                      </td>
                      <td className={'vm' + markClass(e.half)}>
                        <OkFailToggle value={m.half} onChange={(x) => set({ half: x })} testid={`rcd-${r.key}-half`} />
                      </td>
                      <td className={'vm' + markClass(e.p1)} title={e.p1?.text}>
                        {pulse ? <NumberInput value={m.p1} onChange={(x) => set({ p1: x })} allowEmpty width={56} decimals={0} /> : <span className="muted">–</span>}
                      </td>
                      <td className={'vm' + markClass(e.p1r)} title={e.p1r?.text}>
                        {pulse ? <NumberInput value={m.p1r} onChange={(x) => set({ p1r: x })} allowEmpty width={56} decimals={0} /> : <span className="muted">–</span>}
                      </td>
                      <td className={'vm' + markClass(e.button)}>
                        <OkFailToggle value={m.button} onChange={(x) => set({ button: x })} testid={`rcd-${r.key}-button`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {ctx.rcds.length > 0 && (
          <p className="muted small">
            Højst {limits.limit1} ms ved 1 × IΔn og {limits.limit5} ms ved 5 × IΔn; ved ½ × IΔn må RCD'en ikke udløse.
          </p>
        )}
      </section>

      <section className="card">
        <h3>Bemærkninger</h3>
        <TextInput value={v.notes ?? ''} onChange={(x) => up({ notes: x })} multiline placeholder="Fx afvigelser, og hvad der er rettet" />
        <div className="btn-row verify-actions">
          <button
            onClick={async () => {
              if (await confirmDialog('Ryd svar og målinger', 'Alle svar og målinger i dette måleskema fjernes. Oplysningerne øverst bevares.', 'Ryd')) clearVerification(scopeId);
            }}
          >
            Ryd svar og målinger
          </button>
          <button
            className="danger"
            onClick={async () => {
              if (await confirmDialog('Slet måleskemaet', 'Måleskemaet med alle svar og målinger slettes fra projektet.', 'Slet')) deleteVerification(scopeId);
            }}
            data-testid="verify-delete"
          >
            Slet måleskema
          </button>
          <button className="link" onClick={() => useEditor.getState().set({ section: 'tabeller' })}>
            Grænseværdier →
          </button>
        </div>
      </section>
    </>
  );
}

/** Målingens navn i listen over fejl og advarsler. */
const MEASURE_NAME: Record<string, string> = {
  rpe: 'gennemgang',
  ins: 'isolation',
  ik: 'kortslutningsstrøm',
  vd: 'spændingsfald',
  polarity: 'polaritet',
  func: 'funktion',
  t1: '1 × IΔn',
  t1r: '1 × IΔn 180°',
  t5: '5 × IΔn',
  half: '½ × IΔn',
  p1: 'pulserende',
  p1r: 'pulserende 180°',
  button: 'prøveknap',
  ra: 'jordelektrode (RA)',
  bonding: 'hovedudligning',
  phaseSeq: 'fasefølge',
};
const markWho = (who: string, key: string) => (MEASURE_NAME[key] ? `${who}, ${MEASURE_NAME[key]}` : who);

/** Fejl og advarsler i målingerne som liste (teksten forklarer hvorfor). */
function MarkList({ res, ctx }: { res: VerifyResult; ctx: VerifyContext }) {
  const items: { key: string; who: string; m: Mark }[] = [];
  for (const row of ctx.groups) {
    const e = res.groups.get(row.group.id)!;
    for (const [k, m] of Object.entries(e)) if (m && typeof m === 'object' && 'level' in m && m.level !== 'ok') items.push({ key: row.group.id + k, who: markWho(`Gr. ${row.group.number}`, k), m });
  }
  for (const r of ctx.rcds) {
    const e = res.rcds.get(r.key)!;
    for (const [k, m] of Object.entries(e)) if (m && typeof m === 'object' && 'level' in m && m.level !== 'ok') items.push({ key: r.key + k, who: markWho(r.name, k), m });
  }
  for (const [k, m] of Object.entries(res.supply)) if (m && typeof m === 'object' && 'level' in m && m.level !== 'ok') items.push({ key: 'supply' + k, who: markWho(k === 'ins' ? 'Hele installationen' : 'Forsyning', k), m });
  if (!items.length) return null;
  return (
    <ul className="issue-list verify-marks" data-testid="verify-marks">
      {items.map((i) => (
        <li key={i.key} className={i.m.level}>
          <span>
            <b>{i.who}:</b> {i.m.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AnswerButtons({ value, onChange, testid }: { value: VerifyAnswer | undefined; onChange: (v: VerifyAnswer | null) => void; testid: string }) {
  return (
    <span className="seg answer-seg">
      {(['ja', 'nej', 'ia'] as const).map((a) => (
        <button key={a} className={(value === a ? 'on ' : '') + 'ans-' + a} onClick={() => onChange(value === a ? null : a)} data-testid={`ans-${testid}-${a}`}>
          {ANSWER_LABEL[a]}
        </button>
      ))}
    </span>
  );
}

function OkFailToggle({ value, onChange, testid }: { value: OkFail | undefined; onChange: (v: OkFail | undefined) => void; testid: string }) {
  return (
    <span className="seg okfail-seg">
      <button className={value === 'ok' ? 'on' : ''} onClick={() => onChange(value === 'ok' ? undefined : 'ok')} data-testid={`${testid}-ok`} title="OK">
        OK
      </button>
      <button className={value === 'fejl' ? 'on fail' : ''} onClick={() => onChange(value === 'fejl' ? undefined : 'fejl')} data-testid={`${testid}-fejl`} title="Fejl">
        Fejl
      </button>
    </span>
  );
}

function MeasureInput({ value, unit, mark, onChange, testid }: { value: number | undefined; unit: string; mark?: Mark; onChange: (v: number | undefined) => void; testid: string }) {
  return (
    <span className={'vm-field' + markClass(mark)} title={mark?.text} data-testid={testid}>
      <NumberInput value={value} onChange={onChange} unit={unit} allowEmpty width={110} />
      {mark && mark.level !== 'ok' && <span className="vm-text small">{mark.text}</span>}
    </span>
  );
}
