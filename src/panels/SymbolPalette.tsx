import { useMemo, useState } from 'react';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { useEditor } from '../store/editorStore';
import { getSymbol, SYMBOL_CATEGORIES, SYMBOLS } from '../symbols/library';
import { useCatalog } from '../catalog/store';
import { placeCatalogItem } from '../catalog/actions';

export function SymbolPalette() {
  const active = useEditor((s) => s.activeSymbolId);
  const tool = useEditor((s) => s.tool);
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? SYMBOLS.filter((s) => s.name.toLowerCase().includes(t) || s.category.toLowerCase().includes(t)) : SYMBOLS;
  }, [q]);
  const pick = (id: string) => useEditor.getState().set({ activeSymbolId: id, activeCatalogId: null, tool: 'device', statusMessage: null });
  const catalog = useCatalog((s) => s.catalog);
  const activeItem = useEditor((s) => s.activeCatalogId);
  const [mineOpen, setMineOpen] = useState(true);
  const mine = useMemo(() => {
    const t = q.trim().toLowerCase();
    return catalog.items
      .filter((it) => it.kind === 'materiel' && it.symbolId && it.favorite)
      .filter((it) => !t || it.name.toLowerCase().includes(t) || getSymbol(it.symbolId!).name.toLowerCase().includes(t))
      .sort((a, b) => a.name.localeCompare(b.name, 'da'));
  }, [catalog, q]);
  return (
    <div className="palette">
      <div className="palette-head">
        <input placeholder="Søg symbol eller vare…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søg symbol" />
      </div>
      <div className="palette-list">
        {mine.length > 0 && (
          <div className="palette-cat palette-mine" data-testid="palette-mine">
            <button className="palette-cat-title" onClick={() => setMineOpen(!mineOpen)}>
              <span>{mineOpen || q ? '▾' : '▸'}</span> ★ Mine varer
            </button>
            {(mineOpen || q) &&
              mine.map((it) => (
                <button
                  key={it.id}
                  className={'palette-item' + (activeItem === it.id && tool === 'device' ? ' active' : '')}
                  onClick={() => placeCatalogItem(it)}
                  title={`${it.name} – ${getSymbol(it.symbolId!).name}${catalog.standard[it.symbolId!] === it.id ? ' (standard)' : ''}`}
                  data-item={it.id}
                >
                  <SymbolIcon symbolId={it.symbolId!} size={30} />
                  <span>{it.name}</span>
                </button>
              ))}
          </div>
        )}
        {SYMBOL_CATEGORIES.map((cat) => {
          const items = list.filter((s) => s.category === cat);
          if (items.length === 0) return null;
          const isCollapsed = collapsed[cat] && !q;
          return (
            <div key={cat} className="palette-cat">
              <button className="palette-cat-title" onClick={() => setCollapsed({ ...collapsed, [cat]: !collapsed[cat] })}>
                <span>{isCollapsed ? '▸' : '▾'}</span> {cat}
              </button>
              {!isCollapsed &&
                items.map((s) => (
                  <button
                    key={s.id}
                    className={'palette-item' + (active === s.id && tool === 'device' && !activeItem ? ' active' : '')}
                    onClick={() => pick(s.id)}
                    title={s.name}
                    data-symbol={s.id}
                  >
                    <SymbolIcon symbolId={s.id} size={30} />
                    <span>{s.name}</span>
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
