/**
 * Forhandlere (v0.31): grossisterne og egne forhandlere – navn, kort navn, type, farve, søgelink, rækkefølge, vis/skjul.
 * Kortet åbnes med "Forhandlere …" under Varer; `SupplierChips` slår forhandlere til/fra med ét klik.
 */
import { useState } from 'react';
import { useCatalog } from '../catalog/store';
import { Select, NumberInput, TextInput } from '../panels/fields';
import { platform } from '../platform/platform';
import { addSupplier, deleteSupplier, moveSupplier, setSupplierHidden, supplierUsage, updateSupplier } from '../prices/actions';
import { isOld, supplierLink, SUPPLIER_KIND_LABEL, SUPPLIER_KINDS, visibleSuppliers, type PriceBook, type Supplier, type SupplierKind } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { confirmDialog } from '../ui/dialogs';

/** Farveprik for en forhandler. */
export function SupplierDot({ s }: { s: Pick<Supplier, 'color'> | undefined }) {
  return <span className="sup-dot" style={{ background: s?.color ?? 'var(--muted)' }} />;
}

/** Vis/skjul forhandlere med ét klik (gælder alle sider – en skjult bruges ikke som billigste). */
export function SupplierChips({ label = 'Vis forhandlere:' }: { label?: string }) {
  const book = usePrices((s) => s.book);
  const shown = visibleSuppliers(book).length;
  return (
    <div className="sup-chips" data-testid="supplier-chips">
      <span className="muted small">{label}</span>
      {book.suppliers.map((s) => {
        const last = !s.hidden && shown <= 1;
        return (
          <button
            key={s.id}
            className={'sup-chip' + (s.hidden ? '' : ' on')}
            style={{ ['--sup' as string]: s.color ?? '#888' }}
            onClick={() => !last && setSupplierHidden(s.id, !s.hidden)}
            title={last ? 'Mindst én forhandler skal vises' : s.hidden ? `Vis ${s.name} (priserne bruges igen)` : `Skjul ${s.name} – priserne gemmes, men bruges ikke som billigste`}
            aria-pressed={!s.hidden}
            data-testid={`chip-${s.id}`}
          >
            {s.short}
          </button>
        );
      })}
    </div>
  );
}

function stats(book: PriceBook, s: Supplier, items: ReturnType<typeof useCatalog.getState>['catalog']['items']) {
  let n = 0;
  let old = 0;
  for (const it of Object.values(book.items)) {
    const q = it.quotes[s.id];
    if (!q) continue;
    n++;
    if (isOld(q, book.settings.maxAgeMonths)) old++;
  }
  for (const it of items) {
    const q = it.quotes?.[s.id];
    if (!q) continue;
    n++;
    if (isOld(q, book.settings.maxAgeMonths)) old++;
  }
  return { n, old };
}

/** Forhandlerne og prisindstillingerne (fælles for Mine varer, Alle priser og Sammenlign). */
export function SuppliersCard({ exampleEl }: { exampleEl?: string }) {
  const book = usePrices((s) => s.book);
  const items = useCatalog((s) => s.catalog.items);
  const [newName, setNewName] = useState('');
  const shown = visibleSuppliers(book).length;
  const add = () => {
    const name = newName.trim();
    if (!name) return;
    addSupplier(name);
    setNewName('');
  };
  const remove = async (s: Supplier) => {
    const u = supplierUsage(book, s.id);
    const bits = [
      u.prices ? `${u.prices} priser` : '',
      u.links ? `${u.links} varelinks` : '',
      u.items ? `valget på ${u.items} varer` : '',
      u.lines ? `låsningen på ${u.lines} linjer i projektet` : '',
    ].filter(Boolean);
    const text = `Slet ${s.name}?${bits.length ? ` ${bits.join(', ')} forsvinder.` : ''} Vil du bare ikke se den, så skjul den i stedet – så bevares priserne.`;
    if (await confirmDialog('Slet forhandler', text, 'Slet')) deleteSupplier(s.id);
  };
  return (
    <section className="card" data-testid="suppliers-card">
      <h3>Forhandlere</h3>
      <table className="grid-table suppliers-table">
        <thead>
          <tr>
            <th title="Skjulte forhandlere vises ikke og bruges ikke som billigste – priserne bevares">Vis</th>
            <th>Farve</th>
            <th>Navn</th>
            <th>Kort navn</th>
            <th>Type</th>
            <th>Søgelink ({'{elnr}'} = varenummer)</th>
            <th className="num">Priser</th>
            <th className="num">Ældre end {book.settings.maxAgeMonths} mdr.</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {book.suppliers.map((s, i) => {
            const st = stats(book, s, items);
            const last = !s.hidden && shown <= 1;
            const noElnr = !!s.urlTemplate && !s.urlTemplate.includes('{elnr}');
            return (
              <tr key={s.id} className={s.hidden ? 'muted-row' : ''} data-testid={`supplier-row-${s.id}`}>
                <td>
                  <input
                    type="checkbox"
                    checked={!s.hidden}
                    disabled={last}
                    onChange={(e) => setSupplierHidden(s.id, !e.target.checked)}
                    title={last ? 'Mindst én forhandler skal vises' : ''}
                    data-testid={`supplier-show-${s.id}`}
                  />
                </td>
                <td>
                  <input type="color" className="sup-color" value={s.color ?? '#888888'} onChange={(e) => updateSupplier(s.id, { color: e.target.value })} title="Farve i lister og knapper" />
                </td>
                <td>
                  <TextInput value={s.name} onChange={(v) => updateSupplier(s.id, { name: v.trim() })} />
                </td>
                <td style={{ width: 100 }}>
                  <TextInput value={s.short} onChange={(v) => updateSupplier(s.id, { short: v.trim().slice(0, 12) })} />
                </td>
                <td>
                  <Select
                    value={s.kind ?? 'andet'}
                    options={SUPPLIER_KINDS.map((k) => ({ value: k, label: SUPPLIER_KIND_LABEL[k] }))}
                    onChange={(v: SupplierKind) => updateSupplier(s.id, { kind: v })}
                  />
                </td>
                <td style={{ minWidth: 280 }}>
                  <TextInput value={s.urlTemplate} onChange={(v) => updateSupplier(s.id, { urlTemplate: v.trim() })} placeholder="https://…?q={elnr} (tomt: kun gemte links)" />
                  {noElnr && <div className="price-date old">Uden {'{elnr}'} åbner knappen bare siden</div>}
                </td>
                <td className="num">{st.n}</td>
                <td className={'num' + (st.old ? ' warn-text' : '')}>{st.old}</td>
                <td className="nowrap">
                  <button className="small" onClick={() => moveSupplier(s.id, -1)} disabled={i === 0} title="Flyt op (kolonner og knapper følger rækkefølgen)">
                    ↑
                  </button>
                  <button className="small" onClick={() => moveSupplier(s.id, 1)} disabled={i === book.suppliers.length - 1} title="Flyt ned">
                    ↓
                  </button>{' '}
                  <button
                    className="small"
                    disabled={!s.urlTemplate}
                    onClick={() => platform.openExternal(supplierLink(s, exampleEl ?? '1340003'))}
                    title="Åbn et eksempel i browseren"
                  >
                    Test link
                  </button>{' '}
                  {s.custom && (
                    <button className="small danger" onClick={() => remove(s)} data-testid={`supplier-delete-${s.id}`}>
                      Slet
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="row-inline">
        <input
          placeholder="Navn på ny forhandler (fx et byggemarked eller en webshop)"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') add();
          }}
          style={{ flex: 1, maxWidth: 420 }}
          data-testid="supplier-new-name"
        />
        <button onClick={add} disabled={!newName.trim()} data-testid="supplier-add">
          + Ny forhandler
        </button>
      </div>
      <p className="muted small">
        Alle forhandlere er ligestillede: priser i prisbogen og på varerne, import af prisfiler, billigste pris og ordren delt pr. forhandler. Søgelinket
        bruges af knapperne i materialelisten – {'{elnr}'} erstattes med EL-nummeret (eller EAN/betegnelsen). Grossisternes links er et bedste bud; tjek dem
        med "Test link". En vareadresse genkendes ud fra domænet i søgelinket.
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
