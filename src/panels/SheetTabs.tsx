import { useState } from 'react';
import { addSheetCmd, deleteSheetCmd, duplicateSheetCmd, moveSheet, renameSheetCmd, switchSheet } from '../app/commands';
import { useProject } from '../store/projectStore';
import { useEditor } from '../store/editorStore';

export function SheetTabs() {
  const sheets = useProject((s) => s.project.sheets);
  const active = useEditor((s) => s.activeSheetId);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  return (
    <div className="tabs plain over sheet-tabs">
      {sheets.map((s) => (
        <button
          key={s.id}
          className={s.id === active ? 'on' : ''}
          aria-current={s.id === active ? 'page' : undefined}
          onClick={() => switchSheet(s.id)}
          onDoubleClick={() => renameSheetCmd(s.id)}
          onContextMenu={(e) => {
            e.preventDefault();
            setMenu({ id: s.id, x: e.clientX, y: e.clientY });
          }}
          title="Dobbeltklik for at omdøbe · højreklik for flere muligheder"
        >
          {s.name}
        </button>
      ))}
      <button className="add" onClick={addSheetCmd} title="Nyt ark (etage/bygning)">
        +
      </button>
      {menu && (
        <div className="ctx-backdrop" onMouseDown={() => setMenu(null)}>
          <div className="ctx-menu" style={{ left: menu.x, top: menu.y - 170 }} onMouseDown={(e) => e.stopPropagation()}>
            {[
              ['Omdøb…', () => renameSheetCmd(menu.id)],
              ['Dupliker', () => duplicateSheetCmd(menu.id)],
              ['Flyt til venstre', () => moveSheet(menu.id, -1)],
              ['Flyt til højre', () => moveSheet(menu.id, 1)],
              ['Slet…', () => deleteSheetCmd(menu.id)],
            ].map(([label, fn]) => (
              <button
                key={label as string}
                onClick={() => {
                  setMenu(null);
                  (fn as () => void)();
                }}
              >
                {label as string}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
