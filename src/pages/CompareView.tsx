/**
 * Varer → Sammenlign (v0.31): hvad projektets materialeliste koster hos hver af de viste forhandlere, hvad det koster at
 * købe det billigste hvert sted, og linje for linje, hvor forskellen er størst.
 */
import { useMemo, useState } from 'react';
import { materialsFor, stageScope } from '../calc/derived';
import { useCurrentTables } from '../calc/tables';
import { useCatalog } from '../catalog/store';
import { compareSuppliers, priceLines, priceTotals } from '../prices/pricing';
import { kr, supplierById, visibleSuppliers } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { useSmartProducts } from '../smart/catalog';
import { stageChoices } from '../stages/stages';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { SupplierDot } from './SuppliersCard';
import { EmptyState, toDrawing } from '../ui/EmptyState';

type Sort = 'spar' | 'navn' | 'beloeb';

export function CompareView() {
  const project = useProject((s) => s.project);
  const book = usePrices((s) => s.book);
  const catalog = useCatalog((s) => s.catalog);
  const T = useCurrentTables();
  const smart = useSmartProducts((s) => s.overrides);
  const [scope, setScope] = useState('');
  const [sort, setSort] = useState<Sort>('spar');
  const [onlyDiff, setOnlyDiff] = useState(false);
  const validScope = !scope || stageChoices(project).some((s) => stageScope(s.id) === scope) ? scope : '';
  const lines = useMemo(() => materialsFor(project, validScope || null, T, catalog), [project, validScope, T, catalog, smart]);
  const cmp = useMemo(() => compareSuppliers(lines, book), [lines, book]);
  const now = useMemo(() => priceTotals(priceLines(lines, book), book), [lines, book]);
  const shown = visibleSuppliers(book);
  const vat = (n: number) => Math.round(n * (100 + book.settings.vatPct)) / 100;
  const total = cmp.lines.length;
  // Billigst blandt dem, der har pris på alle linjer (ellers den med færrest manglende)
  const best = [...cmp.columns].sort((a, b) => a.missing - b.missing || a.net - b.net)[0];
  const bestComplete = best && best.missing === 0 ? best : undefined;

  const rows = useMemo(() => {
    let r = cmp.lines.filter((l) => !onlyDiff || Object.keys(l.quotes).length > 1);
    const amount = (l: (typeof r)[number]) => (l.cheapest ? l.quotes[l.cheapest]!.price * l.line.quantity : 0);
    r = [...r].sort((a, b) =>
      sort === 'navn' ? a.line.name.localeCompare(b.line.name, 'da') : sort === 'beloeb' ? amount(b) - amount(a) : b.saving - a.saving || a.line.name.localeCompare(b.line.name, 'da'),
    );
    return r;
  }, [cmp, sort, onlyDiff]);

  return (
    <div className="compare-page" data-testid="compare-page">
      <div className="row-gap items-intro">
        <p className="muted small grow">
          Hvad projektets materialeliste koster hos hver forhandler (priser ekskl. moms fra prisbogen og dine varer). "Alt købt her" tæller kun linjer, som
          forhandleren har en pris på – se kolonnen "Mangler pris". "Billigste fra hver" køber hver linje dér, hvor den er billigst. Skjulte forhandlere er
          ikke med.
        </p>
        <select value={validScope} onChange={(e) => setScope(e.target.value)} aria-label="Omfang" data-testid="compare-scope">
          <option value="">Hele projektet</option>
          {(project.stages?.length ?? 0) > 0 &&
            stageChoices(project).map((s) => (
              <option key={s.id} value={stageScope(s.id)}>
                Etape: {s.name}
              </option>
            ))}
        </select>
      </div>
      <section className="card">
        <h3>Forhandlere for projektet</h3>
        {total === 0 ? (
          <EmptyState action={toDrawing} testId="compare-empty">
            Her ser du, hvad projektets materialer koster hos hver forhandler, når der er noget på materialelisten.
          </EmptyState>
        ) : (
          <table className="grid-table compare-table" data-testid="compare-table">
            <thead>
              <tr>
                <th />
                <th className="num">Ekskl. moms</th>
                <th className="num">Inkl. moms</th>
                <th className="num">Linjer med pris</th>
                <th className="num">Mangler pris</th>
                <th className="num" title="Linjer, hvor forhandleren er den billigste (eller lige så billig)">Billigst på</th>
              </tr>
            </thead>
            <tbody>
              {cmp.columns.map((c) => {
                const s = supplierById(book, c.supplier);
                return (
                  <tr key={c.supplier} className={c === bestComplete ? 'best-row' : ''} data-testid={`compare-row-${c.supplier}`}>
                    <td>
                      <SupplierDot s={s} /> Alt købt hos <b>{s?.name}</b>
                      {c === bestComplete && <span className="badge">billigst samlet</span>}
                    </td>
                    <td className="num">{kr(c.net)} kr.</td>
                    <td className="num">{kr(vat(c.net))} kr.</td>
                    <td className="num">{c.lines}</td>
                    <td className={'num' + (c.missing ? ' warn-text' : '')}>{c.missing}</td>
                    <td className="num">{c.cheapestLines}</td>
                  </tr>
                );
              })}
              <tr className="sum-row" data-testid="compare-mix">
                <td>
                  <b>Billigste fra hver forhandler</b>
                  <div className="muted small">
                    {shown
                      .filter((s) => cmp.mix.bySupplier[s.id])
                      .map((s) => `${s.short} ${kr(cmp.mix.bySupplier[s.id].net)} kr. (${cmp.mix.bySupplier[s.id].lines})`)
                      .join(' · ') || 'ingen priser'}
                  </div>
                </td>
                <td className="num">
                  <b>{kr(cmp.mix.net)} kr.</b>
                </td>
                <td className="num">{kr(vat(cmp.mix.net))} kr.</td>
                <td className="num">{cmp.mix.lines}</td>
                <td className={'num' + (cmp.mix.missing ? ' warn-text' : '')}>{cmp.mix.missing}</td>
                <td />
              </tr>
              <tr data-testid="compare-now">
                <td>
                  Som materialelisten er nu
                  <div className="muted small">billigste, men med de forhandlere, du har låst på linjerne{cmp.manual.lines ? ', og priser uden forhandler' : ''}</div>
                </td>
                <td className="num">{kr(now.net)} kr.</td>
                <td className="num">{kr(now.gross)} kr.</td>
                <td className="num">{total - now.missing}</td>
                <td className={'num' + (now.missing ? ' warn-text' : '')}>{now.missing}</td>
                <td />
              </tr>
            </tbody>
          </table>
        )}
        {cmp.manual.lines > 0 && (
          <p className="muted small">
            {cmp.manual.lines} {cmp.manual.lines === 1 ? 'linje har' : 'linjer har'} en pris uden forhandler ({kr(cmp.manual.net)} kr.) – de er ikke med i
            sammenligningen.
          </p>
        )}
        {bestComplete && cmp.mix.missing === 0 && cmp.mix.net < bestComplete.net && (
          <p className="small" data-testid="compare-saving">
            Køber du det billigste hvert sted, sparer du {kr(bestComplete.net - cmp.mix.net)} kr. ekskl. moms i forhold til at købe alt hos{' '}
            {supplierById(book, bestComplete.supplier)?.name}.
          </p>
        )}
      </section>
      {total > 0 && (
        <section className="card">
          <div className="row-gap">
            <h3 className="grow">Linje for linje</h3>
            <label className="check">
              <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
              <span>Kun linjer med pris hos flere</span>
            </label>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sortering" data-testid="compare-sort">
              <option value="spar">Største forskel først</option>
              <option value="beloeb">Største beløb først</option>
              <option value="navn">Betegnelse</option>
            </select>
          </div>
          <table className="grid-table compare-lines" data-testid="compare-lines">
            <thead>
              <tr>
                <th>Betegnelse</th>
                <th className="num">Antal</th>
                {shown.map((s) => (
                  <th key={s.id} className="num">
                    <SupplierDot s={s} /> {s.short}
                  </th>
                ))}
                <th className="num" title="Forskel mellem dyreste og billigste × antal">Forskel</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.line.key}>
                  <td>
                    {l.line.catalogId ? (
                      <button className="link" onClick={() => useEditor.getState().set({ section: 'katalog', catalogItemId: l.line.catalogId! })} title="Åbn varen">
                        {l.line.name}
                      </button>
                    ) : (
                      l.line.name
                    )}
                  </td>
                  <td className="num nowrap">
                    {l.line.quantity.toLocaleString('da-DK')} {l.line.unit}
                  </td>
                  {shown.map((s) => {
                    const q = l.quotes[s.id];
                    return (
                      <td key={s.id} className={'num' + (q && s.id === l.cheapest && Object.keys(l.quotes).length > 1 ? ' cheapest-cell' : '')}>
                        {q ? kr(q.price) : <span className="muted">–</span>}
                      </td>
                    );
                  })}
                  <td className="num">{l.saving ? `${kr(l.saving)} kr.` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
