/**
 * Kabelvalg (v0.30) under Tavle: prøv andre tværsnit på en gruppes kabelstykker og se spændingsfaldet, tabet i kablerne
 * og om det betaler sig. Beregningen ligger i `calc/cableChoice.ts`; "Brug på tegningen" retter kablerne i ét fortryd-trin.
 */
import { useEffect, useMemo, useState } from 'react';
import { redo, showOnDrawing, undo } from '../app/commands';
import {
  CHOICE_SIZES,
  cablePrice,
  choiceDefaults,
  choiceModel,
  evaluateChoice,
  projectWithSizes,
  requiredSize,
  sizeChoices,
  suggestForLimit,
  suggestPayback,
  withSize,
  type CablePrice,
  type ChoiceOptions,
  type ChoiceResult,
  type PriceOf,
} from '../calc/cableChoice';
import { groupCalc } from '../calc/cache';
import { calcGroup, type CheckLevel, type GroupCalc } from '../calc/dimension';
import { CC, useCurrentTables, useTables } from '../calc/tables';
import { saveLineData } from '../catalog/actions';
import type { Catalog } from '../catalog/catalog';
import { useCatalog } from '../catalog/store';
import type { MaterialLine } from '../calc/materials';
import { deviceName } from '../docs/guide';
import { cableSpecLabel } from '../model/catalog';
import type { CableSpec, Device, Group, GroupUsage, Project } from '../model/types';
import { Field, NumberInput, Select } from '../panels/fields';
import { protectionLabel } from '../panels/GroupsPanel';
import { visibleSuppliers, type PriceBook } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { useEditor, type CableChoiceState } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { StatusBadge, fmt } from './common';

const kr = (n: number | null | undefined, d = 0) => (n === null || n === undefined ? '–' : `${fmt(n, d)} kr.`);
const mm2 = (s: number) => `${s.toLocaleString('da-DK')} mm²`;

function setState(patch: Partial<CableChoiceState>) {
  const ed = useEditor.getState();
  ed.set({ cableChoice: { ...ed.cableChoice, ...patch } });
}

/** Åbn kabelvalget for en gruppe (fra gruppeskemaet). */
export function openCableChoice(groupId: string) {
  const ed = useEditor.getState();
  ed.set({ section: 'kabelvalg', cableChoice: { ...ed.cableChoice, groupId, sizes: groupId === ed.cableChoice.groupId ? ed.cableChoice.sizes : {} } });
}

function setUsage(groupId: string, usage: GroupUsage | undefined) {
  useProject.getState().mutate((d) => {
    const g = d.groups.find((x) => x.id === groupId);
    if (!g) return;
    if (usage && (usage.kind === 'kwh' || usage.value !== undefined)) g.usage = usage;
    else delete g.usage;
  });
}

/** Sæt tværsnittene på tegningen (ét fortryd-trin). Giver antal ændrede kabler. */
export function applyCableSizes(sizes: Record<string, number>): number {
  let n = 0;
  useProject.getState().mutate((d) => {
    for (const s of d.sheets)
      for (const c of s.cables) {
        const v = sizes[c.id];
        if (v !== undefined && v !== c.spec.crossSectionMm2) {
          c.spec.crossSectionMm2 = v;
          n++;
        }
      }
  });
  return n;
}

/** Gem en pris pr. meter: med EL-nr. i prisbogen, ellers på varen i kataloget (eller i projektet, hvis linjen er "kun i dette projekt"). */
export function saveCablePrice(project: Project, spec: CableSpec, pr: CablePrice, value: number | undefined, book: PriceBook) {
  if (pr.el) {
    usePrices.getState().setQuote(pr.el, pr.supplier ?? (visibleSuppliers(book)[0] ?? book.suppliers[0]).id, value ?? null, pr.name);
    return;
  }
  const local = project.materials?.overrides?.[pr.key]?.local;
  const line: MaterialLine = { key: pr.key, category: 'Kabler', elNumber: '', name: pr.name, quantity: 0, unit: 'm', basis: '', hidden: false, edited: false, local };
  const id = saveLineData(line, { price: value ?? null });
  // En ny vare for et tværsnit, der ikke er på tegningen, får kabeltypen med (så den kan vælges som kabel senere).
  if (id)
    useCatalog.getState().update((c) => {
      const it = c.items.find((x) => x.id === id);
      if (it && it.kind === 'kabel' && !it.cable) it.cable = { ...spec };
    });
}

/** Prisopslag pr. kabeltype, husket for den samme tegning, prisbog og katalog. */
function makePriceOf(project: Project, book: PriceBook, C: Catalog): PriceOf {
  const memo = new Map<string, CablePrice>();
  return (spec) => {
    const k = `${cableSpecLabel(spec)}|${spec.conductor}`;
    let v = memo.get(k);
    if (!v) memo.set(k, (v = cablePrice(project, spec, book, C)));
    return v;
  };
}

function checkLevel(c: GroupCalc | undefined, id: string): CheckLevel {
  const l = c?.checks.filter((x) => x.id === id).map((x) => x.level) ?? [];
  return l.includes('fejl') ? 'fejl' : l.includes('advarsel') ? 'advarsel' : l.includes('ok') ? 'ok' : 'info';
}

export function CableChoicePage() {
  const project = useProject((s) => s.project);
  const T = useCurrentTables();
  useTables((s) => s.values);
  const book = usePrices((s) => s.book);
  const C = useCatalog((s) => s.catalog);
  const st = useEditor((s) => s.cableChoice);
  const [message, setMessage] = useState<string | null>(null);
  const [applied, setApplied] = useState(false);

  const withCables = (g: Group) => project.sheets.some((s) => s.cables.some((c) => c.groupId === g.id));
  const g = project.groups.find((x) => x.id === st.groupId) ?? project.groups.find(withCables) ?? project.groups[0];
  const base = g ? groupCalc(project, g.id, T) : undefined;
  const model = useMemo(() => (g && base ? choiceModel(project, g, base, T) : null), [project, g, base, T]);
  const priceOf = useMemo(() => makePriceOf(project, book, C), [project, book, C]);
  const opt: ChoiceOptions = { mode: st.mode, extraKr: st.extraKr, ...choiceDefaults(T) };

  // Kun tværsnit for gruppens kabler, der afviger fra tegningen
  const sizes = useMemo(() => {
    const out: Record<string, number> = {};
    for (const p of model?.pieces ?? []) {
      const v = st.sizes[p.cableId];
      if (v !== undefined && v !== p.spec.crossSectionMm2) out[p.cableId] = v;
    }
    return out;
  }, [model, st.sizes]);
  const result = model ? evaluateChoice(model, sizes, priceOf, opt, T) : null;
  const after = useMemo(() => (g && base && Object.keys(sizes).length ? calcGroup(projectWithSizes(project, sizes), g, T) : base), [project, g, base, sizes, T]);

  // Fortryd/gentag virker også her (tegnesidens genveje gør ikke).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!g || !base || !model || !result) {
    return (
      <div className="page cable-choice-page" data-testid="cablechoice-page">
        <div className="page-head">
          <h2>Kabelvalg</h2>
        </div>
        <p className="muted">Projektet har ingen grupper endnu. Opret dem under Tavle → Gruppeskema, og giv kablerne en gruppe på tegningen.</p>
      </div>
    );
  }

  const setSizes = (next: Record<string, number>) => {
    setState({ groupId: g.id, sizes: next });
    setApplied(false);
  };
  const say = (text: string) => setMessage(text);

  const onLimit = () => {
    const s = suggestForLimit(model, priceOf, opt, T);
    if (s.already) {
      setSizes({});
      say(`Gruppen klarer allerede kravene (spændingsfald højst ${fmt(base.vdropLimitPct)} % og In ≤ Iz) med kablerne på tegningen.`);
      return;
    }
    setSizes(s.sizes);
    const how =
      s.basis === 'pris'
        ? `efter kabelpriserne${s.unpriced.length ? `; uden pris og derfor ikke prøvet: ${s.unpriced.join(', ')}` : ''}`
        : `efter mindst kobber, fordi der mangler pris på ${s.unpriced.join(', ') || 'kablerne'}`;
    const iz = s.forIz.length
      ? ` ${s.forIz.length} ${s.forIz.length === 1 ? 'stykke' : 'stykker'} skal være større, for at sikringen beskytter kablet (In ≤ Iz).`
      : '';
    say(
      s.ok
        ? `Forslag: det billigste, der klarer kravene (${how}).${iz}`
        : `Spændingsfaldet kan ikke klares med op til tre størrelser større kabel på vejen. Forslaget er det største – overvej en kortere vej, en anden gruppe eller færre symboler.${iz}`,
    );
  };

  const onPayback = () => {
    const lim = suggestForLimit(model, priceOf, opt, T);
    const start = lim.already ? {} : lim.sizes;
    const s = suggestPayback(model, start, priceOf, opt);
    setSizes(s.sizes);
    const parts: string[] = [];
    if (!lim.already) parts.push(lim.ok ? 'Kravene er klaret først.' : 'Spændingsfaldet kan ikke klares helt – det største er valgt først.');
    if (s.noHours) parts.push('Driftstiden kan ikke regnes, så tabet kan ikke vurderes.');
    else if (s.paying) parts.push(`${s.paying} ${s.paying === 1 ? 'stykke' : 'stykker'} betaler sig over ${fmt(opt.years, 0)} år med et større kabel.`);
    else parts.push(`Intet større kabel betaler sig over ${fmt(opt.years, 0)} år.`);
    if (s.missingPrices.length) parts.push(`Mangler pris på ${s.missingPrices.join(', ')} – de er ikke vurderet.`);
    say(parts.join(' '));
  };

  const onApply = () => {
    const n = applyCableSizes(sizes);
    setState({ sizes: {} });
    setApplied(n > 0);
    say(`${n} ${n === 1 ? 'kabel' : 'kabler'} ændret på tegningen. Materialeliste, gruppeskema og regeltjek følger med. Fortryd med Ctrl+Z.`);
  };

  const showGroup = () =>
    showOnDrawing(
      model.pieces.map((p) => ({ sheetId: p.sheetId, kind: 'cable' as const, id: p.cableId })),
      { groupIds: [g.id] },
    );

  const vdLevelBefore = checkLevel(base, 'du');
  const vdLevelAfter = checkLevel(after, 'du');
  const changedPieces = result.changed;

  return (
    <div className="page cable-choice-page" data-testid="cablechoice-page">
      <div className="page-head">
        <h2>Kabelvalg</h2>
        <div className="btn-row">
          <button onClick={showGroup} disabled={!model.pieces.length}>
            Vis gruppen på tegningen
          </button>
        </div>
      </div>
      <p className="muted small">
        Prøv et andet tværsnit på hele gruppen eller på enkelte kabelstykker og se, hvad det giver: spændingsfaldet, tabet i kablerne (spildt strøm, der
        bliver til varme) og om det større kabel tjener sig hjem. Intet ændres på tegningen, før du trykker "Brug på tegningen".
      </p>

      <div className="cards cc-cards">
        <section className="card" data-testid="cc-setup">
          <h3>Gruppe og forudsætninger</h3>
          <div className="cc-row">
            <Field label="Gruppe">
              <Select
                value={g.id}
                options={project.groups.map((x) => ({ value: x.id, label: `${x.number}${x.name ? ' – ' + x.name : ''}` }))}
                onChange={(id) => {
                  setState({ groupId: id, sizes: {} });
                  setMessage(null);
                  setApplied(false);
                }}
              />
            </Field>
            <UsageField g={g} model={model} />
            <Field label="Kablerne er" helpKey="Kablerne er">
              <Select
                value={st.mode}
                options={[
                  { value: 'nyt', label: 'Ikke trukket endnu' },
                  { value: 'udskiftning', label: 'Trukket – skal skiftes' },
                ]}
                onChange={(v) => setState({ mode: v })}
              />
            </Field>
          </div>
          <div className="cc-row">
            <Field label="Elpris pr. kWh" hint="Inkl. afgifter og moms. Gælder alle projekter.">
              <NumberInput value={opt.pricePerKwh} unit="kr." min={0} decimals={2} onChange={(v) => useTables.getState().setValue('kabelvalg', CC.price, 0, v ?? 0)} />
            </Field>
            <Field label="Regnes over" hint="Gælder alle projekter.">
              <NumberInput value={opt.years} unit="år" min={1} max={100} decimals={0} onChange={(v) => useTables.getState().setValue('kabelvalg', CC.years, 0, v ?? 1)} />
            </Field>
            {st.mode === 'udskiftning' ? (
              <Field label="Andre udgifter" hint="Fx fuger, maling, leje af værktøj (inkl. moms).">
                <NumberInput value={st.extraKr} unit="kr." min={0} decimals={0} onChange={(v) => setState({ extraKr: v ?? 0 })} />
              </Field>
            ) : (
              <span />
            )}
          </div>
          <p className="muted small">
            {g.number} {g.name} · {protectionLabel(g)} · {g.phase} · {base.kind} ·{' '}
            {base.ib === null ? 'belastning ukendt' : `Ib ${fmt(base.ib)} A typisk`}
            {model.pieces.length ? ` · ${model.pieces.length} kabelstykker` : ''}
          </p>
        </section>

        <SummaryCard result={result} base={base} after={after} vdBefore={vdLevelBefore} vdAfter={vdLevelAfter} years={opt.years} hours={model.hours} />
      </div>

      <div className="btn-row cc-actions">
        <button
          onClick={onLimit}
          disabled={!model.pieces.length}
          title="Det billigste, der klarer spændingsfaldet, og at sikringen beskytter kablet (In ≤ Iz)"
          data-testid="cc-limit"
        >
          Klar kravene billigst
        </button>
        <button onClick={onPayback} disabled={!model.pieces.length} data-testid="cc-payback">
          Det, der betaler sig
        </button>
        <button onClick={() => setSizes(Object.fromEntries(model.pieces.map((p) => [p.cableId, nextUp(p.spec.crossSectionMm2)])))} disabled={!model.pieces.length} data-testid="cc-all-up">
          Hele gruppen ét trin op
        </button>
        <button
          onClick={() => {
            setSizes({});
            setMessage(null);
          }}
          disabled={!changedPieces}
          data-testid="cc-reset"
        >
          Nulstil
        </button>
        <span className="spacer" />
        {applied && (
          <button
            onClick={() => {
              undo();
              setApplied(false);
              setMessage('Ændringen på tegningen er fortrudt.');
            }}
            data-testid="cc-undo"
          >
            Fortryd
          </button>
        )}
        <button className="primary" onClick={onApply} disabled={!changedPieces} data-testid="cc-apply">
          Brug på tegningen{changedPieces ? ` (${changedPieces})` : ''}
        </button>
      </div>
      {message && (
        <div className="banner small" data-testid="cc-message">
          {message}
        </div>
      )}

      <PiecesCard project={project} groupId={g.id} result={result} st={st} setSizes={setSizes} opt={opt} />
      <PricesCard project={project} result={result} priceOf={priceOf} book={book} />

      {(model.notes.length > 0 || result.missingPrices.length > 0) && (
        <section className="card" data-testid="cc-notes">
          <h3>Bemærk</h3>
          <ul className="small cc-notes">
            {model.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
            {result.missingPrices.length > 0 && <li>Mangler pris pr. meter på {result.missingPrices.join(', ')} – tast den under "Kabelpriser" nedenfor.</li>}
          </ul>
        </section>
      )}
      <p className="muted small">
        Spændingsfaldet regnes som i gruppeskemaet: gruppens strøm (Ib, ellers sikringens mærkestrøm) hele vejen ud til det fjerneste symbol. Tabet regnes
        med den typiske strøm, der faktisk løber i hvert stykke. Driftstimer, elpris og periode er skøn, som du selv kan rette (Tabelværdier → Kabelvalg) –
        resultatet er en hjælp, ikke en garanti.
      </p>
    </div>
  );
}

const nextUp = (s: number) => CHOICE_SIZES.find((x) => x > s) ?? s;

function UsageField({ g, model }: { g: Group; model: NonNullable<ReturnType<typeof choiceModel>> }) {
  const kind = g.usage?.kind ?? 'timer';
  const tableKwh = model.groupW > 0 ? Math.round((model.groupW * model.tableHours) / 1000) : undefined;
  const hint =
    model.hours === null
      ? 'Kan ikke regnes uden gruppens effekt.'
      : model.hoursFrom === 'tabel'
        ? `Forslag for ${model.base.kind}: ${fmt(model.tableHours, 0)} timer pr. år.`
        : model.hoursFrom === 'kwh'
          ? `= ${fmt(model.hours, 0)} timer pr. år ved fuld typisk last.`
          : `Tabellens forslag: ${fmt(model.tableHours, 0)} timer.`;
  return (
    <Field label="Driftstid" hint={hint}>
      <span className="cc-usage">
        <select
          value={kind}
          onChange={(e) => setUsage(g.id, { kind: e.target.value as GroupUsage['kind'] })}
          onKeyDown={(e) => e.stopPropagation()}
          data-testid="cc-usage-kind"
        >
          <option value="timer">timer pr. år</option>
          <option value="kwh">kWh pr. år</option>
        </select>
        <NumberInput
          value={g.usage?.value}
          allowEmpty
          min={0}
          decimals={0}
          width={90}
          placeholder={kind === 'timer' ? String(model.tableHours) : tableKwh !== undefined ? String(tableKwh) : ''}
          onChange={(v) => setUsage(g.id, { kind, value: v })}
        />
      </span>
    </Field>
  );
}

function SummaryCard({
  result: r,
  base,
  after,
  vdBefore,
  vdAfter,
  years,
  hours,
}: {
  result: ChoiceResult;
  base: GroupCalc;
  after: GroupCalc | undefined;
  vdBefore: CheckLevel;
  vdAfter: CheckLevel;
  years: number;
  hours: number | null;
}) {
  const changed = r.changed > 0;
  const problems = (after?.checks ?? []).filter((c) => c.level === 'fejl' || c.level === 'advarsel');
  return (
    <section className="card" data-testid="cc-summary">
      <h3>Før og efter</h3>
      <table className="grid-table compact cc-summary">
        <thead>
          <tr>
            <th />
            <th className="num">Som tegnet</th>
            <th className="num">Med valget</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Spændingsfald (krav {fmt(r.vdLimit)} %)</td>
            <td className="num">
              {r.vdropBefore === null ? '–' : <StatusBadge level={vdBefore} text={`${fmt(r.vdropBefore)} %`} />}
            </td>
            <td className="num" data-testid="cc-vdrop-after">
              {r.vdropAfter === null ? '–' : <StatusBadge level={vdAfter} text={`${fmt(r.vdropAfter)} %`} />}
            </td>
          </tr>
          <tr>
            <td>Gruppeskemaets kontrol</td>
            <td className="num">
              <StatusBadge level={base.status} />
            </td>
            <td className="num" data-testid="cc-status-after">
              {after ? <StatusBadge level={after.status} /> : '–'}
            </td>
          </tr>
          <tr>
            <td>Tab i kablerne</td>
            <td className="num">{fmt(r.lossBeforeW)} W</td>
            <td className="num" data-testid="cc-loss-after">
              {fmt(r.lossAfterW)} W
            </td>
          </tr>
          <tr>
            <td>Spildt strøm pr. år</td>
            <td className="num">{r.kwhBefore === null ? '–' : `${fmt(r.kwhBefore, 0)} kWh`}</td>
            <td className="num">{r.kwhAfter === null ? '–' : `${fmt(r.kwhAfter, 0)} kWh`}</td>
          </tr>
          <tr>
            <td>Det koster pr. år</td>
            <td className="num">{kr(r.krBefore)}</td>
            <td className="num">{kr(r.krAfter)}</td>
          </tr>
          <tr>
            <td>Udgift til kablerne (inkl. moms)</td>
            <td className="num muted">–</td>
            <td className="num" data-testid="cc-cost">
              {!changed ? '–' : r.costKr === null ? <span className="cc-missing">mangler pris</span> : kr(r.costKr)}
            </td>
          </tr>
          <tr>
            <td>Tjent hjem efter</td>
            <td className="num muted">–</td>
            <td className="num" data-testid="cc-payback-years">
              {!changed ? '–' : paybackText(r.paybackYears, r.saveKrYear, years)}
            </td>
          </tr>
          <tr className="cc-net">
            <td>Over {fmt(years, 0)} år (sparet − udgift)</td>
            <td className="num muted">–</td>
            <td className={'num ' + (r.netKr !== null && changed ? (r.netKr >= 0 ? 'cc-plus' : 'cc-minus') : '')} data-testid="cc-net">
              {!changed || r.netKr === null ? '–' : (r.netKr >= 0 ? '+' : '') + kr(r.netKr)}
            </td>
          </tr>
        </tbody>
      </table>
      {changed && problems.length > 0 && (
        <ul className="small cc-problems">
          {problems.map((c, i) => (
            <li key={c.id + i}>
              <StatusBadge level={c.level} text={c.title} />
            </li>
          ))}
        </ul>
      )}
      {hours !== null && <p className="muted small">Regnet med {fmt(hours, 0)} timer pr. år ved gruppens typiske last.</p>}
    </section>
  );
}

function paybackText(years: number | null, savePerYear: number | null, period: number) {
  if (savePerYear === null) return '–';
  if (savePerYear <= 0) return <span className="cc-minus">sparer ikke</span>;
  if (years === null) return '–';
  if (years === 0) return 'med det samme';
  const t = `${fmt(years, years < 10 ? 1 : 0)} år`;
  return years > period ? <span className="cc-minus">{t}</span> : t;
}

function PiecesCard({
  project,
  groupId,
  result,
  st,
  setSizes,
  opt,
}: {
  project: Project;
  groupId: string;
  result: ChoiceResult;
  st: CableChoiceState;
  setSizes: (s: Record<string, number>) => void;
  opt: ChoiceOptions;
}) {
  const devices = useMemo(() => {
    const m = new Map<string, Device>();
    for (const s of project.sheets) for (const d of s.devices) m.set(d.id, d);
    return m;
  }, [project]);
  const sheetName = (id: string) => (project.sheets.length > 1 ? project.sheets.find((s) => s.id === id)?.name : undefined);
  const end = (id?: string) => {
    const d = id ? devices.get(id) : undefined;
    return d ? deviceName(d) : 'fri ende';
  };
  const order = [...result.pieces].sort((a, b) => Number(b.piece.onPath) - Number(a.piece.onPath) || b.piece.currentA - a.piece.currentA);
  if (!order.length)
    return (
      <section className="card">
        <h3>Kabelstykker</h3>
        <p className="muted small">Gruppen har ingen kabler på tegningen. Tegn kablerne og giv dem gruppen.</p>
      </section>
    );
  const setOne = (id: string, size: number, current: number) => {
    const next = { ...st.sizes };
    if (size === current) delete next[id];
    else next[id] = size;
    setSizes(next);
  };
  return (
    <section className="card" data-testid="cc-pieces">
      <h3>Kabelstykker</h3>
      <div className="table-scroll">
        <table className="grid-table compact cc-pieces">
          <thead>
            <tr>
              <th>Fra → til</th>
              <th>Kabel</th>
              <th className="num">Længde</th>
              <th className="num" title="Typisk strøm i stykket">
                Strøm
              </th>
              <th title="Ligger på vejen til det fjerneste symbol og tæller i spændingsfaldet">ΔU</th>
              <th>Prøv</th>
              <th className="num">Tab</th>
              <th className="num">Udgift</th>
              <th className="num">Sparet pr. år</th>
              <th className="num">Tjent hjem</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {order.map((x) => {
              const p = x.piece;
              const cur = p.spec.crossSectionMm2;
              const sizes = sizeChoices(cur);
              const izLow = p.minSize === null || x.size < p.minSize;
              const sn = sheetName(p.sheetId);
              return (
                <tr key={p.cableId} className={x.changed ? 'cc-changed' : ''} data-testid={`cc-piece-${p.cableId}`}>
                  <td>
                    {end(p.fromId)} → {end(p.toId)}
                    {sn && <span className="muted small"> · {sn}</span>}
                    {!p.connected && <span className="muted small"> · ikke forbundet</span>}
                  </td>
                  <td className="nowrap">{cableSpecLabel(p.spec)}</td>
                  <td className="num nowrap">{fmt(p.lengthM)} m</td>
                  <td className="num nowrap">{fmt(p.currentA)} A</td>
                  <td className="cc-dot">{p.onPath ? <span title="Tæller i spændingsfaldet">●</span> : ''}</td>
                  <td>
                    <select value={x.size} onChange={(e) => setOne(p.cableId, Number(e.target.value), cur)} onKeyDown={(e) => e.stopPropagation()} data-testid={`cc-size-${p.cableId}`}>
                      {sizes.map((s) => (
                        <option key={s} value={s}>
                          {mm2(s)}
                          {s === cur ? ' (nu)' : ''}
                          {p.minSize !== null && s < p.minSize ? ' – Iz for lille' : ''}
                        </option>
                      ))}
                    </select>
                    {izLow && (
                      <div className="cc-missing small" title="Sikringen beskytter ikke kablet: In skal være højst Iz (og I2 højst 1,45 × Iz).">
                        {p.minSize === null ? 'Iz ukendt' : `Iz for lille – mindst ${mm2(p.minSize)}`}
                      </div>
                    )}
                  </td>
                  <td className="num nowrap">
                    {x.changed ? (
                      <>
                        {fmt(x.lossBeforeW)} → <b>{fmt(x.lossAfterW)}</b> W
                      </>
                    ) : (
                      `${fmt(x.lossBeforeW)} W`
                    )}
                  </td>
                  <td className="num nowrap">{!x.changed ? '' : x.costKr === null ? <span className="cc-missing">mangler pris</span> : kr(x.costKr)}</td>
                  <td className="num nowrap">{x.changed && x.saveKrYear !== null ? kr(x.saveKrYear, x.saveKrYear !== 0 && Math.abs(x.saveKrYear) < 10 ? 2 : 0) : ''}</td>
                  <td className="num nowrap">{x.changed ? paybackText(x.paybackYears, x.saveKrYear, opt.years) : ''}</td>
                  <td>
                    <button
                      className="link small"
                      title="Vis kablet på tegningen"
                      onClick={() => showOnDrawing([{ sheetId: p.sheetId, kind: 'cable', id: p.cableId }], { groupIds: [groupId] })}
                    >
                      ⌖
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        ● = stykket ligger på vejen til det fjerneste symbol og tæller i spændingsfaldet. Strøm = den typiske strøm, der løber i stykket (lasten bagved).
        Udgift ved "{opt.mode === 'nyt' ? 'ikke trukket endnu' : 'trukket – skal skiftes'}":{' '}
        {opt.mode === 'nyt' ? 'kun merprisen for det større kabel' : 'hele prisen for det nye kabel (plus andre udgifter én gang)'}, inkl. {fmt(opt.vatPct, 0)} % moms.
      </p>
    </section>
  );
}

function PricesCard({ project, result, priceOf, book }: { project: Project; result: ChoiceResult; priceOf: PriceOf; book: PriceBook }) {
  // Kabeltyperne i gruppen, dem der prøves, og op til tre størrelser større (til forslagene).
  const specs = new Map<string, CableSpec>();
  const add = (spec: CableSpec) => specs.set(`${cableSpecLabel(spec)}|${spec.conductor}`, spec);
  // Fra det nuværende og op til tre størrelser over det valgte/krævede – det samme, som forslagene prøver.
  for (const x of result.pieces) {
    const cur = x.piece.spec.crossSectionMm2;
    const top = Math.max(x.size, requiredSize(x.piece));
    const upTo = CHOICE_SIZES.filter((v) => v > top).slice(0, 3);
    const max = upTo.length ? upTo[upTo.length - 1] : top;
    for (const s of sizeChoices(cur)) if (s >= Math.min(cur, x.size) && s <= max) add(withSize(x.piece.spec, s));
  }
  const kind = (x: CableSpec) => cableSpecLabel(withSize(x, 1));
  const list = [...specs.values()].sort((a, b) => kind(a).localeCompare(kind(b), 'da') || a.conductor.localeCompare(b.conductor) || a.crossSectionMm2 - b.crossSectionMm2);
  if (!list.length) return null;
  const supName = (id: string | null) => (id ? (book.suppliers.find((s) => s.id === id)?.short ?? id) : '');
  return (
    <section className="card" data-testid="cc-prices">
      <h3>Kabelpriser pr. meter</h3>
      <table className="grid-table compact cc-prices">
        <thead>
          <tr>
            <th>Kabel</th>
            <th>EL-nr.</th>
            <th className="num">Pris pr. m (ekskl. moms)</th>
            <th>Kilde</th>
          </tr>
        </thead>
        <tbody>
          {list.map((spec) => {
            const pr = priceOf(spec);
            const label = cableSpecLabel(spec);
            return (
              <tr key={label + spec.conductor} data-testid={`cc-price-${label.replace(/[^\w]+/g, '-')}`}>
                <td>
                  {pr.name}
                  {pr.name !== label && <span className="muted small"> ({label})</span>}
                </td>
                <td className="muted">{pr.el || '–'}</td>
                <td className="num price-cell">
                  <NumberInput
                    value={pr.perM ?? undefined}
                    unit="kr."
                    allowEmpty
                    min={0}
                    decimals={2}
                    width={110}
                    onChange={(v) => saveCablePrice(project, spec, pr, v, book)}
                  />
                </td>
                <td className="small">
                  {pr.source === 'grossist' && (
                    <span className={pr.old ? 'price-date old' : 'price-date'}>
                      {supName(pr.supplier)}
                      {pr.old ? ' – gammel pris' : ''}
                    </span>
                  )}
                  {pr.source === 'katalog' && <span className="muted">Mine varer</span>}
                  {pr.source === 'projekt' && <span className="muted">kun i projektet</span>}
                  {pr.source === null && (pr.unitMismatch ? <span className="cc-missing">pris pr. {pr.unitMismatch} – tast pr. meter</span> : <span className="cc-missing">mangler</span>)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Priserne er de samme som i materialelisten. En pris, du taster her, gemmes i prisbogen (kabler med EL-nr.) eller under Mine varer og bruges i alle
        projekter.
      </p>
    </section>
  );
}
