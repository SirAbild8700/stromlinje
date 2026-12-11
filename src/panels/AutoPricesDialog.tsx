/**
 * Automatiske priser (v0.34): besked i statuslinjen under og efter hentningen, og oversigten med forslag,
 * ændrede priser og varer, der ikke blev fundet (her kan varelinket sættes ind og hentes med det samme).
 */
import { useEffect, useState } from 'react';
import { useCatalog } from '../catalog/store';
import { AUTO_STATUS_LABEL, countStatus, pairKey, runSummaryText } from '../prices/autoPlan';
import { approveSuggestion, openAutoSummary, rejectSuggestion, runAutoPrices, saveLinkAndFetch, stopAutoPrices, useAutoPrices } from '../prices/autoRun';
import { kr, supplierName, supplierShort, type AutoEntry, type AutoStatus, type PriceBook } from '../prices/pricebook';
import { usePrices } from '../prices/store';
import { platform } from '../platform/platform';

/** I statuslinjen: "Henter priser 12/80" under hentningen, bagefter et resumé, der åbner oversigten. */
export function AutoPricesNotice() {
  const ui = useAutoPrices();
  const last = usePrices((s) => s.book.auto.last);
  if (ui.running)
    return (
      <span className="whatsnew-pill auto-pill" data-testid="auto-status">
        <button className="whatsnew-open" onClick={openAutoSummary} title={ui.current}>
          <span className="auto-spin" aria-hidden>
            ⟳
          </span>{' '}
          Henter priser {ui.done}/{ui.total}
        </button>
        <button className="whatsnew-close" onClick={stopAutoPrices} aria-label="Stop hentningen" title="Stop – resten hentes næste gang">
          ×
        </button>
      </span>
    );
  if (!last || last.seen || !last.entries.length) return null;
  return (
    <span className="whatsnew-pill auto-pill" data-testid="auto-status">
      <button className="whatsnew-open" onClick={openAutoSummary} title="Se oversigten over de hentede priser">
        <span className="whatsnew-dot" aria-hidden />
        Priser hentet: {runSummaryText(last.entries)}
      </button>
      <button
        className="whatsnew-close"
        onClick={() => usePrices.getState().update((b) => void (b.auto.last && (b.auto.last.seen = true)))}
        aria-label="Skjul beskeden"
        title="Skjul"
      >
        ×
      </button>
    </span>
  );
}

const GROUPS: { title: string; statuses: AutoStatus[]; open: boolean; link?: boolean }[] = [
  { title: 'Ændrede priser', statuses: ['ændret'], open: true },
  { title: 'Nye priser', statuses: ['ny'], open: true },
  { title: 'Ikke fundet – sæt varelinket ind', statuses: ['ikke-fundet', 'afviger'], open: true, link: true },
  { title: 'Fejl og afvist af butikken', statuses: ['blokeret', 'robots', 'fejl'], open: true, link: true },
  { title: 'Uændrede priser', statuses: ['uændret'], open: false },
];

const dateTime = (iso: string) => new Date(iso).toLocaleString('da-DK', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function LinkCell({ e, book }: { e: AutoEntry; book: PriceBook }) {
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState('');
  const running = useAutoPrices((s) => s.running);
  const save = async () => {
    if (!/^https?:\/\//i.test(url.trim())) {
      setMsg('Indsæt hele adressen (https://…)');
      return;
    }
    setMsg('Henter …');
    const r = await saveLinkAndFetch(e.itemId, e.supplier, url);
    setMsg(r === 'gemt' ? 'Gemt – prisen hentes næste gang' : '');
    setUrl('');
  };
  const key = pairKey(e.itemId, e.supplier);
  return (
    <div className="row-inline nowrap">
      <input
        value={url}
        onChange={(ev) => setUrl(ev.target.value)}
        onKeyDown={(ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') void save();
        }}
        placeholder={`Varelink hos ${supplierShort(book, e.supplier)}`}
        style={{ width: 220 }}
        data-testid={`auto-link-${key}`}
      />
      <button className="small" onClick={() => void save()} disabled={!url.trim()} data-testid={`auto-link-save-${key}`}>
        {running ? 'Gem' : 'Gem og hent'}
      </button>
      {msg && <span className="muted small">{msg}</span>}
    </div>
  );
}

export function AutoPricesDialog() {
  const open = useAutoPrices((s) => s.dialog);
  const running = useAutoPrices((s) => s.running);
  const available = useAutoPrices((s) => s.available);
  const book = usePrices((s) => s.book);
  const items = useCatalog((s) => s.catalog.items);
  const close = () => useAutoPrices.setState({ dialog: false });
  useEffect(() => {
    if (!open) return;
    // Esc virker, også når fokus er forsvundet (fx efter "Godkend", hvor rækken forsvinder).
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.stopPropagation();
      close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  if (!open) return null;
  const last = book.auto.last;
  const sugs = book.auto.suggestions;
  const c = last ? countStatus(last.entries) : null;
  const current = (itemId: string, sup: string) => {
    const it = items.find((x) => x.id === itemId);
    const el = (it?.elNumber ?? '').replace(/\D/g, '');
    return (el ? book.items[el]?.quotes[sup] : it?.quotes?.[sup])?.price;
  };
  const open_ = (url?: string) => url && void platform.openExternal(url);
  return (
    <div className="modal-backdrop" onMouseDown={(ev) => ev.target === ev.currentTarget && close()}>
      <div
        className="modal wide auto-dialog"
        role="dialog"
        aria-label="Automatiske priser"
        data-testid="auto-dialog"
      >
        <h3>Automatiske priser fra byggemarkeder</h3>
        {last ? (
          <p className="muted small">
            {last.forced ? 'Opdateret i hånden' : 'Hentet automatisk'} {dateTime(last.started)}
            {last.stopped ? ' – stoppet undervejs (resten hentes næste gang)' : ''}. {runSummaryText(last.entries)}.
            {last.skipped.sets + last.skipped.meters > 0 &&
              ` Sæt (${last.skipped.sets}) og metervarer (${last.skipped.meters}) kontrolleres ikke – deres priser tastes eller importeres.`}{' '}
            Priserne er gemt ekskl. {book.settings.vatPct} % moms; butikkens pris inkl. moms står ved siden af.
          </p>
        ) : (
          <p className="muted small">Der er ikke hentet priser endnu.</p>
        )}
        {sugs.length > 0 && (
          <section data-testid="auto-suggestions">
            <h4>Forslag – fundet på navnet ({sugs.length})</h4>
            <p className="muted small">Butikken viser ikke varens EAN, så programmet kan ikke være sikker. Godkend kun, hvis det er samme vare og pakning.</p>
            <table className="grid-table auto-table">
              <thead>
                <tr>
                  <th>Din vare</th>
                  <th>Butik</th>
                  <th>Fundet</th>
                  <th className="num">Inkl. moms</th>
                  <th className="num">Ekskl. moms</th>
                  <th className="num">Nu</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {sugs.map((s, i) => {
                  const name = items.find((x) => x.id === s.itemId)?.name ?? s.itemId;
                  const now = current(s.itemId, s.supplier);
                  return (
                    <tr key={s.key} data-testid={`auto-suggestion-${i}`}>
                      <td>{name}</td>
                      <td>{supplierName(book, s.supplier)}</td>
                      <td>
                        <a
                          href={s.url}
                          onClick={(ev) => {
                            ev.preventDefault();
                            open_(s.url);
                          }}
                        >
                          {s.foundName}
                        </a>{' '}
                        <span className="muted small">({Math.round(s.score * 100)} % af ordene passer)</span>
                      </td>
                      <td className="num">{kr(s.shopPrice)}</td>
                      <td className="num">{kr(s.price)}</td>
                      <td className="num">{now !== undefined ? kr(now) : '–'}</td>
                      <td className="nowrap">
                        <button className="small primary" onClick={() => approveSuggestion(s.key)} data-testid={`auto-approve-${i}`}>
                          Godkend
                        </button>{' '}
                        <button className="small" onClick={() => rejectSuggestion(s.key)} data-testid={`auto-reject-${i}`}>
                          Afvis
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}
        {last &&
          GROUPS.map((g) => {
            const rows = last.entries.filter((e) => g.statuses.includes(e.status));
            if (!rows.length) return null;
            return (
              <details key={g.title} open={g.open} className="auto-group" data-testid={`auto-group-${g.statuses[0]}`}>
                <summary>
                  {g.title} ({rows.length})
                </summary>
                <table className="grid-table auto-table">
                  <thead>
                    <tr>
                      <th>Vare</th>
                      <th>Butik</th>
                      {!g.link && (
                        <>
                          <th className="num">Før</th>
                          <th className="num">Nu (ekskl.)</th>
                          <th className="num">Butik (inkl.)</th>
                        </>
                      )}
                      <th>Bemærkning</th>
                      {g.link && <th>Varelink</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e) => (
                      <tr key={pairKey(e.itemId, e.supplier)} data-testid={`auto-entry-${pairKey(e.itemId, e.supplier)}`}>
                        <td>
                          {e.url ? (
                            <a
                              href={e.url}
                              onClick={(ev) => {
                                ev.preventDefault();
                                open_(e.url);
                              }}
                            >
                              {e.name}
                            </a>
                          ) : (
                            e.name
                          )}
                        </td>
                        <td>{supplierShort(book, e.supplier)}</td>
                        {!g.link && (
                          <>
                            <td className="num">{e.from !== undefined ? kr(e.from) : ''}</td>
                            <td className={'num' + (e.from !== undefined && e.to !== undefined && e.to !== e.from ? (e.to > e.from ? ' price-up' : ' price-down') : '')}>
                              {e.to !== undefined ? kr(e.to) : ''}
                            </td>
                            <td className="num">{e.shopPrice !== undefined ? kr(e.shopPrice) : ''}</td>
                          </>
                        )}
                        <td className="small">
                          {g.statuses.length > 1 && <b>{AUTO_STATUS_LABEL[e.status]}. </b>}
                          {e.note}
                        </td>
                        {g.link && (
                          <td>
                            <LinkCell e={e} book={book} />
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            );
          })}
        {c && c.forslag > 0 && !sugs.length && <p className="muted small">Alle forslag er behandlet.</p>}
        <div className="modal-buttons">
          <button disabled={!available || running} onClick={() => void runAutoPrices({ force: true })} data-testid="auto-dialog-run">
            {running ? 'Henter …' : 'Opdater nu'}
          </button>
          <button className="primary" onClick={close} autoFocus>
            Luk
          </button>
        </div>
      </div>
    </div>
  );
}
