/** Symbolpaletten: Senest brugt og Mine varer øverst, derefter alle symboler som felter pr. kategori (v0.38). */
import { useMemo, useState, type ReactNode } from 'react';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { placeCatalogItem } from '../catalog/actions';
import { useCatalog } from '../catalog/store';
import type { CatalogItem } from '../model/types';
import { useEditor } from '../store/editorStore';
import { useFold } from '../store/folds';
import { itemKey, useRecentSymbols } from '../store/recentSymbols';
import { getSymbol, SYMBOL_CATEGORIES, SYMBOLS, type SymbolDef } from '../symbols/library';
import { shortName, tileName } from '../symbols/shortNames';

const pick = (id: string) => useEditor.getState().set({ activeSymbolId: id, activeCatalogId: null, tool: 'device', statusMessage: null });

/** Afsnit med overskrift, der kan foldes. Under en søgning er alt foldet ud. */
function Group({ id, title, open: forced, children, testId }: { id: string; title: string; open: boolean; children: ReactNode; testId?: string }) {
  const [unfolded, toggle] = useFold(`palet:${id}`, true);
  const open = forced || unfolded;
  return (
    <div className="palette-cat" data-testid={testId}>
      <button className="palette-cat-title" aria-expanded={open} onClick={toggle}>
        <span aria-hidden>{open ? '▾' : '▸'}</span> {title}
      </button>
      {open && children}
    </div>
  );
}

function Tile({ symbolId, name, title, active, onClick, ...data }: { symbolId: string; name: string; title: string; active: boolean; onClick: () => void; [k: `data-${string}`]: string }) {
  return (
    <button className={'palette-item palette-tile' + (active ? ' active' : '')} aria-pressed={active} aria-label={title} title={title} onClick={onClick} {...data}>
      <SymbolIcon symbolId={symbolId} size={30} />
      <span>{name}</span>
    </button>
  );
}

export function SymbolPalette() {
  const placing = useEditor((s) => s.tool === 'device');
  const activeSymbol = useEditor((s) => s.activeSymbolId);
  const activeItem = useEditor((s) => s.activeCatalogId);
  const catalog = useCatalog((s) => s.catalog);
  const recent = useRecentSymbols((s) => s.list);
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const symbolMatches = (s: SymbolDef) => [s.name, shortName(s.id), s.category].some((x) => x?.toLowerCase().includes(t));
  const isSymbol = (id: string) => placing && !activeItem && activeSymbol === id;
  const isItem = (id: string) => placing && activeItem === id;
  const itemTitle = (it: CatalogItem) => `${it.name} – ${getSymbol(it.symbolId!).name}${catalog.standard[it.symbolId!] === it.id ? ' (standard)' : ''}`;

  const mine = useMemo(
    () => catalog.items.filter((it) => it.kind === 'materiel' && it.symbolId && it.favorite).sort((a, b) => a.name.localeCompare(b.name, 'da')),
    [catalog],
  ).filter((it) => !t || it.name.toLowerCase().includes(t) || getSymbol(it.symbolId!).name.toLowerCase().includes(t));

  // En vare, der siden er slettet i kataloget, vises ikke
  const recentTiles = recent.flatMap((r) => {
    const sym = SYMBOLS.find((s) => s.id === r.id);
    if (sym) return [{ key: r.id, symbolId: sym.id, name: tileName(sym.id, sym.name), title: sym.name, active: isSymbol(sym.id), run: () => pick(sym.id) }];
    const it = catalog.items.find((x) => itemKey(x.id) === r.id);
    return it?.symbolId ? [{ key: r.id, symbolId: it.symbolId, name: it.name, title: itemTitle(it), active: isItem(it.id), run: () => placeCatalogItem(it) }] : [];
  });

  return (
    <div className="palette">
      <div className="palette-head">
        <input placeholder="Søg symbol eller vare…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søg symbol" />
      </div>
      <div className="palette-list">
        {recentTiles.length > 0 && !t && (
          <Group id="senest" title="Senest brugt" open={false} testId="palette-recent">
            <div className="palette-tiles">
              {recentTiles.map((r) => (
                <Tile key={r.key} symbolId={r.symbolId} name={r.name} title={r.title} active={r.active} onClick={r.run} data-recent={r.key} />
              ))}
            </div>
          </Group>
        )}
        {mine.length > 0 && (
          <Group id="mine" title="★ Mine varer" open={!!t} testId="palette-mine">
            {mine.map((it) => (
              <button
                key={it.id}
                className={'palette-item' + (isItem(it.id) ? ' active' : '')}
                aria-pressed={isItem(it.id)}
                onClick={() => placeCatalogItem(it)}
                title={itemTitle(it)}
                data-item={it.id}
              >
                <SymbolIcon symbolId={it.symbolId!} size={30} />
                <span>{it.name}</span>
              </button>
            ))}
          </Group>
        )}
        {SYMBOL_CATEGORIES.map((cat) => {
          const items = SYMBOLS.filter((s) => s.category === cat && (!t || symbolMatches(s)));
          return items.length === 0 ? null : (
            <Group key={cat} id={cat} title={cat} open={!!t}>
              <div className="palette-tiles">
                {items.map((s) => (
                  <Tile key={s.id} symbolId={s.id} name={tileName(s.id, s.name)} title={s.name} active={isSymbol(s.id)} onClick={() => pick(s.id)} data-symbol={s.id} />
                ))}
              </div>
            </Group>
          );
        })}
      </div>
    </div>
  );
}
