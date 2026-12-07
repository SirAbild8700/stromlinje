import { useEffect, useRef, useState } from 'react';
import { useEditor } from '../store/editorStore';
import { DEFAULT_TABLES, getTable, isModified, useTables, type NumTable } from '../calc/tables';
import { confirmDialog } from '../ui/dialogs';
import { StatusBadge } from './common';
import { DataLink } from './DataPage';
import { SMART_PRODUCTS, getProduct, useSmartProducts } from '../smart/catalog';
import { AutoHelp } from '../help/HelpTip';

export function TablesPage() {
  const state = useTables();
  const verifiedCount = DEFAULT_TABLES.filter((t) => state.verified[t.id]).length;
  return (
    <div className="page">
      <div className="page-head">
        <h2>Tabelværdier til dimensionering</h2>
      </div>
      <div className="banner">
        Værdierne er sammenholdt med DS-håndbog 183:2019 (DS/HD 60364) og BEK 1082, hvor de står der. Enkelte værdier (udløsestrømme for sikringer,
        I2 og afstande mellem fastgørelser) står ikke i standarden og skal tjekkes mod producentens data. Gå tabellerne igennem, ret dem hvor det er
        nødvendigt, og markér hver tabel som verificeret. Rettelserne gemmes i <DataLink /> og gælder alle projekter. <b>{verifiedCount} af {DEFAULT_TABLES.length} tabeller er verificeret.</b> <AutoHelp k="knap:Verificér" />
      </div>
      {DEFAULT_TABLES.map((t) => (
        <TableCard key={t.id} table={getTable(t.id, state)} verifiedAt={state.verified[t.id]} modified={isModified(t.id, state)} />
      ))}
      <SmartProductsCard />
    </div>
  );
}

function SmartProductsCard() {
  const { overrides, verified, setOverride, setVerified, reset } = useSmartProducts();
  const num = (v: number | undefined) => (v === undefined ? NaN : v);
  const field = (id: string, key: 'maxA' | 'totalA' | 'maxW' | 'ledMaxW' | 'ctMaxA', value: number | undefined) => (
    <CellInput value={num(value)} onChange={(v) => setOverride(id, { [key]: Number.isNaN(v) ? undefined : v })} />
  );
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <h3>Smarthome-produkter</h3>
          <p className="muted small">Mærkedata til tjek af belastning, sikring og nul. Værdierne er vejledende – tjek dem mod producentens datablad.</p>
        </div>
      </div>
      <div className="table-scroll">
        <table className="grid-table compact value-table">
          <thead>
            <tr>
              <th>Produkt</th>
              <th className="num">A pr. kanal</th>
              <th className="num">A i alt</th>
              <th className="num">W (dimmer)</th>
              <th className="num">W LED</th>
              <th className="num">CT A</th>
              <th>Kræver N</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {SMART_PRODUCTS.filter((p) => p.kind !== 'pære').map((base) => {
              const p = getProduct(base.id, overrides);
              const v = verified[base.id];
              return (
                <tr key={base.id}>
                  <th className="row-head">{p.name}</th>
                  <td className="num">{p.kind === 'relæ' ? field(p.id, 'maxA', p.maxA) : '–'}</td>
                  <td className="num">{p.outputs > 1 ? field(p.id, 'totalA', p.totalA) : '–'}</td>
                  <td className="num">{p.kind === 'dimmer' ? field(p.id, 'maxW', p.maxW) : '–'}</td>
                  <td className="num">{p.kind === 'dimmer' ? field(p.id, 'ledMaxW', p.ledMaxW) : '–'}</td>
                  <td className="num">{p.kind === 'energimåler' ? field(p.id, 'ctMaxA', p.ctMaxA) : '–'}</td>
                  <td>
                    <input type="checkbox" checked={p.needsNeutral} onChange={(e) => setOverride(p.id, { needsNeutral: e.target.checked })} />
                  </td>
                  <td>{v ? <StatusBadge level="ok" text="Verificeret" /> : <StatusBadge level="advarsel" text="Ikke verificeret" />}</td>
                  <td className="btn-row">
                    <button className="small" onClick={() => setVerified(p.id, !v)}>
                      {v ? 'Fjern' : 'Verificér'}
                    </button>
                    {overrides[p.id] && (
                      <button className="small" onClick={() => reset(p.id)}>
                        Nulstil
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function TableCard({ table: t, verifiedAt, modified }: { table: NumTable; verifiedAt?: string; modified: boolean }) {
  const { setValue, setVerified, reset } = useTables();
  const [open, setOpen] = useState(!verifiedAt);
  const focused = useEditor((s) => s.focusTarget?.kind === 'table' && s.focusTarget.id === t.id);
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!focused) return;
    // Valgt i søgningen: fold ud og rul hen til tabellen.
    setOpen(true);
    requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    const tm = setTimeout(() => useEditor.getState().set({ focusTarget: null }), 2500);
    return () => clearTimeout(tm);
  }, [focused]);
  return (
    <section ref={cardRef} className={'card' + (focused ? ' search-focus' : '')} data-table={t.id}>
      <div className="section-head">
        <div>
          <h3>{t.title}</h3>
          <p className="muted small">
            Kilde: {t.source}
            {t.description ? ` · ${t.description}` : ''}
          </p>
          {t.checked ? (
            <p className="small checked-note">Værdierne er sammenholdt med {t.checked} (af Claude) – mangler din verificering.</p>
          ) : (
            <p className="small warn">Står ikke i DS 183 – tjek mod producentens data.</p>
          )}
        </div>
        <div className="btn-row">
          {verifiedAt ? (
            <StatusBadge level="ok" text={`Verificeret ${new Date(verifiedAt).toLocaleDateString('da-DK')}`} />
          ) : (
            <StatusBadge level="advarsel" text="Ikke verificeret" />
          )}
          {modified && <span className="badge badge-info">Rettet af dig</span>}
          <button className="small" onClick={() => setOpen(!open)}>
            {open ? 'Skjul' : 'Vis'}
          </button>
        </div>
      </div>
      {open && (
        <>
          <div className="table-scroll">
            <table className="grid-table compact value-table">
              <thead>
                <tr>
                  <th>{t.rowLabel}</th>
                  {t.cols.map((c) => (
                    <th key={c} className="num">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {t.rows.map((r, ri) => (
                  <tr key={r}>
                    <th className="row-head">{r}</th>
                    {t.cols.map((_, ci) => (
                      <td key={ci} className="num">
                        <CellInput value={t.values[ri][ci]} onChange={(v) => setValue(t.id, ri, ci, v)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="btn-row">
            {verifiedAt ? (
              <button onClick={() => setVerified(t.id, false)}>Fjern verificering</button>
            ) : (
              <button className="primary" onClick={() => setVerified(t.id, true)}>
                Markér som verificeret
              </button>
            )}
            {modified && (
              <button
                onClick={async () => {
                  if (await confirmDialog('Nulstil tabel', 'Vil du nulstille tabellen til de oprindelige værdier?', 'Nulstil')) reset(t.id);
                }}
              >
                Nulstil til standardværdier
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function CellInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const fmt = (v: number) => (Number.isNaN(v) ? '' : String(v).replace('.', ','));
  const [text, setText] = useState<string | null>(null);
  const cancelled = useRef(false);
  return (
    <input
      className="cell-input"
      value={text ?? fmt(value)}
      inputMode="decimal"
      onFocus={() => setText(fmt(value))}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== null && !cancelled.current) {
          const v = text.trim() === '' ? NaN : parseFloat(text.replace(',', '.'));
          if (!(Number.isNaN(v) && text.trim() !== '') && v !== value && !(Number.isNaN(v) && Number.isNaN(value))) onChange(v);
        }
        cancelled.current = false;
        setText(null);
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}
