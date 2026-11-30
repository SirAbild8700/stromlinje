import { useMemo, useState } from 'react';
import { MATERIAL_CATEGORIES, buildMaterials, materialsCsv, type MaterialLine } from '../calc/materials';
import { newId } from '../model/ids';
import type { MaterialLineOverride, Project, SupplierKey } from '../model/types';
import { NumberInput, TextInput } from '../panels/fields';
import { platform } from '../platform/platform';
import { formatEl, kr, normEl, searchItems, supplierLink, type PriceBook, type PriceItem } from '../prices/pricebook';
import { priceLines, priceTotals, type PricedLine, type PriceTotals } from '../prices/pricing';
import { usePrices } from '../prices/store';
import { printDocument } from '../print/PrintDialog';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';

function setOverride(key: string, patch: Partial<MaterialLineOverride>) {
  useProject.getState().mutate((d) => {
    d.materials = d.materials ?? { overrides: {}, extra: [] };
    const cur = { ...(d.materials.overrides[key] ?? {}), ...patch };
    for (const k of Object.keys(cur) as (keyof MaterialLineOverride)[]) if (cur[k] === undefined || cur[k] === '') delete cur[k];
    if (Object.keys(cur).length === 0) delete d.materials.overrides[key];
    else d.materials.overrides[key] = cur;
  });
}

function updateExtra(id: string, patch: Partial<{ elNumber: string; name: string; quantity: number; unit: string; supplier: SupplierKey | undefined }>) {
  useProject.getState().mutate((d) => {
    const e = d.materials?.extra.find((x) => x.id === id);
    if (e) Object.assign(e, patch);
  });
}

/** Ret en linje – egne linjer direkte, automatiske linjer via rettelser. */
function patchLine(l: MaterialLine, patch: { elNumber?: string; name?: string; supplier?: SupplierKey | null }) {
  if (l.extraId) {
    const p: Parameters<typeof updateExtra>[1] = {};
    if (patch.elNumber !== undefined) p.elNumber = patch.elNumber;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.supplier !== undefined) p.supplier = patch.supplier ?? undefined;
    updateExtra(l.extraId, p);
  } else {
    const p: Partial<MaterialLineOverride> = {};
    if (patch.elNumber !== undefined) p.elNumber = patch.elNumber || undefined;
    if (patch.name !== undefined) p.name = patch.name || undefined;
    if (patch.supplier !== undefined) p.supplier = patch.supplier ?? undefined;
    setOverride(l.key, p);
  }
}

const dateDa = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('da-DK');

export function MaterialsPage() {
  const project = useProject((s) => s.project);
  const book = usePrices((s) => s.book);
  const [scope, setScope] = useState<string>('');
  const [showHidden, setShowHidden] = useState(false);
  const [bySupplier, setBySupplier] = useState(false);
  const [finding, setFinding] = useState<MaterialLine | null>(null);
  const lines = useMemo(() => buildMaterials(project, scope || null), [project, scope]);
  const priced = useMemo(() => priceLines(lines, book), [lines, book]);
  const pricedByKey = useMemo(() => new Map(priced.map((p) => [p.line.key, p])), [priced]);
  const totals = useMemo(() => priceTotals(priced, book), [priced, book]);
  const visible = lines.filter((l) => showHidden || !l.hidden);
  const hiddenCount = lines.filter((l) => l.hidden).length;
  const anyPrice = totals.net > 0;

  const addLine = () =>
    useProject.getState().mutate((d) => {
      d.materials = d.materials ?? { overrides: {}, extra: [] };
      d.materials.extra.push({ id: newId('mat'), elNumber: '', name: 'Ny vare', quantity: 1, unit: 'stk' });
    });

  const supName = (id: string | null | undefined) => book.suppliers.find((s) => s.id === id)?.name ?? '';
  const exportCsv = async () => {
    const prices = new Map(priced.map((p) => [p.line.key, { supplier: supName(p.price.supplier), unitPrice: p.unitPrice, amount: p.amount }]));
    const csv = materialsCsv(lines, anyPrice ? prices : undefined);
    await platform.saveText(csv, `${project.name} – materialeliste`, 'csv');
  };

  const print = () =>
    printDocument({
      name: `${project.name} – materialeliste`,
      paper: 'A4',
      landscape: false,
      render: () => (
        <MaterialsPrint project={project} priced={priced.filter((p) => !p.line.hidden)} totals={anyPrice ? totals : null} book={book} scopeName={scopeName(project, scope)} />
      ),
    });

  return (
    <div className="page">
      <div className="page-head">
        <h2>Materialeliste</h2>
        <div className="btn-row">
          <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Omfang">
            <option value="">Hele projektet</option>
            {project.sheets.map((s) => (
              <option key={s.id} value={s.id}>
                Kun {s.name}
              </option>
            ))}
          </select>
          <button onClick={addLine} disabled={!!scope}>
            + Tilføj linje
          </button>
          <button onClick={exportCsv}>Eksportér CSV…</button>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <p className="muted small">
        Listen laves automatisk ud fra tegningen og tavlen. Skriv EL-nummer og ret betegnelsen direkte i listen – rettelserne huskes i projektet. Priserne
        hentes fra den fælles prisbog (siden Priser): den billigste grossist vælges, medmindre du låser varen til en grossist.
        {scope ? ' Tavlemateriel og egne linjer vises kun for hele projektet.' : ''}
      </p>

      <TotalsCard totals={totals} book={book} bySupplier={bySupplier} setBySupplier={setBySupplier} />

      {bySupplier
        ? [...book.suppliers.map((s) => s.id as string), ''].map((sid) => {
            const rows = visible.filter((l) => (pricedByKey.get(l.key)?.price.supplier ?? '') === sid && !(sid && pricedByKey.get(l.key)?.amount === null));
            const rowsMissing = sid === '' ? visible.filter((l) => pricedByKey.get(l.key)?.amount === null) : [];
            const all = sid === '' ? rowsMissing : rows;
            if (all.length === 0) return null;
            const sub = all.reduce((s, l) => s + (pricedByKey.get(l.key)?.amount ?? 0), 0);
            return (
              <section className="card" key={sid || 'none'} data-testid={`supplier-${sid || 'none'}`}>
                <div className="section-head">
                  <h3>{sid ? supName(sid) : 'Uden pris'}</h3>
                  {sid && <b>{kr(sub)} kr. ekskl. moms</b>}
                </div>
                <MaterialTable lines={all} pricedByKey={pricedByKey} book={book} onFind={setFinding} />
              </section>
            );
          })
        : MATERIAL_CATEGORIES.map((cat) => {
            const rows = visible.filter((l) => l.category === cat);
            if (rows.length === 0) return null;
            return (
              <section className="card" key={cat}>
                <h3>{cat}</h3>
                <MaterialTable lines={rows} pricedByKey={pricedByKey} book={book} onFind={setFinding} />
              </section>
            );
          })}
      {visible.length === 0 && <p className="muted">Der er intet materiale endnu. Placér symboler, tegn kabler og opret grupper.</p>}
      {hiddenCount > 0 && (
        <label className="check">
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          <span>Vis {hiddenCount} skjulte linjer</span>
        </label>
      )}
      {finding && <FindItemDialog line={finding} book={book} onClose={() => setFinding(null)} />}
    </div>
  );
}

function TotalsCard({ totals: t, book, bySupplier, setBySupplier }: { totals: PriceTotals; book: PriceBook; bySupplier: boolean; setBySupplier: (v: boolean) => void }) {
  return (
    <section className="card totals-card" data-testid="totals">
      <div className="totals-grid">
        <div>
          <div className="muted small">I alt ekskl. moms</div>
          <div className="total-big">{kr(t.net)} kr.</div>
        </div>
        <div>
          <div className="muted small">Moms {book.settings.vatPct} %</div>
          <div className="total-mid">{kr(t.vat)} kr.</div>
        </div>
        <div>
          <div className="muted small">I alt inkl. moms</div>
          <div className="total-big">{kr(t.gross)} kr.</div>
        </div>
        <div className="totals-sup">
          {book.suppliers.map((s) => (
            <div key={s.id}>
              {s.name}: <b>{kr(t.bySupplier[s.id].net)} kr.</b> <span className="muted">({t.bySupplier[s.id].lines} linjer)</span>
            </div>
          ))}
        </div>
      </div>
      <div className="totals-notes">
        {t.missing > 0 && <span className="warn-text">{t.missing} linjer mangler pris</span>}
        {t.old > 0 && <span className="warn-text">{t.old} priser er ældre end {book.settings.maxAgeMonths} måneder</span>}
        {t.mismatch > 0 && <span className="warn-text">{t.mismatch} linjer har en anden enhed hos grossisten</span>}
        <label className="check">
          <input type="checkbox" checked={bySupplier} onChange={(e) => setBySupplier(e.target.checked)} data-testid="by-supplier" />
          <span>Vis ordren delt pr. grossist</span>
        </label>
      </div>
    </section>
  );
}

function MaterialTable({ lines, pricedByKey, book, onFind }: { lines: MaterialLine[]; pricedByKey: Map<string, PricedLine>; book: PriceBook; onFind: (l: MaterialLine) => void }) {
  return (
    <table className="grid-table materials-table">
      <thead>
        <tr>
          <th>EL-nr.</th>
          <th>Betegnelse</th>
          <th className="num">Antal</th>
          <th>Enhed</th>
          <th>Grossist</th>
          <th className="num">Stykpris</th>
          <th className="num">Beløb</th>
          <th>Grundlag</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <MaterialRow key={l.key} line={l} priced={pricedByKey.get(l.key)} book={book} onFind={onFind} />
        ))}
      </tbody>
    </table>
  );
}

function MaterialRow({ line: l, priced, book, onFind }: { line: MaterialLine; priced?: PricedLine; book: PriceBook; onFind: (l: MaterialLine) => void }) {
  const isExtra = !!l.extraId;
  const el = normEl(l.elNumber);
  const p = priced?.price;
  // Grossist, en pris skrives ind på: den låste, den valgte eller den første.
  const target = (l.supplier ?? p?.supplier ?? book.suppliers[0].id) as SupplierKey;
  const sup = book.suppliers.find((s) => s.id === target)!;
  const quotes = p?.item?.quotes ?? {};
  return (
    <tr className={l.hidden ? 'hidden-row' : ''}>
      <td>
        <TextInput
          value={l.elNumber}
          placeholder="EL-nr."
          onChange={(v) => (isExtra ? updateExtra(l.extraId!, { elNumber: v.trim() }) : setOverride(l.key, { elNumber: v.trim() || undefined }))}
        />
      </td>
      <td>
        <TextInput value={l.name} onChange={(v) => (isExtra ? updateExtra(l.extraId!, { name: v }) : setOverride(l.key, { name: v || undefined }))} />
      </td>
      <td className="num">
        {isExtra ? (
          <NumberInput value={l.quantity} min={0} onChange={(v) => updateExtra(l.extraId!, { quantity: v ?? 0 })} />
        ) : (
          l.quantity.toLocaleString('da-DK')
        )}
      </td>
      <td>{isExtra ? <TextInput value={l.unit} onChange={(v) => updateExtra(l.extraId!, { unit: v })} /> : l.unit}</td>
      <td className="nowrap">
        {el ? (
          <div className="price-edit">
            <select
              value={l.supplier ?? ''}
              onChange={(e) => patchLine(l, { supplier: (e.target.value || null) as SupplierKey | null })}
              title={l.supplier ? 'Låst til denne grossist' : 'Den billigste pris bruges'}
              data-testid="line-supplier"
            >
              <option value="">Billigste{p?.cheapest ? ` (${book.suppliers.find((s) => s.id === p.cheapest)?.short})` : ''}</option>
              {book.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  🔒 {s.name}
                  {quotes[s.id] ? ` – ${kr(quotes[s.id]!.price)}` : ''}
                </option>
              ))}
            </select>
            <button className="link-btn" title={`Åbn varen hos ${sup.name}`} onClick={() => platform.openExternal(supplierLink(sup, el))}>
              ↗
            </button>
          </div>
        ) : (
          <button className="small" onClick={() => onFind(l)} title="Find varen i prisbogen">
            Find vare…
          </button>
        )}
      </td>
      <td className="num price-cell">
        {el && (
          <>
            <NumberInput
              value={priced?.unitPrice ?? undefined}
              unit="kr."
              allowEmpty
              min={0}
              decimals={2}
              width={110}
              placeholder={p?.lockedMissing ? `ingen ${sup.short}` : ''}
              onChange={(v) => usePrices.getState().setQuote(el, target, v ?? null, l.name)}
            />
            {p?.quote && (
              <div className={'price-date' + (p.old ? ' old' : '')}>
                {p.supplier ? book.suppliers.find((s) => s.id === p.supplier)?.short : ''} {dateDa(p.quote.date)}
                {p.old ? ' – gammel' : ''}
              </div>
            )}
            {priced?.unitMismatch && <div className="price-date old">pr. {priced.unitMismatch}</div>}
          </>
        )}
      </td>
      <td className="num nowrap">{priced?.amount !== null && priced?.amount !== undefined ? kr(priced.amount) : '–'}</td>
      <td className="muted small" title={l.basis}>
        {l.basis}
      </td>
      <td className="nowrap">
        {el && (
          <button className="small" onClick={() => onFind(l)} title="Vælg en anden vare i prisbogen">
            Find…
          </button>
        )}{' '}
        {isExtra ? (
          <button
            className="danger small"
            onClick={() =>
              useProject.getState().mutate((d) => {
                if (d.materials) d.materials.extra = d.materials.extra.filter((x) => x.id !== l.extraId);
              })
            }
          >
            Slet
          </button>
        ) : (
          <button className="small" onClick={() => setOverride(l.key, { hidden: l.hidden ? undefined : true })} title="Skjul linjen fra listen og udskriften">
            {l.hidden ? 'Vis' : 'Skjul'}
          </button>
        )}
      </td>
    </tr>
  );
}

/** Søg en vare frem i prisbogen og giv linjen dens EL-nr. og betegnelse. */
function FindItemDialog({ line, book, onClose }: { line: MaterialLine; book: PriceBook; onClose: () => void }) {
  const [q, setQ] = useState(normEl(line.elNumber) ? '' : line.name.split(/[\s,]+/).slice(0, 2).join(' '));
  const results = useMemo(() => searchItems(book, q, 60), [book, q]);
  const pick = (it: PriceItem) => {
    patchLine(line, { elNumber: formatEl(it.el), name: it.name });
    onClose();
  };
  const total = Object.keys(book.items).length;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide" role="dialog" aria-label="Find vare" data-testid="find-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>Find vare til "{line.name}"</h3>
        <input autoFocus placeholder="Søg på EL-nr. eller betegnelse …" value={q} onChange={(e) => setQ(e.target.value)} data-testid="find-query" />
        {total === 0 ? (
          <p className="muted">
            Prisbogen er tom. Importér en prisfil under{' '}
            <button className="link-btn" onClick={() => (onClose(), useEditor.getState().set({ section: 'priser' }))}>
              Priser
            </button>
            , eller skriv EL-nummeret direkte i listen.
          </p>
        ) : (
          <div className="find-results">
            <table className="grid-table compact">
              <tbody>
                {results.map((it) => {
                  const best = Object.entries(it.quotes).sort((a, b) => a[1]!.price - b[1]!.price)[0];
                  return (
                    <tr key={it.el} className="clickable" onClick={() => pick(it)}>
                      <td className="nowrap">{formatEl(it.el)}</td>
                      <td>{it.name}</td>
                      <td className="num nowrap">{best ? `${kr(best[1]!.price)} kr. (${book.suppliers.find((s) => s.id === best[0])?.short})` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {results.length === 0 && <p className="muted small">Ingen varer passer til søgningen.</p>}
          </div>
        )}
        <div className="modal-buttons">
          <button onClick={onClose}>Luk</button>
        </div>
      </div>
    </div>
  );
}

function scopeName(p: Project, scope: string) {
  return scope ? p.sheets.find((s) => s.id === scope)?.name ?? '' : 'hele projektet';
}

function MaterialsPrint({
  project,
  priced,
  totals,
  book,
  scopeName,
}: {
  project: Project;
  priced: PricedLine[];
  totals: PriceTotals | null;
  book: PriceBook;
  scopeName: string;
}) {
  const short = (id: string | null) => book.suppliers.find((s) => s.id === id)?.short ?? '';
  return (
    <div>
      <h1 className="doc-title">Materialeliste – {project.name}</h1>
      <p className="doc-sub">
        Omfang: {scopeName} · {new Date().toLocaleDateString('da-DK')}
        {totals ? ' · priser ekskl. moms' : ''}
      </p>
      {MATERIAL_CATEGORIES.map((cat) => {
        const rows = priced.filter((p) => p.line.category === cat);
        if (rows.length === 0) return null;
        return (
          <div key={cat} className="doc-section">
            <h2>{cat}</h2>
            <table className="doc-table">
              <thead>
                <tr>
                  <th style={{ width: '14%' }}>EL-nr.</th>
                  <th>Betegnelse</th>
                  <th style={{ width: '10%', textAlign: 'right' }}>Antal</th>
                  <th style={{ width: '8%' }}>Enhed</th>
                  {totals && (
                    <>
                      <th style={{ width: '8%' }}>Grossist</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Stykpris</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Beløb</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ line: l, price, unitPrice, amount }) => (
                  <tr key={l.key}>
                    <td>{l.elNumber}</td>
                    <td>{l.name}</td>
                    <td style={{ textAlign: 'right' }}>{l.quantity.toLocaleString('da-DK')}</td>
                    <td>{l.unit}</td>
                    {totals && (
                      <>
                        <td>{short(price.supplier)}</td>
                        <td style={{ textAlign: 'right' }}>{unitPrice === null ? '' : kr(unitPrice)}</td>
                        <td style={{ textAlign: 'right' }}>{amount === null ? '' : kr(amount)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      {totals && (
        <div className="doc-section">
          <h2>I alt</h2>
          <table className="doc-table">
            <tbody>
              {book.suppliers
                .filter((s) => totals.bySupplier[s.id].lines > 0)
                .map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td style={{ textAlign: 'right' }}>{kr(totals.bySupplier[s.id].net)} kr.</td>
                  </tr>
                ))}
              <tr>
                <td>
                  <b>I alt ekskl. moms</b>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <b>{kr(totals.net)} kr.</b>
                </td>
              </tr>
              <tr>
                <td>Moms {book.settings.vatPct} %</td>
                <td style={{ textAlign: 'right' }}>{kr(totals.vat)} kr.</td>
              </tr>
              <tr>
                <td>
                  <b>I alt inkl. moms</b>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <b>{kr(totals.gross)} kr.</b>
                </td>
              </tr>
            </tbody>
          </table>
          {totals.missing > 0 && <p className="doc-sub">{totals.missing} linjer har ingen pris og er ikke med i totalen.</p>}
        </div>
      )}
    </div>
  );
}
