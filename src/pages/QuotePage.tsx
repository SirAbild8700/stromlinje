/**
 * Budget og tilbud (v0.28) under Indkøb: materialernes pris pr. etape (budget) og et tilbud med kunde, avance og
 * faste linjer, der kan udskrives som PDF.
 */
import { useMemo } from 'react';
import { useKits } from '../assembly/catalog';
import { useCurrentTables } from '../calc/tables';
import { stageScope } from '../calc/derived';
import { useCatalog } from '../catalog/store';
import type { Project, Quote } from '../model/types';
import { Field, NumberInput, Select, TextInput } from '../panels/fields';
import { kr } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { printDocument } from '../print/PrintDialog';
import { usePagePrint } from '../app/pagePrint';
import {
  addQuoteLine,
  createQuote,
  deleteQuote,
  moveQuoteLine,
  removeQuoteLine,
  resetQuoteTexts,
  toggleQuoteStage,
  updateCustomer,
  updateQuote,
  updateQuoteLine,
} from '../quote/actions';
import { budgetFor, calcQuote, validUntil, type Budget } from '../quote/budget';
import { BudgetPrint, QuotePrint } from '../quote/QuotePrint';
import { hasSender, useSender } from '../quote/sender';
import { useSmartProducts } from '../smart/catalog';
import { showStage } from '../stages/actions';
import { FAELLES } from '../stages/stages';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { confirmDialog } from '../ui/dialogs';
import { EmptyState, toDrawing } from '../ui/EmptyState';

const DETAIL_OPTIONS: { value: Quote['detail']; label: string }[] = [
  { value: 'kategorier', label: 'Sum pr. kategori' },
  { value: 'linjer', label: 'Hver linje med pris' },
  { value: 'total', label: 'Kun det samlede beløb' },
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function useBudget(project: Project): Budget {
  const book = usePrices((s) => s.book);
  const catalog = useCatalog((s) => s.catalog);
  const T = useCurrentTables();
  const smart = useSmartProducts((s) => s.overrides);
  const kits = useKits((s) => s.kits);
  return useMemo(() => budgetFor(project, book, T, catalog), [project, book, T, catalog, smart, kits]); // eslint-disable-line react-hooks/exhaustive-deps
}

const openMaterials = (scope: string) => useEditor.getState().set({ section: 'materialer', materialsScope: scope });

export function QuotePage() {
  const project = useProject((s) => s.project);
  const budget = useBudget(project);
  const inkl = (n: number) => kr(Math.round(n * (100 + budget.vatPct)) / 100);
  const lineCount = budget.parts.reduce((a, p) => a + p.priced.length, 0);
  const hasStages = !!project.stages?.length;

  const printBudget = () =>
    printDocument({ name: `${project.name} – budget`, paper: 'A4', landscape: false, render: () => <BudgetPrint project={project} budget={budget} /> });

  // Med et tilbud på siden udskriver Ctrl+P tilbuddet (det sættes i QuoteEditor), ellers budgettet
  usePagePrint(printBudget);

  return (
    <div className="page quote-page" data-testid="quote-page">
      <div className="page-head">
        <h2>Budget og tilbud</h2>
        <div className="btn-row">
          <button onClick={printBudget} data-testid="budget-print">
            Udskriv budget / PDF…
          </button>
        </div>
      </div>
      <p className="muted small">
        Budgettet er materialernes indkøbspris fra materialelisten (priser fra Varer eller tastet i hånden), pr. etape. Et tilbud lægger din avance på
        og har faste linjer, fx arbejdsløn og kørsel.
      </p>

      <section className="card" data-testid="budget">
        <h3>Budget</h3>
        {lineCount === 0 ? (
          <EmptyState action={toDrawing} testId="budget-empty">
            Budgettet lægger priserne på materialelisten sammen, og den er tom, til du har tegnet noget.
          </EmptyState>
        ) : (
          <>
        {!hasStages && (
          <p className="muted small">
            Del projektet op i etaper (Tegning → Egenskaber for projektet → Etaper), så kan du se, hvad hver omgang koster.
          </p>
        )}
        <table className="grid-table budget-table">
          <thead>
            <tr>
              <th>{hasStages ? 'Etape' : 'Omfang'}</th>
              <th className="num">Linjer</th>
              <th className="num">Uden pris</th>
              <th className="num">Ekskl. moms</th>
              <th className="num">Inkl. moms</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {budget.parts.map((p) => (
              <tr key={p.id || 'alt'} data-testid={`budget-${p.id || 'alt'}`}>
                <td>
                  {p.color && <span className="swatch inline" style={{ background: p.color }} />} {p.name}
                </td>
                <td className="num">{p.priced.length}</td>
                <td className={'num' + (p.missing ? ' warn-text' : '')}>{p.missing || ''}</td>
                <td className="num">{kr(p.net)}</td>
                <td className="num">{inkl(p.net)}</td>
                <td className="row-actions">
                  <button className="link small" onClick={() => openMaterials(p.id ? stageScope(p.id) : '')} title="Åbn materialelisten for denne del">
                    Materialeliste →
                  </button>
                  {p.id && (
                    <button className="link small" onClick={() => showStage(p.id)} title="Vis på tegningen (resten nedtones)">
                      ⌖ Vis
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          {budget.parts.length > 1 && (
            <tfoot>
              <tr data-testid="budget-total">
                <th>I alt</th>
                <th className="num">{lineCount}</th>
                <th className="num">{budget.missing || ''}</th>
                <th className="num">{kr(budget.net)}</th>
                <th className="num">{kr(budget.gross)}</th>
                <th />
              </tr>
            </tfoot>
          )}
        </table>
        {budget.missing > 0 && (
          <p className="small warn-text">
            {plural(budget.missing, 'linje', 'linjer')} uden pris er ikke med i beløbene. Tast priserne i materialelisten (eller importér under Varer).
          </p>
        )}
        {budget.old > 0 && <p className="muted small">{plural(budget.old, 'pris er', 'priser er')} ældre end prisbogens grænse – overvej at opdatere dem.</p>}
        {budget.wholeNet !== null && (
          <p className="muted small">
            Købes alt på én gang: {kr(budget.wholeNet)} kr. ekskl. moms (metre og antal rundes op i hver etape for sig).
          </p>
        )}
          </>
        )}
      </section>

      <section className="card" data-testid="quote">
        <h3>Tilbud</h3>
        {project.quote ? (
          <QuoteEditor project={project} quote={project.quote} budget={budget} />
        ) : (
          <>
            <p className="muted small">
              Lav et tilbud ud fra budgettet: vælg etaper, læg din avance på materialerne og tilføj faste linjer. Afsender, avance og tekster kommer fra
              Mine oplysninger (Fil → Mine data) og kan rettes i hvert tilbud.
            </p>
            <div className="btn-row">
              <button className="primary" onClick={createQuote} data-testid="quote-create">
                Lav tilbud
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function QuoteEditor({ project, quote, budget }: { project: Project; quote: Quote; budget: Budget }) {
  const sender = useSender((s) => s.sender);
  const calc = useMemo(() => calcQuote(budget, quote), [budget, quote]);
  const stageParts = budget.parts.filter((p) => p.id !== '');
  const allIds = stageParts.map((p) => p.id);
  const chosen = new Set(quote.stageIds ?? allIds);
  const zeroLines = quote.lines.filter((l) => l.text.trim() && !l.amount).length;

  const print = () =>
    printDocument({
      name: `Tilbud${quote.number ? ' ' + quote.number : ''} – ${project.name}`,
      paper: 'A4',
      landscape: false,
      render: () => <QuotePrint project={project} quote={quote} calc={calc} sender={sender} />,
    });

  usePagePrint(print);

  return (
    <div className="quote-editor">
      {!hasSender(sender) && (
        <div className="banner warn-banner">
          Dine oplysninger er ikke udfyldt, så tilbuddet har ingen afsender.{' '}
          <button className="link" onClick={() => useEditor.getState().set({ section: 'data' })}>
            Udfyld Mine oplysninger →
          </button>
        </div>
      )}
      <div className="quote-grid">
        <div className="quote-col">
          <h4>Om tilbuddet</h4>
          <Field label="Overskrift">
            <TextInput value={quote.title} onChange={(v) => updateQuote({ title: v })} />
          </Field>
          <div className="field-row">
            <Field label="Tilbudsnr.">
              <TextInput value={quote.number} onChange={(v) => updateQuote({ number: v })} />
            </Field>
            <Field label="Dato">
              <input type="date" value={quote.date} onChange={(e) => e.target.value && updateQuote({ date: e.target.value })} />
            </Field>
            <Field label="Gyldighed" hint={`Til ${validUntil(quote)}`}>
              <NumberInput value={quote.validDays} onChange={(v) => updateQuote({ validDays: Math.round(v ?? 30) })} unit="dage" min={1} max={365} />
            </Field>
          </div>
          <h4>Kunde</h4>
          <Field label="Navn">
            <TextInput value={quote.customer.name} onChange={(v) => updateCustomer({ name: v })} />
          </Field>
          <Field label="Adresse">
            <TextInput value={quote.customer.address} onChange={(v) => updateCustomer({ address: v })} multiline />
          </Field>
          <div className="field-row">
            <Field label="Telefon">
              <TextInput value={quote.customer.phone ?? ''} onChange={(v) => updateCustomer({ phone: v })} />
            </Field>
            <Field label="Mail">
              <TextInput value={quote.customer.email ?? ''} onChange={(v) => updateCustomer({ email: v })} />
            </Field>
          </div>
        </div>

        <div className="quote-col">
          <h4>Indhold</h4>
          {stageParts.length > 0 && (
            <Field label="Etaper med i tilbuddet" helpKey="tilbud:Etaper">
              <div className="quote-stages">
                {stageParts.map((p) => (
                  <label key={p.id} className="check">
                    <input
                      type="checkbox"
                      checked={chosen.has(p.id)}
                      onChange={(e) => toggleQuoteStage(p.id, e.target.checked, allIds)}
                      data-testid={`quote-stage-${p.id}`}
                    />
                    <span className="swatch inline" style={{ background: p.color }} />
                    <span>{p.id === FAELLES ? `${p.name} (tavle m.m.)` : p.name}</span>
                    <span className="muted small"> · {kr(p.net)}</span>
                  </label>
                ))}
              </div>
            </Field>
          )}
          <div className="field-row">
            <Field label="Avance" helpKey="tilbud:Avance">
              <NumberInput value={quote.markupPct} onChange={(v) => updateQuote({ markupPct: v ?? 0 })} unit="%" min={0} max={500} />
            </Field>
            <Field label="Materialer vises som" helpKey="tilbud:Materialer vises som">
              <Select<Quote['detail']> value={quote.detail} options={DETAIL_OPTIONS} onChange={(v) => updateQuote({ detail: v })} />
            </Field>
          </div>
          <h4>Faste linjer</h4>
          <p className="muted small">Fx arbejdsløn, kørsel eller bortskaffelse. Beløb ekskl. moms; et minus giver rabat.</p>
          <div className="quote-lines" data-testid="quote-lines">
            {quote.lines.map((l, i) => (
              <div key={l.id} className="quote-line">
                <TextInput value={l.text} onChange={(v) => updateQuoteLine(l.id, { text: v })} placeholder="Tekst" />
                <NumberInput value={l.amount} onChange={(v) => updateQuoteLine(l.id, { amount: v ?? 0 })} unit="kr." decimals={2} width={130} />
                <button className="small" onClick={() => moveQuoteLine(l.id, -1)} disabled={i === 0} title="Flyt op">
                  ▲
                </button>
                <button className="small" onClick={() => moveQuoteLine(l.id, 1)} disabled={i === quote.lines.length - 1} title="Flyt ned">
                  ▼
                </button>
                <button className="small danger" onClick={() => removeQuoteLine(l.id)} title="Fjern linjen">
                  ✕
                </button>
              </div>
            ))}
            <div className="btn-row">
              <button className="small" onClick={() => addQuoteLine()} data-testid="quote-line-add">
                + Linje
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="quote-texts">
        <Field label="Indledning">
          <TextInput value={quote.intro ?? ''} onChange={(v) => updateQuote({ intro: v })} multiline />
        </Field>
        <Field label="Betingelser">
          <TextInput value={quote.terms ?? ''} onChange={(v) => updateQuote({ terms: v })} multiline />
        </Field>
      </div>
      <div className="btn-row">
        <button className="small" onClick={resetQuoteTexts} title="Indledning og betingelser fra Mine oplysninger">
          Hent tekster fra Mine oplysninger
        </button>
      </div>

      <table className="quote-sum" data-testid="quote-sum">
        <tbody>
          <tr>
            <td>Materialer til indkøbspris</td>
            <td className="num">{kr(calc.cost)}</td>
          </tr>
          <tr>
            <td>Avance ({quote.markupPct.toLocaleString('da-DK')} %)</td>
            <td className="num">{kr(calc.markup)}</td>
          </tr>
          <tr>
            <td>Materialer i alt</td>
            <td className="num">{kr(calc.materials)}</td>
          </tr>
          <tr>
            <td>Faste linjer</td>
            <td className="num">{kr(calc.fixed)}</td>
          </tr>
          <tr className="sum-net">
            <td>I alt ekskl. moms</td>
            <td className="num" data-testid="quote-net">
              {kr(calc.net)}
            </td>
          </tr>
          <tr>
            <td>Moms {calc.vatPct.toLocaleString('da-DK')} %</td>
            <td className="num">{kr(calc.vat)}</td>
          </tr>
          <tr className="sum-gross">
            <td>I alt inkl. moms</td>
            <td className="num" data-testid="quote-gross">
              {kr(calc.gross)}
            </td>
          </tr>
        </tbody>
      </table>
      {calc.missing > 0 && (
        <p className="small warn-text">{plural(calc.missing, 'materialelinje', 'materialelinjer')} uden pris er ikke med i tilbuddet.</p>
      )}
      {zeroLines > 0 && <p className="small warn-text">{plural(zeroLines, 'fast linje står', 'faste linjer står')} til 0 kr.</p>}
      {!calc.sections.length && <p className="muted small">Ingen materialer med i tilbuddet (vælg mindst én etape).</p>}

      <div className="btn-row">
        <button className="primary" onClick={print} data-testid="quote-print">
          Udskriv tilbud / PDF…
        </button>
        <button
          className="danger"
          onClick={async () => {
            if (await confirmDialog('Slet tilbud', 'Slet tilbuddet? Budgettet og materialelisten røres ikke.', 'Slet')) deleteQuote();
          }}
        >
          Slet tilbud
        </button>
      </div>
    </div>
  );
}
