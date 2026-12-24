import { useEffect, useMemo, useRef, useState } from 'react';
import { buildSearchEntries, SUGGESTED } from '../search/entries';
import { KIND_LABEL, prepare, search, type SearchEntry } from '../search/match';
import { useEditor } from '../store/editorStore';
import { useLayer } from '../ui/layers';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';

const RECENT_KEY = 'stromlinje.search.recent.v1';

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}

function remember(id: string) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, 8)));
  } catch {
    /* kun en bekvemmelighed */
  }
}

export function openSearch() {
  useEditor.getState().set({ showSearch: true });
}

/** Søgevinduet (Ctrl+K): skriv, vælg med piletasterne, Enter udfører. */
export function SearchPalette() {
  const show = useEditor((s) => s.showSearch);
  if (!show) return null;
  return <Palette />;
}

function Palette() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Bygges, når vinduet åbnes – så passer det til projektet lige nu.
  const prepared = useMemo(() => buildSearchEntries().map(prepare), []);
  const recent = useMemo(readRecent, []);
  const results = useMemo(() => {
    if (query.trim()) return search(prepared, query, recent);
    const byId = new Map(prepared.map((p) => [p.entry.id, p.entry]));
    const seen = new Set<string>();
    const out: SearchEntry[] = [];
    for (const id of [...recent, ...SUGGESTED]) {
      const e = byId.get(id);
      if (e && !seen.has(id)) {
        seen.add(id);
        out.push(e);
      }
    }
    return out;
  }, [prepared, query, recent]);
  const cur = results[Math.min(active, results.length - 1)];

  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('.srch-item.on')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const close = () => useEditor.getState().set({ showSearch: false });
  useLayer(true, close);
  const choose = (e: SearchEntry | undefined) => {
    if (!e || e.disabled) return;
    remember(e.id);
    if (!e.run) return; // forklaringer: teksten står allerede nedenunder
    close();
    // Efter vinduet er lukket, så fokus og genveje virker som normalt.
    setTimeout(() => e.run?.(), 0);
  };

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      e.preventDefault(); // markøren bliver i feltet; listen vælges med piletasterne
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 8));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 8));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(cur);
    }
  };

  return (
    <div className="srch-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()} data-testid="search-palette">
      <div className="srch" role="dialog" aria-label="Søg" onKeyDown={onKey}>
        <div className="srch-input">
          <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden>
            <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M15.5 15.5L21 21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Søg efter kommandoer, symboler, varer, rum, grupper, regler og hjælp …"
            aria-label="Søg"
            role="combobox"
            aria-expanded
            aria-controls="srch-list"
            aria-activedescendant={cur ? `srch-${results.indexOf(cur)}` : undefined}
            data-testid="search-input"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="srch-list" id="srch-list" role="listbox" ref={listRef}>
          {!query.trim() && results.length > 0 && <div className="srch-head">{recent.length ? 'Seneste og forslag' : 'Forslag'}</div>}
          {results.map((e, i) => (
            <div
              key={e.id}
              id={`srch-${i}`}
              role="option"
              aria-selected={e === cur}
              aria-disabled={e.disabled || undefined}
              className={'srch-item' + (e === cur ? ' on' : '') + (e.disabled ? ' disabled' : '')}
              onMouseMove={() => i !== active && setActive(i)}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => choose(e)}
              data-id={e.id}
            >
              <span className="srch-icon">{e.symbolId ? <SymbolIcon symbolId={e.symbolId} size={20} /> : <KindIcon kind={e.kind} />}</span>
              <span className="srch-main">
                <span className="srch-label">{e.label}</span>
                {e.detail && <span className="srch-detail">{e.detail}</span>}
              </span>
              {e.shortcut && <kbd className="srch-key">{e.shortcut}</kbd>}
              <span className={'srch-kind kind-' + e.kind.replace(/\s/g, '-')}>{KIND_LABEL[e.kind]}</span>
            </div>
          ))}
          {query.trim() && results.length === 0 && (
            <div className="srch-empty">
              Intet fundet for "{query}". Prøv et andet ord – fx "stik", "gruppe 3", "tag", "bad" eller "spændingsfald".
            </div>
          )}
        </div>
        {cur?.help && (
          <div className="srch-help" data-testid="search-help">
            <b>{cur.label}</b> {cur.help}
          </div>
        )}
        <div className="srch-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> vælg
          </span>
          <span>
            <kbd>Enter</kbd> {cur && !cur.run ? 'forklaringen står ovenfor' : 'udfør'}
          </span>
          <span>
            <kbd>Esc</kbd> luk
          </span>
        </div>
      </div>
    </div>
  );
}

/** Lille ikon pr. slags resultat (når der ikke er et symbol). */
function KindIcon({ kind }: { kind: SearchEntry['kind'] }) {
  const d: Partial<Record<SearchEntry['kind'], string>> = {
    side: 'M4 5h16v14H4zM4 9h16',
    kommando: 'M5 12h14M13 6l6 6-6 6',
    værktøj: 'M14 4l6 6-9 9H5v-6z',
    visning: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
    ark: 'M6 3h9l4 4v14H6zM15 3v4h4',
    rum: 'M4 4h16v16H4zM4 12h7v8',
    gruppe: 'M5 4h14v16H5zM9 8h6M9 12h6M9 16h6',
    regel: 'M5 12l4 4 10-10',
    tabel: 'M4 5h16v14H4zM4 10h16M10 5v14',
    hjælp: 'M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17h.01M12 3a9 9 0 100 18 9 9 0 000-18z',
    felt: 'M9.5 9a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17h.01',
    genvej: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M7 14h10',
    vare: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',
    'på tegningen': 'M12 2v4M12 18v4M2 12h4M18 12h4M12 8a4 4 0 100 8 4 4 0 000-8z',
  };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path d={d[kind] ?? d.kommando} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
