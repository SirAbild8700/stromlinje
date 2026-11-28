import { formatNumber } from '../model/geometry';
import { useEditor } from '../store/editorStore';
import { SheetTabs } from './SheetTabs';

export function StatusBar() {
  const cursor = useEditor((s) => s.cursorWorld);
  const zoom = useEditor((s) => s.viewport.zoom);
  const snapGrid = useEditor((s) => s.snapGrid);
  const snapObjects = useEditor((s) => s.snapObjects);
  const ortho = useEditor((s) => s.ortho);
  const msg = useEditor((s) => s.statusMessage);
  const set = useEditor((s) => s.set);
  // Omtrentlig målestok på skærmen ved 96 dpi: 1 skærm-mm = 96/25,4 px = (96/25,4)/zoom verdens-mm.
  const screenScale = Math.round(96 / 25.4 / zoom);
  return (
    <footer className="statusbar">
      <SheetTabs />
      <div className="status-msg" title={msg ?? ''}>
        {msg}
      </div>
      <div className="status-right">
        <button className={'toggle' + (snapGrid ? ' on' : '')} onClick={() => set({ snapGrid: !snapGrid })} title="Snap til gitter (F9)">
          Gitter
        </button>
        <button className={'toggle' + (snapObjects ? ' on' : '')} onClick={() => set({ snapObjects: !snapObjects })} title="Snap til objekter (F3)">
          Objekter
        </button>
        <button className={'toggle' + (ortho ? ' on' : '')} onClick={() => set({ ortho: !ortho })} title="Ortogonal – kun vandret/lodret (F8)">
          Ortogonal
        </button>
        <span className="coords">
          {cursor ? `x ${formatNumber(cursor.x / 1000, 2)} m  y ${formatNumber(cursor.y / 1000, 2)} m` : ''}
        </span>
        <span className="zoom">≈ 1:{formatNumber(screenScale)}</span>
      </div>
    </footer>
  );
}
