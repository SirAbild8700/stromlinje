import { useMemo, useState } from 'react';
import { applyImport, kr, today, type ImportMapping, type ImportResult, type PriceBook, type Supplier, type SupplierId } from '../prices/pricebook';
import { guessHeaderRow, guessMapping, rowsFromTable, type Table } from '../prices/importFile';
import { usePrices } from '../prices/store';

const colName = (i: number) => {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Forhandleren ud fra filnavnet (navn, kort navn eller id), ellers den første viste. */
export function guessSupplier(fileName: string, suppliers: Supplier[]): SupplierId {
  const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9æøå]/g, '');
  const fn = ` ${fileName.toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ')} `;
  const words = (s: Supplier) =>
    [s.id.replace(/^f-/, ''), s.short, s.name, s.name.split(/[^a-zA-Z0-9æøåÆØÅ]+/)[0]].map(norm).filter((w) => w.length >= 2);
  // Korte ord (fx "LM") skal stå for sig selv i navnet; længere må indgå i et ord
  const hits = (s: Supplier) => words(s).some((w) => (w.length <= 3 ? fn.includes(` ${w} `) : fn.replace(/ /g, '').includes(w)));
  const order = [...suppliers.filter((s) => !s.hidden), ...suppliers.filter((s) => s.hidden)];
  return order.find(hits)?.id ?? order[0]?.id ?? 'lm';
}

/** Vælg kolonner i en prisfil og læg priserne i prisbogen. */
export function PriceImportDialog({ fileName, table, onClose }: { fileName: string; table: Table; onClose: () => void }) {
  const book = usePrices((s) => s.book);
  const [supplier, setSupplier] = useState<SupplierId>(() => guessSupplier(fileName, book.suppliers));
  const initial = useMemo(() => {
    const h = guessHeaderRow(table);
    return { headerRow: h, ...guessMapping(table, h) };
  }, [table]);
  // Brug den gemte opsætning for forhandleren, hvis filen har de samme overskrifter.
  const remembered = (s: SupplierId) => {
    const m = book.mappings[s];
    if (!m) return null;
    const head = (table[m.headerRow] ?? []).map((c) => String(c));
    return head.length === m.headers.length && head.every((h, i) => h === m.headers[i]) ? m : null;
  };
  const [map, setMap] = useState<Omit<ImportMapping, 'headers'>>(() => {
    const r = remembered(supplier);
    return r ? { headerRow: r.headerRow, el: r.el, name: r.name, unit: r.unit, price: r.price } : initial;
  });
  const [date, setDate] = useState(today());
  const [result, setResult] = useState<ImportResult | null>(null);

  const ncol = Math.max(0, ...table.slice(map.headerRow, map.headerRow + 40).map((r) => r.length));
  const head = table[map.headerRow] ?? [];
  const label = (i: number) => `${colName(i)}${head[i] !== undefined && String(head[i]).trim() ? ` – ${String(head[i]).slice(0, 30)}` : ''}`;
  const ready = map.el >= 0 && map.price >= 0;
  const parsed = useMemo(() => (ready ? rowsFromTable(table, map) : { rows: [], skipped: 0 }), [table, map, ready]);
  const preview = table.slice(map.headerRow + 1, map.headerRow + 9);
  const supName = (s: SupplierId) => book.suppliers.find((x) => x.id === s)?.name ?? s;

  const changeSupplier = (s: SupplierId) => {
    setSupplier(s);
    const r = remembered(s);
    if (r) setMap({ headerRow: r.headerRow, el: r.el, name: r.name, unit: r.unit, price: r.price });
  };

  const doImport = () => {
    let res: ImportResult | null = null;
    usePrices.getState().update((b) => {
      res = applyImport(b as unknown as PriceBook, supplier, parsed.rows, date || today(), parsed.skipped);
      b.mappings[supplier] = { ...map, headers: head.map((c) => String(c)) };
    });
    setResult(res);
  };

  const colSelect = (value: number | null, set: (v: number | null) => void, optional: boolean, testId: string) => (
    <select value={value ?? -1} onChange={(e) => set(Number(e.target.value) < 0 ? null : Number(e.target.value))} data-testid={testId}>
      <option value={-1}>{optional ? '(ingen)' : '(vælg kolonne)'}</option>
      {Array.from({ length: ncol }, (_, i) => (
        <option key={i} value={i}>
          {label(i)}
        </option>
      ))}
    </select>
  );

  if (result) {
    const r = result as ImportResult;
    const list = (title: string, xs: ImportResult['up']) =>
      xs.length > 0 && (
        <div>
          <h4>{title}</h4>
          <table className="grid-table compact">
            <tbody>
              {xs.slice(0, 10).map((x) => (
                <tr key={x.el}>
                  <td>{x.el}</td>
                  <td>{x.name}</td>
                  <td className="num">
                    {kr(x.from)} → {kr(x.to)}
                  </td>
                  <td className="num">{(((x.to - x.from) / x.from) * 100).toFixed(1).replace('.', ',')} %</td>
                </tr>
              ))}
            </tbody>
          </table>
          {xs.length > 10 && <p className="muted small">… og {xs.length - 10} mere.</p>}
        </div>
      );
    return (
      <div className="modal-backdrop">
        <div className="modal wide" role="dialog" aria-label="Import færdig" data-testid="import-result">
          <h3>Priser fra {supName(supplier)} er importeret</h3>
          <p className="modal-message">
            {r.added} nye varer · {r.newPrices} nye priser på kendte varer · {r.updated} ændrede priser ({r.up.length} op, {r.down.length} ned) · {r.unchanged} uændrede
            {r.skipped ? ` · ${r.skipped} rækker uden EL-nr. eller pris sprunget over` : ''}.
          </p>
          {list('Største prisstigninger', r.up)}
          {list('Største prisfald', r.down)}
          <div className="modal-buttons">
            <button className="primary" onClick={onClose}>
              OK
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide price-import" role="dialog" aria-label="Importér prisfil" data-testid="import-dialog" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <h3>Importér prisfil: {fileName}</h3>
        <p className="modal-hint">
          Vælg forhandleren og hvilke kolonner der er EL-nr. og nettopris (ekskl. moms). Opsætningen huskes til næste gang, du importerer en fil fra samme
          forhandler. En ny forhandler opretter du under Varer → Forhandlere.
        </p>
        <div className="import-grid">
          <label className="field">
            <span className="field-label">Forhandler</span>
            <select value={supplier} onChange={(e) => changeSupplier(e.target.value)} data-testid="import-supplier">
              {book.suppliers
                .filter((s) => !s.hidden || s.id === supplier)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.hidden ? ' (skjult)' : ''}
                  </option>
                ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Overskrifter i række</span>
            <select
              value={map.headerRow}
              onChange={(e) => {
                const h = Number(e.target.value);
                setMap({ headerRow: h, ...guessMapping(table, h) });
              }}
            >
              {table.slice(0, 15).map((r, i) => (
                <option key={i} value={i}>
                  {i + 1}: {r.map(String).filter(Boolean).join(' | ').slice(0, 60)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Prisdato</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">EL-nr. *</span>
            {colSelect(map.el, (v) => setMap({ ...map, el: v ?? -1 }), false, 'import-el')}
          </label>
          <label className="field">
            <span className="field-label">Nettopris ekskl. moms *</span>
            {colSelect(map.price, (v) => setMap({ ...map, price: v ?? -1 }), false, 'import-price')}
          </label>
          <label className="field">
            <span className="field-label">Betegnelse</span>
            {colSelect(map.name, (v) => setMap({ ...map, name: v }), true, 'import-name')}
          </label>
          <label className="field">
            <span className="field-label">Enhed</span>
            {colSelect(map.unit, (v) => setMap({ ...map, unit: v }), true, 'import-unit')}
          </label>
        </div>
        <div className="import-preview">
          <table className="grid-table compact">
            <thead>
              <tr>
                {Array.from({ length: ncol }, (_, i) => (
                  <th key={i} className={i === map.el || i === map.price ? 'col-key' : i === map.name || i === map.unit ? 'col-opt' : ''}>
                    {colName(i)} {String(head[i] ?? '')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.map((r, ri) => (
                <tr key={ri}>
                  {Array.from({ length: ncol }, (_, i) => (
                    <td key={i} className={i === map.el || i === map.price ? 'col-key' : i === map.name || i === map.unit ? 'col-opt' : ''}>
                      {String(r[i] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="modal-hint" data-testid="import-count">
          {ready ? `${parsed.rows.length} varer med EL-nr. og pris${parsed.skipped ? ` · ${parsed.skipped} rækker springes over` : ''}.` : 'Vælg kolonnerne for EL-nr. og nettopris.'}
          {ready && parsed.rows[0] && ` Første vare: ${parsed.rows[0].el} ${parsed.rows[0].name} – ${kr(parsed.rows[0].price)} kr.`}
        </p>
        <div className="modal-buttons">
          <button onClick={onClose}>Annuller</button>
          <button className="primary" disabled={!ready || parsed.rows.length === 0} onClick={doImport} data-testid="import-ok">
            Importér {parsed.rows.length} priser
          </button>
        </div>
      </div>
    </div>
  );
}
