import { useMemo, useState } from 'react';
import { buildMaterials } from '../calc/materials';
import { openCatalogItem } from '../catalog/actions';
import { useCatalog } from '../catalog/store';
import { NumberInput, TextInput } from '../panels/fields';
import { platform } from '../platform/platform';
import { formatEl, isOld, kr, normEl, searchItems, supplierLink, type PriceItem, type SupplierId } from '../prices/pricebook';
import { readTable, type Table } from '../prices/importFile';
import { usePrices } from '../prices/store';
import { useProject } from '../store/projectStore';
import { alertDialog, confirmDialog } from '../ui/dialogs';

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

/** Grossisternes opsætning: søgelinks, advarsel om gamle priser og moms (fælles for Mine varer og Alle priser). */
export function SuppliersCard({ exampleEl }: { exampleEl?: string }) {
  const book = usePrices((s) => s.book);
  const stats = (id: SupplierId) => {
    let n = 0;
    let old = 0;
    for (const it of Object.values(book.items)) {
      const q = it.quotes[id];
      if (!q) continue;
      n++;
      if (isOld(q, book.settings.maxAgeMonths)) old++;
    }
    return { n, old };
  };
  return (
    <section className="card" data-testid="suppliers-card">
      <h3>Grossister og indstillinger</h3>
      <table className="grid-table">
        <thead>
          <tr>
            <th>Grossist</th>
            <th className="num">Priser</th>
            <th className="num">Ældre end {book.settings.maxAgeMonths} mdr.</th>
            <th>Link til varen (søgning)</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {book.suppliers.map((s) => {
            const st = stats(s.id);
            return (
              <tr key={s.id}>
                <td>
                  <b>{s.name}</b>
                </td>
                <td className="num">{st.n}</td>
                <td className={'num' + (st.old ? ' warn-text' : '')}>{st.old}</td>
                <td style={{ minWidth: 320 }}>
                  <TextInput
                    value={s.urlTemplate}
                    onChange={(v) =>
                      usePrices.getState().update((b) => {
                        const x = b.suppliers.find((y) => y.id === s.id);
                        if (x && v.includes('{elnr}')) x.urlTemplate = v.trim();
                      })
                    }
                  />
                </td>
                <td>
                  <button className="small" onClick={() => platform.openExternal(supplierLink(s, exampleEl ?? '1340003'))} title="Åbn et eksempel i browseren">
                    Test link
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">
        Linkene er et bedste bud på grossisternes søgesider – tjek dem med "Test link". Ændrer en grossist sin hjemmeside, så ret linket; {'{elnr}'}{' '}
        erstattes med varens EL-nummer.
      </p>
      <div className="row-inline">
        <label className="field">
          <span className="field-label">Advar om priser ældre end</span>
          <NumberInput
            value={book.settings.maxAgeMonths}
            unit="mdr."
            min={0}
            width={110}
            onChange={(v) => usePrices.getState().update((b) => void (b.settings.maxAgeMonths = v ?? 3))}
          />
        </label>
        <label className="field">
          <span className="field-label">Moms</span>
          <NumberInput value={book.settings.vatPct} unit="%" min={0} max={100} width={90} onChange={(v) => usePrices.getState().update((b) => void (b.settings.vatPct = v ?? 25))} />
        </label>
      </div>
    </section>
  );
}

/** Varer → Alle priser: prisbogen (priser pr. EL-nr. og grossist) med søgning og manuel indtastning. */
export function PriceListView() {
  const book = usePrices((s) => s.book);
  const project = useProject((s) => s.project);
  const [query, setQuery] = useState('');
  const [onlyProject, setOnlyProject] = useState(false);
  const [newEl, setNewEl] = useState('');
  const [newName, setNewName] = useState('');

  const projectEls = useMemo(() => new Set(buildMaterials(project).map((l) => normEl(l.elNumber)).filter(Boolean)), [project]);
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
    const sup = book.suppliers;
    const rows = [['EL-nr', 'Betegnelse', 'Enhed', ...sup.flatMap((s) => [`${s.name} netto`, `${s.name} dato`])]];
    for (const it of Object.values(book.items))
      rows.push([it.el, it.name, it.unit ?? '', ...sup.flatMap((s) => (it.quotes[s.id] ? [String(it.quotes[s.id]!.price).replace('.', ','), it.quotes[s.id]!.date] : ['', '']))]);
    const csv = '\ufeff' + rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
    await platform.saveText(csv, 'Prisbog', 'csv');
  };

  return (
    <div className="prices-page" data-testid="prices-page">
      <p className="muted small">
        Alle priser pr. EL-nr. og grossist (prisbogen) – fælles for alle projekter. Priserne er nettopriser ekskl. moms. Importér en prisliste,
        favoritliste eller ordrehistorik fra grossistens webshop (CSV eller Excel), eller skriv priserne ind her eller direkte i materialelisten. Tryk ☆ for
        at gøre en pris til en vare under Mine varer.
      </p>
      <section className="card">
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
        <div className="row-inline">
          <input placeholder="EL-nr." value={newEl} onChange={(e) => setNewEl(e.target.value)} style={{ width: 120 }} data-testid="price-new-el" />
          <input placeholder="Betegnelse" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ flex: 1 }} />
          <button onClick={addItem}>+ Tilføj pris</button>
        </div>
        {items.length === 0 ? (
          <p className="muted">{all === 0 ? 'Prisbogen er tom. Importér en prisfil, eller tilføj varer.' : 'Ingen varer passer til søgningen.'}</p>
        ) : (
          <table className="grid-table prices-table">
            <thead>
              <tr>
                <th>EL-nr.</th>
                <th>Betegnelse</th>
                <th>Enhed</th>
                {book.suppliers.map((s) => (
                  <th key={s.id} className="num">
                    {s.name}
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
  const cheapest = Object.entries(it.quotes).sort((a, b) => a[1]!.price - b[1]!.price)[0]?.[0];
  return (
    <tr>
      <td className="nowrap">{formatEl(it.el)}</td>
      <td>
        <TextInput value={it.name} onChange={(v) => usePrices.getState().update((b) => void (b.items[it.el].name = v || it.el))} />
      </td>
      <td style={{ width: 70 }}>
        <TextInput value={it.unit ?? ''} onChange={(v) => usePrices.getState().update((b) => void (b.items[it.el].unit = v.trim() || undefined))} />
      </td>
      {book.suppliers.map((s) => {
        const q = it.quotes[s.id];
        const old = q && isOld(q, book.settings.maxAgeMonths);
        return (
          <td key={s.id} className={'price-cell' + (s.id === cheapest && Object.keys(it.quotes).length > 1 ? ' cheapest' : '')}>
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
              <button className="link-btn" title={`Åbn hos ${s.name}`} onClick={() => platform.openExternal(supplierLink(s, it.el))}>
                ↗
              </button>
            </div>
            {q && (
              <div className={'price-date' + (old ? ' old' : '')} title={q.source === 'import' ? 'Importeret' : 'Indtastet'}>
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
