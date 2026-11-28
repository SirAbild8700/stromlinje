import { useMemo, useState } from 'react';
import { SymbolIcon } from '../canvas/render/SymbolGlyph';
import { useEditor } from '../store/editorStore';
import { SYMBOL_CATEGORIES, SYMBOLS } from '../symbols/library';

export function SymbolPalette() {
  const active = useEditor((s) => s.activeSymbolId);
  const tool = useEditor((s) => s.tool);
  const [q, setQ] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? SYMBOLS.filter((s) => s.name.toLowerCase().includes(t) || s.category.toLowerCase().includes(t)) : SYMBOLS;
  }, [q]);
  const pick = (id: string) => useEditor.getState().set({ activeSymbolId: id, tool: 'device', statusMessage: null });
  return (
    <div className="palette">
      <div className="palette-head">
        <input placeholder="Søg symbol…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søg symbol" />
      </div>
      <div className="palette-list">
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
                    className={'palette-item' + (active === s.id && tool === 'device' ? ' active' : '')}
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
