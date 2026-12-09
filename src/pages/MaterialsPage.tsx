import { useMemo, useState } from 'react';
import { materialsFor, STAGE_SCOPE, stageScope } from '../calc/derived';
import { FAELLES, stageChoices, stageName } from '../stages/stages';
import { currentTables, useCurrentTables } from '../calc/tables';
import { useSmartProducts } from '../smart/catalog';
import { MATERIAL_CATEGORIES, materialsCsv, type MaterialLine } from '../calc/materials';
import { newId } from '../model/ids';
import type { MaterialLineOverride, Project, SupplierKey } from '../model/types';
import { NumberInput, TextInput } from '../panels/fields';
import { platform } from '../platform/platform';
import { formatEl, kr, normEan, normEl, openTarget, parsePastedRefs, searchItems, supplierName, supplierShort, visibleSuppliers, type PriceBook, type PriceItem } from '../prices/pricebook';
import { setItemQuote } from '../prices/actions';
import { SupplierChips, SupplierDot } from './SuppliersCard';
import { priceLines, priceTotals, type PricedLine, type PriceTotals } from '../prices/pricing';
import { usePrices } from '../prices/store';
import { printDocument, type DocSpec } from '../print/PrintDialog';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { showOnDrawing } from '../app/commands';
import { openCatalogItem, saveLineData, saveLineToCatalog, setLineLocal } from '../catalog/actions';
import { currentCatalog, useCatalog } from '../catalog/store';

function setOverride(key: string, patch: Partial<MaterialLineOverride>) {
  useProject.getState().mutate((d) => {
    d.materials = d.materials ?? { overrides: {}, extra: [] };
    const cur = { ...(d.materials.overrides[key] ?? {}), ...patch };
    for (const k of Object.keys(cur) as (keyof MaterialLineOverride)[]) if (cur[k] === undefined || cur[k] === '') delete cur[k];
    if (Object.keys(cur).length === 0) delete d.materials.overrides[key];
    else d.materials.overrides[key] = cur;
  });
}

type Links = Partial<Record<SupplierKey, string>>;

function updateExtra(
  id: string,
  patch: Partial<{ elNumber: string; name: string; quantity: number; unit: string; supplier: SupplierKey | undefined; price: number | undefined; links: Links | undefined; ean: string | undefined }>,
) {
  useProject.getState().mutate((d) => {
    const e = d.materials?.extra.find((x) => x.id === id);
    if (e) Object.assign(e, patch);
  });
}

/**
 * Ret en linje – egne linjer direkte. På automatiske linjer gemmes navn, EL-nr., EAN, links og pris i kataloget
 * (gælder alle projekter), eller i projektet, når linjen er sat til "kun her". Låst forhandler hører altid til projektet.
 */
function patchLine(l: MaterialLine, patch: { elNumber?: string; name?: string; supplier?: SupplierKey | null; price?: number | null; links?: Links | null; ean?: string | null }) {
  if (l.extraId) {
    const p: Parameters<typeof updateExtra>[1] = {};
    if (patch.elNumber !== undefined) p.elNumber = patch.elNumber;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.supplier !== undefined) p.supplier = patch.supplier ?? undefined;
    if (patch.price !== undefined) p.price = patch.price ?? undefined;
    if (patch.links !== undefined) p.links = patch.links && Object.keys(patch.links).length ? patch.links : undefined;
    if (patch.ean !== undefined) p.ean = patch.ean || undefined;
    updateExtra(l.extraId, p);
  } else {
    const { supplier, ...data } = patch;
    if (supplier !== undefined) setOverride(l.key, { supplier: supplier ?? undefined });
    if (Object.values(data).some((v) => v !== undefined)) saveLineData(l, data);
  }
}

/** Knapper, der åbner varen hos hver (vist) forhandler: gemt link, ellers søgning på EL-nr. eller på betegnelsen. */
function lineRefs(line: MaterialLine, book: PriceBook) {
  const el = normEl(line.elNumber);
  const item = el ? book.items[el] : undefined;
  return { el, name: line.name, ean: line.ean ?? item?.ean, links: { ...(item?.links ?? {}), ...(line.links ?? {}) } };
}

function SupplierButtons({ line, book, onLinks }: { line: MaterialLine; book: PriceBook; onLinks: (l: MaterialLine) => void }) {
  const refs = lineRefs(line, book);
  return (
    <span className="sup-buttons">
      {visibleSuppliers(book).map((s) => {
        const t = openTarget(s, refs);
        if (!t) return null;
        const title =
          t.how === 'vare' ? `Åbn varen hos ${s.name} (gemt link)` : t.how === 'betegnelse' ? `Søg efter "${line.name}" hos ${s.name}` : `Søg på ${t.how} hos ${s.name}`;
        return (
          <button
            key={s.id}
            className={'sup-btn' + (t.how === 'vare' ? ' direct' : '')}
            style={{ ['--sup' as string]: s.color ?? '#888' }}
            title={title}
            onClick={() => platform.openExternal(t.url)}
            data-testid={`open-${s.id}`}
          >
            {s.short}
          </button>
        );
      })}
      <button className="sup-btn link-edit" title="Indsæt varelinks og EAN" onClick={() => onLinks(line)} data-testid="edit-links">
        🔗
      </button>
    </span>
  );
}

/** Indsæt vareadresser (fra forhandlernes varesider) og EAN for en linje. */
function LinksDialog({ line, book, onClose }: { line: MaterialLine; book: PriceBook; onClose: () => void }) {
  const refs = lineRefs(line, book);
  const [links, setLinks] = useState<Links>(refs.links);
  const [ean, setEan] = useState(refs.ean ?? '');
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [foundEl, setFoundEl] = useState('');
  const onPaste = (text: string) => {
    setPaste(text);
    const r = parsePastedRefs(text, book.suppliers);
    const found = Object.keys(r.links) as SupplierKey[];
    if (found.length) setLinks((x) => ({ ...x, ...r.links }));
    if (r.ean) setEan(r.ean);
    setFoundEl(r.el);
    const parts = [
      found.length ? `link til ${found.map((s) => supplierName(book, s)).join(', ')}` : '',
      r.ean ? `EAN ${r.ean}` : '',
      r.el ? `EL-nr. ${formatEl(r.el)}` : '',
    ].filter(Boolean);
    let m = parts.length ? `Fundet: ${parts.join(', ')}.` : text.trim() ? 'Fandt ingen adresse fra en af dine forhandlere, intet EAN og intet EL-nr.' : '';
    if (r.el && !refs.el) m += ' EL-nummeret sættes på linjen, når du gemmer.';
    else if (r.el && refs.el && r.el !== refs.el) m += ` OBS: linjen har EL-nr. ${formatEl(refs.el)} – tjek at det er samme vare.`;
    setMsg(m || null);
  };
  const save = () => {
    const clean: Links = {};
    for (const [k, v] of Object.entries(links)) if (v && v.trim()) clean[k as SupplierKey] = v.trim();
    const e = normEan(ean);
    const el = refs.el || foundEl;
    if (el) {
      // Med EL-nr. gemmes links og EAN i prisbogen, så de også virker i andre projekter.
      usePrices.getState().update((b) => {
        const it = (b.items[el] ??= { el, name: line.name, quotes: {} });
        it.links = Object.keys(clean).length ? clean : undefined;
        it.ean = e || undefined;
      });
      patchLine(line, { ...(refs.el ? {} : { elNumber: formatEl(el) }), ...(line.links || line.ean ? { links: null, ean: null } : {}) });
    } else patchLine(line, { links: clean, ean: e || null });
    onClose();
  };
  return (
    <div className="modal-backdrop" onMouseDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Varelinks" data-testid="links-dialog" onKeyDown={(ev) => ev.key === 'Escape' && onClose()}>
        <h3>Varelinks: {line.name}</h3>
        <p className="modal-hint">
          Åbn varen hos forhandleren, kopiér adressen (og gerne teksten med EAN-nummeret), og sæt den ind her. Så går knappen direkte til varen.
          {refs.el ? ' Linkene gemmes i prisbogen og bruges i alle projekter med samme EL-nr.' : ' Linkene gemmes i projektet.'}
        </p>
        <label className="field">
          <span className="field-label">Indsæt adresse eller tekst fra varesiden</span>
          <textarea rows={3} value={paste} onChange={(ev) => onPaste(ev.target.value)} placeholder="https://www.lemu.dk/da/produkt/…" data-testid="links-paste" />
        </label>
        {msg && <p className="modal-hint">{msg}</p>}
        {book.suppliers
          .filter((s) => !s.hidden || links[s.id])
          .map((s) => (
          <label key={s.id} className="field">
            <span className="field-label">{s.name}</span>
            <span className="price-edit">
              <input value={links[s.id] ?? ''} placeholder="(søgning)" onChange={(ev) => setLinks((x) => ({ ...x, [s.id]: ev.target.value }))} data-testid={`link-${s.id}`} />
              {links[s.id] && (
                <button className="small" onClick={() => setLinks((x) => ({ ...x, [s.id]: '' }))} title="Fjern linket">
                  ×
                </button>
              )}
            </span>
          </label>
        ))}
        <label className="field">
          <span className="field-label">EAN-nummer</span>
          <input value={ean} onChange={(ev) => setEan(ev.target.value)} placeholder="fx 5703302094610" data-testid="link-ean" />
        </label>
        <p className="modal-hint">Uden gemt link søger knapperne på EL-nr., ellers på EAN, ellers på betegnelsen.</p>
        <div className="modal-buttons">
          <button onClick={onClose}>Annuller</button>
          <button className="primary" onClick={save} data-testid="links-save">
            Gem
          </button>
        </div>
      </div>
    </div>
  );
}

const dateDa = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('da-DK');

export function MaterialsPage() {
  const project = useProject((s) => s.project);
  const book = usePrices((s) => s.book);
  const rawScope = useEditor((s) => s.materialsScope);
  // Et slettet ark eller en slettet etape giver hele projektet
  const scope =
    !rawScope || project.sheets.some((s) => s.id === rawScope) || stageChoices(project).some((s) => stageScope(s.id) === rawScope) ? rawScope : '';
  const setScope = (materialsScope: string) => useEditor.getState().set({ materialsScope });
  const isStage = scope.startsWith(STAGE_SCOPE);
  const [showHidden, setShowHidden] = useState(false);
  const [bySupplier, setBySupplier] = useState(false);
  const [finding, setFinding] = useState<MaterialLine | null>(null);
  const [linking, setLinking] = useState<MaterialLine | null>(null);
  const catalog = useCatalog((s) => s.catalog);
  const T = useCurrentTables();
  const smart = useSmartProducts((s) => s.overrides);
  const lines = useMemo(() => materialsFor(project, scope || null, T, catalog), [project, scope, T, catalog, smart]);
  const priced = useMemo(() => priceLines(lines, book), [lines, book]);
  const pricedByKey = useMemo(() => new Map(priced.map((p) => [p.line.key, p])), [priced]);
  const totals = useMemo(() => priceTotals(priced, book), [priced, book]);
  const visible = lines.filter((l) => showHidden || !l.hidden);
  const hiddenCount = lines.filter((l) => l.hidden).length;
  const anyPrice = totals.net > 0;

  const addLine = () =>
    useProject.getState().mutate((d) => {
      d.materials = d.materials ?? { overrides: {}, extra: [] };
      d.materials.extra.push({ id: newId('mat'), elNumber: '', name: 'Ny vare', quantity: 1, unit: 'stk', ...(isStage && scope !== stageScope(FAELLES) ? { stageId: scope.slice(STAGE_SCOPE.length) } : {}) });
    });

  const supName = (id: string | null | undefined) => supplierName(book, id);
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
            {(project.stages?.length ?? 0) > 0 && (
              <optgroup label="Etaper">
                {stageChoices(project).map((s) => (
                  <option key={s.id} value={stageScope(s.id)}>
                    Etape: {s.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button onClick={addLine} disabled={!!scope && !isStage}>
            + Tilføj linje
          </button>
          <button onClick={exportCsv}>Eksportér CSV…</button>
          <button onClick={print}>Udskriv / PDF…</button>
        </div>
      </div>
      <p className="muted small">
        Listen laves automatisk ud fra tegningen og tavlen. Skriv EL-nummer og ret betegnelsen direkte i listen – rettelserne gemmes i kataloget (Varer) og
        bruges i alle projekter. Vælg "Rettelser kun i dette projekt" under ⋯ for at rette en linje kun her. Knapperne
        med forhandlernes navne åbner varen hos forhandleren (🔗 gemmer et direkte link). Priser fra prisbogen og dine varer bruges automatisk (billigste
        blandt de viste forhandlere, kan låses), og du kan skrive priser ind i listen.
        {scope && !isStage ? ' Tavlemateriel og egne linjer vises kun for hele projektet.' : ''}
        {isStage
          ? ' Etapen: symbolerne i etapens rum og deres kabler. En gruppes sikring hører til etapen, når alle gruppens symboler er i den; tavlens kasse, RCD\'er og hovedafbryder hører til Fælles. En linje, du tilføjer her, kommer i etapen.'
          : ''}
      </p>

      <SupplierChips />
      <TotalsCard totals={totals} book={book} bySupplier={bySupplier} setBySupplier={setBySupplier} />

      {bySupplier
        ? [...book.suppliers.map((s) => s.id as string), 'ingen', 'mangler'].map((sid) => {
            const pr = (l: MaterialLine) => pricedByKey.get(l.key);
            const all =
              sid === 'mangler'
                ? visible.filter((l) => pr(l)?.amount === null)
                : sid === 'ingen'
                  ? visible.filter((l) => pr(l)?.amount !== null && !pr(l)?.price.supplier)
                  : visible.filter((l) => pr(l)?.amount !== null && pr(l)?.price.supplier === sid);
            if (all.length === 0) return null;
            const sub = all.reduce((s, l) => s + (pr(l)?.amount ?? 0), 0);
            return (
              <section className="card" key={sid} data-testid={`supplier-${sid}`}>
                <div className="section-head">
                  <h3>{sid === 'mangler' ? 'Uden pris' : sid === 'ingen' ? 'Uden valgt forhandler' : supName(sid)}</h3>
                  {sid !== 'mangler' && <b>{kr(sub)} kr. ekskl. moms</b>}
                </div>
                <MaterialTable lines={all} pricedByKey={pricedByKey} book={book} onFind={setFinding} onLinks={setLinking} />
              </section>
            );
          })
        : MATERIAL_CATEGORIES.map((cat) => {
            const rows = visible.filter((l) => l.category === cat);
            if (rows.length === 0) return null;
            return (
              <section className="card" key={cat}>
                <h3>{cat}</h3>
                <MaterialTable lines={rows} pricedByKey={pricedByKey} book={book} onFind={setFinding} onLinks={setLinking} />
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
      {linking && <LinksDialog line={linking} book={book} onClose={() => setLinking(null)} />}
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
          {book.suppliers
            .filter((s) => !s.hidden || (t.bySupplier[s.id]?.lines ?? 0) > 0)
            .map((s) => (
              <div key={s.id}>
                <SupplierDot s={s} /> {s.name}: <b>{kr(t.bySupplier[s.id]?.net ?? 0)} kr.</b> <span className="muted">({t.bySupplier[s.id]?.lines ?? 0} linjer)</span>
              </div>
            ))}
          {t.unassigned.lines > 0 && (
            <div>
              Uden valgt forhandler: <b>{kr(t.unassigned.net)} kr.</b> <span className="muted">({t.unassigned.lines} linjer)</span>
            </div>
          )}
        </div>
      </div>
      <div className="totals-notes">
        {t.missing > 0 && <span className="warn-text">{t.missing} linjer mangler pris</span>}
        {t.old > 0 && <span className="warn-text">{t.old} priser er ældre end {book.settings.maxAgeMonths} måneder</span>}
        {t.mismatch > 0 && <span className="warn-text">{t.mismatch} linjer har en anden enhed hos forhandleren</span>}
        <label className="check">
          <input type="checkbox" checked={bySupplier} onChange={(e) => setBySupplier(e.target.checked)} data-testid="by-supplier" />
          <span>Vis ordren delt pr. forhandler</span>
        </label>
      </div>
    </section>
  );
}

function MaterialTable({
  lines,
  pricedByKey,
  book,
  onFind,
  onLinks,
}: {
  lines: MaterialLine[];
  pricedByKey: Map<string, PricedLine>;
  book: PriceBook;
  onFind: (l: MaterialLine) => void;
  onLinks: (l: MaterialLine) => void;
}) {
  return (
    <table className="grid-table materials-table">
      <thead>
        <tr>
          <th>EL-nr.</th>
          <th>Betegnelse</th>
          <th className="num">Antal</th>
          <th>Enhed</th>
          <th title="Åbn varen hos forhandleren (gemt link, ellers søgning på EL-nr. – eller på betegnelsen, hvis der ikke er et EL-nr.)">Se hos</th>
          <th>Forhandler</th>
          <th className="num">Stykpris</th>
          <th className="num">Beløb</th>
          <th>Grundlag</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <MaterialRow key={l.key} line={l} priced={pricedByKey.get(l.key)} book={book} onFind={onFind} onLinks={onLinks} />
        ))}
      </tbody>
    </table>
  );
}

function MaterialRow({
  line: l,
  priced,
  book,
  onFind,
  onLinks,
}: {
  line: MaterialLine;
  priced?: PricedLine;
  book: PriceBook;
  onFind: (l: MaterialLine) => void;
  onLinks: (l: MaterialLine) => void;
}) {
  const isExtra = !!l.extraId;
  const el = normEl(l.elNumber);
  const p = priced?.price;
  // Varen har priser pr. forhandler (uden EL-nr.) – de rettes på varen i kataloget
  const itemQuotes = !el && l.quotes && l.quoteItemId && !isExtra && !l.local ? l.quotes : null;
  const shown = visibleSuppliers(book);
  // Forhandler, en pris skrives ind på: den låste, den valgte eller den første viste.
  const target = l.supplier ?? p?.supplier ?? shown[0]?.id ?? book.suppliers[0].id;
  const sup = book.suppliers.find((s) => s.id === target);
  const quotes = (el ? p?.item?.quotes : itemQuotes) ?? {};
  // Låst til en skjult forhandler: den skal stadig kunne ses i valget
  const choices = book.suppliers.filter((s) => !s.hidden || s.id === l.supplier);
  const supplierSelect = (
    <select
      value={l.supplier ?? ''}
      onChange={(e) => patchLine(l, { supplier: e.target.value || null })}
      title={l.supplier ? 'Låst til denne forhandler' : 'Den billigste pris bruges'}
      data-testid="line-supplier"
    >
      <option value="">Billigste{p?.cheapest ? ` (${supplierShort(book, p.cheapest)})` : ''}</option>
      {choices.map((s) => (
        <option key={s.id} value={s.id}>
          🔒 {s.name}
          {s.hidden ? ' (skjult)' : ''}
          {quotes[s.id] ? ` – ${kr(quotes[s.id]!.price)}` : ''}
        </option>
      ))}
    </select>
  );
  return (
    <tr className={l.hidden ? 'hidden-row' : ''}>
      <td>
        <TextInput
          value={l.elNumber}
          placeholder="EL-nr."
          onChange={(v) => patchLine(l, { elNumber: v.trim() })}
        />
      </td>
      <td>
        <TextInput value={l.name} onChange={(v) => patchLine(l, { name: v })} />
        {l.local && (
          <div className="price-date" title="Rettelser på linjen gælder kun dette projekt">
            kun dette projekt
          </div>
        )}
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
        <SupplierButtons line={l} book={book} onLinks={onLinks} />
      </td>
      <td className="nowrap">
        {el || itemQuotes ? (
          <div className="price-edit">{supplierSelect}</div>
        ) : (
          <select
            value={l.supplier ?? ''}
            onChange={(e) => patchLine(l, { supplier: e.target.value || null })}
            title="Hvor du køber varen (til opdelingen pr. forhandler)"
            data-testid="line-supplier"
          >
            <option value="">(ikke valgt)</option>
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.hidden ? ' (skjult)' : ''}
              </option>
            ))}
          </select>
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
              placeholder={p?.lockedMissing ? `ingen ${sup?.short ?? ''}` : ''}
              onChange={(v) => usePrices.getState().setQuote(el, target, v ?? null, l.name)}
            />
            {p?.quote && (
              <div className={'price-date' + (p.old ? ' old' : '')}>
                {supplierShort(book, p.supplier)} {dateDa(p.quote.date)}
                {p.old ? ' – gammel' : ''}
              </div>
            )}
            {priced?.unitMismatch && <div className="price-date old">pr. {priced.unitMismatch}</div>}
          </>
        )}
        {!el && itemQuotes && (
          <>
            <NumberInput
              value={priced?.unitPrice ?? undefined}
              unit="kr."
              allowEmpty
              min={0}
              decimals={2}
              width={110}
              placeholder={p?.lockedMissing ? `ingen ${sup?.short ?? ''}` : ''}
              onChange={(v) => setItemQuote(l.quoteItemId!, target, v ?? null)}
            />
            {p?.quote ? (
              <div className={'price-date' + (p.old ? ' old' : '')} title="Prisen ligger på varen i kataloget">
                {supplierShort(book, p.supplier)} {dateDa(p.quote.date)}
                {p.old ? ' – gammel' : ''}
              </div>
            ) : (
              l.manualPrice !== undefined && <div className="price-date">uden forhandler</div>
            )}
          </>
        )}
        {!el && !itemQuotes && (
          <>
            <NumberInput
              value={l.manualPrice}
              unit="kr."
              allowEmpty
              min={0}
              decimals={2}
              width={110}
              onChange={(v) => patchLine(l, { price: v ?? null })}
            />
            {l.manualPrice !== undefined && (isExtra || l.local) && <div className="price-date">kun i projektet</div>}
          </>
        )}
      </td>
      <td className="num nowrap">{priced?.amount !== null && priced?.amount !== undefined ? kr(priced.amount) : '–'}</td>
      <td className="muted small" title={l.basis}>
        {(l.refs?.length ?? 0) > 0 ? (
          <button className="link small basis-link" onClick={() => showOnDrawing(l.refs!, { materialKeys: [l.key] })} title="Vis på tegningen">
            {l.basis}
          </button>
        ) : (
          l.basis
        )}
      </td>
      <td className="nowrap">
        {!isExtra &&
          (l.catalogId ? (
            <button className="small cat-star on" onClick={() => openCatalogItem(l.catalogId!)} title="Linjen bruger en vare fra dit katalog – klik for at åbne varen" data-testid={`mat-cat-${l.key}`}>
              ★
            </button>
          ) : (
            <button
              className="small cat-star"
              onClick={() => {
                saveLineToCatalog(l);
                useEditor.getState().set({ statusMessage: `"${l.name}" er gemt i kataloget og bruges nu i alle projekter.` });
              }}
              title="Gem i kataloget: navn, EL-nr. og pris bruges så i alle projekter (og symbolerne får varen)"
              data-testid={`mat-save-${l.key}`}
            >
              ☆
            </button>
          ))}{' '}
        {(l.refs?.length ?? 0) > 0 && (
          <button
            className="small mat-show"
            onClick={() => showOnDrawing(l.refs!, { materialKeys: [l.key] })}
            title={`Vis på tegningen: markér og zoom ind på ${l.refs!.length === 1 ? 'det' : `de ${l.refs!.length}`} ${l.refs!.every((r) => r.kind === 'cable') ? (l.refs!.length === 1 ? 'kabel' : 'kabler') : l.refs!.every((r) => r.kind === 'device') ? (l.refs!.length === 1 ? 'symbol' : 'symboler') : 'kabler/symboler'}, linjen kommer fra – resten nedtones`}
            data-testid={`mat-show-${l.key}`}
          >
            ⌖ Vis
          </button>
        )}{' '}
        {isExtra ? (
          <>
            {Object.keys(book.items).length > 0 && (
              <button className="small" onClick={() => onFind(l)} title="Find varen i prisbogen">
                Find…
              </button>
            )}{' '}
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
          </>
        ) : (
          <select
            className="small line-menu"
            value=""
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'find') onFind(l);
              else if (v === 'hide') setOverride(l.key, { hidden: l.hidden ? undefined : true });
              else if (v === 'local') setLineLocal(l, !l.local);
            }}
            title="Flere handlinger"
            aria-label="Flere handlinger"
            data-testid={`mat-menu-${l.key}`}
          >
            <option value="">⋯</option>
            {Object.keys(book.items).length > 0 && <option value="find">Find varen i prisbogen…</option>}
            <option value="hide">{l.hidden ? 'Tag linjen med igen' : 'Skjul linjen (også på udskriften)'}</option>
            <option value="local">{l.local ? '✓ Rettelser kun i dette projekt (klik: gem i kataloget)' : 'Rettelser kun i dette projekt'}</option>
          </select>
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
              Varer → Alle priser
            </button>
            , eller skriv EL-nummeret direkte i listen.
          </p>
        ) : (
          <div className="find-results">
            <table className="grid-table compact">
              <tbody>
                {results.map((it) => {
                  const best = Object.entries(it.quotes)
                    .filter(([id]) => !book.suppliers.find((s) => s.id === id)?.hidden)
                    .sort((a, b) => a[1]!.price - b[1]!.price)[0];
                  return (
                    <tr key={it.el} className="clickable" onClick={() => pick(it)}>
                      <td className="nowrap">{formatEl(it.el)}</td>
                      <td>{it.name}</td>
                      <td className="num nowrap">{best ? `${kr(best[1]!.price)} kr. (${supplierShort(book, best[0])})` : '–'}</td>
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

/** Materialelisten for hele projektet til udskrift (PDF-mappen). */
export function materialsDoc(project: Project): DocSpec {
  const book = usePrices.getState().book;
  const priced = priceLines(materialsFor(project, null, currentTables(), currentCatalog()), book);
  const totals = priceTotals(priced, book);
  return {
    name: `${project.name} – materialeliste`,
    paper: 'A4',
    landscape: false,
    render: () => <MaterialsPrint project={project} priced={priced.filter((p) => !p.line.hidden)} totals={totals.net > 0 ? totals : null} book={book} scopeName={scopeName(project, '')} />,
  };
}

function scopeName(p: Project, scope: string) {
  if (scope.startsWith(STAGE_SCOPE)) return `etape: ${stageName(p, scope.slice(STAGE_SCOPE.length))}`;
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
  const short = (id: string | null) => supplierShort(book, id);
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
                .filter((s) => (totals.bySupplier[s.id]?.lines ?? 0) > 0)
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
