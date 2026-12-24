import { formatNumber } from '../model/geometry';
import { useEditor } from '../store/editorStore';
import { useProject } from '../store/projectStore';
import { ProblemButton } from './ProblemList';
import { SheetTabs } from './SheetTabs';
import { FilterButton } from './FilterPanel';
import { TextButton } from './TextButton';
import { WhatsNewNotice } from './WhatsNewDialog';

export function StatusBar() {
  const cursor = useEditor((s) => s.cursorWorld);
  const zoom = useEditor((s) => s.viewport.zoom);
  const snapGrid = useEditor((s) => s.snapGrid);
  const snapObjects = useEditor((s) => s.snapObjects);
  const ortho = useEditor((s) => s.ortho);
  const msg = useEditor((s) => s.statusMessage);
  const set = useEditor((s) => s.set);
  const toggleLayer = useEditor((s) => s.toggleLayer);
  const simOn = useEditor((s) => s.sim.on);
  const roofLayer = useEditor((s) => s.layers.roof);
  const hasRoof = useProject((s) => !!s.project.sheets.find((x) => x.id === useEditor.getState().activeSheetId)?.roof);
  // Omtrentlig målestok på skærmen ved 96 dpi: 1 skærm-mm = 96/25,4 px = (96/25,4)/zoom verdens-mm.
  const screenScale = Math.round(96 / 25.4 / zoom);
  return (
    <footer className="statusbar">
      <SheetTabs />
      <div className="status-msg" title={msg ?? ''} aria-live="polite">
        {msg}
      </div>
      <WhatsNewNotice />
      <div className="status-right">
        <button className={'toggle' + (snapGrid ? ' on' : '')} onClick={() => set({ snapGrid: !snapGrid })} title="Snap til gitter (F9)">
          Gitter
        </button>
        <button className={'toggle' + (snapObjects ? ' on' : '')} onClick={() => set({ snapObjects: !snapObjects })} title="Snap til objekter (F3)">
          Objekter
        </button>
        <button className={'toggle' + (ortho ? ' on' : '')} onClick={() => set({ ortho: !ortho })} title="Lås til vandret/lodret (nord-syd/øst-vest) for vægge, kabler, rum og mål (F8). Hold Shift for 15°-trin, eller tast vinklen (fx 3,6m<30).">
          Ortogonal
        </button>
        <button
          className={'toggle' + (simOn ? ' on sim-on' : '')}
          onClick={() => set({ sim: { ...useEditor.getState().sim, on: !simOn } })}
          title="Simuleret strøm: tryk på afbryderne på tegningen og se lamperne lyse (Strømveje viser skemaet)"
          data-testid="sim-status-toggle"
        >
          {simOn ? 'Strøm på ⚡' : 'Strøm'}
        </button>
        <ProblemButton />
        <TextButton />
        <FilterButton />
        {hasRoof && (
          <button
            className={'toggle' + (roofLayer ? ' on' : '')}
            onClick={() => toggleLayer('roof')}
            title="Vis/skjul tag og spær på tegningen"
            data-testid="roof-layer-toggle"
          >
            Tag
          </button>
        )}
        <span className="coords">
          {cursor ? `x ${formatNumber(cursor.x / 1000, 2)} m  y ${formatNumber(cursor.y / 1000, 2)} m` : ''}
        </span>
        <span className="zoom">≈ 1:{formatNumber(screenScale)}</span>
      </div>
    </footer>
  );
}
