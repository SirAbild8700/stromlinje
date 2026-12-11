/**
 * Automatiske priser fra byggemarkeder (v0.34): opsætning under Varer → Forhandlere.
 * Slå til/fra, interval, pause, butikkerne (hent automatisk, "varelinks indeholder", test) og "Opdater nu".
 */
import { useState } from 'react';
import { useCatalog } from '../catalog/store';
import { Check, Field, NumberInput, TextInput } from '../panels/fields';
import { addStorePresets, autoItems, canAutoFetch, nextDue, STORE_PRESETS } from '../prices/autoPlan';
import { openAutoSummary, runAutoPrices, stopAutoPrices, testQuery, testStore, useAutoPrices } from '../prices/autoRun';
import { updateSupplier } from '../prices/actions';
import { today, type PriceBook, type Supplier } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { SupplierDot } from './SuppliersCard';

const longDate = (d: string) => new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });

function lastCheck(book: PriceBook, s: Supplier): string {
  let last = '';
  const suffix = '|' + s.id;
  for (const [k, d] of Object.entries(book.auto.checked)) if (k.endsWith(suffix) && d > last) last = d;
  return last;
}

export function AutoPricesCard() {
  const book = usePrices((s) => s.book);
  const items = useCatalog((s) => s.catalog.items);
  const ui = useAutoPrices();
  const [queries, setQueries] = useState<Record<string, string>>({});
  const auto = book.auto;
  const stores = book.suppliers.filter(canAutoFetch);
  const missing = STORE_PRESETS.filter((p) => !book.suppliers.some((s) => s.id === p.id || s.name.toLowerCase() === p.name.toLowerCase()));
  const list = autoItems(items);
  const withEan = list.items.filter((it) => it.ean).length;
  const on = stores.filter((s) => s.autoPrices);
  const next = nextDue(auto, items, book.suppliers, today());
  const setAuto = (patch: Partial<PriceBook['auto']>) => usePrices.getState().update((b) => void Object.assign(b.auto, patch));
  const example = testQuery(items);
  return (
    <section className="card auto-card" data-testid="auto-card">
      <h3>Automatiske priser fra byggemarkeder</h3>
      <p className="muted small">
        Programmet besøger butikkernes offentlige hjemmesider og finder varerne fra Mine varer – på EAN-nummeret (sikkert), ellers på navnet (så får du et
        forslag, du skal godkende). Priserne gemmes ekskl. {book.settings.vatPct} % moms med dagens dato. Én side ad gangen pr. butik med pause, og
        butikkens robots.txt følges. Grossisterne hentes ikke automatisk. Finder programmet ikke en vare, kan du sætte varelinket ind – så hentes prisen fra
        den side fremover.
      </p>
      {!ui.available && (
        <p className="warn-text small" data-testid="auto-unavailable">
          Kun i programmet på Windows – browseren må ikke hente sider fra andre hjemmesider.
        </p>
      )}
      <div className="row-inline">
        <Check
          checked={auto.enabled}
          onChange={(v) => setAuto({ enabled: v })}
          label={`Hent automatisk ved start, når der er gået ${auto.intervalDays} dage`}
          helpKey="Hent priser automatisk"
        />
        <Field label="Hver" helpKey="Hent priser automatisk">
          <NumberInput value={auto.intervalDays} unit="dage" min={1} max={365} width={100} onChange={(v) => setAuto({ intervalDays: Math.max(1, Math.round(v ?? 14)) })} />
        </Field>
        <Field label="Pause mellem sider">
          <NumberInput value={auto.pauseSec} unit="s" min={2} max={120} width={90} onChange={(v) => setAuto({ pauseSec: Math.max(2, v ?? 4) })} />
        </Field>
      </div>
      {missing.length > 0 && (
        <div className="row-inline">
          <button onClick={() => usePrices.getState().update((b) => void addStorePresets(b as PriceBook))} data-testid="auto-presets">
            + Tilføj {missing.map((p) => p.name).join(', ')}
          </button>
          <span className="muted small">Søgeadresserne er et bedste bud – tjek dem med "Test".</span>
        </div>
      )}
      {stores.length ? (
        <table className="grid-table auto-table">
          <thead>
            <tr>
              <th title="Hent priser automatisk fra denne butik">Hent</th>
              <th>Butik</th>
              <th title="Tom: programmet gætter ud fra adressen. Ellers en tekst, som alle varelinks på søgesiden indeholder (fx /p/ eller /produkt/)">
                Varelinks indeholder
              </th>
              <th>Sidst kontrolleret</th>
              <th>Prøv en søgning (EAN eller navn)</th>
            </tr>
          </thead>
          <tbody>
            {stores.map((s) => {
              const t = ui.test[s.id];
              const last = lastCheck(book, s);
              const blocked = auto.blocked[s.id];
              const q = queries[s.id] ?? example;
              return (
                <tr key={s.id} className={s.autoPrices ? '' : 'muted-row'} data-testid={`auto-row-${s.id}`}>
                  <td>
                    <input type="checkbox" checked={!!s.autoPrices} onChange={(e) => updateSupplier(s.id, { autoPrices: e.target.checked })} data-testid={`auto-sup-${s.id}`} />
                  </td>
                  <td className="nowrap">
                    <SupplierDot s={s} /> {s.name}
                    {!s.urlTemplate.includes('{elnr}') && <div className="price-date old">Mangler søgelink med {'{elnr}'}</div>}
                  </td>
                  <td style={{ width: 150 }}>
                    <TextInput value={s.productPattern ?? ''} onChange={(v) => updateSupplier(s.id, { productPattern: v.trim() })} placeholder="(gæt)" />
                  </td>
                  <td className="nowrap">
                    {last ? longDate(last) : <span className="muted">aldrig</span>}
                    {blocked && <div className="price-date old">Afviste hentning {longDate(blocked)}</div>}
                  </td>
                  <td>
                    <div className="row-inline nowrap">
                      <input
                        value={q}
                        onChange={(e) => setQueries((x) => ({ ...x, [s.id]: e.target.value }))}
                        onKeyDown={(e) => e.stopPropagation()}
                        style={{ width: 170 }}
                        placeholder="EAN eller navn"
                        data-testid={`auto-query-${s.id}`}
                      />
                      <button className="small" disabled={!ui.available || !!t?.busy || !q.trim()} onClick={() => void testStore(s.id, q)} data-testid={`auto-test-${s.id}`}>
                        {t?.busy ? 'Henter …' : 'Test'}
                      </button>
                    </div>
                    {t && !t.busy && t.lines.length > 0 && (
                      <pre className="auto-test-result" data-testid={`auto-test-result-${s.id}`}>
                        {t.lines.join('\n')}
                      </pre>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="muted small">Ingen byggemarkeder eller webshops endnu – tilføj dem med knappen ovenfor eller som ny forhandler.</p>
      )}
      <p className="muted small" data-testid="auto-stats">
        {list.items.length} varer i Mine varer kontrolleres ({withEan} med EAN, {list.items.length - withEan} kun på navnet)
        {list.sets || list.meters ? ` – ${[list.sets ? `${list.sets} sæt` : '', list.meters ? `${list.meters} metervarer` : ''].filter(Boolean).join(' og ')} springes over` : ''}.{' '}
        {on.length ? (next ? `Næste automatiske kontrol: ${next <= today() ? 'ved næste start' : longDate(next)}.` : '') : 'Ingen butikker er slået til.'}
        {auto.suggestions.length > 0 && ` ${auto.suggestions.length} forslag venter på dig.`}
      </p>
      <div className="row-inline">
        {ui.running ? (
          <>
            <span data-testid="auto-progress">
              Henter … {ui.done} af {ui.total} <span className="muted small">{ui.current}</span>
            </span>
            <button onClick={stopAutoPrices} data-testid="auto-stop">
              Stop
            </button>
          </>
        ) : (
          <button className="primary" disabled={!ui.available || !on.length || !list.items.length} onClick={() => void runAutoPrices({ force: true })} data-testid="auto-run">
            Opdater nu
          </button>
        )}
        <button onClick={openAutoSummary} disabled={!auto.last && !auto.suggestions.length} data-testid="auto-open-summary">
          Se sidste oversigt{auto.suggestions.length ? ` (${auto.suggestions.length} forslag)` : ''}
        </button>
        {auto.last?.finished && <span className="muted small">Sidst hentet {longDate(auto.last.finished)}</span>}
      </div>
    </section>
  );
}

