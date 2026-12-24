import { useEffect, useRef, useState } from 'react';
import { RIGHT_PANEL_WIDTH, savePanelPrefs, setRightHidden, useEditor, type RightPanelTab } from '../store/editorStore';
import { GroupsPanel } from './GroupsPanel';
import { ProjectPanel } from './ProjectPanel';
import { PlanPanel } from './PlanPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { HelpScope } from '../help/HelpTip';

const TABS: { id: RightPanelTab; label: string }[] = [
  { id: 'egenskaber', label: 'Egenskaber' },
  { id: 'rumplan', label: 'Rumplan' },
  { id: 'grupper', label: 'Grupper' },
  { id: 'projekt', label: 'Projekt' },
];

/** Smalleste bredde; den bredeste er halvdelen af vinduet (v0.24). */
export const RIGHT_PANEL_MIN = 260;
const maxWidth = (winW: number) => Math.max(RIGHT_PANEL_MIN, Math.floor(winW * 0.5));
export const clampPanelWidth = (w: number, winW: number) => Math.round(Math.min(maxWidth(winW), Math.max(RIGHT_PANEL_MIN, w)));

/** Vis/skjul højre panel (F4 og knappen i panelet). */
export function toggleRightPanel(show?: boolean) {
  setRightHidden(show === undefined ? !useEditor.getState().rightHidden : !show);
}

function useWindowWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

export function RightPanel() {
  const tab = useEditor((s) => s.rightTab);
  const hidden = useEditor((s) => s.rightHidden);
  const stored = useEditor((s) => s.rightWidth);
  const winW = useWindowWidth();
  const width = clampPanelWidth(stored, winW);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  if (hidden)
    return (
      <aside className="right-panel collapsed" data-testid="right-panel" onDoubleClick={() => toggleRightPanel(true)}>
        <button className="panel-toggle" onClick={() => toggleRightPanel(true)} title="Vis panelet med egenskaber, rumplan, grupper og projekt (F4)" data-testid="right-panel-show">
          ‹
        </button>
        <span className="collapsed-label">Egenskaber</span>
      </aside>
    );

  return (
    <aside className={'right-panel' + (dragging ? ' resizing' : '')} style={{ width }} data-testid="right-panel">
      <div
        className="panel-resizer"
        data-testid="right-panel-resizer"
        title="Træk for at gøre panelet bredere eller smallere. Dobbeltklik: standardbredde."
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, w: width };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          useEditor.getState().set({ rightWidth: clampPanelWidth(d.w + (d.x - e.clientX), window.innerWidth) });
        }}
        onPointerUp={() => {
          if (!drag.current) return;
          drag.current = null;
          setDragging(false);
          const ed = useEditor.getState();
          savePanelPrefs(ed.rightWidth, ed.rightHidden);
        }}
        onDoubleClick={() => {
          useEditor.getState().set({ rightWidth: RIGHT_PANEL_WIDTH });
          savePanelPrefs(RIGHT_PANEL_WIDTH, false);
        }}
      />
      <div className="tabs fill" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'on' : ''}
            onClick={() => useEditor.getState().set({ rightTab: t.id })}
          >
            {t.label}
          </button>
        ))}
        <button className="panel-toggle" onClick={() => toggleRightPanel(false)} title="Skjul panelet, så tegningen får hele bredden (F4)" data-testid="right-panel-hide">
          ›
        </button>
      </div>
      <div className="tab-body">
        {tab === 'egenskaber' && <PropertiesPanel />}
        {tab === 'rumplan' && (
          <HelpScope place="plan">
            <PlanPanel />
          </HelpScope>
        )}
        {tab === 'grupper' && (
          <HelpScope place="gruppe">
            <GroupsPanel />
          </HelpScope>
        )}
        {tab === 'projekt' && (
          <HelpScope place="projekt">
            <ProjectPanel />
          </HelpScope>
        )}
      </div>
    </aside>
  );
}
