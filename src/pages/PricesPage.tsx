import { useMemo, useState } from 'react';
import { materialsFor } from '../calc/derived';
import { openCatalogItem } from '../catalog/actions';
import { useCatalog } from '../catalog/store';
import { NumberInput, TextInput } from '../panels/fields';
import { SupplierDot } from './SuppliersCard';
import { platform } from '../platform/platform';
import { formatEl, isOld, kr, normEl, searchItems, supplierLink, visibleSuppliers, type PriceItem } from '../prices/pricebook';
import { readTable, type Table } from '../prices/importFile';
import { usePrices } from '../prices/store';
import { useProject } from '../store/projectStore';
import { alertDialog, confirmDialog } from '../ui/dialogs';
import { EmptyState } from '../ui/EmptyState';

const dateDa = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('da-DK');

/** Importér en prisfil (åbner kolonnevalget). */
export async function startPriceImport(setImp: (v: { name: string; table: Table } | null) => void) {
  const f = await platform.openDataFile();
  if (!f) return;
  try {
    const table = readTable(f.name, f.data);
    if (table.length < 2) throw new Error('Filen ser tom ud.');
    setImp({ name: f.name, table });
  } catch (e) {
    await alertDialog('Kunne ikke læse filen', (e as Error).message || String(e));
  }
}

/** Varer → Alle priser: prisbogen (priser pr. EL-nr. og forhandler) med søgning og manuel indtastning. */
export function PriceListView({ onImport }: { onImport: () => void }) {
  const book = usePrices((s) => s.book);
  const project = useProject((s) => s.project);
  const [query, setQuery] = useState('');
  const [onlyProject, setOnlyProject] = useState(false);
  const [newEl, setNewEl] = useState('');
  const [newName, setNewName] = useState('');

  const projectEls = useMemo(() => new Set(materialsFor(project).map((l) => normEl(l.elNumber)).filter(Boolean)), [project]);
  const all = Object.keys(book.items).length;
  const items = useMemo(() => {
    let list = searchItems(book, query, onlyProject ? 100000 : 200);
    if (onlyProject) list = list.filter((i) => projectEls.has(i.el)).slice(0, 200);
    return list;
  }, [book, query, onlyProject, projectEls]);

  const addItem = () => {
    const el = normEl(newEl);
    if (!el) return void alertDialog('EL-nummer', 'Skriv et gyldigt EL-nummer (fx 13 400 03).');
    usePrices.getState().update((b) => {
      if (!b.items[el]) b.items[el] = { el, name: newName.trim() || el, quotes: {} };
    });
    setQuery(el);
    setNewEl('');
    setNewName('');
  };

  const exportCsv = async () => {
    const sup = visibleSuppliers(book);
    const rows = [['EL-nr', 'Betegnelse', 'Enhed', ...sup.flatMap((s) => [`${s.name} netto`, `${s.name} dato`])]];
    for (const it of Object.values(book.items))
      rows.push([it.el, it.name, it.unit ?? '', ...sup.flatMap((s) => (it.quotes[s.id] ? [String(it.quotes[s.id]!.price).replace('.', ','), it.quotes[s.id]!.date] : ['', '']))]);
    const csv = '\ufeff' + rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
    await platform.saveText(csv, 'Prisbog', 'csv');
  };

  return (
    <div className="prices-page" data-testid="prices-page">
      {all > 0 && (
      <p className="muted small">
        Alle priser pr. EL-nr. og forhandler (prisbogen) – fælles for alle projekter. Priserne er nettopriser ekskl. moms. Importér en prisliste,
        favoritliste eller ordrehistorik fra forhandlerens webshop (CSV eller Excel), eller skriv priserne ind her eller direkte i materialelisten. Tryk ☆ for
        at gøre en pris til en vare under Mine varer. Skjulte forhandlere vises ikke her.
      </p>
      )}
      <section className="card">
        {all > 0 && (
        <div className="row-inline">
          <input className="search" placeholder="Søg på EL-nr. eller betegnelse …" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="price-search" />
          <label className="check">
            <input type="checkbox" checked={onlyProject} onChange={(e) => setOnlyProject(e.target.checked)} />
            <span>Kun varer i projektets materialeliste</span>
          </label>
          <button onClick={exportCsv} disabled={all === 0}>
            Eksportér prisbog (CSV)…
          </button>
        </div>
        )}
        <div className="row-inline">
          <input placeholder="EL-nr." value={newEl} onChange={(e) => setNewEl(e.target.value)} style={{ width: 120 }} data-testid="price-new-el" />
          <input placeholder="Betegnelse" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ flex: 1 }} />
          <button onClick={addItem}>+ Tilføj pris</button>
        </div>
        {all === 0 ? (
          <EmptyState action={{ label: 'Importér prisfil…', onClick: onImport, testId: 'price-import' }} testId="prices-empty">
            Hent en prisliste, favoritliste eller ordrehistorik fra forhandlerens webshop (CSV eller Excel), eller tilføj den første pris i hånden ovenfor.
          </EmptyState>
        ) : items.length === 0 ? (
          <p className="muted">Ingen varer passer til søgningen.</p>
        ) : (
          <table className="grid-table prices-table">
            <thead>
              <tr>
                <th>EL-nr.</th>
                <th>Betegnelse</th>
                <th>Enhed</th>
                {visibleSuppliers(book).map((s) => (
                  <th key={s.id} className="num">
                    <SupplierDot s={s} /> {s.name}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <PriceRow key={it.el} item={it} />
              ))}
            </tbody>
          </table>
        )}
        {items.length >= 200 && <p className="muted small">Viser de første 200 – søg for at finde flere.</p>}
      </section>
    </div>
  );
}

/** Gør en pris til en vare i kataloget (og åbn den under Mine varer). */
function priceToItem(it: PriceItem) {
  const id = useCatalog.getState().add({
    kind: 'andet',
    name: it.name || formatEl(it.el),
    unit: it.unit || 'stk',
    elNumber: formatEl(it.el),
    ...(it.ean ? { ean: it.ean } : {}),
    ...(it.links && Object.keys(it.links).length ? { links: { ...it.links } } : {}),
  });
  openCatalogItem(id);
}

function PriceRow({ item: it }: { item: PriceItem }) {
  const book = usePrices((s) => s.book);
  const catItem = useCatalog((s) => s.catalog.items.find((x) => normEl(x.elNumber) === it.el));
  const shown = visibleSuppliers(book);
  const priced = shown.filter((s) => it.quotes[s.id]);
  const cheapest = [...priced].sort((a, b) => it.quotes[a.id]!.price - it.quotes[b.id]!.price)[0]?.id;
  return (
    <tr>
      <td className="nowrap">{formatEl(it.el)}</td>
      <td>
        <TextInput value={it.name} onChange={(v) => usePrices.getState().update((b) => void (b.items[it.el].name = v || it.el))} />
      </td>
      <td style={{ width: 70 }}>
        <TextInput value={it.unit ?? ''} onChange={(v) => usePrices.getState().update((b) => void (b.items[it.el].unit = v.trim() || undefined))} />
      </td>
      {shown.map((s) => {
        const q = it.quotes[s.id];
        const old = q && isOld(q, book.settings.maxAgeMonths);
        return (
          <td key={s.id} className={'price-cell' + (s.id === cheapest && priced.length > 1 ? ' cheapest' : '')}>
            <div className="price-edit">
              <NumberInput
                value={q?.price}
                unit="kr."
                allowEmpty
                min={0}
                decimals={2}
                width={110}
                onChange={(v) => usePrices.getState().setQuote(it.el, s.id, v ?? null)}
              />
              {(s.urlTemplate || it.links?.[s.id]) && (
                <button className="link-btn" title={`Åbn hos ${s.name}`} onClick={() => platform.openExternal(it.links?.[s.id] ?? supplierLink(s, it.el))}>
                  ↗
                </button>
              )}
            </div>
            {q && (
              <div className={'price-date' + (old ? ' old' : '')} title={q.source === 'import' ? 'Importeret' : q.source === 'auto' ? 'Hentet automatisk fra butikkens hjemmeside' : 'Indtastet'}>
                {dateDa(q.date)}
                {old ? ' – gammel' : ''}
              </div>
            )}
          </td>
        );
      })}
      <td className="nowrap">
        {catItem ? (
          <button className="small cat-star on" onClick={() => openCatalogItem(catItem.id)} title={`Varen "${catItem.name}" i Mine varer – klik for at åbne den`} data-testid={`price-item-${it.el}`}>
            ★
          </button>
        ) : (
          <button className="small cat-star" onClick={() => priceToItem(it)} title="Gør prisen til en vare under Mine varer (fx med symbol eller som tavle-/kabelvare)" data-testid={`price-to-item-${it.el}`}>
            ☆
          </button>
        )}{' '}
        <button
          className="small danger"
          onClick={async () => {
            if (await confirmDialog('Slet vare', `Slet ${formatEl(it.el)} ${it.name} fra prisbogen?`, 'Slet'))
              usePrices.getState().update((b) => void delete b.items[it.el]);
          }}
        >
          Slet
        </button>
      </td>
    </tr>
  );
}

export { kr };
